import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { authenticate as defaultAuthenticate } from '../../middlewares/authenticate.js';
import { requireRole } from '../../middlewares/authorize.js';
import { paymentLimiter } from '../../middlewares/rateLimit.js';
import { validate } from '../../middlewares/validate.js';
import { idParamSchema } from '../../utils/validators.js';
import { feesController as defaultController } from './fees.controller.js';
import {
  createFeeItemSchema,
  issueBulkInvoicesSchema,
  listFeeItemsSchema,
  listInvoicesSchema,
  manualPaymentSchema,
  payInvoiceSchema,
  paymentReferenceParamSchema,
  refundPaymentSchema,
  reportQuerySchema,
  updateFeeItemSchema,
} from './fees.validator.js';

export function createFeesRouters({
  controller = defaultController,
  authenticate = defaultAuthenticate,
} = {}) {
  const financeOnly = requireRole(ROLES.ADMIN, ROLES.BURSAR);
  const parentOnly = requireRole(ROLES.PARENT);
  const parentOrFinance = requireRole(ROLES.PARENT, ROLES.ADMIN, ROLES.BURSAR);

  const feeItems = Router();
  feeItems.use(authenticate, financeOnly);
  feeItems.get('/', validate(listFeeItemsSchema), controller.listFeeItems);
  feeItems.post('/', validate(createFeeItemSchema), controller.createFeeItem);
  feeItems.patch('/:id', validate(updateFeeItemSchema), controller.updateFeeItem);
  feeItems.delete('/:id', validate(idParamSchema), controller.deleteFeeItem);

  const invoices = Router();
  invoices.use(authenticate);
  invoices.post(
    '/issue-bulk',
    financeOnly,
    validate(issueBulkInvoicesSchema),
    controller.issueBulkInvoices,
  );
  invoices.get('/', parentOrFinance, validate(listInvoicesSchema), controller.listInvoices);
  invoices.get('/:id', parentOrFinance, validate(idParamSchema), controller.getInvoice);
  invoices.post(
    '/:id/pay',
    parentOnly,
    paymentLimiter,
    validate(payInvoiceSchema),
    controller.payInvoice,
  );
  invoices.post(
    '/:id/manual-payments',
    financeOnly,
    validate(manualPaymentSchema),
    controller.recordManualPayment,
  );

  const payments = Router();
  payments.use(authenticate);
  payments.post(
    '/:id/refund',
    financeOnly,
    validate(refundPaymentSchema),
    controller.refundPayment,
  );
  payments.post(
    '/:reference/verify',
    parentOnly,
    validate(paymentReferenceParamSchema),
    controller.verifyPayment,
  );
  payments.get(
    '/:reference/stream',
    parentOnly,
    validate(paymentReferenceParamSchema),
    controller.streamPayment,
  );
  payments.get(
    '/:reference/receipt',
    parentOrFinance,
    validate(paymentReferenceParamSchema),
    controller.getReceipt,
  );

  const reports = Router();
  reports.use(authenticate, financeOnly);
  reports.get('/debtors', validate(reportQuerySchema), controller.debtorsReport);
  reports.get('/collections', validate(reportQuerySchema), controller.collectionsReport);

  return { feeItems, invoices, payments, reports };
}

export const feesRouters = createFeesRouters();
