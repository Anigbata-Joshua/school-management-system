import { z } from 'zod';
import {
  emailSchema,
  paginationQuerySchema,
  studentDobSchema,
  uuidSchema,
} from '../../utils/validators.js';

const genderEnum = z.enum(['MALE', 'FEMALE']);
const relationshipEnum = z.enum(['FATHER', 'MOTHER', 'GUARDIAN', 'OTHER']);

export const createStudentSchema = {
  body: z.object({
    admissionNumber: z
      .string()
      .trim()
      .min(3)
      .max(64)
      .transform((v) => v.toUpperCase())
      .optional(),
    email: emailSchema.nullable().optional(),
    password: z.string().min(8).max(128),
    firstName: z.string().trim().min(1).max(100),
    lastName: z.string().trim().min(1).max(100),
    gender: genderEnum,
    dob: studentDobSchema,
  }),
};

export const updateStudentSchema = {
  params: z.object({ id: uuidSchema }),
  body: z
    .object({
      firstName: z.string().trim().min(1).max(100).optional(),
      lastName: z.string().trim().min(1).max(100).optional(),
      gender: genderEnum.optional(),
      dob: studentDobSchema.optional(),
      email: emailSchema.nullable().optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided',
    }),
};

export const listStudentsSchema = {
  query: paginationQuerySchema.extend({
    search: z.string().trim().max(100).optional(),
  }),
};

export const updateStudentStatusSchema = {
  params: z.object({ id: uuidSchema }),
  body: z.object({
    isActive: z.boolean(),
  }),
};

export const linkParentSchema = {
  params: z.object({ id: uuidSchema }),
  body: z.object({
    parentId: uuidSchema,
    relationship: relationshipEnum,
  }),
};

export const unlinkParentSchema = {
  params: z.object({
    id: uuidSchema,
    parentId: uuidSchema,
  }),
};
