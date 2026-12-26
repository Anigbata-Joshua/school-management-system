import { z } from 'zod';
import { ATTENDANCE_STATUS } from '../../config/constants.js';
import { dateOnlySchema, uuidSchema } from '../../utils/validators.js';

const statusEnum = z.enum(Object.values(ATTENDANCE_STATUS));

export const bulkAttendanceSchema = {
  body: z.object({
    classRoomId: uuidSchema,
    termId: uuidSchema,
    date: dateOnlySchema,
    records: z
      .array(
        z.object({
          studentId: uuidSchema,
          status: statusEnum,
        }),
      )
      .min(1, 'At least one attendance record is required')
      .max(200)
      .refine(
        (records) => new Set(records.map((r) => r.studentId)).size === records.length,
        { message: 'Duplicate studentId entries are not allowed in bulk attendance' },
      ),
  }),
};

export const classAttendanceSchema = {
  params: z.object({
    classRoomId: uuidSchema,
  }),
  query: z
    .object({
      date: dateOnlySchema.optional(),
      from: dateOnlySchema.optional(),
      to: dateOnlySchema.optional(),
    })
    .refine(
      (q) => !(q.from && q.to && q.to < q.from),
      { message: 'to date cannot be before from date', path: ['to'] },
    ),
};

export const studentAttendanceSchema = {
  params: z.object({
    studentId: uuidSchema,
  }),
  query: z
    .object({
      termId: uuidSchema.optional(),
      from: dateOnlySchema.optional(),
      to: dateOnlySchema.optional(),
    })
    .refine(
      (q) => !(q.from && q.to && q.to < q.from),
      { message: 'to date cannot be before from date', path: ['to'] },
    ),
};
