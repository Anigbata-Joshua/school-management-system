import { sendSuccess } from '../../utils/apiResponse.js';
import { scoresService as defaultService } from './scores.service.js';

export function createScoresController(service = defaultService) {
  return {
    async bulkUpsert(req, res) {
      const data = await service.bulkUpsert({
        ...req.validated.body,
        updatedById: req.user.id,
      });
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Scores saved',
        data,
      });
    },

    async getByAssignment(req, res) {
      const data = await service.getByAssignment(req.validated.params.assignmentId);
      return sendSuccess(res, { data });
    },
  };
}

export const scoresController = createScoresController();
