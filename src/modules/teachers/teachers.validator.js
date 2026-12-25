import { z } from 'zod';
import {
  emailSchema,
  paginationQuerySchema,
  phoneSchema,
  uuidSchema,
} from '../../utils/validators.js';

export const createTeacherSchema = {
  body: z.object({
    email: emailSchema,
    password: z.string().min(8).max(128),
    fullName: z.string().trim().min(2).max(191),
    phone: phoneSchema,
  }),
};

export const updateTeacherSchema = {
  params: z.object({ id: uuidSchema }),
  body: z
    .object({
      fullName: z.string().trim().min(2).max(191).optional(),
      phone: phoneSchema.optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided',
    }),
};

export const listTeachersSchema = {
  query: paginationQuerySchema.extend({
    search: z.string().trim().max(100).optional(),
  }),
};

export const updatePersonStatusSchema = {
  params: z.object({ id: uuidSchema }),
  body: z.object({
    isActive: z.boolean(),
  }),
};
