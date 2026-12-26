import { z } from 'zod';
import { uuidSchema } from '../../utils/validators.js';

export const bulkScoresSchema = {
  body: z.object({
    assignmentId: uuidSchema,
    records: z
      .array(
        z.object({
          studentId: uuidSchema,
          ca: z.coerce.number().int('CA score must be an integer').min(0, 'CA score cannot be negative'),
          exam: z.coerce
            .number()
            .int('Exam score must be an integer')
            .min(0, 'Exam score cannot be negative'),
        }),
      )
      .min(1, 'At least one score record is required')
      .max(200)
      .refine(
        (records) => new Set(records.map((r) => r.studentId)).size === records.length,
        { message: 'Duplicate studentId entries are not allowed in bulk scores' },
      ),
  }),
};

export const assignmentScoresSchema = {
  params: z.object({
    assignmentId: uuidSchema,
  }),
};
