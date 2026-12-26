import { z } from 'zod';
import { PROMOTION_STATUS } from '../../config/constants.js';
import { uuidSchema } from '../../utils/validators.js';

const promotionStatusEnum = z.enum(Object.values(PROMOTION_STATUS));

export const publishTermSchema = {
  params: z.object({
    termId: uuidSchema,
  }),
};

export const getReportCardSchema = {
  params: z.object({
    studentId: uuidSchema,
    termId: uuidSchema,
  }),
};

export const amendReportCardSchema = {
  params: z.object({
    id: uuidSchema,
  }),
  body: z
    .object({
      reason: z.string().trim().min(3, 'Amendment reason is required').max(500),
      teacherRemark: z.string().trim().max(500).nullable().optional(),
      adminRemark: z.string().trim().max(500).nullable().optional(),
      promotionStatus: promotionStatusEnum.optional(),
      items: z
        .array(
          z.object({
            subjectCode: z
              .string()
              .trim()
              .min(1)
              .max(32)
              .transform((v) => v.toUpperCase()),
            ca: z.coerce.number().int().min(0),
            exam: z.coerce.number().int().min(0),
          }),
        )
        .min(1)
        .refine(
          (items) => new Set(items.map((i) => i.subjectCode)).size === items.length,
          { message: 'Duplicate subjectCode entries are not allowed' },
        )
        .optional(),
    })
    .refine(
      (b) =>
        b.teacherRemark !== undefined ||
        b.adminRemark !== undefined ||
        b.promotionStatus !== undefined ||
        b.items !== undefined,
      { message: 'At least one field to amend must be provided' },
    ),
};

export const promoteEnrollmentSchema = {
  params: z.object({
    id: uuidSchema,
  }),
  body: z.object({
    promotionStatus: promotionStatusEnum,
    reason: z.string().trim().max(500).optional(),
  }),
};
