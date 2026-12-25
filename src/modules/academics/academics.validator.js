import { z } from 'zod';
import {
  DEFAULT_CA_MAX,
  DEFAULT_EXAM_MAX,
  ENROLLMENT_STATUS,
  LEVELS,
  LEVEL_GROUPS,
  STREAMS,
} from '../../config/constants.js';
import {
  dateOnlySchema,
  koboIntSchema,
  paginationQuerySchema,
  uuidSchema,
} from '../../utils/validators.js';

const streamEnum = z.enum(Object.values(STREAMS));
const levelEnum = z.enum(Object.values(LEVELS));
const levelGroupEnum = z.enum(Object.values(LEVEL_GROUPS));
const enrollmentStatusEnum = z.enum(Object.values(ENROLLMENT_STATUS));

// --- Sessions ---
export const createSessionSchema = {
  body: z
    .object({
      name: z.string().trim().min(4).max(50),
      startDate: dateOnlySchema,
      endDate: dateOnlySchema,
      isCurrent: z.boolean().optional().default(false),
    })
    .refine((d) => d.endDate > d.startDate, {
      message: 'endDate must be after startDate',
      path: ['endDate'],
    }),
};

export const updateSessionSchema = {
  params: z.object({ id: uuidSchema }),
  body: z
    .object({
      name: z.string().trim().min(4).max(50).optional(),
      startDate: dateOnlySchema.optional(),
      endDate: dateOnlySchema.optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided',
    }),
};

export const listSessionsSchema = {
  query: paginationQuerySchema,
};

// --- Terms ---
export const createTermSchema = {
  body: z
    .object({
      sessionId: uuidSchema,
      name: z.string().trim().min(2).max(50),
      number: z.coerce.number().int().min(1).max(3),
      startDate: dateOnlySchema,
      endDate: dateOnlySchema,
      feeDeadline: dateOnlySchema,
      caMax: z.coerce.number().int().min(1).max(100).default(DEFAULT_CA_MAX),
      examMax: z.coerce.number().int().min(1).max(100).default(DEFAULT_EXAM_MAX),
      minPartPaymentKobo: koboIntSchema.default(0),
      isCurrent: z.boolean().optional().default(false),
    })
    .refine((d) => d.endDate > d.startDate, {
      message: 'endDate must be after startDate',
      path: ['endDate'],
    })
    .refine((d) => d.caMax + d.examMax === 100, {
      message: 'caMax + examMax must equal 100',
      path: ['examMax'],
    }),
};

export const updateTermSchema = {
  params: z.object({ id: uuidSchema }),
  body: z
    .object({
      name: z.string().trim().min(2).max(50).optional(),
      startDate: dateOnlySchema.optional(),
      endDate: dateOnlySchema.optional(),
      feeDeadline: dateOnlySchema.optional(),
      caMax: z.coerce.number().int().min(1).max(100).optional(),
      examMax: z.coerce.number().int().min(1).max(100).optional(),
      minPartPaymentKobo: koboIntSchema.optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided',
    }),
};

export const listTermsSchema = {
  query: paginationQuerySchema.extend({
    sessionId: uuidSchema.optional(),
  }),
};

// --- ClassRooms ---
export const createClassRoomSchema = {
  body: z.object({
    name: z.string().trim().min(2).max(100),
    level: levelEnum,
    stream: streamEnum.default(STREAMS.GENERAL),
    classTeacherId: uuidSchema.nullable().optional(),
  }),
};

export const updateClassRoomSchema = {
  params: z.object({ id: uuidSchema }),
  body: z
    .object({
      name: z.string().trim().min(2).max(100).optional(),
      level: levelEnum.optional(),
      stream: streamEnum.optional(),
      classTeacherId: uuidSchema.nullable().optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided',
    }),
};

export const listClassRoomsSchema = {
  query: paginationQuerySchema.extend({
    level: levelEnum.optional(),
    stream: streamEnum.optional(),
  }),
};

// --- Subjects ---
export const createSubjectSchema = {
  body: z.object({
    name: z.string().trim().min(2).max(120),
    code: z
      .string()
      .trim()
      .min(2)
      .max(32)
      .transform((v) => v.toUpperCase()),
    stream: streamEnum.default(STREAMS.GENERAL),
    levelGroup: levelGroupEnum.default(LEVEL_GROUPS.BOTH),
  }),
};

export const updateSubjectSchema = {
  params: z.object({ id: uuidSchema }),
  body: z
    .object({
      name: z.string().trim().min(2).max(120).optional(),
      code: z
        .string()
        .trim()
        .min(2)
        .max(32)
        .transform((v) => v.toUpperCase())
        .optional(),
      stream: streamEnum.optional(),
      levelGroup: levelGroupEnum.optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided',
    }),
};

export const listSubjectsSchema = {
  query: paginationQuerySchema.extend({
    stream: streamEnum.optional(),
    levelGroup: levelGroupEnum.optional(),
  }),
};

// --- Subject Assignments ---
export const createSubjectAssignmentSchema = {
  body: z.object({
    classRoomId: uuidSchema,
    subjectId: uuidSchema,
    teacherId: uuidSchema,
    termId: uuidSchema,
  }),
};

export const updateSubjectAssignmentSchema = {
  params: z.object({ id: uuidSchema }),
  body: z.object({
    teacherId: uuidSchema,
  }),
};

export const listSubjectAssignmentsSchema = {
  query: paginationQuerySchema.extend({
    classRoomId: uuidSchema.optional(),
    subjectId: uuidSchema.optional(),
    teacherId: uuidSchema.optional(),
    termId: uuidSchema.optional(),
  }),
};

// --- Enrollments ---
export const createEnrollmentSchema = {
  body: z.object({
    studentId: uuidSchema,
    classRoomId: uuidSchema,
    termId: uuidSchema,
  }),
};

export const bulkEnrollSchema = {
  body: z.object({
    studentIds: z.array(uuidSchema).min(1, 'At least one studentId is required').max(200),
    classRoomId: uuidSchema,
    termId: uuidSchema,
  }),
};

export const updateEnrollmentSchema = {
  params: z.object({ id: uuidSchema }),
  body: z
    .object({
      classRoomId: uuidSchema.optional(),
      status: enrollmentStatusEnum.optional(),
    })
    .refine((d) => Object.keys(d).length > 0, {
      message: 'At least one field must be provided',
    }),
};

export const listEnrollmentsSchema = {
  query: paginationQuerySchema.extend({
    studentId: uuidSchema.optional(),
    classRoomId: uuidSchema.optional(),
    termId: uuidSchema.optional(),
    status: enrollmentStatusEnum.optional(),
  }),
};

// --- Grade Scale ---
export const replaceGradeScaleSchema = {
  body: z.object({
    bands: z
      .array(
        z.object({
          minScore: z.coerce.number().int().min(0).max(100),
          maxScore: z.coerce.number().int().min(0).max(100),
          grade: z
            .string()
            .trim()
            .min(1)
            .max(10)
            .transform((v) => v.toUpperCase()),
          remark: z.string().trim().min(1).max(100),
        }),
      )
      .min(1),
  }),
};
