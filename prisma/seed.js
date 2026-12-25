import 'dotenv/config';
import { PrismaMariaDb } from '@prisma/adapter-mariadb';
import { PrismaClient } from '../src/generated/prisma/index.js';
import { hashPassword } from '../src/utils/password.js';

const databaseUrl = process.env.DATABASE_URL;
const adminEmail = process.env.ADMIN_SEED_EMAIL?.trim().toLowerCase();
const adminPassword = process.env.ADMIN_SEED_PASSWORD;

if (!databaseUrl) {
  console.error('DATABASE_URL is required to run seed.');
  process.exit(1);
}

if (!adminEmail || !adminPassword) {
  console.error('ADMIN_SEED_EMAIL and ADMIN_SEED_PASSWORD are required to seed the Admin account.');
  process.exit(1);
}

if (adminPassword.length < 8) {
  console.error('ADMIN_SEED_PASSWORD must be at least 8 characters.');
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
  const passwordHash = await hashPassword(adminPassword);

  const admin = await prisma.user.upsert({
    where: { loginId: adminEmail },
    update: {},
    create: {
      loginId: adminEmail,
      email: adminEmail,
      passwordHash,
      role: 'ADMIN',
      isActive: true,
    },
    select: {
      id: true,
      loginId: true,
      email: true,
      role: true,
      isActive: true,
    },
  });

  console.log('Seed complete. Admin account ready:', admin);
} catch (error) {
  console.error('Seed failed:', error.message);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
