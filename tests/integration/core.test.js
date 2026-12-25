import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { createApp } from '../../src/app.js';
import { validate } from '../../src/middlewares/validate.js';
import { sendSuccess } from '../../src/utils/apiResponse.js';

describe('Core Express app (Phase 1)', () => {
  const testApp = createApp({
    pingDb: async () => true,
    extraRoutes: (app) => {
      app.post(
        '/_test/validate',
        validate({
          query: z.object({ page: z.coerce.number().int().positive().default(1) }),
          body: z.object({ email: z.email(), name: z.string().min(2) }),
        }),
        (req, res) =>
          sendSuccess(res, {
            data: { body: req.body, query: req.validated.query },
          }),
      );

      app.get('/_test/prisma-conflict', () => {
        const err = new Error('Unique constraint failed');
        err.code = 'P2002';
        err.meta = { target: ['email'] };
        throw err;
      });

      app.get('/_test/unknown-error', () => {
        throw new Error('sensitive internal stack detail');
      });
    },
  });

  it('returns 200 on GET /health when database ping succeeds', async () => {
    const res = await request(testApp).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('healthy');
    expect(res.body.data.database).toBe('up');
    expect(res.body.requestId).toBeTruthy();
    expect(res.headers['x-request-id']).toBe(res.body.requestId);
  });

  it('returns 503 degraded on GET /health when database ping fails', async () => {
    const degradedApp = createApp({
      pingDb: async () => {
        throw new Error('ECONNREFUSED');
      },
    });
    const res = await request(degradedApp).get('/health');
    expect(res.status).toBe(503);
    expect(res.body.success).toBe(false);
    expect(res.body.data.database).toBe('down');
  });

  it('returns standard 404 envelope with requestId for unknown routes', async () => {
    const res = await request(testApp)
      .get('/api/v1/does-not-exist')
      .set('X-Request-Id', 'req-test-404');
    expect(res.status).toBe(404);
    expect(res.body).toEqual({
      success: false,
      error: {
        code: 'ROUTE_NOT_FOUND',
        message: 'Route not found: GET /api/v1/does-not-exist',
        details: null,
      },
      requestId: 'req-test-404',
    });
  });

  it('validates body and query with Zod and strips unknown fields (Express 5 safe)', async () => {
    const badRes = await request(testApp).post('/_test/validate').send({ email: 'bad', name: 'A' });
    expect(badRes.status).toBe(400);
    expect(badRes.body.success).toBe(false);
    expect(badRes.body.error.code).toBe('VALIDATION_ERROR');
    expect(badRes.body.error.details.length).toBe(2);

    const okRes = await request(testApp)
      .post('/_test/validate?page=2')
      .send({ email: 'teacher@school.edu.ng', name: 'Ada', role: 'ADMIN' });
    expect(okRes.status).toBe(200);
    expect(okRes.body.data).toEqual({
      body: { email: 'teacher@school.edu.ng', name: 'Ada' },
      query: { page: 2 },
    });
  });

  it('returns standard 400 on malformed JSON', async () => {
    const res = await request(testApp)
      .post('/_test/validate')
      .set('Content-Type', 'application/json')
      .send('{ invalid json');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_JSON');
  });

  it('maps Prisma P2002 to 409 and hides unknown 500 error details', async () => {
    const conflictRes = await request(testApp).get('/_test/prisma-conflict');
    expect(conflictRes.status).toBe(409);
    expect(conflictRes.body.error.code).toBe('CONFLICT');

    const serverErrRes = await request(testApp).get('/_test/unknown-error');
    expect(serverErrRes.status).toBe(500);
    expect(serverErrRes.body.error.code).toBe('INTERNAL_ERROR');
    expect(serverErrRes.body.error.message).toBe('An unexpected error occurred');
  });
});
