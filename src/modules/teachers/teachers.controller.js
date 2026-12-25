import { sendPaginated, sendSuccess } from '../../utils/apiResponse.js';
import { teachersService as defaultService } from './teachers.service.js';

export function createTeachersController(service = defaultService) {
  return {
    async create(req, res) {
      const data = await service.create(req.validated.body);
      return sendSuccess(res, { statusCode: 201, message: 'Teacher created', data });
    },
    async list(req, res) {
      const result = await service.list(req.validated.query);
      return sendPaginated(res, result);
    },
    async getById(req, res) {
      const data = await service.getById(req.validated.params.id);
      return sendSuccess(res, { data });
    },
    async update(req, res) {
      const data = await service.update(req.validated.params.id, req.validated.body);
      return sendSuccess(res, { message: 'Teacher updated', data });
    },
    async setStatus(req, res) {
      const data = await service.setActiveStatus(
        req.validated.params.id,
        req.validated.body.isActive,
      );
      return sendSuccess(res, {
        message: req.validated.body.isActive ? 'Teacher activated' : 'Teacher deactivated',
        data,
      });
    },
  };
}

export const teachersController = createTeachersController();
