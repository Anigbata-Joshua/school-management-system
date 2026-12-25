import { AppError } from '../errors/AppError.js';
import { ForbiddenError, UnauthorizedError } from '../errors/httpErrors.js';

export function requireRole(...allowedRoles) {
  const allowed = new Set(allowedRoles);
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required', { code: 'UNAUTHORIZED' }));
    }

    if (!allowed.has(req.user.role)) {
      return next(
        new ForbiddenError('You do not have permission to access this resource ', {
          code: 'FORBIDDEN',
        }),
      );
    }

    return next();
  };
}

export function requireSelfOrRole(getTargetUserId, ...allowedRoles) {
  const allowed = new Set(allowedRoles);
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required', { code: 'UNAUTHORIZED' }));
    }

    if (allowed.has(req.user.role)) {
      return next();
    }

    const targetId = getTargetUserId(req);
    if (targetId && req.user.id === targetId) {
      return next();
    }

    return next(
      new ForbiddenError('You do not have permission to access this resource', {
        code: 'FORBIDDEN',
      }),
    );
  };
}

function createOwnershipStub(name) {
  return () => (_req, _res, next) =>
    next(
      new AppError(`${name} ownership guard will be enabled in the corresponding domain phase`, {
        statusCode: 501,
        code: 'NOT_IMPLEMENTED',
      }),
    );
}

// Phase 3+: replace stubs with Prisma ownership queries
export const requireClassTeacherOrAdmin = createOwnershipStub('ClassTeacher');
export const requireSubjectTeacherOrAdmin = createOwnershipStub('SubjectTeacher');
export const requireParentOfStudentOrRole = createOwnershipStub('ParentOfStudent');
