import { app } from './app.js';
import { connectDB, disconnectDB } from './config/db.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { paymentReconciler } from './jobs/reconcilePayments.js';
import { sseRegistry } from './utils/sseRegistry.js';

let server = null;
let stopReconciler = null;
let isShuttingDown = false;

async function shutdown(signal, exitCode = 0) {
  if (isShuttingDown) return;
  isShuttingDown = true;

  logger.info({ signal }, 'Shutting down server gracefully 🛑');

  const forceExitTimer = setTimeout(() => {
    logger.error('Graceful shutdown timed out; forcing exit 🛑');
    process.exit(1);
  }, 10_000);
  forceExitTimer.unref?.();

  try {
    stopReconciler?.();
    sseRegistry.closeAll();

    if (server) {
      await new Promise((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
      logger.info('HTTP server closed 🛑');
    }

    await disconnectDB();
    clearTimeout(forceExitTimer);
    process.exit(exitCode);
  } catch (error) {
    logger.error({ err: error }, 'Error during graceful shutdown ❌');
    clearTimeout(forceExitTimer);
    process.exit(1);
  }
}

async function bootstrap() {
  await connectDB();

  server = app.listen(env.PORT, () => {
    logger.info({ port: env.PORT, env: env.NODE_ENV }, 'School Management System API listening 🚀');
  });

  stopReconciler = paymentReconciler.start();
}

process.on('SIGTERM', () => shutdown('SIGTERM', 0));
process.on('SIGINT', () => shutdown('SIGINT', 0));
process.on('unhandledRejection', (reason) => {
  logger.fatal({ err: reason }, 'Unhandled promise rejection 💥');
  shutdown('unhandledRejection', 1);
});
process.on('uncaughtException', (error) => {
  logger.fatal({ err: error }, 'Uncaught exception 💥');
  shutdown('uncaughtException', 1);
});

bootstrap().catch((error) => {
  logger.fatal({ err: error }, 'Failed to start server ❌');
  process.exit(1);
});
