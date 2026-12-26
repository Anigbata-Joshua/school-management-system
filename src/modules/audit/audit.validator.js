import { z } from 'zod';
import { paginationQuerySchema, uuidSchema } from '../../utils/validators.js';

export const listAuditLogsSchema = {
  query: paginationQuerySchema.extend({
    actorId: uuidSchema.optional(),
    action: z.string().trim().max(100).optional(),
    entityType: z.string().trim().max(100).optional(),
    entityId: z.string().trim().max(191).optional(),
  }),
};
