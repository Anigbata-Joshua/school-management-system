import { logger } from '../config/logger.js';
import { AppError } from './AppError.js';

function mapPrismaError(err) {
  switch (err?.code) {
    case 'P2002': {
      const target = err.meta?.target;
      const fields = Array.isArray(target) ? target.join(', ') : target;
      return {
        statusCode: 409,
        code: 'CONFLICT',
        message: fields
          ? `A record with this ${fields} already exists`
          : 'A record with this unique value already exists',
        details: fields ? { fields: Array.isArray(target) ? target : [target] } : null,
      };
    }
    case 'P2025':
      return {
        statusCode: 404,
        code: 'NOT_FOUND',
        message: 'Requested record was not found',
        details: null,
      };
    case 'P2003':
      return {
        statusCode: 409,
        code: 'FOREIGN_KEY_CONFLICT',
        message: 'Operation conflicts with a related record',
        details: null,
      };
    case 'P2000':
    case 'P2006':
    case 'P2011':
    case 'P2012':
      return {
        statusCode: 400,
        code: 'INVALID_INPUT',
        message: 'Invalid data provided for database operation',
        details: null,
      };
    case 'P2034':
      return {
        statusCode: 409,
        code: 'WRITE_CONFLICT',
        message: 'Transaction conflicted with another concurrent request, please retry',
        details: null,
      };
    default:
      return null;
  }
}

function normalizeError(err) {
  if (err instanceof AppError) {
    return {
      statusCode: err.statusCode,
      code: err.code,
      message: err.message,
      details: err.details ?? null,
      isOperational: true,
    };
  }

  // Zod validation errors
  if (err?.name === 'ZodError' && Array.isArray(err.issues)) {
    return {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Validation failed',
      details: err.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
      isOperational: true,
    };
  }

  // Prisma known request errors
  const prismaMapped = mapPrismaError(err);
  if (prismaMapped) {
    return { ...prismaMapped, isOperational: true };
  }

  // Prisma validation error (bad query input)
  if (err?.name === 'PrismaClientValidationError') {
    return {
      statusCode: 400,
      code: 'INVALID_INPUT',
      message: 'Invalid input parameters',
      details: null,
      isOperational: true,
    };
  }

  // JWT errors
  if (err?.name === 'TokenExpiredError') {
    return {
      statusCode: 401,
      code: 'TOKEN_EXPIRED',
      message: 'Authentication token has expired',
      details: null,
      isOperational: true,
    };
  }
  if (err?.name === 'JsonWebTokenError' || err?.name === 'NotBeforeError') {
    return {
      statusCode: 401,
      code: 'INVALID_TOKEN',
      message: 'Invalid authentication token',
      details: null,
      isOperational: true,
    };
  }

  // Express JSON body-parser syntax errors
  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return {
      statusCode: 400,
      code: 'INVALID_JSON',
      message: 'Malformed JSON request body',
      details: null,
      isOperational: true,
    };
  }

  // Payload too large
  if (err?.type === 'entity.too.large' || err?.status === 413) {
    return {
      statusCode: 413,
      code: 'PAYLOAD_TOO_LARGE',
      message: 'Request body exceeds the allowed size limit',
      details: null,
      isOperational: true,
    };
  }

  return {
    statusCode: 500,
    code: 'INTERNAL_ERROR',
    message: 'An unexpected error occurred',
    details: null,
    isOperational: false,
  };
}

export function errorHandler(err, req, res, _next) {
  const normalized = normalizeError(err);
  const requestId = req.id ?? null;

  if (normalized.statusCode >= 500 || !normalized.isOperational) {
    logger.error(
      {
        err,
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: normalized.statusCode,
      },
      'Unhandled or server error',
    );
  } else {
    logger.warn(
      {
        requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: normalized.statusCode,
        code: normalized.code,
      },
      normalized.message,
    );
  }

  return res.status(normalized.statusCode).json({
    success: false,
    error: {
      code: normalized.code,
      message: normalized.message,
      details: normalized.details,
    },
    requestId,
  });
}
