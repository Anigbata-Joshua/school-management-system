import { ROLES } from '../config/constants.js';
import { prisma } from '../config/db.js';
import { ForbiddenError, NotFoundError, UnauthorizedError } from '../errors/httpErrors.js';

export function requireRole(...allowedRoles) {
  const allowed = new Set(allowedRoles);
  return (req, _res, next) => {
    if (!req.user) {
      return next(new UnauthorizedError('Authentication required', { code: 'UNAUTHORIZED' }));
    }

    if (!allowed.has(req.user.role)) {
      return next(
        new ForbiddenError('You do not have permission to access this resource', {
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

export function createOwnershipGuards(db = prisma) {
  function requireClassTeacherOrAdmin(getClassRoomId) {
    return async (req, _res, next) => {
      if (!req.user) {
        return next(new UnauthorizedError('Authentication required', { code: 'UNAUTHORIZED' }));
      }
      if (req.user.role === ROLES.ADMIN) return next();
      if (req.user.role !== ROLES.TEACHER) {
        return next(
          new ForbiddenError('Only the class teacher or admin can perform this action', {
            code: 'FORBIDDEN',
          }),
        );
      }

      const classRoomId = getClassRoomId(req);
      if (!classRoomId) {
        return next(new NotFoundError('ClassRoom not found', { code: 'CLASSROOM_NOT_FOUND' }));
      }

      const [teacher, classRoom] = await Promise.all([
        db.teacher.findUnique({ where: { userId: req.user.id }, select: { id: true } }),
        db.classRoom.findUnique({ where: { id: classRoomId }, select: { id: true, classTeacherId: true } }),
      ]);

      if (!classRoom) {
        return next(new NotFoundError('ClassRoom not found', { code: 'CLASSROOM_NOT_FOUND' }));
      }
      if (!teacher || classRoom.classTeacherId !== teacher.id) {
        return next(
          new ForbiddenError('Only the assigned class teacher or admin can perform this action', {
            code: 'NOT_CLASS_TEACHER',
          }),
        );
      }

      return next();
    };
  }

  function requireSubjectTeacherOrAdmin(getAssignmentId) {
    return async (req, _res, next) => {
      if (!req.user) {
        return next(new UnauthorizedError('Authentication required', { code: 'UNAUTHORIZED' }));
      }
      if (req.user.role === ROLES.ADMIN) return next();
      if (req.user.role !== ROLES.TEACHER) {
        return next(
          new ForbiddenError('Only the assigned subject teacher or admin can perform this action', {
            code: 'FORBIDDEN',
          }),
        );
      }

      const assignmentId = getAssignmentId(req);
      if (!assignmentId) {
        return next(
          new NotFoundError('Subject assignment not found', {
            code: 'SUBJECT_ASSIGNMENT_NOT_FOUND',
          }),
        );
      }

      const [teacher, assignment] = await Promise.all([
        db.teacher.findUnique({ where: { userId: req.user.id }, select: { id: true } }),
        db.subjectAssignment.findUnique({
          where: { id: assignmentId },
          select: { id: true, teacherId: true },
        }),
      ]);

      if (!assignment) {
        return next(
          new NotFoundError('Subject assignment not found', {
            code: 'SUBJECT_ASSIGNMENT_NOT_FOUND',
          }),
        );
      }
      if (!teacher || assignment.teacherId !== teacher.id) {
        return next(
          new ForbiddenError(
            'Only the assigned subject teacher or admin can perform this action',
            { code: 'NOT_SUBJECT_TEACHER' },
          ),
        );
      }

      return next();
    };
  }

  function requireParentOfStudentOrRole(getStudentId, ...allowedRoles) {
    const allowed = new Set(allowedRoles);
    return async (req, _res, next) => {
      if (!req.user) {
        return next(new UnauthorizedError('Authentication required', { code: 'UNAUTHORIZED' }));
      }
      if (allowed.has(req.user.role)) return next();

      const studentId = getStudentId(req);
      if (!studentId) {
        return next(new NotFoundError('Student not found', { code: 'STUDENT_NOT_FOUND' }));
      }

      if (req.user.role === ROLES.PARENT) {
        const parent = await db.parent.findUnique({
          where: { userId: req.user.id },
          select: { id: true },
        });
        if (!parent) {
          return next(new ForbiddenError('Parent profile not found', { code: 'FORBIDDEN' }));
        }
        const link = await db.studentParent.findUnique({
          where: { studentId_parentId: { studentId, parentId: parent.id } },
          select: { id: true },
        });
        if (link) return next();
      }

      return next(
        new ForbiddenError('You do not have permission to access this student', {
          code: 'FORBIDDEN',
        }),
      );
    };
  }

  return {
    requireClassTeacherOrAdmin,
    requireSubjectTeacherOrAdmin,
    requireParentOfStudentOrRole,
  };
}

const defaultGuards = createOwnershipGuards();
export const requireClassTeacherOrAdmin = defaultGuards.requireClassTeacherOrAdmin;
export const requireSubjectTeacherOrAdmin = defaultGuards.requireSubjectTeacherOrAdmin;
export const requireParentOfStudentOrRole = defaultGuards.requireParentOfStudentOrRole;
