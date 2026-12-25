import { rateLimit } from 'express-rate-limit';

function rateLimitHandler(req, res) {
  return res.status(429).json({
    success: false,
    error: {
      code: 'TOO_MANY_REQUESTS',
      message: 'Too many requests, please try again later⏰',
      details: null,
    },
    requestId: req.id ?? null,
  });
}

function createLimiter({ windowMs, limit }) {
  return rateLimit({
    windowMs,
    limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: rateLimitHandler,
  });
}

export const apiLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 300,
});

export const authLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 10,
});

export const paymentLimiter = createLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
});
