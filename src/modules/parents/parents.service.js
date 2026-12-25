import { ROLES } from '../../config/constants.js';
import { prisma } from '../../config/db.js';
import { ConflictError, NotFoundError } from '../../errors/httpErrors.js';
import { hashPassword } from '../../utils/password.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { SAFE_USER_SELECT } from '../users/users.select.js';

const PARENT_SELECT = {
  id: true,
  userId: true,
  fullName: true,
  phone: true,
  createdAt: true,
  updatedAt: true,
  user: { select: SAFE_USER_SELECT },
};

export function createParentsService(db = prisma) {
  async function create({ email, password, fullName, phone }) {
    const existingEmail = await db.user.findUnique({ where: { loginId: email }, select: { id: true } });
    if (existingEmail) {
      throw new ConflictError('A user with this email already exists', { code: 'EMAIL_EXISTS' });
    }

    const existingPhone = await db.parent.findUnique({ where: { phone }, select: { id: true } });
    if (existingPhone) {
      throw new ConflictError('A parent with this phone number already exists', {
        code: 'PHONE_EXISTS',
      });
    }

    const passwordHash = await hashPassword(password);

    return db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          loginId: email,
          email,
          passwordHash,
          role: ROLES.PARENT,
          isActive: true,
        },
        select: { id: true },
      });

      return tx.parent.create({
        data: { userId: user.id, fullName, phone },
        select: PARENT_SELECT,
      });
    });
  }

  async function list(query) {
    const paging = parsePagination(query, {
      allowedSortFields: ['createdAt', 'fullName'],
      defaultSort: 'fullName',
      defaultOrder: 'asc',
    });

    const where = query.search ? { fullName: { contains: query.search } } : {};

    const [rows, total] = await Promise.all([
      db.parent.findMany({
        where,
        skip: paging.skip,
        take: paging.take,
        orderBy: paging.orderBy,
        select: PARENT_SELECT,
      }),
      db.parent.count({ where }),
    ]);

    return {
      data: rows,
      meta: buildPaginationMeta({ page: paging.page, limit: paging.limit, total }),
    };
  }

  async function getById(id) {
    const parent = await db.parent.findUnique({
      where: { id },
      select: {
        ...PARENT_SELECT,
        children: {
          select: {
            id: true,
            relationship: true,
            student: {
              select: {
                id: true,
                admissionNumber: true,
                firstName: true,
                lastName: true,
              },
            },
          },
        },
      },
    });
    if (!parent) throw new NotFoundError('Parent not found', { code: 'PARENT_NOT_FOUND' });
    return parent;
  }

  async function update(id, input) {
    const existing = await db.parent.findUnique({ where: { id }, select: { id: true, phone: true } });
    if (!existing) throw new NotFoundError('Parent not found', { code: 'PARENT_NOT_FOUND' });

    if (input.phone && input.phone !== existing.phone) {
      const conflict = await db.parent.findUnique({
        where: { phone: input.phone },
        select: { id: true },
      });
      if (conflict) {
        throw new ConflictError('A parent with this phone number already exists', {
          code: 'PHONE_EXISTS',
        });
      }
    }

    return db.parent.update({
      where: { id },
      data: {
        ...(input.fullName !== undefined ? { fullName: input.fullName } : {}),
        ...(input.phone !== undefined ? { phone: input.phone } : {}),
      },
      select: PARENT_SELECT,
    });
  }

  async function setActiveStatus(id, isActive) {
    const existing = await db.parent.findUnique({ where: { id }, select: { id: true, userId: true } });
    if (!existing) throw new NotFoundError('Parent not found', { code: 'PARENT_NOT_FOUND' });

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

      return tx.parent.findUnique({ where: { id }, select: PARENT_SELECT });
    });
  }

  return { create, list, getById, update, setActiveStatus };
}

export const parentsService = createParentsService();
