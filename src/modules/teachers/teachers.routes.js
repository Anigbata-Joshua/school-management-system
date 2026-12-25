import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { authenticate as defaultAuthenticate } from '../../middlewares/authenticate.js';
import { requireRole } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { idParamSchema } from '../../utils/validators.js';
import { teachersController as defaultController } from './teachers.controller.js';
import {
  createTeacherSchema,
  listTeachersSchema,
  updatePersonStatusSchema,
  updateTeacherSchema,
} from './teachers.validator.js';

export function createTeachersRouter({
  controller = defaultController,
  authenticate = defaultAuthenticate,
} = {}) {
  const router = Router();
  const adminOnly = requireRole(ROLES.ADMIN);

  router.use(authenticate);
  router.get('/', adminOnly, validate(listTeachersSchema), controller.list);
  router.get('/:id', adminOnly, validate(idParamSchema), controller.getById);
  router.post('/', adminOnly, validate(createTeacherSchema), controller.create);
  router.patch('/:id', adminOnly, validate(updateTeacherSchema), controller.update);
  router.patch(
    '/:id/status',
    adminOnly,
    validate(updatePersonStatusSchema),
    controller.setStatus,
  );

  return router;
}

export default createTeachersRouter();
