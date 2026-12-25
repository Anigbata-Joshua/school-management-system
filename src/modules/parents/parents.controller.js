import { sendPaginated, sendSuccess } from '../../utils/apiResponse.js';
import { parentsService as defaultService } from './parents.service.js';

export function createParentsController(service = defaultService) {
  return {
    async create(req, res) {
      const data = await service.create(req.validated.body);
      return sendSuccess(res, { statusCode: 201, message: 'Parent created', data });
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
      return sendSuccess(res, { message: 'Parent updated', data });
    },
    async setStatus(req, res) {
      const data = await service.setActiveStatus(
        req.validated.params.id,
        req.validated.body.isActive,
      );
      return sendSuccess(res, {
        message: req.validated.body.isActive ? 'Parent activated' : 'Parent deactivated',
        data,
      });
    },
  };
}

export const parentsController = createParentsController();
