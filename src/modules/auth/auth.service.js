import { prisma } from '../../config/db.js';
import { ForbiddenError, UnauthorizedError } from '../../errors/httpErrors.js';
import { sha256 } from '../../utils/crypto.js';
import {
  getTokenExpiryDate,
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
} from '../../utils/jwt.js';
import { comparePassword, hashPassword } from '../../utils/password.js';
import {
  SAFE_USER_SELECT,
  isTokenIssuedBeforePasswordChange,
  normalizeLoginId,
} from '../users/users.select.js';

function issueTokenPair(user) {
  const accessToken = signAccessToken({ sub: user.id, role: user.role });
  const refreshToken = signRefreshToken({ sub: user.id, role: user.role });
  const refreshTokenHash = sha256(refreshToken);
  const refreshExpiresAt = getTokenExpiryDate(refreshToken);

  return { accessToken, refreshToken, refreshTokenHash, refreshExpiresAt };
}

function toSafeUser(user) {
  return {
    id: user.id,
    loginId: user.loginId,
    email: user.email,
    role: user.role,
    isActive: user.isActive,
    passwordChangedAt: user.passwordChangedAt,
    lastLoginAt: user.lastLoginAt,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

export function createAuthService(db = prisma) {
  async function login({ loginId, password }) {
    const normalizedLoginId = normalizeLoginId(loginId);

    const user = await db.user.findUnique({
      where: { loginId: normalizedLoginId },
      select: {
        ...SAFE_USER_SELECT,
        passwordHash: true,
      },
    });

    if (!user) {
      throw new UnauthorizedError('Invalid login credentials', { code: 'INVALID_CREDENTIALS' });
    }

    const passwordValid = await comparePassword(password, user.passwordHash);
    if (!passwordValid) {
      throw new UnauthorizedError('Invalid login credentials', { code: 'INVALID_CREDENTIALS' });
    }

    if (!user.isActive) {
      throw new ForbiddenError('Account has been deactivated', { code: 'ACCOUNT_DEACTIVATED' });
    }

    const now = new Date();
    const { accessToken, refreshToken, refreshTokenHash, refreshExpiresAt } = issueTokenPair(user);

    const updatedUser = await db.$transaction(async (tx) => {
      await tx.refreshToken.create({
        data: {
          userId: user.id,
          tokenHash: refreshTokenHash,
          expiresAt: refreshExpiresAt,
        },
      });

      return tx.user.update({
        where: { id: user.id },
        data: { lastLoginAt: now },
        select: SAFE_USER_SELECT,
      });
    });

    return {
      user: updatedUser,
      accessToken,
      refreshToken,
    };
  }

  async function refresh({ refreshToken }) {
    if (!refreshToken) {
      throw new UnauthorizedError('Refresh token is required', { code: 'REFRESH_TOKEN_MISSING' });
    }

    let payload;
    try {
      payload = verifyRefreshToken(refreshToken);
    } catch {
      throw new UnauthorizedError('Invalid or expired refresh token', {
        code: 'INVALID_REFRESH_TOKEN',
      });
    }

    const tokenHash = sha256(refreshToken);
    const now = new Date();

    return db.$transaction(async (tx) => {
      const stored = await tx.refreshToken.findUnique({
        where: { tokenHash },
        include: {
          user: { select: SAFE_USER_SELECT },
        },
      });

      if (!stored || stored.revokedAt !== null || stored.expiresAt <= now) {
        throw new UnauthorizedError('Refresh token is invalid, revoked, or expired', {
          code: 'INVALID_REFRESH_TOKEN',
        });
      }

      if (!stored.user.isActive) {
        throw new ForbiddenError('Account has been deactivated', { code: 'ACCOUNT_DEACTIVATED' });
      }

      if (isTokenIssuedBeforePasswordChange(payload, stored.user.passwordChangedAt)) {
        throw new UnauthorizedError('Refresh token invalidated by password change', {
          code: 'TOKEN_INVALIDATED',
        });
      }

      // Conditional update prevents concurrent double-rotation of the same token.
      const revoked = await tx.refreshToken.updateMany({
        where: { id: stored.id, revokedAt: null },
        data: { revokedAt: now },
      });

      if (revoked.count !== 1) {
        throw new UnauthorizedError('Refresh token has already been used', {
          code: 'INVALID_REFRESH_TOKEN',
        });
      }

      const nextTokens = issueTokenPair(stored.user);

      await tx.refreshToken.create({
        data: {
          userId: stored.user.id,
          tokenHash: nextTokens.refreshTokenHash,
          expiresAt: nextTokens.refreshExpiresAt,
        },
      });

      return {
        user: toSafeUser(stored.user),
        accessToken: nextTokens.accessToken,
        refreshToken: nextTokens.refreshToken,
      };
    });
  }

  async function logout({ refreshToken }) {
    if (!refreshToken) return;
    const tokenHash = sha256(refreshToken);
    await db.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
  }

  async function changePassword({ userId, currentPassword, newPassword }) {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true, isActive: true },
    });

    if (!user) {
      throw new UnauthorizedError('Account not found', { code: 'ACCOUNT_NOT_FOUND' });
    }

    if (!user.isActive) {
      throw new ForbiddenError('Account has been deactivated', { code: 'ACCOUNT_DEACTIVATED' });
    }

    const matches = await comparePassword(currentPassword, user.passwordHash);
    if (!matches) {
      throw new UnauthorizedError('Current password is incorrect', {
        code: 'INVALID_CURRENT_PASSWORD',
      });
    }

    const newPasswordHash = await hashPassword(newPassword);
    const now = new Date();

    await db.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: {
          passwordHash: newPasswordHash,
          passwordChangedAt: now,
        },
      });

      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: now },
      });
    });
  }

  async function getMe(userId) {
    const user = await db.user.findUnique({
      where: { id: userId },
      select: SAFE_USER_SELECT,
    });

    if (!user) {
      throw new UnauthorizedError('Account not found', { code: 'ACCOUNT_NOT_FOUND' });
    }

    return user;
  }

  return { login, refresh, logout, changePassword, getMe };
}

export const authService = createAuthService();
