import { Router } from 'express';
import { academicsRouters } from '../modules/academics/academics.routes.js';
import attendanceRoutes from '../modules/attendance/attendance.routes.js';
import auditRoutes from '../modules/audit/audit.routes.js';
import authRoutes from '../modules/auth/auth.routes.js';
import { feesRouters } from '../modules/fees/fees.routes.js';
import parentRoutes from '../modules/parents/parents.routes.js';
import { reportCardsRouters } from '../modules/reportCards/reportCards.routes.js';
import scoreRoutes from '../modules/scores/scores.routes.js';
import studentRoutes from '../modules/students/students.routes.js';
import teacherRoutes from '../modules/teachers/teachers.routes.js';
import userRoutes from '../modules/users/users.routes.js';
import { sendSuccess } from '../utils/apiResponse.js';

const router = Router();

router.get('/', (_req, res) => {
  return sendSuccess(res, {
    message: 'School Management System API v1',
    data: { version: '1.0.0' },
  });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/sessions', academicsRouters.sessions);
router.use('/terms', academicsRouters.terms);
router.use('/terms', reportCardsRouters.termsPublish);
router.use('/classes', academicsRouters.classes);
router.use('/subjects', academicsRouters.subjects);
router.use('/subject-assignments', academicsRouters.subjectAssignments);
router.use('/enrollments', academicsRouters.enrollments);
router.use('/enrollments', reportCardsRouters.enrollmentsPromote);
router.use('/grade-scale', academicsRouters.gradeScale);
router.use('/teachers', teacherRoutes);
router.use('/parents', parentRoutes);
router.use('/students', studentRoutes);
router.use('/attendance', attendanceRoutes);
router.use('/scores', scoreRoutes);
router.use('/report-cards', reportCardsRouters.reportCards);
router.use('/audit-logs', auditRoutes);
router.use('/fee-items', feesRouters.feeItems);
router.use('/invoices', feesRouters.invoices);
router.use('/payments', feesRouters.payments);
router.use('/reports', feesRouters.reports);

export default router;
