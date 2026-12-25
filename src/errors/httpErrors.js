import { AppError } from './AppError.js';

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', { code = 'BAD_REQUEST', details = null } = {}) {
    super(message, { statusCode: 400, code, details });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required', { code = 'UNAUTHORIZED', details = null } = {}) {
    super(message, { statusCode: 401, code, details });
  }
}

export class ForbiddenError extends AppError {
  constructor(
    message = 'You do not have permission to perform this action',
    { code = 'FORBIDDEN', details = null } = {},
  ) {
    super(message, { statusCode: 403, code, details });
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found', { code = 'NOT_FOUND', details = null } = {}) {
    super(message, { statusCode: 404, code, details });
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict', { code = 'CONFLICT', details = null } = {}) {
    super(message, { statusCode: 409, code, details });
  }
}

export class UnprocessableError extends AppError {
  constructor(
    message = 'Unprocessable entity',
    { code = 'UNPROCESSABLE_ENTITY', details = null } = {},
  ) {
    super(message, { statusCode: 422, code, details });
  }
}

export class TooManyRequestsError extends AppError {
  constructor(
    message = 'Too many requests, please try again later',
    { code = 'TOO_MANY_REQUESTS', details = null } = {},
  ) {
    super(message, { statusCode: 429, code, details });
  }
}

export class BadGatewayError extends AppError {
  constructor(message = 'Upstream service error', { code = 'BAD_GATEWAY', details = null } = {}) {
    super(message, { statusCode: 502, code, details });
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(
    message = 'Service temporarily unavailable',
    { code = 'SERVICE_UNAVAILABLE', details = null } = {},
  ) {
    super(message, { statusCode: 503, code, details });
  }
}
