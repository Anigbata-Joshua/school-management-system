import { describe, expect, it } from 'vitest';
import { loadEnv } from '../../src/config/env.js';

const validEnv = {
  NODE_ENV: 'test',
  PORT: '4000',
  LOG_LEVEL: 'silent',
  DATABASE_URL: 'mysql://root:secret@localhost:3306/school_management',
  CORS_ORIGINS: 'http://localhost:3000, https://portal.school.edu.ng ',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  PAYSTACK_SECRET_KEY: 'sk_test_123',
  PAYSTACK_WEBHOOK_SECRET: 'whsec_123',
  PAYSTACK_BASE_URL: 'https://api.paystack.co',
};

describe('loadEnv', () => {
  it('parses valid environment config and trims CORS origins', () => {
    const config = loadEnv(validEnv);
    expect(config.PORT).toBe(4000);
    expect(config.CORS_ORIGINS).toEqual(['http://localhost:3000', 'https://portal.school.edu.ng']);
    expect(config.JWT_ACCESS_TTL).toBe('15m');
    expect(config.JWT_REFRESH_TTL).toBe('7d');
    expect(Object.isFrozen(config)).toBe(true);
  });

  it('fails fast when required env vars are missing', () => {
    expect(() => loadEnv({})).toThrow(/Invalid environment configuration/);
  });

  it('rejects non-mysql DATABASE_URL and short JWT secrets', () => {
    expect(() =>
      loadEnv({
        ...validEnv,
        DATABASE_URL: 'mongodb://localhost:27017/sms',
        JWT_ACCESS_SECRET: 'too-short',
      }),
    ).toThrow(/DATABASE_URL|JWT_ACCESS_SECRET/);
  });
});
