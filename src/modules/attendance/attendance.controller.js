import { sendSuccess } from '../../utils/apiResponse.js';
import { attendanceService as defaultService } from './attendance.service.js';

export function createAttendanceController(service = defaultService) {
  return {
    async bulkMark(req, res) {
      const data = await service.bulkMark({
        ...req.validated.body,
        recordedById: req.user.id,
      });
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Attendance recorded',
        data,
      });
    },

    async getClassAttendance(req, res) {
      const data = await service.getClassAttendance({
        classRoomId: req.validated.params.classRoomId,
        ...req.validated.query,
      });
      return sendSuccess(res, { data });
    },

    async getStudentAttendance(req, res) {
      const data = await service.getStudentAttendance({
        studentId: req.validated.params.studentId,
        ...req.validated.query,
        requester: req.user,
      });
      return sendSuccess(res, { data });
    },
  };
}

export const attendanceController = createAttendanceController();
