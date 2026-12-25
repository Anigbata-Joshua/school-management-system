import { prisma } from '../../config/db.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
} from '../../errors/httpErrors.js';
import { formatDateOnly, parseDateOnlyToUTC } from '../../utils/date.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import {
  isSubjectCompatibleWithClass,
  validateGradeScaleBands,
} from './academics.rules.js';

function formatSession(s) {
  if (!s) return null;
  return {
    ...s,
    startDate: formatDateOnly(s.startDate),
    endDate: formatDateOnly(s.endDate),
  };
}

function formatTerm(t) {
  if (!t) return null;
  return {
    ...t,
    startDate: formatDateOnly(t.startDate),
    endDate: formatDateOnly(t.endDate),
    feeDeadline: formatDateOnly(t.feeDeadline),
    session: t.session ? formatSession(t.session) : undefined,
  };
}

export function createAcademicsService(db = prisma) {
  // ---------------- Sessions ----------------
  async function createSession(input) {
    return db.$transaction(async (tx) => {
      if (input.isCurrent) {
        await tx.session.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
      }

      const created = await tx.session.create({
        data: {
          name: input.name,
          startDate: parseDateOnlyToUTC(input.startDate),
          endDate: parseDateOnlyToUTC(input.endDate),
          isCurrent: Boolean(input.isCurrent),
        },
      });
      return formatSession(created);
    });
  }

  async function listSessions(query) {
    const paging = parsePagination(query, {
      allowedSortFields: ['createdAt', 'name', 'startDate'],
      defaultSort: 'startDate',
      defaultOrder: 'desc',
    });

    const [rows, total] = await Promise.all([
      db.session.findMany({
        skip: paging.skip,
        take: paging.take,
        orderBy: paging.orderBy,
      }),
      db.session.count(),
    ]);

    return {
      data: rows.map(formatSession),
      meta: buildPaginationMeta({ page: paging.page, limit: paging.limit, total }),
    };
  }

  async function getSessionById(id) {
    const session = await db.session.findUnique({ where: { id } });
    if (!session) throw new NotFoundError('Session not found', { code: 'SESSION_NOT_FOUND' });
    return formatSession(session);
  }

  async function updateSession(id, input) {
    const existing = await db.session.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Session not found', { code: 'SESSION_NOT_FOUND' });

    const startDate = input.startDate ? parseDateOnlyToUTC(input.startDate) : existing.startDate;
    const endDate = input.endDate ? parseDateOnlyToUTC(input.endDate) : existing.endDate;
    if (formatDateOnly(endDate) <= formatDateOnly(startDate)) {
      throw new BadRequestError('endDate must be after startDate', { code: 'INVALID_DATE_RANGE' });
    }

    const updated = await db.session.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.startDate !== undefined ? { startDate } : {}),
        ...(input.endDate !== undefined ? { endDate } : {}),
      },
    });
    return formatSession(updated);
  }

  async function activateSession(id) {
    return db.$transaction(async (tx) => {
      const existing = await tx.session.findUnique({ where: { id } });
      if (!existing) throw new NotFoundError('Session not found', { code: 'SESSION_NOT_FOUND' });

      await tx.session.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
      const updated = await tx.session.update({
        where: { id },
        data: { isCurrent: true },
      });
      return formatSession(updated);
    });
  }

  // ---------------- Terms ----------------
  async function createTerm(input) {
    const session = await db.session.findUnique({ where: { id: input.sessionId } });
    if (!session) throw new NotFoundError('Session not found', { code: 'SESSION_NOT_FOUND' });

    return db.$transaction(async (tx) => {
      if (input.isCurrent) {
        await tx.term.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
      }

      const created = await tx.term.create({
        data: {
          sessionId: input.sessionId,
          name: input.name,
          number: input.number,
          startDate: parseDateOnlyToUTC(input.startDate),
          endDate: parseDateOnlyToUTC(input.endDate),
          feeDeadline: parseDateOnlyToUTC(input.feeDeadline),
          caMax: input.caMax,
          examMax: input.examMax,
          minPartPaymentKobo: BigInt(input.minPartPaymentKobo),
          isCurrent: Boolean(input.isCurrent),
        },
      });
      return formatTerm(created);
    });
  }

  async function listTerms(query) {
    const paging = parsePagination(query, {
      allowedSortFields: ['createdAt', 'number', 'startDate'],
      defaultSort: 'number',
      defaultOrder: 'asc',
    });
    const where = query.sessionId ? { sessionId: query.sessionId } : {};

    const [rows, total] = await Promise.all([
      db.term.findMany({
        where,
        skip: paging.skip,
        take: paging.take,
        orderBy: paging.orderBy,
      }),
      db.term.count({ where }),
    ]);

    return {
      data: rows.map(formatTerm),
      meta: buildPaginationMeta({ page: paging.page, limit: paging.limit, total }),
    };
  }

  async function getTermById(id) {
    const term = await db.term.findUnique({ where: { id } });
    if (!term) throw new NotFoundError('Term not found', { code: 'TERM_NOT_FOUND' });
    return formatTerm(term);
  }

  async function updateTerm(id, input) {
    const existing = await db.term.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Term not found', { code: 'TERM_NOT_FOUND' });

    const startDate = input.startDate ? parseDateOnlyToUTC(input.startDate) : existing.startDate;
    const endDate = input.endDate ? parseDateOnlyToUTC(input.endDate) : existing.endDate;
    if (formatDateOnly(endDate) <= formatDateOnly(startDate)) {
      throw new BadRequestError('endDate must be after startDate', { code: 'INVALID_DATE_RANGE' });
    }

    const caMax = input.caMax ?? existing.caMax;
    const examMax = input.examMax ?? existing.examMax;
    if (caMax + examMax !== 100) {
      throw new BadRequestError('caMax + examMax must equal 100', { code: 'INVALID_SCORE_MAX' });
    }

    const updated = await db.term.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.startDate !== undefined ? { startDate } : {}),
        ...(input.endDate !== undefined ? { endDate } : {}),
        ...(input.feeDeadline !== undefined
          ? { feeDeadline: parseDateOnlyToUTC(input.feeDeadline) }
          : {}),
        ...(input.caMax !== undefined ? { caMax } : {}),
        ...(input.examMax !== undefined ? { examMax } : {}),
        ...(input.minPartPaymentKobo !== undefined
          ? { minPartPaymentKobo: BigInt(input.minPartPaymentKobo) }
          : {}),
      },
    });
    return formatTerm(updated);
  }

  async function activateTerm(id) {
    return db.$transaction(async (tx) => {
      const existing = await tx.term.findUnique({ where: { id } });
      if (!existing) throw new NotFoundError('Term not found', { code: 'TERM_NOT_FOUND' });

      await tx.term.updateMany({ where: { isCurrent: true }, data: { isCurrent: false } });
      const updated = await tx.term.update({
        where: { id },
        data: { isCurrent: true },
      });
      return formatTerm(updated);
    });
  }

  // ---------------- ClassRooms ----------------
  async function ensureTeacherExists(teacherId) {
    const teacher = await db.teacher.findUnique({ where: { id: teacherId }, select: { id: true } });
    if (!teacher) throw new NotFoundError('Teacher not found', { code: 'TEACHER_NOT_FOUND' });
  }

  async function createClassRoom(input) {
    if (input.classTeacherId) {
      await ensureTeacherExists(input.classTeacherId);
    }

    return db.classRoom.create({
      data: {
        name: input.name,
        level: input.level,
        stream: input.stream,
        classTeacherId: input.classTeacherId ?? null,
      },
    });
  }

  async function listClassRooms(query) {
    const paging = parsePagination(query, {
      allowedSortFields: ['createdAt', 'name', 'level'],
      defaultSort: 'name',
      defaultOrder: 'asc',
    });
    const where = {
      ...(query.level ? { level: query.level } : {}),
      ...(query.stream ? { stream: query.stream } : {}),
    };

    const [rows, total] = await Promise.all([
      db.classRoom.findMany({
        where,
        skip: paging.skip,
        take: paging.take,
        orderBy: paging.orderBy,
      }),
      db.classRoom.count({ where }),
    ]);

    return {
      data: rows,
      meta: buildPaginationMeta({ page: paging.page, limit: paging.limit, total }),
    };
  }

  async function getClassRoomById(id) {
    const room = await db.classRoom.findUnique({ where: { id } });
    if (!room) throw new NotFoundError('ClassRoom not found', { code: 'CLASSROOM_NOT_FOUND' });
    return room;
  }

  async function updateClassRoom(id, input) {
    const existing = await db.classRoom.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('ClassRoom not found', { code: 'CLASSROOM_NOT_FOUND' });

    if (input.classTeacherId) {
      await ensureTeacherExists(input.classTeacherId);
    }

    return db.classRoom.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.level !== undefined ? { level: input.level } : {}),
        ...(input.stream !== undefined ? { stream: input.stream } : {}),
        ...(input.classTeacherId !== undefined ? { classTeacherId: input.classTeacherId } : {}),
      },
    });
  }

  // ---------------- Subjects ----------------
  async function createSubject(input) {
    return db.subject.create({
      data: {
        name: input.name,
        code: input.code.toUpperCase(),
        stream: input.stream,
        levelGroup: input.levelGroup,
      },
    });
  }

  async function listSubjects(query) {
    const paging = parsePagination(query, {
      allowedSortFields: ['createdAt', 'name', 'code'],
      defaultSort: 'name',
      defaultOrder: 'asc',
    });
    const where = {
      ...(query.stream ? { stream: query.stream } : {}),
      ...(query.levelGroup ? { levelGroup: query.levelGroup } : {}),
    };

    const [rows, total] = await Promise.all([
      db.subject.findMany({
        where,
        skip: paging.skip,
        take: paging.take,
        orderBy: paging.orderBy,
      }),
      db.subject.count({ where }),
    ]);

    return {
      data: rows,
      meta: buildPaginationMeta({ page: paging.page, limit: paging.limit, total }),
    };
  }

  async function getSubjectById(id) {
    const subject = await db.subject.findUnique({ where: { id } });
    if (!subject) throw new NotFoundError('Subject not found', { code: 'SUBJECT_NOT_FOUND' });
    return subject;
  }

  async function updateSubject(id, input) {
    const existing = await db.subject.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Subject not found', { code: 'SUBJECT_NOT_FOUND' });

    return db.subject.update({
      where: { id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.code !== undefined ? { code: input.code.toUpperCase() } : {}),
        ...(input.stream !== undefined ? { stream: input.stream } : {}),
        ...(input.levelGroup !== undefined ? { levelGroup: input.levelGroup } : {}),
      },
    });
  }

  // ---------------- Subject Assignments ----------------
  async function createSubjectAssignment(input) {
    const [classRoom, subject, teacher, term] = await Promise.all([
      db.classRoom.findUnique({ where: { id: input.classRoomId } }),
      db.subject.findUnique({ where: { id: input.subjectId } }),
      db.teacher.findUnique({ where: { id: input.teacherId } }),
      db.term.findUnique({ where: { id: input.termId } }),
    ]);

    if (!classRoom) throw new NotFoundError('ClassRoom not found', { code: 'CLASSROOM_NOT_FOUND' });
    if (!subject) throw new NotFoundError('Subject not found', { code: 'SUBJECT_NOT_FOUND' });
    if (!teacher) throw new NotFoundError('Teacher not found', { code: 'TEACHER_NOT_FOUND' });
    if (!term) throw new NotFoundError('Term not found', { code: 'TERM_NOT_FOUND' });

    const compat = isSubjectCompatibleWithClass(subject, classRoom);
    if (!compat.compatible) {
      throw new BadRequestError(compat.reason, { code: 'SUBJECT_INCOMPATIBLE_WITH_CLASS' });
    }

    return db.subjectAssignment.create({
      data: {
        classRoomId: input.classRoomId,
        subjectId: input.subjectId,
        teacherId: input.teacherId,
        termId: input.termId,
      },
    });
  }

  async function listSubjectAssignments(query) {
    const paging = parsePagination(query, {
      allowedSortFields: ['createdAt'],
      defaultSort: 'createdAt',
      defaultOrder: 'desc',
    });
    const where = {
      ...(query.classRoomId ? { classRoomId: query.classRoomId } : {}),
      ...(query.subjectId ? { subjectId: query.subjectId } : {}),
      ...(query.teacherId ? { teacherId: query.teacherId } : {}),
      ...(query.termId ? { termId: query.termId } : {}),
    };

    const [rows, total] = await Promise.all([
      db.subjectAssignment.findMany({
        where,
        skip: paging.skip,
        take: paging.take,
        orderBy: paging.orderBy,
      }),
      db.subjectAssignment.count({ where }),
    ]);

    return {
      data: rows,
      meta: buildPaginationMeta({ page: paging.page, limit: paging.limit, total }),
    };
  }

  async function updateSubjectAssignment(id, input) {
    const existing = await db.subjectAssignment.findUnique({ where: { id } });
    if (!existing) {
      throw new NotFoundError('Subject assignment not found', {
        code: 'SUBJECT_ASSIGNMENT_NOT_FOUND',
      });
    }
    await ensureTeacherExists(input.teacherId);

    return db.subjectAssignment.update({
      where: { id },
      data: { teacherId: input.teacherId },
    });
  }

  // ---------------- Enrollments ----------------
  async function createEnrollment(input) {
    const [student, classRoom, term] = await Promise.all([
      db.student.findUnique({ where: { id: input.studentId }, select: { id: true } }),
      db.classRoom.findUnique({ where: { id: input.classRoomId }, select: { id: true } }),
      db.term.findUnique({ where: { id: input.termId }, select: { id: true } }),
    ]);

    if (!student) throw new NotFoundError('Student not found', { code: 'STUDENT_NOT_FOUND' });
    if (!classRoom) throw new NotFoundError('ClassRoom not found', { code: 'CLASSROOM_NOT_FOUND' });
    if (!term) throw new NotFoundError('Term not found', { code: 'TERM_NOT_FOUND' });

    const existing = await db.enrollment.findUnique({
      where: {
        studentId_termId: { studentId: input.studentId, termId: input.termId },
      },
    });
    if (existing) {
      throw new ConflictError('Student is already enrolled in this term', {
        code: 'ALREADY_ENROLLED',
      });
    }

    return db.enrollment.create({
      data: {
        studentId: input.studentId,
        classRoomId: input.classRoomId,
        termId: input.termId,
      },
    });
  }

  async function bulkEnroll({ studentIds, classRoomId, termId }) {
    const uniqueIds = [...new Set(studentIds)];
    const [classRoom, term, students] = await Promise.all([
      db.classRoom.findUnique({ where: { id: classRoomId }, select: { id: true } }),
      db.term.findUnique({ where: { id: termId }, select: { id: true } }),
      db.student.findMany({ where: { id: { in: uniqueIds } }, select: { id: true } }),
    ]);

    if (!classRoom) throw new NotFoundError('ClassRoom not found', { code: 'CLASSROOM_NOT_FOUND' });
    if (!term) throw new NotFoundError('Term not found', { code: 'TERM_NOT_FOUND' });

    const foundSet = new Set(students.map((s) => s.id));
    const missingIds = uniqueIds.filter((id) => !foundSet.has(id));
    if (missingIds.length > 0) {
      throw new NotFoundError('One or more students were not found', {
        code: 'STUDENT_NOT_FOUND',
        details: { missingStudentIds: missingIds },
      });
    }

    return db.$transaction(async (tx) => {
      const existing = await tx.enrollment.findMany({
        where: { termId, studentId: { in: uniqueIds } },
        select: { studentId: true },
      });
      const existingSet = new Set(existing.map((e) => e.studentId));
      const toCreate = uniqueIds.filter((id) => !existingSet.has(id));

      const created = [];
      for (const studentId of toCreate) {
        created.push(
          await tx.enrollment.create({
            data: { studentId, classRoomId, termId },
          }),
        );
      }

      return {
        created,
        createdCount: created.length,
        skippedStudentIds: [...existingSet],
      };
    });
  }

  async function listEnrollments(query) {
    const paging = parsePagination(query, {
      allowedSortFields: ['createdAt'],
      defaultSort: 'createdAt',
      defaultOrder: 'desc',
    });
    const where = {
      ...(query.studentId ? { studentId: query.studentId } : {}),
      ...(query.classRoomId ? { classRoomId: query.classRoomId } : {}),
      ...(query.termId ? { termId: query.termId } : {}),
      ...(query.status ? { status: query.status } : {}),
    };

    const [rows, total] = await Promise.all([
      db.enrollment.findMany({
        where,
        skip: paging.skip,
        take: paging.take,
        orderBy: paging.orderBy,
      }),
      db.enrollment.count({ where }),
    ]);

    return {
      data: rows,
      meta: buildPaginationMeta({ page: paging.page, limit: paging.limit, total }),
    };
  }

  async function updateEnrollment(id, input) {
    const existing = await db.enrollment.findUnique({ where: { id } });
    if (!existing) throw new NotFoundError('Enrollment not found', { code: 'ENROLLMENT_NOT_FOUND' });

    if (input.classRoomId) {
      const room = await db.classRoom.findUnique({
        where: { id: input.classRoomId },
        select: { id: true },
      });
      if (!room) throw new NotFoundError('ClassRoom not found', { code: 'CLASSROOM_NOT_FOUND' });
    }

    return db.enrollment.update({
      where: { id },
      data: {
        ...(input.classRoomId !== undefined ? { classRoomId: input.classRoomId } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });
  }

  // ---------------- Grade Scale ----------------
  async function getGradeScale() {
    return db.gradeScale.findMany({ orderBy: { minScore: 'asc' } });
  }

  async function replaceGradeScale(bands) {
    const check = validateGradeScaleBands(bands);
    if (!check.valid) {
      throw new BadRequestError(check.reason, { code: 'INVALID_GRADE_SCALE' });
    }

    return db.$transaction(async (tx) => {
      await tx.gradeScale.deleteMany({});
      const created = [];
      for (const band of check.sorted) {
        created.push(
          await tx.gradeScale.create({
            data: {
              minScore: band.minScore,
              maxScore: band.maxScore,
              grade: band.grade.toUpperCase(),
              remark: band.remark,
            },
          }),
        );
      }
      return created;
    });
  }

  return {
    createSession,
    listSessions,
    getSessionById,
    updateSession,
    activateSession,
    createTerm,
    listTerms,
    getTermById,
    updateTerm,
    activateTerm,
    createClassRoom,
    listClassRooms,
    getClassRoomById,
    updateClassRoom,
    createSubject,
    listSubjects,
    getSubjectById,
    updateSubject,
    createSubjectAssignment,
    listSubjectAssignments,
    updateSubjectAssignment,
    createEnrollment,
    bulkEnroll,
    listEnrollments,
    updateEnrollment,
    getGradeScale,
    replaceGradeScale,
  };
}

export const academicsService = createAcademicsService();
