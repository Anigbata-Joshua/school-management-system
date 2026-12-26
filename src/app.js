import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import { API_PREFIX, PAYSTACK_WEBHOOK_PATH } from './config/constants.js';
import { pingDB } from './config/db.js';
import { env } from './config/env.js';
import { errorHandler } from './errors/errorHandler.js';
import { ForbiddenError } from './errors/httpErrors.js';
import { notFound } from './middlewares/notFound.js';
import { apiLimiter } from './middlewares/rateLimit.js';
import { httpLogger, requestId } from './middlewares/requestId.js';
import paystackWebhookRouter from './modules/webhooks/paystack.webhook.js';
import apiRouter from './routes/index.js';

function createCorsOptions() {
  const allowlist = new Set(env.CORS_ORIGINS);
  return {
    origin(origin, callback) {
      // Allow non-browser / same-origin requests with no Origin header
      if (!origin) return callback(null, true);
      if (allowlist.has(origin)) return callback(null, true);
      return callback(
        new ForbiddenError('Origin is not allowed by CORS policy', { code: 'CORS_FORBIDDEN' }),
      );
    },
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Request-Id'],
    exposedHeaders: ['X-Request-Id'],
  };
}

export function createApp({
  pingDb = pingDB,
  webhookRouter = paystackWebhookRouter,
  extraRoutes = null,
} = {}) {
  const app = express();

  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors(createCorsOptions()));
  app.use(requestId);
  app.use(httpLogger);

  // Paystack webhook MUST be mounted before express.json() so signature
  // verification receives the exact unmodified raw request body.
  if (webhookRouter) {
    app.use(PAYSTACK_WEBHOOK_PATH, express.raw({ type: 'application/json', limit: '1mb' }), webhookRouter);
  }

  app.use(express.json({ limit: '1mb' }));
  app.use(express.urlencoded({ extended: true, limit: '1mb' }));
  app.use(cookieParser());

  app.get('/health', async (req, res) => {
    let database = 'up';
    let statusCode = 200;

    try {
      await pingDb();
    } catch {
      database = 'down';
      statusCode = 503;
    }

    return res.status(statusCode).json({
      success: statusCode === 200,
      message: statusCode === 200 ? 'OK' : 'Service degraded',
      data: {
        status: statusCode === 200 ? 'healthy' : 'degraded',
        database,
        uptimeSeconds: Math.floor(process.uptime()),
        timestamp: new Date().toISOString(),
      },
      requestId: req.id ?? null,
    });
  });

  app.use(API_PREFIX, apiLimiter, apiRouter);

  if (extraRoutes) {
    extraRoutes(app);
  }

  app.use(notFound);
  app.use(errorHandler);

  return app;
}

export const app = createApp();
export default app;
