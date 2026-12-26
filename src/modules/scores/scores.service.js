import { ENROLLMENT_STATUS } from '../../config/constants.js';
import { prisma } from '../../config/db.js';
import { BadRequestError, ConflictError, NotFoundError } from '../../errors/httpErrors.js';
import { lookupGrade } from '../academics/academics.rules.js';

export function createScoresService(db = prisma) {
  async function bulkUpsert({ assignmentId, records, updatedById }) {
    const assignment = await db.subjectAssignment.findUnique({
      where: { id: assignmentId },
      select: { id: true, classRoomId: true, termId: true, subjectId: true },
    });

    if (!assignment) {
      throw new NotFoundError('Subject assignment not found', {
        code: 'SUBJECT_ASSIGNMENT_NOT_FOUND',
      });
    }

    const term = await db.term.findUnique({
      where: { id: assignment.termId },
      select: { id: true, caMax: true, examMax: true, resultsPublished: true },
    });
    if (!term) throw new NotFoundError('Term not found', { code: 'TERM_NOT_FOUND' });

    if (term.resultsPublished) {
      throw new ConflictError(
        'Term results have already been published and scores are locked',
        { code: 'TERM_RESULTS_PUBLISHED' },
      );
    }

    const rangeErrors = [];
    for (const record of records) {
      if (record.ca < 0 || record.ca > term.caMax) {
        rangeErrors.push({
          studentId: record.studentId,
          field: 'ca',
          message: `CA score must be between 0 and ${term.caMax}`,
        });
      }
      if (record.exam < 0 || record.exam > term.examMax) {
        rangeErrors.push({
          studentId: record.studentId,
          field: 'exam',
          message: `Exam score must be between 0 and ${term.examMax}`,
        });
      }
    }

    if (rangeErrors.length > 0) {
      throw new BadRequestError('One or more scores are outside the allowed term limits', {
        code: 'SCORE_OUT_OF_RANGE',
        details: rangeErrors,
      });
    }

    const studentIds = records.map((r) => r.studentId);
    const [enrollments, gradeScale] = await Promise.all([
      db.enrollment.findMany({
        where: {
          classRoomId: assignment.classRoomId,
          termId: assignment.termId,
          status: ENROLLMENT_STATUS.ACTIVE,
          studentId: { in: studentIds },
        },
        select: { studentId: true },
      }),
      db.gradeScale.findMany({ orderBy: { minScore: 'asc' } }),
    ]);

    const enrolledSet = new Set(enrollments.map((e) => e.studentId));
    const notEnrolled = studentIds.filter((id) => !enrolledSet.has(id));
    if (notEnrolled.length > 0) {
      throw new BadRequestError(
        'One or more students are not actively enrolled in this class for the specified term',
        {
          code: 'STUDENT_NOT_ENROLLED',
          details: { studentIds: notEnrolled },
        },
      );
    }

    if (gradeScale.length === 0) {
      throw new BadRequestError('Grade scale must be configured before entering scores', {
        code: 'GRADE_SCALE_NOT_CONFIGURED',
      });
    }

    return db.$transaction(async (tx) => {
      const saved = [];
      for (const record of records) {
        const total = record.ca + record.exam;
        const band = lookupGrade(total, gradeScale);
        if (!band) {
          throw new BadRequestError(`No grade scale band matches total score ${total}`, {
            code: 'GRADE_SCALE_INCOMPLETE',
          });
        }

        const row = await tx.score.upsert({
          where: {
            studentId_assignmentId: {
              studentId: record.studentId,
              assignmentId,
            },
          },
          create: {
            studentId: record.studentId,
            assignmentId,
            ca: record.ca,
            exam: record.exam,
            total,
            grade: band.grade,
            updatedById,
          },
          update: {
            ca: record.ca,
            exam: record.exam,
            total,
            grade: band.grade,
            updatedById,
          },
        });
        saved.push(row);
      }

      return {
        assignmentId,
        count: saved.length,
        records: saved,
      };
    });
  }

  async function getByAssignment(assignmentId) {
    const assignment = await db.subjectAssignment.findUnique({
      where: { id: assignmentId },
      select: { id: true, classRoomId: true, subjectId: true, termId: true },
    });
    if (!assignment) {
      throw new NotFoundError('Subject assignment not found', {
        code: 'SUBJECT_ASSIGNMENT_NOT_FOUND',
      });
    }

    const term = await db.term.findUnique({
      where: { id: assignment.termId },
      select: { id: true, caMax: true, examMax: true, resultsPublished: true },
    });

    const scores = await db.score.findMany({
      where: { assignmentId },
      orderBy: { studentId: 'asc' },
    });

    return {
      assignment,
      term,
      scores,
    };
  }

  return { bulkUpsert, getByAssignment };
}

export const scoresService = createScoresService();
