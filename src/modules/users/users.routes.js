import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { authenticate as defaultAuthenticate } from '../../middlewares/authenticate.js';
import { requireRole } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { usersController as defaultUsersController } from './users.controller.js';
import { updateUserStatusSchema } from './users.validator.js';

export function createUsersRouter({
  controller = defaultUsersController,
  authenticate = defaultAuthenticate,
} = {}) {
  const router = Router();

  router.patch(
    '/:id/status',
    authenticate,
    requireRole(ROLES.ADMIN),
    validate(updateUserStatusSchema),
    controller.updateStatus,
  );

  return router;
}

export default createUsersRouter();
