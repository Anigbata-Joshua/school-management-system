import { prisma } from '../../config/db.js';
import { BadRequestError, NotFoundError } from '../../errors/httpErrors.js';
import { SAFE_USER_SELECT } from './users.select.js';

export function createUsersService(db = prisma) {
  async function updateStatus({ userId, isActive, actorId }) {
    if (userId === actorId && isActive === false) {
      throw new BadRequestError('You cannot deactivate your own account', {
        code: 'CANNOT_DEACTIVATE_SELF',
      });
    }

    const existing = await db.user.findUnique({
      where: { id: userId },
      select: { id: true },
    });

    if (!existing) {
      throw new NotFoundError('User not found', { code: 'USER_NOT_FOUND' });
    }

    return db.$transaction(async (tx) => {
      const user = await tx.user.update({
        where: { id: userId },
        data: { isActive },
        select: SAFE_USER_SELECT,
      });

      if (!isActive) {
        await tx.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      return user;
    });
  }

  return { updateStatus };
}

export const usersService = createUsersService();
