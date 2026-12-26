import { ATTENDANCE_STATUS, ENROLLMENT_STATUS, ROLES } from '../../config/constants.js';
import { prisma } from '../../config/db.js';
import { BadRequestError, ForbiddenError, NotFoundError } from '../../errors/httpErrors.js';
import { formatDateOnly, parseDateOnlyToUTC } from '../../utils/date.js';

function formatAttendance(row) {
  return {
    ...row,
    date: formatDateOnly(row.date),
  };
}

function summarizeTotals(records) {
  const totals = {
    [ATTENDANCE_STATUS.PRESENT]: 0,
    [ATTENDANCE_STATUS.ABSENT]: 0,
    [ATTENDANCE_STATUS.LATE]: 0,
    [ATTENDANCE_STATUS.EXCUSED]: 0,
    totalDays: records.length,
  };

  for (const record of records) {
    if (record.status in totals) {
      totals[record.status] += 1;
    }
  }

  return totals;
}

export function createAttendanceService(db = prisma) {
  async function bulkMark({ classRoomId, termId, date, records, recordedById }) {
    const [classRoom, term] = await Promise.all([
      db.classRoom.findUnique({ where: { id: classRoomId }, select: { id: true } }),
      db.term.findUnique({ where: { id: termId }, select: { id: true } }),
    ]);

    if (!classRoom) throw new NotFoundError('ClassRoom not found', { code: 'CLASSROOM_NOT_FOUND' });
    if (!term) throw new NotFoundError('Term not found', { code: 'TERM_NOT_FOUND' });

    const studentIds = records.map((r) => r.studentId);
    const enrollments = await db.enrollment.findMany({
      where: {
        classRoomId,
        termId,
        status: ENROLLMENT_STATUS.ACTIVE,
        studentId: { in: studentIds },
      },
      select: { studentId: true },
    });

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

    const utcDate = parseDateOnlyToUTC(date);

    return db.$transaction(async (tx) => {
      const saved = [];
      for (const record of records) {
        const row = await tx.attendance.upsert({
          where: {
            studentId_date: {
              studentId: record.studentId,
              date: utcDate,
            },
          },
          create: {
            studentId: record.studentId,
            classRoomId,
            date: utcDate,
            status: record.status,
            recordedById,
          },
          update: {
            classRoomId,
            status: record.status,
            recordedById,
          },
        });
        saved.push(formatAttendance(row));
      }

      return {
        classRoomId,
        termId,
        date,
        count: saved.length,
        records: saved,
      };
    });
  }

  async function getClassAttendance({ classRoomId, date, from, to }) {
    const classRoom = await db.classRoom.findUnique({
      where: { id: classRoomId },
      select: { id: true, name: true },
    });
    if (!classRoom) throw new NotFoundError('ClassRoom not found', { code: 'CLASSROOM_NOT_FOUND' });

    const where = { classRoomId };
    if (date) {
      where.date = parseDateOnlyToUTC(date);
    } else if (from || to) {
      where.date = {
        ...(from ? { gte: parseDateOnlyToUTC(from) } : {}),
        ...(to ? { lte: parseDateOnlyToUTC(to) } : {}),
      };
    }

    const rows = await db.attendance.findMany({
      where,
      orderBy: [{ date: 'asc' }, { studentId: 'asc' }],
    });

    const formatted = rows.map(formatAttendance);
    return {
      classRoom,
      records: formatted,
      totals: summarizeTotals(formatted),
    };
  }

  async function getStudentAttendance({ studentId, termId, from, to, requester }) {
    const student = await db.student.findUnique({
      where: { id: studentId },
      select: { id: true, userId: true, admissionNumber: true, firstName: true, lastName: true },
    });
    if (!student) throw new NotFoundError('Student not found', { code: 'STUDENT_NOT_FOUND' });

    // Ownership authorization
    if (requester.role === ROLES.STUDENT) {
      if (student.userId !== requester.id) {
        throw new ForbiddenError('You can only view your own attendance', { code: 'FORBIDDEN' });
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
        throw new ForbiddenError('You can only view attendance for linked children', {
          code: 'FORBIDDEN',
        });
      }
    } else if (requester.role === ROLES.TEACHER) {
      const teacher = await db.teacher.findUnique({
        where: { userId: requester.id },
        select: { id: true },
      });
      if (!teacher) throw new ForbiddenError('Teacher profile not found', { code: 'FORBIDDEN' });

      const enrollments = await db.enrollment.findMany({
        where: { studentId, ...(termId ? { termId } : {}) },
        select: { classRoomId: true },
      });
      const classRoomIds = [...new Set(enrollments.map((e) => e.classRoomId))];

      let isClassTeacher = false;
      if (classRoomIds.length > 0) {
        const managed = await db.classRoom.findMany({
          where: { id: { in: classRoomIds }, classTeacherId: teacher.id },
          select: { id: true },
        });
        isClassTeacher = managed.length > 0;
      }

      if (!isClassTeacher) {
        throw new ForbiddenError(
          'Only the student class teacher, parent, student, or admin can view this attendance',
          { code: 'NOT_CLASS_TEACHER' },
        );
      }
    } else if (requester.role !== ROLES.ADMIN) {
      throw new ForbiddenError('You do not have permission to view student attendance', {
        code: 'FORBIDDEN',
      });
    }

    let rangeFrom = from;
    let rangeTo = to;

    if (termId) {
      const term = await db.term.findUnique({
        where: { id: termId },
        select: { id: true, startDate: true, endDate: true },
      });
      if (!term) throw new NotFoundError('Term not found', { code: 'TERM_NOT_FOUND' });
      rangeFrom = rangeFrom ?? formatDateOnly(term.startDate);
      rangeTo = rangeTo ?? formatDateOnly(term.endDate);
    }

    const where = { studentId };
    if (rangeFrom || rangeTo) {
      where.date = {
        ...(rangeFrom ? { gte: parseDateOnlyToUTC(rangeFrom) } : {}),
        ...(rangeTo ? { lte: parseDateOnlyToUTC(rangeTo) } : {}),
      };
    }

    const rows = await db.attendance.findMany({
      where,
      orderBy: { date: 'asc' },
    });

    const formatted = rows.map(formatAttendance);
    return {
      student: {
        id: student.id,
        admissionNumber: student.admissionNumber,
        firstName: student.firstName,
        lastName: student.lastName,
      },
      termId: termId ?? null,
      records: formatted,
      totals: summarizeTotals(formatted),
    };
  }

  return { bulkMark, getClassAttendance, getStudentAttendance };
}

export const attendanceService = createAttendanceService();
