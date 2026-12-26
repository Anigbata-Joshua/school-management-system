import { PAYMENT_METHODS, PAYMENT_STATUS, WEBHOOK_STATUS } from '../config/constants.js';
import { prisma } from '../config/db.js';
import { logger } from '../config/logger.js';
import { feesService as defaultFeesService } from '../modules/fees/fees.service.js';
import { createPaystackWebhookProcessor } from '../modules/webhooks/paystack.webhook.js';

const DEFAULT_INTERVAL_MS = 5 * 60 * 1000; // 5 minutes
const DEFAULT_STALE_MS = 2 * 60 * 1000; // 2 minutes
const DEFAULT_MAX_WEBHOOK_ATTEMPTS = 5;

export function createPaymentReconciler({
  db = prisma,
  fees = defaultFeesService,
  staleMs = DEFAULT_STALE_MS,
  maxWebhookAttempts = DEFAULT_MAX_WEBHOOK_ATTEMPTS,
} = {}) {
  const { processWebhookEvent } = createPaystackWebhookProcessor({ db, fees });

  async function runOnce(now = new Date()) {
    const staleBefore = new Date(now.getTime() - staleMs);

    const pendingPayments = await db.payment.findMany({
      where: {
        method: PAYMENT_METHODS.PAYSTACK,
        status: PAYMENT_STATUS.PENDING,
        createdAt: { lte: staleBefore },
      },
      take: 50,
    });

    let reconciledPayments = 0;
    for (const payment of pendingPayments) {
      try {
        await fees.verifyPaystackPayment({ reference: payment.reference });
        reconciledPayments += 1;
      } catch (error) {
        logger.warn(
          { err: error, reference: payment.reference },
          'Failed to reconcile pending Paystack payment',
        );
      }
    }

    const failedEvents = await db.webhookEvent.findMany({
      where: {
        status: { in: [WEBHOOK_STATUS.FAILED, WEBHOOK_STATUS.RECEIVED] },
        attempts: { lt: maxWebhookAttempts },
        createdAt: { lte: staleBefore },
      },
      take: 50,
    });

    let retriedWebhooks = 0;
    for (const event of failedEvents) {
      try {
        await processWebhookEvent(event.id);
        retriedWebhooks += 1;
      } catch (error) {
        logger.warn({ err: error, webhookEventId: event.id }, 'Failed webhook retry');
      }
    }

    return { reconciledPayments, retriedWebhooks };
  }

  function start(intervalMs = DEFAULT_INTERVAL_MS) {
    const timer = setInterval(() => {
      runOnce().catch((error) => {
        logger.error({ err: error }, 'Payment reconciliation cycle failed');
      });
    }, intervalMs);
    timer.unref?.();

    return () => clearInterval(timer);
  }

  return { runOnce, start };
}

export const paymentReconciler = createPaymentReconciler();
