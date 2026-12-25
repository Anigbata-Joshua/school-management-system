import { BadRequestError } from '../errors/httpErrors.js';

/**
 * Validates req.body, req.query, and/or req.params with Zod schemas.
 * Stores parsed/stripped values on `req.validated` (and updates `req.body`
 * when validated). Express 5 makes `req.query` a read-only getter, so we
 * intentionally avoid reassigning `req.query`.
 */
export function validate(schemas = {}) {
  return (req, _res, next) => {
    const validated = { ...(req.validated ?? {}) };
    const details = [];

    for (const part of ['params', 'query', 'body']) {
      const schema = schemas[part];
      if (!schema) continue;

      const result = schema.safeParse(req[part]);
      if (!result.success) {
        for (const issue of result.error.issues) {
          details.push({
            location: part,
            path: issue.path.join('.'),
            message: issue.message,
          });
        }
      } else {
        validated[part] = result.data;
        if (part === 'body') {
          req.body = result.data;
        }
      }
    }

    if (details.length > 0) {
      return next(
        new BadRequestError('Validation failed ⚠️', {
          code: 'VALIDATION_ERROR',
          details,
        }),
      );
    }

    req.validated = validated;
    return next();
  };
}
