import { Router } from 'express';
import { authenticate as defaultAuthenticate } from '../../middlewares/authenticate.js';
import { requireSubjectTeacherOrAdmin as defaultSubjectTeacherGuard } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { scoresController as defaultController } from './scores.controller.js';
import { assignmentScoresSchema, bulkScoresSchema } from './scores.validator.js';

export function createScoresRouter({
  controller = defaultController,
  authenticate = defaultAuthenticate,
  requireSubjectTeacherOrAdmin = defaultSubjectTeacherGuard,
} = {}) {
  const router = Router();

  router.use(authenticate);

  router.post(
    '/bulk',
    validate(bulkScoresSchema),
    requireSubjectTeacherOrAdmin((req) => req.validated.body.assignmentId),
    controller.bulkUpsert,
  );

  router.get(
    '/assignment/:assignmentId',
    validate(assignmentScoresSchema),
    requireSubjectTeacherOrAdmin((req) => req.validated.params.assignmentId),
    controller.getByAssignment,
  );

  return router;
}

export default createScoresRouter();
