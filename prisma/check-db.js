import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../src/generated/prisma/index.js';

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('DATABASE_URL is not set in .env');
  process.exit(1);
}

const parsed = new URL(databaseUrl);
const adapter = new PrismaMariaDb({
  host: parsed.hostname,
  port: Number(parsed.port) || 3306,
  user: decodeURIComponent(parsed.username),
  password: decodeURIComponent(parsed.password),
  database: parsed.pathname.replace(/^\//, ''),
  connectionLimit: 2,
});

const prisma = new PrismaClient({ adapter });

try {
  const rows = await prisma.$queryRaw`
    SELECT
      VERSION() AS version,
      DATABASE() AS db_name,
      @@character_set_database AS charset,
      @@collation_database AS collation
  `;
  console.log('MySQL connection OK:', rows[0]);
} catch (error) {
  console.error('MySQL connection failed:', error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
