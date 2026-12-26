import { CURRENCY } from '../config/constants.js';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { BadGatewayError } from '../errors/httpErrors.js';

const DEFAULT_TIMEOUT_MS = 15_000;

export function createPaystackClient({
  secretKey = env.PAYSTACK_SECRET_KEY,
  baseUrl = env.PAYSTACK_BASE_URL,
  fetchImpl = fetch,
  timeoutMs = DEFAULT_TIMEOUT_MS,
} = {}) {
  const normalizedBaseUrl = baseUrl.replace(/\/+$/, '');

  async function request(path, options = {}) {
    let response;
    try {
      response = await fetchImpl(`${normalizedBaseUrl}${path}`, {
        ...options,
        signal: AbortSignal.timeout(timeoutMs),
        headers: {
          Authorization: `Bearer ${secretKey}`,
          'Content-Type': 'application/json',
          ...(options.headers ?? {}),
        },
      });
    } catch (error) {
      logger.error({ err: error, path }, 'Paystack upstream request failed');
      throw new BadGatewayError('Unable to reach payment provider', {
        code: 'PAYSTACK_UNREACHABLE',
      });
    }

    let payload;
    try {
      payload = await response.json();
    } catch {
      throw new BadGatewayError('Invalid response received from payment provider', {
        code: 'PAYSTACK_INVALID_RESPONSE',
      });
    }

    if (!response.ok || payload?.status !== true) {
      logger.warn({ status: response.status, path, message: payload?.message }, 'Paystack API error');
      throw new BadGatewayError(payload?.message || 'Payment provider rejected the request', {
        code: 'PAYSTACK_ERROR',
      });
    }

    return payload.data;
  }

  async function initializeTransaction({ email, amountKobo, reference, metadata = {}, callbackUrl }) {
    const body = {
      email,
      amount: Number(amountKobo),
      currency: CURRENCY,
      reference,
      metadata,
      ...(callbackUrl ? { callback_url: callbackUrl } : {}),
    };

    const data = await request('/transaction/initialize', {
      method: 'POST',
      body: JSON.stringify(body),
    });

    return {
      authorizationUrl: data.authorization_url,
      accessCode: data.access_code,
      reference: data.reference,
    };
  }

  async function verifyTransaction(reference) {
    const encodedRef = encodeURIComponent(reference);
    const data = await request(`/transaction/verify/${encodedRef}`, {
      method: 'GET',
    });

    return {
      status: data.status,
      reference: data.reference,
      currency: data.currency,
      channel: data.channel ?? null,
      requestedAmountKobo:
        data.requested_amount !== undefined && data.requested_amount !== null
          ? BigInt(data.requested_amount)
          : null,
      feeKobo: data.fees !== undefined && data.fees !== null ? BigInt(data.fees) : 0n,
      grossAmountKobo:
        data.amount !== undefined && data.amount !== null ? BigInt(data.amount) : 0n,
      paidAt: data.paid_at ? new Date(data.paid_at) : null,
      gatewayResponse: data.gateway_response ?? null,
    };
  }

  return { initializeTransaction, verifyTransaction };
}

export const paystackClient = createPaystackClient();
