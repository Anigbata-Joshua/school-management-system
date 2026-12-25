import { NotFoundError } from '../errors/httpErrors.js';

export function notFound(req, _res, next) {
  next(
    new NotFoundError(`Route not found: ${req.method} ${req.originalUrl}`, {
      code: 'ROUTE_NOT_FOUND ❌',
    }),
  );
}
