import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { authenticate as defaultAuthenticate } from '../../middlewares/authenticate.js';
import { requireRole } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { reportCardsController as defaultController } from './reportCards.controller.js';
import {
  amendReportCardSchema,
  getReportCardSchema,
  promoteEnrollmentSchema,
  publishTermSchema,
} from './reportCards.validator.js';

export function createReportCardsRouters({
  controller = defaultController,
  authenticate = defaultAuthenticate,
} = {}) {
  const adminOnly = requireRole(ROLES.ADMIN);

  const termsPublish = Router();
  termsPublish.post(
    '/:termId/publish',
    authenticate,
    adminOnly,
    validate(publishTermSchema),
    controller.publishTerm,
  );

  const reportCards = Router();
  reportCards.use(authenticate);
  reportCards.get('/:studentId/:termId', validate(getReportCardSchema), controller.getReportCard);
  reportCards.patch(
    '/:id/amend',
    adminOnly,
    validate(amendReportCardSchema),
    controller.amendReportCard,
  );

  const enrollmentsPromote = Router();
  enrollmentsPromote.patch(
    '/:id/promote',
    authenticate,
    adminOnly,
    validate(promoteEnrollmentSchema),
    controller.promoteEnrollment,
  );

  return { termsPublish, reportCards, enrollmentsPromote };
}

export const reportCardsRouters = createReportCardsRouters();
