import { Router } from 'express';
import { authenticate as defaultAuthenticate } from '../../middlewares/authenticate.js';
import { requireClassTeacherOrAdmin as defaultClassTeacherGuard } from '../../middlewares/authorize.js';
import { validate } from '../../middlewares/validate.js';
import { attendanceController as defaultController } from './attendance.controller.js';
import {
  bulkAttendanceSchema,
  classAttendanceSchema,
  studentAttendanceSchema,
} from './attendance.validator.js';

export function createAttendanceRouter({
  controller = defaultController,
  authenticate = defaultAuthenticate,
  requireClassTeacherOrAdmin = defaultClassTeacherGuard,
} = {}) {
  const router = Router();

  router.use(authenticate);

  router.post(
    '/bulk',
    validate(bulkAttendanceSchema),
    requireClassTeacherOrAdmin((req) => req.validated.body.classRoomId),
    controller.bulkMark,
  );

  router.get(
    '/class/:classRoomId',
    validate(classAttendanceSchema),
    requireClassTeacherOrAdmin((req) => req.validated.params.classRoomId),
    controller.getClassAttendance,
  );

  router.get(
    '/student/:studentId',
    validate(studentAttendanceSchema),
    controller.getStudentAttendance,
  );

  return router;
}

export default createAttendanceRouter();
