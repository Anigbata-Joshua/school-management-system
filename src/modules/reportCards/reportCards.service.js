import { ENROLLMENT_STATUS, ROLES } from '../../config/constants.js';
import { prisma } from '../../config/db.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../errors/httpErrors.js';
import { lookupGrade, validateGradeScaleBands } from '../academics/academics.rules.js';
import { createAuditService } from '../audit/audit.service.js';
import {
  buildCumulativeItem,
  computeAverage,
  computeReportCardAverages,
  countAttendanceStatuses,
} from './reportCards.math.js';

function snapshotCard(card, items) {
  return {
    id: card.id,
    studentId: card.studentId,
    termId: card.termId,
    className: card.className,
    term1Average: card.term1Average,
    term2Average: card.term2Average,
    term3Average: card.term3Average,
    sessionAverage: card.sessionAverage,
    daysPresent: card.daysPresent,
    daysAbsent: card.daysAbsent,
    daysLate: card.daysLate,
    daysExcused: card.daysExcused,
    teacherRemark: card.teacherRemark,
    adminRemark: card.adminRemark,
    promotionStatus: card.promotionStatus,
    items: (items ?? card.items ?? []).map((item) => ({
      subjectCode: item.subjectCode,
      subjectName: item.subjectName,
      ca: item.ca,
      exam: item.exam,
      total: item.total,
      grade: item.grade,
      remark: item.remark,
      term1Total: item.term1Total,
      term2Total: item.term2Total,
      term3Total: item.term3Total,
      annualAverage: item.annualAverage,
    })),
  };
}

export function createReportCardsService(db = prisma) {
  const audit = createAuditService(db);

  async function publishTerm({ termId, publishedById }) {
    const term = await db.term.findUnique({ where: { id: termId } });
    if (!term) throw new NotFoundError('Term not found', { code: 'TERM_NOT_FOUND' });

    if (term.resultsPublished) {
      throw new ConflictError('Results for this term have already been published', {
        code: 'TERM_ALREADY_PUBLISHED',
      });
    }

    const gradeScaleRows = await db.gradeScale.findMany({ orderBy: { minScore: 'asc' } });
    const scaleCheck = validateGradeScaleBands(gradeScaleRows);
    if (!scaleCheck.valid) {
      throw new BadRequestError(
        `Cannot publish term with invalid grade scale: ${scaleCheck.reason}`,
        { code: 'INVALID_GRADE_SCALE' },
      );
    }
    const gradeScale = scaleCheck.sorted;

    const now = new Date();

    return db.$transaction(async (tx) => {
      const enrollments = await tx.enrollment.findMany({
        where: { termId, status: ENROLLMENT_STATUS.ACTIVE },
      });

      const sessionTerms = await tx.term.findMany({
        where: { sessionId: term.sessionId },
      });
      const prevTerm1 = sessionTerms.find((t) => t.number === 1 && t.id !== term.id) ?? null;
      const prevTerm2 = sessionTerms.find((t) => t.number === 2 && t.id !== term.id) ?? null;

      const assignments = await tx.subjectAssignment.findMany({ where: { termId } });
      const assignmentMap = new Map(assignments.map((a) => [a.id, a]));
      const assignmentIds = assignments.map((a) => a.id);

      const subjectIds = [...new Set(assignments.map((a) => a.subjectId))];
      const subjects =
        subjectIds.length > 0
          ? await tx.subject.findMany({ where: { id: { in: subjectIds } } })
          : [];
      const subjectMap = new Map(subjects.map((s) => [s.id, s]));

      const classRoomIds = [...new Set(enrollments.map((e) => e.classRoomId))];
      const classRooms =
        classRoomIds.length > 0
          ? await tx.classRoom.findMany({ where: { id: { in: classRoomIds } } })
          : [];
      const classRoomMap = new Map(classRooms.map((c) => [c.id, c]));

      const allScores =
        assignmentIds.length > 0
          ? await tx.score.findMany({ where: { assignmentId: { in: assignmentIds } } })
          : [];

      const allAttendance = await tx.attendance.findMany({
        where: {
          date: {
            gte: term.startDate,
            lte: term.endDate,
          },
        },
      });

      // Load frozen prior term report cards for cumulative Term 2 / Term 3 math
      const prevTermIds = [prevTerm1?.id, prevTerm2?.id].filter(Boolean);
      const prevCards =
        term.number > 1 && prevTermIds.length > 0
          ? await tx.reportCard.findMany({
              where: { termId: { in: prevTermIds } },
            })
          : [];
      const prevCardIds = prevCards.map((c) => c.id);
      const prevItems =
        prevCardIds.length > 0
          ? await tx.reportCardItem.findMany({ where: { reportCardId: { in: prevCardIds } } })
          : [];

      const prevItemsByCard = new Map();
      for (const item of prevItems) {
        if (!prevItemsByCard.has(item.reportCardId)) {
          prevItemsByCard.set(item.reportCardId, new Map());
        }
        prevItemsByCard.get(item.reportCardId).set(item.subjectCode, item);
      }

      const publishedCards = [];

      for (const enrollment of enrollments) {
        const studentId = enrollment.studentId;
        const classRoom = classRoomMap.get(enrollment.classRoomId);
        const className = classRoom?.name ?? 'Unknown';

        const studentScores = allScores.filter((s) => {
          if (s.studentId !== studentId) return false;
          const assignment = assignmentMap.get(s.assignmentId);
          return assignment && assignment.classRoomId === enrollment.classRoomId;
        });

        const studentAttendance = allAttendance.filter((a) => a.studentId === studentId);
        let attendanceCounts = countAttendanceStatuses(studentAttendance);

        const t1Card = prevTerm1
          ? prevCards.find((c) => c.studentId === studentId && c.termId === prevTerm1.id) ?? null
          : null;
        const t2Card = prevTerm2
          ? prevCards.find((c) => c.studentId === studentId && c.termId === prevTerm2.id) ?? null
          : null;

        const t1ItemMap = t1Card ? prevItemsByCard.get(t1Card.id) ?? new Map() : new Map();
        const t2ItemMap = t2Card ? prevItemsByCard.get(t2Card.id) ?? new Map() : new Map();

        // Term 3 combines annual attendance counts across available terms
        if (term.number === 3) {
          attendanceCounts = {
            daysPresent:
              (t1Card?.daysPresent ?? 0) +
              (t2Card?.daysPresent ?? 0) +
              attendanceCounts.daysPresent,
            daysAbsent:
              (t1Card?.daysAbsent ?? 0) +
              (t2Card?.daysAbsent ?? 0) +
              attendanceCounts.daysAbsent,
            daysLate:
              (t1Card?.daysLate ?? 0) + (t2Card?.daysLate ?? 0) + attendanceCounts.daysLate,
            daysExcused:
              (t1Card?.daysExcused ?? 0) +
              (t2Card?.daysExcused ?? 0) +
              attendanceCounts.daysExcused,
          };
        }

        const currentTotals = studentScores.map((s) => s.total);
        const currentTermAverage = computeAverage(currentTotals);

        const averages = computeReportCardAverages({
          termNumber: term.number,
          currentTermAverage,
          prevTerm1Average: t1Card?.term1Average ?? null,
          prevTerm2Average: t2Card?.term2Average ?? null,
        });

        const card = await tx.reportCard.create({
          data: {
            studentId,
            termId,
            className,
            ...averages,
            ...attendanceCounts,
            promotionStatus: enrollment.promotionStatus,
            publishedAt: now,
            publishedById,
          },
        });

        const createdItems = [];
        for (const score of studentScores) {
          const assignment = assignmentMap.get(score.assignmentId);
          const subject = subjectMap.get(assignment.subjectId);
          const subjectCode = subject.code;
          const subjectName = subject.name;
          const band = lookupGrade(score.total, gradeScale);

          const cumulative = buildCumulativeItem({
            termNumber: term.number,
            currentTotal: score.total,
            prevTerm1Total: t1ItemMap.get(subjectCode)?.total ?? null,
            prevTerm2Total: t2ItemMap.get(subjectCode)?.total ?? null,
          });

          const item = await tx.reportCardItem.create({
            data: {
              reportCardId: card.id,
              subjectCode,
              subjectName,
              ca: score.ca,
              exam: score.exam,
              total: score.total,
              grade: band ? band.grade : score.grade,
              remark: band ? band.remark : '',
              ...cumulative,
            },
          });
          createdItems.push(item);
        }

        publishedCards.push({ ...card, items: createdItems });
      }

      const updatedTerm = await tx.term.update({
        where: { id: termId },
        data: { resultsPublished: true, publishedAt: now },
      });

      await audit.writeLog(
        {
          actorId: publishedById,
          action: 'TERM_RESULTS_PUBLISHED',
          entityType: 'Term',
          entityId: termId,
          beforeJson: { resultsPublished: false },
          afterJson: {
            resultsPublished: true,
            publishedAt: now.toISOString(),
            reportCardCount: publishedCards.length,
          },
          approvedById: publishedById,
        },
        tx,
      );

      return {
        term: updatedTerm,
        publishedCount: publishedCards.length,
        reportCards: publishedCards,
      };
    });
  }

  async function getReportCard({ studentId, termId, requester }) {
    const [student, term] = await Promise.all([
      db.student.findUnique({ where: { id: studentId }, select: { id: true, userId: true } }),
      db.term.findUnique({ where: { id: termId }, select: { id: true, resultsPublished: true } }),
    ]);

    if (!student) throw new NotFoundError('Student not found', { code: 'STUDENT_NOT_FOUND' });
    if (!term) throw new NotFoundError('Term not found', { code: 'TERM_NOT_FOUND' });

    // Authorization check
    if (requester.role === ROLES.STUDENT) {
      if (student.userId !== requester.id) {
        throw new ForbiddenError('You can only view your own report card', { code: 'FORBIDDEN' });
      }
      if (!term.resultsPublished) {
        throw new ForbiddenError('Results for this term have not been published yet', {
          code: 'RESULTS_NOT_PUBLISHED',
        });
      }
    } else if (requester.role === ROLES.PARENT) {
      const parent = await db.parent.findUnique({
        where: { userId: requester.id },
        select: { id: true },
      });
      if (!parent) throw new ForbiddenError('Parent profile not found', { code: 'FORBIDDEN' });
      const link = await db.studentParent.findUnique({
        where: { studentId_parentId: { studentId, parentId: parent.id } },
        select: { id: true },
      });
      if (!link) {
        throw new ForbiddenError('You can only view report cards for linked children', {
          code: 'FORBIDDEN',
        });
      }
      if (!term.resultsPublished) {
        throw new ForbiddenError('Results for this term have not been published yet', {
          code: 'RESULTS_NOT_PUBLISHED',
        });
      }
    } else if (requester.role === ROLES.TEACHER) {
      const teacher = await db.teacher.findUnique({
        where: { userId: requester.id },
        select: { id: true },
      });
      const enrollment = await db.enrollment.findUnique({
        where: { studentId_termId: { studentId, termId } },
        select: { classRoomId: true },
      });
      const classRoom = enrollment
        ? await db.classRoom.findUnique({
            where: { id: enrollment.classRoomId },
            select: { classTeacherId: true },
          })
        : null;
      if (!teacher || !classRoom || classRoom.classTeacherId !== teacher.id) {
        throw new ForbiddenError(
          'Only the student class teacher, parent, student, or admin can view this report card',
          { code: 'NOT_CLASS_TEACHER' },
        );
      }
    } else if (requester.role !== ROLES.ADMIN) {
      throw new ForbiddenError('You do not have permission to view this report card', {
        code: 'FORBIDDEN',
      });
    }

    const card = await db.reportCard.findUnique({
      where: { studentId_termId: { studentId, termId } },
    });
    if (!card) {
      throw new NotFoundError('Report card not found', { code: 'REPORT_CARD_NOT_FOUND' });
    }

    const items = await db.reportCardItem.findMany({
      where: { reportCardId: card.id },
      orderBy: { subjectCode: 'asc' },
    });

    return { ...card, items };
  }

  async function amendReportCard({ id, reason, teacherRemark, adminRemark, promotionStatus, items, actorId }) {
    const card = await db.reportCard.findUnique({ where: { id } });
    if (!card) throw new NotFoundError('Report card not found', { code: 'REPORT_CARD_NOT_FOUND' });

    const term = await db.term.findUnique({ where: { id: card.termId } });
    if (!term) throw new NotFoundError('Term not found', { code: 'TERM_NOT_FOUND' });

    const existingItems = await db.reportCardItem.findMany({ where: { reportCardId: id } });
    const beforeSnapshot = snapshotCard(card, existingItems);

    let gradeScale = null;
    if (items && items.length > 0) {
      gradeScale = await db.gradeScale.findMany({ orderBy: { minScore: 'asc' } });
      const check = validateGradeScaleBands(gradeScale);
      if (!check.valid) {
        throw new BadRequestError(`Invalid grade scale: ${check.reason}`, {
          code: 'INVALID_GRADE_SCALE',
        });
      }
      gradeScale = check.sorted;

      for (const patch of items) {
        const existingItem = existingItems.find((i) => i.subjectCode === patch.subjectCode);
        if (!existingItem) {
          throw new NotFoundError(`Subject ${patch.subjectCode} not found on report card`, {
            code: 'REPORT_CARD_ITEM_NOT_FOUND',
          });
        }
        if (patch.ca > term.caMax || patch.exam > term.examMax) {
          throw new BadRequestError(
            `Scores for ${patch.subjectCode} must satisfy 0 <= ca <= ${term.caMax} and 0 <= exam <= ${term.examMax}`,
            { code: 'SCORE_OUT_OF_RANGE' },
          );
        }
      }
    }

    return db.$transaction(async (tx) => {
      const updatedItemsMap = new Map(existingItems.map((i) => [i.subjectCode, i]));

      if (items && items.length > 0) {
        for (const patch of items) {
          const current = updatedItemsMap.get(patch.subjectCode);
          const total = patch.ca + patch.exam;
          const band = lookupGrade(total, gradeScale);

          const cumulative = buildCumulativeItem({
            termNumber: term.number,
            currentTotal: total,
            prevTerm1Total: term.number === 1 ? total : current.term1Total,
            prevTerm2Total: term.number === 2 ? total : current.term2Total,
          });

          const saved = await tx.reportCardItem.update({
            where: { id: current.id },
            data: {
              ca: patch.ca,
              exam: patch.exam,
              total,
              grade: band.grade,
              remark: band.remark,
              ...cumulative,
            },
          });
          updatedItemsMap.set(patch.subjectCode, saved);
        }
      }

      const finalItems = [...updatedItemsMap.values()];
      const currentTermAverage = computeAverage(finalItems.map((i) => i.total));
      const averages = computeReportCardAverages({
        termNumber: term.number,
        currentTermAverage,
        prevTerm1Average: term.number === 1 ? currentTermAverage : card.term1Average,
        prevTerm2Average: term.number === 2 ? currentTermAverage : card.term2Average,
      });

      const updatedCard = await tx.reportCard.update({
        where: { id },
        data: {
          ...averages,
          ...(teacherRemark !== undefined ? { teacherRemark } : {}),
          ...(adminRemark !== undefined ? { adminRemark } : {}),
          ...(promotionStatus !== undefined ? { promotionStatus } : {}),
        },
      });

      const afterSnapshot = snapshotCard(updatedCard, finalItems);

      await audit.writeLog(
        {
          actorId,
          action: 'REPORT_CARD_AMENDED',
          entityType: 'ReportCard',
          entityId: id,
          beforeJson: beforeSnapshot,
          afterJson: afterSnapshot,
          reason,
          approvedById: actorId,
        },
        tx,
      );

      return { ...updatedCard, items: finalItems };
    });
  }

  async function promoteEnrollment({ id, promotionStatus, reason = null, actorId }) {
    const enrollment = await db.enrollment.findUnique({ where: { id } });
    if (!enrollment) {
      throw new NotFoundError('Enrollment not found', { code: 'ENROLLMENT_NOT_FOUND' });
    }

    return db.$transaction(async (tx) => {
      const updated = await tx.enrollment.update({
        where: { id },
        data: { promotionStatus },
      });

      const existingCard = await tx.reportCard.findUnique({
        where: {
          studentId_termId: {
            studentId: enrollment.studentId,
            termId: enrollment.termId,
          },
        },
      });
      if (existingCard) {
        await tx.reportCard.update({
          where: { id: existingCard.id },
          data: { promotionStatus },
        });
      }

      await audit.writeLog(
        {
          actorId,
          action: 'ENROLLMENT_PROMOTION_UPDATED',
          entityType: 'Enrollment',
          entityId: id,
          beforeJson: { promotionStatus: enrollment.promotionStatus },
          afterJson: { promotionStatus },
          reason,
          approvedById: actorId,
        },
        tx,
      );

      return updated;
    });
  }

  return { publishTerm, getReportCard, amendReportCard, promoteEnrollment };
}

export const reportCardsService = createReportCardsService();
