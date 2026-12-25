import { z } from 'zod';

export const loginSchema = {
  body: z.object({
    loginId: z.string().trim().min(1, 'loginId is required').max(191),
    password: z.string().min(1, 'password is required').max(128),
  }),
};

export const refreshSchema = {
  body: z
    .object({
      refreshToken: z.string().trim().min(1, 'refreshToken is required').optional(),
    })
    .default({}),
};

export const logoutSchema = {
  body: z
    .object({
      refreshToken: z.string().trim().min(1).optional(),
    })
    .default({}),
};

export const changePasswordSchema = {
  body: z
    .object({
      currentPassword: z.string().min(1, 'currentPassword is required').max(128),
      newPassword: z
        .string()
        .min(8, 'newPassword must be at least 8 characters')
        .max(128, 'newPassword must be at most 128 characters'),
    })
    .refine((data) => data.newPassword !== data.currentPassword, {
      message: 'newPassword must be different from currentPassword',
      path: ['newPassword'],
    }),
};
