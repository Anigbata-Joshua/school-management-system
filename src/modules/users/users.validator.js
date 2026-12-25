import { z } from 'zod';

export const updateUserStatusSchema = {
  params: z.object({
    id: z.uuid('Invalid user ID'),
  }),
  body: z.object({
    isActive: z.boolean(),
  }),
};
