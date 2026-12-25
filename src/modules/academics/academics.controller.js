import { sendPaginated, sendSuccess } from '../../utils/apiResponse.js';
import { academicsService as defaultService } from './academics.service.js';

export function createAcademicsController(service = defaultService) {
  return {
    // Sessions
    async createSession(req, res) {
      const data = await service.createSession(req.validated.body);
      return sendSuccess(res, { statusCode: 201, message: 'Session created', data });
    },
    
    async listSessions(req, res) {
      const result = await service.listSessions(req.validated.query);
      return sendPaginated(res, result);
    },
    async getSession(req, res) {
      const data = await service.getSessionById(req.validated.params.id);
      return sendSuccess(res, { data });
    },
    async updateSession(req, res) {
      const data = await service.updateSession(req.validated.params.id, req.validated.body);
      return sendSuccess(res, { message: 'Session updated', data });
    },
    async activateSession(req, res) {
      const data = await service.activateSession(req.validated.params.id);
      return sendSuccess(res, { message: 'Session activated', data });
    },

    // Terms
    async createTerm(req, res) {
      const data = await service.createTerm(req.validated.body);
      return sendSuccess(res, { statusCode: 201, message: 'Term created', data });
    },
    async listTerms(req, res) {
      const result = await service.listTerms(req.validated.query);
      return sendPaginated(res, result);
    },
    async getTerm(req, res) {
      const data = await service.getTermById(req.validated.params.id);
      return sendSuccess(res, { data });
    },
    async updateTerm(req, res) {
      const data = await service.updateTerm(req.validated.params.id, req.validated.body);
      return sendSuccess(res, { message: 'Term updated', data });
    },
    async activateTerm(req, res) {
      const data = await service.activateTerm(req.validated.params.id);
      return sendSuccess(res, { message: 'Term activated', data });
    },

    // ClassRooms
    async createClassRoom(req, res) {
      const data = await service.createClassRoom(req.validated.body);
      return sendSuccess(res, { statusCode: 201, message: 'ClassRoom created', data });
    },
    async listClassRooms(req, res) {
      const result = await service.listClassRooms(req.validated.query);
      return sendPaginated(res, result);
    },
    async getClassRoom(req, res) {
      const data = await service.getClassRoomById(req.validated.params.id);
      return sendSuccess(res, { data });
    },
    async updateClassRoom(req, res) {
      const data = await service.updateClassRoom(req.validated.params.id, req.validated.body);
      return sendSuccess(res, { message: 'ClassRoom updated', data });
    },

    // Subjects
    async createSubject(req, res) {
      const data = await service.createSubject(req.validated.body);
      return sendSuccess(res, { statusCode: 201, message: 'Subject created', data });
    },
    async listSubjects(req, res) {
      const result = await service.listSubjects(req.validated.query);
      return sendPaginated(res, result);
    },
    async getSubject(req, res) {
      const data = await service.getSubjectById(req.validated.params.id);
      return sendSuccess(res, { data });
    },
    async updateSubject(req, res) {
      const data = await service.updateSubject(req.validated.params.id, req.validated.body);
      return sendSuccess(res, { message: 'Subject updated', data });
    },

    // Subject Assignments
    async createSubjectAssignment(req, res) {
      const data = await service.createSubjectAssignment(req.validated.body);
      return sendSuccess(res, { statusCode: 201, message: 'Subject assigned', data });
    },
    async listSubjectAssignments(req, res) {
      const result = await service.listSubjectAssignments(req.validated.query);
      return sendPaginated(res, result);
    },
    async updateSubjectAssignment(req, res) {
      const data = await service.updateSubjectAssignment(
        req.validated.params.id,
        req.validated.body,
      );
      return sendSuccess(res, { message: 'Subject assignment updated', data });
    },

    // Enrollments
    async createEnrollment(req, res) {
      const data = await service.createEnrollment(req.validated.body);
      return sendSuccess(res, { statusCode: 201, message: 'Student enrolled', data });
    },
    async bulkEnroll(req, res) {
      const data = await service.bulkEnroll(req.validated.body);
      return sendSuccess(res, { statusCode: 201, message: 'Bulk enrollment complete', data });
    },
    async listEnrollments(req, res) {
      const result = await service.listEnrollments(req.validated.query);
      return sendPaginated(res, result);
    },
    async updateEnrollment(req, res) {
      const data = await service.updateEnrollment(req.validated.params.id, req.validated.body);
      return sendSuccess(res, { message: 'Enrollment updated', data });
    },

    // Grade Scale
    async getGradeScale(_req, res) {
      const data = await service.getGradeScale();
      return sendSuccess(res, { data });
    },
    async replaceGradeScale(req, res) {
      const data = await service.replaceGradeScale(req.validated.body.bands);
      return sendSuccess(res, { message: 'Grade scale updated', data });
    },
  };
}

export const academicsController = createAcademicsController();
