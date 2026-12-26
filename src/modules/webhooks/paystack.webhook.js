import { Router } from 'express';
import { WEBHOOK_STATUS } from '../../config/constants.js';
import { prisma } from '../../config/db.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { UnauthorizedError } from '../../errors/httpErrors.js';
import { sha256, verifyPaystackSignature } from '../../utils/crypto.js';
import { feesService as defaultFeesService } from '../fees/fees.service.js';

export function createPaystackWebhookProcessor({
  db = prisma,
  fees = defaultFeesService,
} = {}) {
  async function processWebhookEvent(webhookEventId) {
    const event = await db.webhookEvent.findUnique({ where: { id: webhookEventId } });
    if (!event || event.status === WEBHOOK_STATUS.PROCESSED) return null;

    const attempts = (event.attempts ?? 0) + 1;

    try {
      const payload = event.payloadJson;
      const eventType = payload?.event ?? event.eventType;
      const reference = payload?.data?.reference ?? event.reference;

      if (
        (eventType === 'charge.success' || eventType === 'charge.failed') &&
        reference
      ) {
        await fees.verifyPaystackPayment({ reference });
      }

      return await db.webhookEvent.update({
        where: { id: event.id },
        data: {
          status: WEBHOOK_STATUS.PROCESSED,
          attempts,
          lastError: null,
          processedAt: new Date(),
        },
      });
    } catch (error) {
      logger.error(
        { err: error, webhookEventId: event.id, reference: event.reference, attempts },
        'Failed to process Paystack webhook event',
      );
      return db.webhookEvent.update({
        where: { id: event.id },
        data: {
          status: WEBHOOK_STATUS.FAILED,
          attempts,
          lastError: String(error?.message ?? 'Unknown error').slice(0, 1000),
        },
      });
    }
  }

  return { processWebhookEvent };
}

export function createPaystackWebhookRouter({
  db = prisma,
  fees = defaultFeesService,
  webhookSecret = env.PAYSTACK_WEBHOOK_SECRET,
  runAsync = (fn) => setImmediate(fn),
} = {}) {
  const router = Router();
  const { processWebhookEvent } = createPaystackWebhookProcessor({ db, fees });

  router.post('/', async (req, res, next) => {
    const rawBody = req.body;
    const signatureHeader = req.headers['paystack-signature'];

    const check = verifyPaystackSignature({
      rawBody,
      signatureHeader,
      webhookSecret,
    });

    if (!check.valid) {
      return next(
        new UnauthorizedError(check.reason || 'Invalid Paystack webhook signature', {
          code: 'INVALID_WEBHOOK_SIGNATURE',
        }),
      );
    }

    let payload;
    try {
      const bodyStr = Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody);
      payload = JSON.parse(bodyStr);
    } catch {
      return res.status(400).json({
        success: false,
        error: { code: 'INVALID_JSON', message: 'Invalid webhook JSON payload', details: null },
        requestId: req.id ?? null,
      });
    }

    const eventType = String(payload?.event ?? 'unknown');
    const reference = payload?.data?.reference ? String(payload.data.reference) : null;
    const dedupeKey = payload?.id
      ? `paystack:${payload.id}`
      : `paystack:sha256:${sha256(Buffer.isBuffer(rawBody) ? rawBody : String(rawBody))}`;

    let eventRow;
    try {
      eventRow = await db.webhookEvent.create({
        data: {
          dedupeKey,
          eventType,
          reference,
          payloadJson: payload,
          status: WEBHOOK_STATUS.RECEIVED,
          attempts: 0,
        },
      });
    } catch (error) {
      if (error?.code === 'P2002') {
        // Duplicate delivery — acknowledge cleanly without double-crediting
        return res.status(200).json({ received: true, duplicate: true });
      }
      return next(error);
    }

    // Respond 200 immediately, then settle asynchronously (reconciliation job backs this up)
    res.status(200).json({ received: true, duplicate: false });

    runAsync(() => {
      processWebhookEvent(eventRow.id).catch((err) => {
        logger.error({ err, webhookEventId: eventRow.id }, 'Unhandled webhook processor error');
      });
    });

    return undefined;
  });

  return router;
}

export default createPaystackWebhookRouter();
