import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { authenticate as defaultAuthenticate } from '../../middlewares/authenticate.js';
import { requireRole } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { idParamSchema } from '../../utils/validators.js';
import { parentsController as defaultController } from './parents.controller.js';
import {
  createParentSchema,
  listParentsSchema,
  updateParentSchema,
  updateParentStatusSchema,
} from './parents.validator.js';

export function createParentsRouter({
  controller = defaultController,
  authenticate = defaultAuthenticate,
} = {}) {
  const router = Router();
  const adminOnly = requireRole(ROLES.ADMIN);

  router.use(authenticate);
  router.get('/', adminOnly, validate(listParentsSchema), controller.list);
  router.get('/:id', adminOnly, validate(idParamSchema), controller.getById);
  router.post('/', adminOnly, validate(createParentSchema), controller.create);
  router.patch('/:id', adminOnly, validate(updateParentSchema), controller.update);
  router.patch(
    '/:id/status',
    adminOnly,
    validate(updateParentStatusSchema),
    controller.setStatus,
  );

  return router;
}

export default createParentsRouter();
