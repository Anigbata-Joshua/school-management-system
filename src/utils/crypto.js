import crypto from 'node:crypto';
import { PAYSTACK_SIGNATURE_TOLERANCE_SECONDS } from '../config/constants.js';

export function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function safeEqual(a, b) {
  const bufA = Buffer.from(String(a), 'utf8');
  const bufB = Buffer.from(String(b), 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function generateRandomToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function generateReference(prefix = 'PAY') {
  const timestamp = Date.now().toString(36).toUpperCase();
  const entropy = crypto.randomBytes(6).toString('hex').toUpperCase();
  return `${prefix}-${timestamp}-${entropy}`;
}

/**
 * Parses and verifies Paystack's `Paystack-Signature` header:
 *   t=<unix_seconds>,v1=whk_<id>:<hex_hmac>[,v1=whk_<id>:<hex_hmac>...]
 * Supports key rotation (multiple v1 signatures) and rejects stale timestamps.
 */
export function verifyPaystackSignature({
  rawBody,
  signatureHeader,
  webhookSecret,
  toleranceSeconds = PAYSTACK_SIGNATURE_TOLERANCE_SECONDS,
  nowSeconds = Math.floor(Date.now() / 1000),
}) {
  if (!rawBody || !signatureHeader || !webhookSecret) {
    return { valid: false, reason: 'Missing body, signature header, or webhook secret' };
  }

  const parts = String(signatureHeader)
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean);

  let timestampStr = null;
  const signatures = [];

  for (const part of parts) {
    const eqIdx = part.indexOf('=');
    if (eqIdx === -1) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();

    if (key === 't') {
      timestampStr = val;
    } else if (key === 'v1' && val) {
      const colonIdx = val.indexOf(':');
      const keyId = colonIdx !== -1 ? val.slice(0, colonIdx) : null;
      const digest = colonIdx !== -1 ? val.slice(colonIdx + 1) : val;
      if (digest) signatures.push({ keyId, digest: digest.toLowerCase() });
    }
  }

  if (!timestampStr || !/^\d+$/.test(timestampStr) || signatures.length === 0) {
    return { valid: false, reason: 'Malformed Paystack-Signature header' };
  }

  const timestamp = Number(timestampStr);
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    return { valid: false, reason: 'Paystack-Signature timestamp outside tolerance window' };
  }

  const bodyText = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
  const expected = crypto
    .createHmac('sha256', webhookSecret)
    .update(`${timestampStr}.${bodyText}`, 'utf8')
    .digest('hex')
    .toLowerCase();

  let matched = false;
  let matchedKeyId = null;

  for (const candidate of signatures) {
    if (safeEqual(candidate.digest, expected) && !matched) {
      matched = true;
      matchedKeyId = candidate.keyId;
    }
  }

  if (!matched) {
    return { valid: false, reason: 'Paystack-Signature mismatch' };
  }

  return { valid: true, timestamp, keyId: matchedKeyId };
}
