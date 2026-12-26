import crypto from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { UnauthorizedError } from '../../src/errors/httpErrors.js';
import { createAcademicsController } from '../../src/modules/academics/academics.controller.js';
import { createAcademicsRouters } from '../../src/modules/academics/academics.routes.js';
import { createAuditController } from '../../src/modules/audit/audit.controller.js';
import { createAuditRouter } from '../../src/modules/audit/audit.routes.js';
import { createFeesController } from '../../src/modules/fees/fees.controller.js';
import { createFeesRouters } from '../../src/modules/fees/fees.routes.js';
import { createParentsController } from '../../src/modules/parents/parents.controller.js';
import { createParentsRouter } from '../../src/modules/parents/parents.routes.js';
import { createReportCardsController } from '../../src/modules/reportCards/reportCards.controller.js';
import { createReportCardsRouters } from '../../src/modules/reportCards/reportCards.routes.js';
import { createStudentsController } from '../../src/modules/students/students.controller.js';
import { createStudentsRouter } from '../../src/modules/students/students.routes.js';
import { createTeachersController } from '../../src/modules/teachers/teachers.controller.js';
import { createTeachersRouter } from '../../src/modules/teachers/teachers.routes.js';
import { createUsersController } from '../../src/modules/users/users.controller.js';
import { createUsersRouter } from '../../src/modules/users/users.routes.js';

const sampleId = crypto.randomUUID();
const emptyPaginated = async () => ({
  data: [],
  meta: { page: 1, limit: 20, total: 0, totalPages: 0, hasNextPage: false, hasPrevPage: false },
});

function buildMatrixApp(roleRef) {
  const auth = (req, _res, next) => {
    if (!roleRef.current) {
      return next(new UnauthorizedError('Access token is required', { code: 'TOKEN_MISSING' }));
    }
    req.user = { id: sampleId, role: roleRef.current, isActive: true };
    return next();
  };

  const academics = createAcademicsRouters({
    authenticate: auth,
    controller: createAcademicsController({
      createSession: async () => ({ id: sampleId }),
      listSessions: emptyPaginated,
      getSessionById: async () => ({ id: sampleId }),
      updateSession: async () => ({ id: sampleId }),
      activateSession: async () => ({ id: sampleId }),
      createTerm: async () => ({ id: sampleId }),
      listTerms: emptyPaginated,
      getTermById: async () => ({ id: sampleId }),
      updateTerm: async () => ({ id: sampleId }),
      activateTerm: async () => ({ id: sampleId }),
      createClassRoom: async () => ({ id: sampleId }),
      listClassRooms: emptyPaginated,
      getClassRoomById: async () => ({ id: sampleId }),
      updateClassRoom: async () => ({ id: sampleId }),
      createSubject: async () => ({ id: sampleId }),
      listSubjects: emptyPaginated,
      getSubjectById: async () => ({ id: sampleId }),
      updateSubject: async () => ({ id: sampleId }),
      createSubjectAssignment: async () => ({ id: sampleId }),
      listSubjectAssignments: emptyPaginated,
      updateSubjectAssignment: async () => ({ id: sampleId }),
      createEnrollment: async () => ({ id: sampleId }),
      bulkEnroll: async () => ({ createdCount: 0, skippedStudentIds: [], created: [] }),
      listEnrollments: emptyPaginated,
      updateEnrollment: async () => ({ id: sampleId }),
      getGradeScale: async () => [],
      replaceGradeScale: async () => [],
    }),
  });

  const users = createUsersRouter({
    authenticate: auth,
    controller: createUsersController({ updateStatus: async () => ({ id: sampleId, isActive: false }) }),
  });
  const teachers = createTeachersRouter({
    authenticate: auth,
    controller: createTeachersController({
      create: async () => ({ id: sampleId }),
      list: emptyPaginated,
      getById: async () => ({ id: sampleId }),
      update: async () => ({ id: sampleId }),
      setActiveStatus: async () => ({ id: sampleId }),
    }),
  });
  const parents = createParentsRouter({
    authenticate: auth,
    controller: createParentsController({
      create: async () => ({ id: sampleId }),
      list: emptyPaginated,
      getById: async () => ({ id: sampleId }),
      update: async () => ({ id: sampleId }),
      setActiveStatus: async () => ({ id: sampleId }),
    }),
  });
  const students = createStudentsRouter({
    authenticate: auth,
    controller: createStudentsController({
      create: async () => ({ id: sampleId }),
      list: emptyPaginated,
      getById: async () => ({ id: sampleId }),
      update: async () => ({ id: sampleId }),
      setActiveStatus: async () => ({ id: sampleId }),
      linkParent: async () => ({ id: sampleId }),
      unlinkParent: async () => undefined,
    }),
  });
  const audit = createAuditRouter({
    authenticate: auth,
    controller: createAuditController({ list: emptyPaginated }),
  });
  const rc = createReportCardsRouters({
    authenticate: auth,
    controller: createReportCardsController({
      publishTerm: async () => ({ publishedCount: 0 }),
      getReportCard: async () => ({ id: sampleId }),
      amendReportCard: async () => ({ id: sampleId }),
      promoteEnrollment: async () => ({ id: sampleId }),
    }),
  });
  const fees = createFeesRouters({
    authenticate: auth,
    controller: createFeesController({
      createFeeItem: async () => ({ id: sampleId }),
      listFeeItems: emptyPaginated,
      updateFeeItem: async () => ({ id: sampleId }),
      deleteFeeItem: async () => undefined,
      issueBulkInvoices: async () => ({ issuedCount: 0 }),
      listInvoices: emptyPaginated,
      getInvoiceById: async () => ({ id: sampleId }),
      initializePaystackPayment: async () => ({ payment: { id: sampleId } }),
      verifyPaystackPayment: async () => ({ payment: { id: sampleId } }),
      recordManualPayment: async () => ({ payment: { id: sampleId } }),
      refundPayment: async () => ({ adjustment: { id: sampleId } }),
      getReceipt: async () => ({ receiptNumber: 'RCP-2026-000001' }),
      debtorsReport: async () => ({ count: 0 }),
      getDebtorsReport: async () => ({ count: 0 }),
      getCollectionsReport: async () => ({ totalCollectedKobo: 0 }),
      getPaymentForStream: async () => ({
        payment: { reference: 'PAY-1', status: 'SUCCEEDED', invoiceId: sampleId },
        invoice: { status: 'PAID', paidKobo: 100n, overpaidKobo: 0n, flaggedForBursar: false },
      }),
    }),
  });

  return createApp({
    pingDb: async () => true,
    webhookRouter: null,
    extraRoutes: (app) => {
      const b = '/matrix/v1';
      app.use(`${b}/users`, users);
      app.use(`${b}/teachers`, teachers);
      app.use(`${b}/parents`, parents);
      app.use(`${b}/students`, students);
      app.use(`${b}/classes`, academics.classes);
      app.use(`${b}/terms`, academics.terms);
      app.use(`${b}/terms`, rc.termsPublish);
      app.use(`${b}/enrollments`, academics.enrollments);
      app.use(`${b}/enrollments`, rc.enrollmentsPromote);
      app.use(`${b}/audit-logs`, audit);
      app.use(`${b}/fee-items`, fees.feeItems);
      app.use(`${b}/invoices`, fees.invoices);
      app.use(`${b}/payments`, fees.payments);
      app.use(`${b}/reports`, fees.reports);
    },
  });
}

describe('RBAC Matrix across roles (Phase 7)', () => {
  const roleRef = { current: null };
  const app = buildMatrixApp(roleRef);

  const matrix = [
    {
      label: 'Admin-only: PATCH /users/:id/status',
      method: 'patch',
      path: `/matrix/v1/users/${sampleId}/status`,
      body: { isActive: false },
      allowed: ['ADMIN'],
    },
    {
      label: 'Admin-only: GET /teachers',
      method: 'get',
      path: '/matrix/v1/teachers',
      allowed: ['ADMIN'],
    },
    {
      label: 'Admin-only: GET /parents',
      method: 'get',
      path: '/matrix/v1/parents',
      allowed: ['ADMIN'],
    },
    {
      label: 'Admin-only: POST /terms/:termId/publish',
      method: 'post',
      path: `/matrix/v1/terms/${sampleId}/publish`,
      allowed: ['ADMIN'],
    },
    {
      label: 'Admin-only: PATCH /enrollments/:id/promote',
      method: 'patch',
      path: `/matrix/v1/enrollments/${sampleId}/promote`,
      body: { promotionStatus: 'PROMOTED' },
      allowed: ['ADMIN'],
    },
    {
      label: 'Admin-only: GET /audit-logs',
      method: 'get',
      path: '/matrix/v1/audit-logs',
      allowed: ['ADMIN'],
    },
    {
      label: 'Staff-read: GET /students',
      method: 'get',
      path: '/matrix/v1/students',
      allowed: ['ADMIN', 'TEACHER', 'BURSAR'],
    },
    {
      label: 'Staff-read: GET /classes',
      method: 'get',
      path: '/matrix/v1/classes',
      allowed: ['ADMIN', 'TEACHER', 'BURSAR'],
    },
    {
      label: 'Finance-only: GET /fee-items',
      method: 'get',
      path: '/matrix/v1/fee-items',
      allowed: ['ADMIN', 'BURSAR'],
    },
    {
      label: 'Finance-only: GET /reports/debtors',
      method: 'get',
      path: '/matrix/v1/reports/debtors',
      allowed: ['ADMIN', 'BURSAR'],
    },
    {
      label: 'Finance-only: GET /reports/collections',
      method: 'get',
      path: '/matrix/v1/reports/collections',
      allowed: ['ADMIN', 'BURSAR'],
    },
    {
      label: 'Finance-only: POST /invoices/issue-bulk',
      method: 'post',
      path: '/matrix/v1/invoices/issue-bulk',
      body: { termId: sampleId },
      allowed: ['ADMIN', 'BURSAR'],
    },
    {
      label: 'Parent-only: POST /invoices/:id/pay',
      method: 'post',
      path: `/matrix/v1/invoices/${sampleId}/pay`,
      body: { amountKobo: 500_000 },
      allowed: ['PARENT'],
    },
    {
      label: 'Parent/Finance: GET /invoices',
      method: 'get',
      path: '/matrix/v1/invoices',
      allowed: ['ADMIN', 'BURSAR', 'PARENT'],
    },
  ];

  const allRoles = ['ADMIN', 'TEACHER', 'BURSAR', 'PARENT', 'STUDENT'];

  beforeEach(() => {
    roleRef.current = null;
  });

  for (const row of matrix) {
    it(row.label, async () => {
      // Unauthenticated -> 401
      roleRef.current = null;
      const unauthRes = await request(app)[row.method](row.path).send(row.body ?? {});
      expect(unauthRes.status).toBe(401);

      for (const role of allRoles) {
        roleRef.current = role;
        const res = await request(app)[row.method](row.path).send(row.body ?? {});
        if (row.allowed.includes(role)) {
          expect(res.status, `${role} should be allowed on ${row.label}`).toBeLessThan(400);
        } else {
          expect(res.status, `${role} should be denied on ${row.label}`).toBe(403);
        }
      }
    });
  }
});
