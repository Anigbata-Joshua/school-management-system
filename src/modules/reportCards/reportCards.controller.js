import { sendSuccess } from '../../utils/apiResponse.js';
import { reportCardsService as defaultService } from './reportCards.service.js';

export function createReportCardsController(service = defaultService) {
  return {
    async publishTerm(req, res) {
      const data = await service.publishTerm({
        termId: req.validated.params.termId,
        publishedById: req.user.id,
      });
      return sendSuccess(res, {
        statusCode: 200,
        message: 'Term results published and report cards frozen',
        data,
      });
    },

    async getReportCard(req, res) {
      const data = await service.getReportCard({
        studentId: req.validated.params.studentId,
        termId: req.validated.params.termId,
        requester: req.user,
      });
      return sendSuccess(res, { data });
    },

    async amendReportCard(req, res) {
      const data = await service.amendReportCard({
        id: req.validated.params.id,
        ...req.validated.body,
        actorId: req.user.id,
      });
      return sendSuccess(res, {
        message: 'Report card amended and audit log recorded',
        data,
      });
    },

    async promoteEnrollment(req, res) {
      const data = await service.promoteEnrollment({
        id: req.validated.params.id,
        ...req.validated.body,
        actorId: req.user.id,
      });
      return sendSuccess(res, {
        message: 'Promotion status updated',
        data,
      });
    },
  };
}

export const reportCardsController = createReportCardsController();
