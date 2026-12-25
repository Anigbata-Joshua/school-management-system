import { Router } from 'express';
import { ROLES } from '../../config/constants.js';
import { authenticate as defaultAuthenticate } from '../../middlewares/authenticate.js';
import { requireRole } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { idParamSchema } from '../../utils/validators.js';
import { academicsController as defaultController } from './academics.controller.js';
import {
  bulkEnrollSchema,
  createClassRoomSchema,
  createEnrollmentSchema,
  createSessionSchema,
  createSubjectAssignmentSchema,
  createSubjectSchema,
  createTermSchema,
  listClassRoomsSchema,
  listEnrollmentsSchema,
  listSessionsSchema,
  listSubjectAssignmentsSchema,
  listSubjectsSchema,
  listTermsSchema,
  replaceGradeScaleSchema,
  updateClassRoomSchema,
  updateEnrollmentSchema,
  updateSessionSchema,
  updateSubjectAssignmentSchema,
  updateSubjectSchema,
  updateTermSchema,
} from './academics.validator.js';

export function createAcademicsRouters({
  controller = defaultController,
  authenticate = defaultAuthenticate,
} = {}) {
  const adminOnly = requireRole(ROLES.ADMIN);
  const staffRead = requireRole(ROLES.ADMIN, ROLES.TEACHER, ROLES.BURSAR);

  const sessions = Router();
  sessions.use(authenticate);
  sessions.get('/', validate(listSessionsSchema), controller.listSessions);
  sessions.get('/:id', validate(idParamSchema), controller.getSession);
  sessions.post('/', adminOnly, validate(createSessionSchema), controller.createSession);
  sessions.patch('/:id', adminOnly, validate(updateSessionSchema), controller.updateSession);
  sessions.patch('/:id/activate', adminOnly, validate(idParamSchema), controller.activateSession);

  const terms = Router();
  terms.use(authenticate);
  terms.get('/', validate(listTermsSchema), controller.listTerms);
  terms.get('/:id', validate(idParamSchema), controller.getTerm);
  terms.post('/', adminOnly, validate(createTermSchema), controller.createTerm);
  terms.patch('/:id', adminOnly, validate(updateTermSchema), controller.updateTerm);
  terms.patch('/:id/activate', adminOnly, validate(idParamSchema), controller.activateTerm);

  const classes = Router();
  classes.use(authenticate);
  classes.get('/', staffRead, validate(listClassRoomsSchema), controller.listClassRooms);
  classes.get('/:id', staffRead, validate(idParamSchema), controller.getClassRoom);
  classes.post('/', adminOnly, validate(createClassRoomSchema), controller.createClassRoom);
  classes.patch('/:id', adminOnly, validate(updateClassRoomSchema), controller.updateClassRoom);

  const subjects = Router();
  subjects.use(authenticate);
  subjects.get('/', staffRead, validate(listSubjectsSchema), controller.listSubjects);
  subjects.get('/:id', staffRead, validate(idParamSchema), controller.getSubject);
  subjects.post('/', adminOnly, validate(createSubjectSchema), controller.createSubject);
  subjects.patch('/:id', adminOnly, validate(updateSubjectSchema), controller.updateSubject);

  const subjectAssignments = Router();
  subjectAssignments.use(authenticate);
  subjectAssignments.get(
    '/',
    staffRead,
    validate(listSubjectAssignmentsSchema),
    controller.listSubjectAssignments,
  );
  subjectAssignments.post(
    '/',
    adminOnly,
    validate(createSubjectAssignmentSchema),
    controller.createSubjectAssignment,
  );
  subjectAssignments.patch(
    '/:id',
    adminOnly,
    validate(updateSubjectAssignmentSchema),
    controller.updateSubjectAssignment,
  );

  const enrollments = Router();
  enrollments.use(authenticate);
  enrollments.get('/', staffRead, validate(listEnrollmentsSchema), controller.listEnrollments);
  enrollments.post('/bulk', adminOnly, validate(bulkEnrollSchema), controller.bulkEnroll);
  enrollments.post('/', adminOnly, validate(createEnrollmentSchema), controller.createEnrollment);
  enrollments.patch(
    '/:id',
    adminOnly,
    validate(updateEnrollmentSchema),
    controller.updateEnrollment,
  );

  const gradeScale = Router();
  gradeScale.use(authenticate);
  gradeScale.get('/', controller.getGradeScale);
  gradeScale.put('/', adminOnly, validate(replaceGradeScaleSchema), controller.replaceGradeScale);

  return {
    sessions,
    terms,
    classes,
    subjects,
    subjectAssignments,
    enrollments,
    gradeScale,
  };
}

export const academicsRouters = createAcademicsRouters();
