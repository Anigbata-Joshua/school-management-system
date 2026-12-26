import { sendPaginated } from '../../utils/apiResponse.js';
import { auditService as defaultService } from './audit.service.js';

export function createAuditController(service = defaultService) {
  return {
    async list(req, res) {
      const result = await service.list(req.validated.query);
      return sendPaginated(res, result);
    },
  };
}

export const auditController = createAuditController();
