import { ROLES } from '../../config/constants.js';
import { prisma } from '../../config/db.js';
import { ConflictError, ForbiddenError, NotFoundError } from '../../errors/httpErrors.js';
import { formatSequenceId, nextSequence } from '../../utils/counter.js';
import { formatDateOnly, getLagosDateString, parseDateOnlyToUTC } from '../../utils/date.js';
import { hashPassword } from '../../utils/password.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { SAFE_USER_SELECT } from '../users/users.select.js';

const STUDENT_SELECT = {
  id: true,
  userId: true,
  admissionNumber: true,
  firstName: true,
  lastName: true,
  gender: true,
  dob: true,
  createdAt: true,
  updatedAt: true,
  user: { select: SAFE_USER_SELECT },
};

function formatStudent(s) {
  if (!s) return null;
  return {
    ...s,
    dob: formatDateOnly(s.dob),
  };
}

export function createStudentsService(db = prisma) {
  async function create({ admissionNumber, email = null, password, firstName, lastName, gender, dob }) {
    if (email) {
      const existingEmail = await db.user.findUnique({ where: { email }, select: { id: true } });
      if (existingEmail) {
        throw new ConflictError('A user with this email already exists', { code: 'EMAIL_EXISTS' });
      }
    }

    if (admissionNumber) {
      const existingAdm = await db.student.findUnique({
        where: { admissionNumber },
        select: { id: true },
      });
      if (existingAdm) {
        throw new ConflictError('A student with this admission number already exists', {
          code: 'ADMISSION_NUMBER_EXISTS',
        });
      }
    }

    const passwordHash = await hashPassword(password);
    const currentYear = getLagosDateString().slice(0, 4);

    return db.$transaction(async (tx) => {
      let finalAdmissionNumber = admissionNumber;
      if (!finalAdmissionNumber) {
        const seq = await nextSequence(tx, `ADM-${currentYear}`);
        finalAdmissionNumber = formatSequenceId(`SCH-${currentYear}`, seq, 4);
      }

      const user = await tx.user.create({
        data: {
          loginId: finalAdmissionNumber,
          email: email ?? null,
          passwordHash,
          role: ROLES.STUDENT,
          isActive: true,
        },
        select: { id: true },
      });

      const student = await tx.student.create({
        data: {
          userId: user.id,
          admissionNumber: finalAdmissionNumber,
          firstName,
          lastName,
          gender,
          dob: parseDateOnlyToUTC(dob),
        },
        select: STUDENT_SELECT,
      });

      return formatStudent(student);
    });
  }

  async function list(query) {
    const paging = parsePagination(query, {
      allowedSortFields: ['createdAt', 'lastName', 'admissionNumber'],
      defaultSort: 'lastName',
      defaultOrder: 'asc',
    });

    const where = query.search
      ? {
          OR: [
            { firstName: { contains: query.search } },
            { lastName: { contains: query.search } },
            { admissionNumber: { contains: query.search } },
          ],
        }
      : {};

    const [rows, total] = await Promise.all([
      db.student.findMany({
        where,
        skip: paging.skip,
        take: paging.take,
        orderBy: paging.orderBy,
        select: STUDENT_SELECT,
      }),
      db.student.count({ where }),
    ]);

    return {
      data: rows.map(formatStudent),
      meta: buildPaginationMeta({ page: paging.page, limit: paging.limit, total }),
    };
  }

  async function getById(id, requester) {
    const student = await db.student.findUnique({
      where: { id },
      select: {
        ...STUDENT_SELECT,
        parents: {
          select: {
            id: true,
            relationship: true,
            parent: {
              select: {
                id: true,
                fullName: true,
                phone: true,
              },
            },
          },
        },
      },
    });
    if (!student) throw new NotFoundError('Student not found', { code: 'STUDENT_NOT_FOUND' });

    if (requester?.role === ROLES.STUDENT && student.userId !== requester.id) {
      throw new ForbiddenError('You can only view your own student profile', { code: 'FORBIDDEN' });
    }

    if (requester?.role === ROLES.PARENT) {
      const parent = await db.parent.findUnique({
        where: { userId: requester.id },
        select: { id: true },
      });
      if (!parent) throw new ForbiddenError('Parent profile not found', { code: 'FORBIDDEN' });
      const link = await db.studentParent.findUnique({
        where: { studentId_parentId: { studentId: id, parentId: parent.id } },
        select: { id: true },
      });
      if (!link) {
        throw new ForbiddenError('You can only view linked children', { code: 'FORBIDDEN' });
      }
    }

    return formatStudent(student);
  }

  async function update(id, input) {
    const existing = await db.student.findUnique({
      where: { id },
      select: { id: true, userId: true },
    });
    if (!existing) throw new NotFoundError('Student not found', { code: 'STUDENT_NOT_FOUND' });

    if (input.email) {
      const emailOwner = await db.user.findUnique({
        where: { email: input.email },
        select: { id: true },
      });
      if (emailOwner && emailOwner.id !== existing.userId) {
        throw new ConflictError('A user with this email already exists', { code: 'EMAIL_EXISTS' });
      }
    }

    return db.$transaction(async (tx) => {
      if (input.email !== undefined) {
        await tx.user.update({
          where: { id: existing.userId },
          data: { email: input.email },
          select: { id: true },
        });
      }

      const updated = await tx.student.update({
        where: { id },
        data: {
          ...(input.firstName !== undefined ? { firstName: input.firstName } : {}),
          ...(input.lastName !== undefined ? { lastName: input.lastName } : {}),
          ...(input.gender !== undefined ? { gender: input.gender } : {}),
          ...(input.dob !== undefined ? { dob: parseDateOnlyToUTC(input.dob) } : {}),
        },
        select: STUDENT_SELECT,
      });

      return formatStudent(updated);
    });
  }

  async function setActiveStatus(id, isActive) {
    const existing = await db.student.findUnique({
      where: { id },
      select: { id: true, userId: true },
    });
    if (!existing) throw new NotFoundError('Student not found', { code: 'STUDENT_NOT_FOUND' });

    return db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: existing.userId },
        data: { isActive },
        select: { id: true },
      });

      if (!isActive) {
        await tx.refreshToken.updateMany({
          where: { userId: existing.userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      const student = await tx.student.findUnique({ where: { id }, select: STUDENT_SELECT });
      return formatStudent(student);
    });
  }

  async function linkParent({ studentId, parentId, relationship }) {
    const [student, parent] = await Promise.all([
      db.student.findUnique({ where: { id: studentId }, select: { id: true } }),
      db.parent.findUnique({ where: { id: parentId }, select: { id: true } }),
    ]);

    if (!student) throw new NotFoundError('Student not found', { code: 'STUDENT_NOT_FOUND' });
    if (!parent) throw new NotFoundError('Parent not found', { code: 'PARENT_NOT_FOUND' });

    const existing = await db.studentParent.findUnique({
      where: { studentId_parentId: { studentId, parentId } },
      select: { id: true },
    });
    if (existing) {
      throw new ConflictError('Parent is already linked to this student', {
        code: 'PARENT_ALREADY_LINKED',
      });
    }

    return db.studentParent.create({
      data: { studentId, parentId, relationship },
    });
  }

  async function unlinkParent({ studentId, parentId }) {
    const existing = await db.studentParent.findUnique({
      where: { studentId_parentId: { studentId, parentId } },
      select: { id: true },
    });
    if (!existing) {
      throw new NotFoundError('Student-parent link not found', { code: 'LINK_NOT_FOUND' });
    }

    await db.studentParent.delete({ where: { id: existing.id } });
  }

  return { create, list, getById, update, setActiveStatus, linkParent, unlinkParent };
}

export const studentsService = createStudentsService();
