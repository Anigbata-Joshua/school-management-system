import { z } from 'zod';
import { getLagosDateString, isValidCalendarDate } from './date.js';

export const uuidSchema = z.uuid('Invalid ID format');

export const idParamSchema = {
  params: z.object({ id: uuidSchema }),
};

export const dateOnlySchema = z
  .string()
  .trim()
  .refine(isValidCalendarDate, { message: 'Date must be a valid calendar date (YYYY-MM-DD)' });

export const phoneSchema = z
  .string()
  .trim()
  .min(7, 'Phone number is too short')
  .max(20, 'Phone number is too long')
  .regex(/^[+0-9][0-9\s-]{6,19}$/, 'Phone number contains invalid characters');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email('Invalid email address'));

/**
 * Strict student DOB validation for secondary school students:
 * - must be a valid YYYY-MM-DD calendar date
 * - cannot be in the future (Africa/Lagos date)
 * - student must be at least `minAge` years old (default 8)
 */
export function createDobSchema({ minAge = 8, maxAge = 25 } = {}) {
  return dateOnlySchema.superRefine((dob, ctx) => {
    const today = getLagosDateString();
    if (dob >= today) {
      ctx.addIssue({
        code: 'custom',
        message: 'Date of birth must be in the past',
      });
      return;
    }

    const [ty, tm, td] = today.split('-').map(Number);
    const [by, bm, bd] = dob.split('-').map(Number);
    let age = ty - by;
    if (tm < bm || (tm === bm && td < bd)) {
      age -= 1;
    }

    if (age < minAge) {
      ctx.addIssue({
        code: 'custom',
        message: `Student must be at least ${minAge} years old`,
      });
    } else if (age > maxAge) {
      ctx.addIssue({
        code: 'custom',
        message: `Student age cannot exceed ${maxAge} years`,
      });
    }
  });
}

export const studentDobSchema = createDobSchema();

export const paginationQuerySchema = z.object({
  page: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().positive().max(100).optional(),
  sortBy: z.string().trim().optional(),
  sortOrder: z.enum(['asc', 'desc']).optional(),
});

export const koboIntSchema = z.coerce
  .number()
  .int('Amount must be a whole integer in kobo')
  .min(0, 'Amount cannot be negative');
