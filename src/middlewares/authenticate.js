import { prisma } from '../config/db.js';
import { ForbiddenError, UnauthorizedError } from '../errors/httpErrors.js';
import {
  SAFE_USER_SELECT,
  isTokenIssuedBeforePasswordChange,
} from '../modules/users/users.select.js';
import { verifyAccessToken } from '../utils/jwt.js';

function extractBearerToken(req) {
  const header = req.headers.authorization;
  if (!header || typeof header !== 'string') return null;
  const [scheme, token] = header.split(' ');
  if (scheme !== 'Bearer' || !token) return null;
  return token.trim();
}

export function createAuthenticate(db = prisma) {
  return async function authenticate(req, _res, next) {
    const token = extractBearerToken(req);
    if (!token) {
      return next(new UnauthorizedError('Access token is required', { code: 'TOKEN_MISSING' }));
    }

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch (error) {
      return next(error);
    }

    if (!payload?.sub) {
      return next(new UnauthorizedError('Invalid access token', { code: 'INVALID_TOKEN' }));
    }

    const user = await db.user.findUnique({
      where: { id: payload.sub },
      select: SAFE_USER_SELECT,
    });

    if (!user) {
      return next(new UnauthorizedError('Account not found', { code: 'ACCOUNT_NOT_FOUND' }));
    }

    if (!user.isActive) {
      return next(
        new ForbiddenError('Account has been deactivated', { code: 'ACCOUNT_DEACTIVATED' }),
      );
    }

    if (isTokenIssuedBeforePasswordChange(payload, user.passwordChangedAt)) {
      return next(
        new UnauthorizedError('Token invalidated by password change. Please log in again.', {
          code: 'TOKEN_INVALIDATED',
        }),
      );
    }

    req.user = user;
    return next();
  };
}

export const authenticate = createAuthenticate();
