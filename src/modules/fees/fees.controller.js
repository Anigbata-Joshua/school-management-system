import { PAYMENT_STATUS } from '../../config/constants.js';
import { sendPaginated, sendSuccess, serializeBigInt } from '../../utils/apiResponse.js';
import { sseRegistry as defaultSseRegistry } from '../../utils/sseRegistry.js';
import { feesService as defaultService } from './fees.service.js';

export function createFeesController(service = defaultService, sse = defaultSseRegistry) {
  return {
    // Fee items
    async createFeeItem(req, res) {
      const data = await service.createFeeItem(req.validated.body);
      return sendSuccess(res, { statusCode: 201, message: 'Fee item created', data });
    },
    async listFeeItems(req, res) {
      const result = await service.listFeeItems(req.validated.query);
      return sendPaginated(res, result);
    },
    async updateFeeItem(req, res) {
      const data = await service.updateFeeItem(req.validated.params.id, req.validated.body);
      return sendSuccess(res, { message: 'Fee item updated', data });
    },
    async deleteFeeItem(req, res) {
      await service.deleteFeeItem(req.validated.params.id);
      return sendSuccess(res, { message: 'Fee item deleted', data: null });
    },

    // Invoices
    async issueBulkInvoices(req, res) {
      const data = await service.issueBulkInvoices({
        ...req.validated.body,
        issuedById: req.user.id,
      });
      return sendSuccess(res, { statusCode: 201, message: 'Bulk invoices issued', data });
    },
    async listInvoices(req, res) {
      const result = await service.listInvoices(req.validated.query, req.user);
      return sendPaginated(res, result);
    },
    async getInvoice(req, res) {
      const data = await service.getInvoiceById(req.validated.params.id, req.user);
      return sendSuccess(res, { data });
    },

    // Payments
    async payInvoice(req, res) {
      const data = await service.initializePaystackPayment({
        invoiceId: req.validated.params.id,
        amountKobo: req.validated.body.amountKobo,
        callbackUrl: req.validated.body.callbackUrl,
        requester: req.user,
      });
      return sendSuccess(res, { statusCode: 201, message: 'Payment initialized', data });
    },
    async verifyPayment(req, res) {
      const data = await service.verifyPaystackPayment({
        reference: req.validated.params.reference,
        requester: req.user,
      });
      return sendSuccess(res, { message: 'Payment verification complete', data });
    },
    async recordManualPayment(req, res) {
      const data = await service.recordManualPayment({
        invoiceId: req.validated.params.id,
        ...req.validated.body,
        recordedById: req.user.id,
      });
      return sendSuccess(res, { statusCode: 201, message: 'Manual payment recorded', data });
    },
    async refundPayment(req, res) {
      const data = await service.refundPayment({
        paymentId: req.validated.params.id,
        ...req.validated.body,
        actorId: req.user.id,
      });
      return sendSuccess(res, { statusCode: 201, message: 'Payment adjustment recorded', data });
    },
    async getReceipt(req, res) {
      const data = await service.getReceipt({
        reference: req.validated.params.reference,
        requester: req.user,
      });
      return sendSuccess(res, { data });
    },

    // SSE real-time stream
    async streamPayment(req, res) {
      const { reference } = req.validated.params;
      const { payment, invoice } = await service.getPaymentForStream({
        reference,
        requester: req.user,
      });

      const snapshot = serializeBigInt({
        reference: payment.reference,
        status: payment.status,
        receiptNumber: payment.receiptNumber ?? null,
        invoiceId: payment.invoiceId,
        invoiceStatus: invoice.status,
        paidKobo: invoice.paidKobo,
        overpaidKobo: invoice.overpaidKobo,
        flaggedForBursar: invoice.flaggedForBursar,
      });

      const isTerminal =
        payment.status === PAYMENT_STATUS.SUCCEEDED ||
        payment.status === PAYMENT_STATUS.FAILED ||
        payment.status === PAYMENT_STATUS.CANCELLED;

      if (isTerminal) {
        res.setHeader('Content-Type', 'text/event-stream');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.flushHeaders?.();
        res.write(`event: payment.updated\ndata: ${JSON.stringify(snapshot)}\n\n`);
        res.end();
        return;
      }

      sse.register(reference, res);
      res.write(`event: payment.status\ndata: ${JSON.stringify(snapshot)}\n\n`);
    },

    // Reports
    async debtorsReport(req, res) {
      const data = await service.getDebtorsReport(req.validated.query);
      return sendSuccess(res, { data });
    },
    async collectionsReport(req, res) {
      const data = await service.getCollectionsReport(req.validated.query);
      return sendSuccess(res, { data });
    },
  };
}

export const feesController = createFeesController();
