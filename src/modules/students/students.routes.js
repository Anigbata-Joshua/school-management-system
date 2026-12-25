import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { authenticate as defaultAuthenticate } from '../../middlewares/authenticate.js';
import { requireRole } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { idParamSchema } from '../../utils/validators.js';
import { studentsController as defaultController } from './students.controller.js';
import {
  createStudentSchema,
  linkParentSchema,
  listStudentsSchema,
  unlinkParentSchema,
  updateStudentSchema,
  updateStudentStatusSchema,
} from './students.validator.js';

export function createStudentsRouter({
  controller = defaultController,
  authenticate = defaultAuthenticate,
} = {}) {
  const router = Router();
  const adminOnly = requireRole(ROLES.ADMIN);
  const staffRead = requireRole(ROLES.ADMIN, ROLES.TEACHER, ROLES.BURSAR);

  router.use(authenticate);
  router.get('/', staffRead, validate(listStudentsSchema), controller.list);
  router.get('/:id', validate(idParamSchema), controller.getById);
  router.post('/', adminOnly, validate(createStudentSchema), controller.create);
  router.patch('/:id', adminOnly, validate(updateStudentSchema), controller.update);
  router.patch(
    '/:id/status',
    adminOnly,
    validate(updateStudentStatusSchema),
    controller.setStatus,
  );
  router.post('/:id/parents', adminOnly, validate(linkParentSchema), controller.linkParent);
  router.delete(
    '/:id/parents/:parentId',
    adminOnly,
    validate(unlinkParentSchema),
    controller.unlinkParent,
  );

  return router;
}

export default createStudentsRouter();
