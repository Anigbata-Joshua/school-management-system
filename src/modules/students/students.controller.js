import { sendPaginated, sendSuccess } from '../../utils/apiResponse.js';
import { studentsService as defaultService } from './students.service.js';

export function createStudentsController(service = defaultService) {
  return {
    async create(req, res) {
      const data = await service.create(req.validated.body);
      return sendSuccess(res, { statusCode: 201, message: 'Student created', data });
    },
    async list(req, res) {
      const result = await service.list(req.validated.query);
      return sendPaginated(res, result);
    },
    async getById(req, res) {
      const data = await service.getById(req.validated.params.id, req.user);
      return sendSuccess(res, { data });
    },
    async update(req, res) {
      const data = await service.update(req.validated.params.id, req.validated.body);
      return sendSuccess(res, { message: 'Student updated', data });
    },
    async setStatus(req, res) {
      const data = await service.setActiveStatus(
        req.validated.params.id,
        req.validated.body.isActive,
      );
      return sendSuccess(res, {
        message: req.validated.body.isActive ? 'Student activated' : 'Student deactivated',
        data,
      });
    },
    async linkParent(req, res) {
      const data = await service.linkParent({
        studentId: req.validated.params.id,
        parentId: req.validated.body.parentId,
        relationship: req.validated.body.relationship,
      });
      return sendSuccess(res, { statusCode: 201, message: 'Parent linked to student', data });
    },
    async unlinkParent(req, res) {
      await service.unlinkParent({
        studentId: req.validated.params.id,
        parentId: req.validated.params.parentId,
      });
      return sendSuccess(res, { message: 'Parent unlinked from student', data: null });
    },
  };
}

export const studentsController = createStudentsController();
