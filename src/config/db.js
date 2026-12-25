import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../generated/prisma/index.js';
import { env } from './env.js';
import { logger } from './logger.js';

function createMariaDbAdapter(databaseUrl) {
  const parsed = new URL(databaseUrl);
  return new PrismaMariaDb({
    host: parsed.hostname,
    port: Number(parsed.port) || 3306,
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.replace(/^\//, ''),
    connectionLimit: 10,
  });
}

function createPrismaClient() {
  const adapter = createMariaDbAdapter(env.DATABASE_URL);
  const client = new PrismaClient({
    adapter,
    log: [
      { emit: 'event', level: 'error' },
      { emit: 'event', level: 'warn' },
    ],
  });

  client.$on('error', (event) => {
    logger.error({ prismaEvent: event }, 'Prisma database error ❌');
  });

  client.$on('warn', (event) => {
    logger.warn({ prismaEvent: event }, 'Prisma database warning ⚠️');
  });

  return client;
}

const globalForPrisma = globalThis;
export const prisma = globalForPrisma.__smsPrisma ?? createPrismaClient();

if (env.NODE_ENV !== 'production') {
  globalForPrisma.__smsPrisma = prisma;
}

export async function pingDB() {
  await prisma.$queryRaw`SELECT 1`;
  return true;
}

export async function connectDB() {
  await pingDB();
  logger.info('Connected to MySQL database via Prisma 🟢');
}

export async function disconnectDB() {
  await prisma.$disconnect();
  logger.info('Disconnected from MySQL database 🔴');
}
