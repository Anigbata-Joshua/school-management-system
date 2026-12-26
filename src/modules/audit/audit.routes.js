import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { authenticate as defaultAuthenticate } from '../../middlewares/authenticate.js';
import { requireRole } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { auditController as defaultController } from './audit.controller.js';
import { listAuditLogsSchema } from './audit.validator.js';

export function createAuditRouter({
  controller = defaultController,
  authenticate = defaultAuthenticate,
} = {}) {
  const router = Router();
  router.use(authenticate, requireRole(ROLES.ADMIN));
  router.get('/', validate(listAuditLogsSchema), controller.list);
  return router;
}

export default createAuditRouter();
