import { z } from 'zod';
import { FEE_STREAMS, INVOICE_STATUS, LEVELS } from '../../config/constants.js';
import { koboIntSchema, paginationQuerySchema, uuidSchema } from '../../utils/validators.js';

const levelEnum = z.enum(Object.values(LEVELS));
const feeStreamEnum = z.enum(Object.values(FEE_STREAMS));
const invoiceStatusEnum = z.enum(Object.values(INVOICE_STATUS));

const positiveKoboSchema = koboIntSchema.refine((v) => v > 0, {
  message: 'Amount must be greater than zero kobo',
});

// --- Fee Items ---
export const createFeeItemSchema = {
  body: z.object({
    termId: uuidSchema,
    level: levelEnum,
    stream: feeStreamEnum.default(FEE_STREAMS.ALL),
    name: z.string().trim().min(2).max(150),
    amountKobo: positiveKoboSchema,
  }),
};

export const updateFeeItemSchema = {
  params: z.object({ id: uuidSchema }),
  body: z
    .object({
      level: levelEnum.optional(),
      stream: feeStreamEnum.optional(),
      name: z.string().trim().min(2).max(150).optional(),
      amountKobo: positiveKoboSchema.optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided',
    }),
};

export const listFeeItemsSchema = {
  query: paginationQuerySchema.extend({
    termId: uuidSchema.optional(),
    level: levelEnum.optional(),
    stream: feeStreamEnum.optional(),
  }),
};

// --- Invoices ---
export const issueBulkInvoicesSchema = {
  body: z.object({
    termId: uuidSchema,
    level: levelEnum.optional(),
  }),
};

export const listInvoicesSchema = {
  query: paginationQuerySchema.extend({
    termId: uuidSchema.optional(),
    studentId: uuidSchema.optional(),
    status: invoiceStatusEnum.optional(),
    flaggedForBursar: z
      .enum(['true', 'false'])
      .transform((v) => v === 'true')
      .optional(),
  }),
};

export const payInvoiceSchema = {
  params: z.object({ id: uuidSchema }),
  body: z.object({
    amountKobo: positiveKoboSchema,
    callbackUrl: z.url().optional(),
  }),
};

export const manualPaymentSchema = {
  params: z.object({ id: uuidSchema }),
  body: z.object({
    method: z.enum(['CASH', 'BANK_TRANSFER']),
    amountKobo: positiveKoboSchema,
    proofReference: z.string().trim().min(3).max(120).optional(),
    notes: z.string().trim().max(500).optional(),
  }),
};

export const refundPaymentSchema = {
  params: z.object({ id: uuidSchema }),
  body: z.object({
    method: z.enum(['REFUND', 'DISPUTE']).default('REFUND'),
    amountKobo: positiveKoboSchema.optional(),
    reason: z.string().trim().min(3, 'Reason is required for refund/dispute').max(500),
  }),
};

export const paymentReferenceParamSchema = {
  params: z.object({
    reference: z.string().trim().min(3).max(100),
  }),
};

export const reportQuerySchema = {
  query: z.object({
    termId: uuidSchema.optional(),
    level: levelEnum.optional(),
  }),
};
