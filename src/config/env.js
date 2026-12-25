import 'dotenv/config';
import { z } from 'zod';

const mysqlUrlSchema = z
  .string()
  .min(1, 'DATABASE_URL is required')
  .refine(
    (value) => {
      try {
        const parsed = new URL(value);
        return (
          (parsed.protocol === 'mysql:' || parsed.protocol === 'mysqls:') &&
          Boolean(parsed.hostname) &&
          parsed.pathname.length > 1
        );
      } catch {
        return false;
      }
    },
    { message: 'DATABASE_URL must be a valid mysql:// URL including a database name' },
  );

const corsOriginsSchema = z
  .string()
  .default('')
  .transform((value) =>
    value
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean),
  );

export const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(5000),
  LOG_LEVEL: z
    .enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'])
    .default('info'),

  DATABASE_URL: mysqlUrlSchema,

  CORS_ORIGINS: corsOriginsSchema,

  JWT_ACCESS_SECRET: z.string().min(32, 'JWT_ACCESS_SECRET must be at least 32 characters'),
  JWT_REFRESH_SECRET: z.string().min(32, 'JWT_REFRESH_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL: z.string().min(1).default('15m'),
  JWT_REFRESH_TTL: z.string().min(1).default('7d'),

  PAYSTACK_SECRET_KEY: z.string().min(1, 'PAYSTACK_SECRET_KEY is required'),
  PAYSTACK_WEBHOOK_SECRET: z.string().min(1, 'PAYSTACK_WEBHOOK_SECRET is required'),
  PAYSTACK_BASE_URL: z.url('PAYSTACK_BASE_URL must be a valid URL').default('https://api.paystack.co'),

  ADMIN_SEED_EMAIL: z.email('ADMIN_SEED_EMAIL must be a valid email').optional(),
  ADMIN_SEED_PASSWORD: z
    .string()
    .min(8, 'ADMIN_SEED_PASSWORD must be at least 8 characters')
    .optional(),
});

export function loadEnv(source = process.env) {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return Object.freeze(result.data);
}

export const env = loadEnv();
