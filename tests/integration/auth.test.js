import crypto from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createAuthenticate } from '../../src/middlewares/authenticate.js';
import { createAuthController } from '../../src/modules/auth/auth.controller.js';
import { createAuthRouter } from '../../src/modules/auth/auth.routes.js';
import { createAuthService } from '../../src/modules/auth/auth.service.js';
import { createUsersController } from '../../src/modules/users/users.controller.js';
import { createUsersRouter } from '../../src/modules/users/users.routes.js';
import { createUsersService } from '../../src/modules/users/users.service.js';
import { hashPassword } from '../../src/utils/password.js';

function applySelect(row, select) {
  if (!row || !select) return row ? { ...row } : null;
  const result = {};
  for (const [key, include] of Object.entries(select)) {
    if (include) result[key] = row[key];
  }
  return result;
}

function createInMemoryDb() {
  const users = new Map();
  const refreshTokens = new Map();

  const db = {
    _users: users,
    _refreshTokens: refreshTokens,
    user: {
      async findUnique({ where, select }) {
        let found = null;
        if (where.id !== undefined) {
          found = users.get(where.id) ?? null;
        } else if (where.loginId !== undefined) {
          for (const u of users.values()) {
            if (u.loginId === where.loginId) {
              found = u;
              break;
            }
          }
        }
        return applySelect(found, select);
      },
      async update({ where, data, select }) {
        const user = users.get(where.id);
        if (!user) throw Object.assign(new Error('Not found'), { code: 'P2025' });
        const updated = { ...user, ...data, updatedAt: new Date() };
        users.set(user.id, updated);
        return applySelect(updated, select);
      },
    },
    refreshToken: {
      async create({ data }) {
        const row = {
          id: crypto.randomUUID(),
          revokedAt: null,
          createdAt: new Date(),
          ...data,
        };
        refreshTokens.set(row.id, row);
        return { ...row };
      },
      async findUnique({ where, include }) {
        let found = null;
        for (const t of refreshTokens.values()) {
          if (where.tokenHash !== undefined && t.tokenHash === where.tokenHash) {
            found = t;
            break;
          }
        }
        if (!found) return null;
        const result = { ...found };
        if (include?.user) {
          const user = users.get(found.userId);
          result.user = applySelect(user, include.user.select);
        }
        return result;
      },
      async updateMany({ where, data }) {
        let count = 0;
        for (const [id, t] of refreshTokens.entries()) {
          const matchId = where.id === undefined || t.id === where.id;
          const matchUser = where.userId === undefined || t.userId === where.userId;
          const matchHash = where.tokenHash === undefined || t.tokenHash === where.tokenHash;
          const matchRevoked =
            where.revokedAt === undefined ||
            (where.revokedAt === null ? t.revokedAt === null : t.revokedAt === where.revokedAt);

          if (matchId && matchUser && matchHash && matchRevoked) {
            refreshTokens.set(id, { ...t, ...data });
            count += 1;
          }
        }
        return { count };
      },
    },
    async $transaction(fn) {
      return fn(db);
    },
  };

  return db;
}

describe('Auth & RBAC (Phase 2)', () => {
  let db;
  let app;
  let adminId;
  let studentId;
  let teacherId;

  beforeEach(async () => {
    db = createInMemoryDb();
    adminId = crypto.randomUUID();
    studentId = crypto.randomUUID();
    teacherId = crypto.randomUUID();

    const adminHash = await hashPassword('AdminPass123!');
    const studentHash = await hashPassword('StudentPass123!');
    const teacherHash = await hashPassword('TeacherPass123!');
    const now = new Date();

    db._users.set(adminId, {
      id: adminId,
      loginId: 'admin@school.edu.ng',
      email: 'admin@school.edu.ng',
      passwordHash: adminHash,
      role: 'ADMIN',
      isActive: true,
      passwordChangedAt: null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    });

    db._users.set(studentId, {
      id: studentId,
      loginId: 'SCH-2026-0001',
      email: null,
      passwordHash: studentHash,
      role: 'STUDENT',
      isActive: true,
      passwordChangedAt: null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    });

    db._users.set(teacherId, {
      id: teacherId,
      loginId: 'teacher@school.edu.ng',
      email: 'teacher@school.edu.ng',
      passwordHash: teacherHash,
      role: 'TEACHER',
      isActive: true,
      passwordChangedAt: null,
      lastLoginAt: null,
      createdAt: now,
      updatedAt: now,
    });

    const authenticate = createAuthenticate(db);
    const authService = createAuthService(db);
    const authController = createAuthController(authService);
    const usersService = createUsersService(db);
    const usersController = createUsersController(usersService);

    const testLoginLimiter = rateLimit({
      windowMs: 60_000,
      limit: 50,
      standardHeaders: 'draft-8',
      legacyHeaders: false,
    });

    app = createApp({
      pingDb: async () => true,
      extraRoutes: (expressApp) => {
        expressApp.use(
          '/test-api/v1/auth',
          createAuthRouter({
            controller: authController,
            authenticate,
            loginLimiter: testLoginLimiter,
          }),
        );
        expressApp.use(
          '/test-api/v1/users',
          createUsersRouter({
            controller: usersController,
            authenticate,
          }),
        );
      },
    });
  });

  it('logs in Admin with normalized email, rotates refresh tokens, and logs out', async () => {
    const loginRes = await request(app)
      .post('/test-api/v1/auth/login')
      .send({ loginId: '  ADMIN@School.edu.ng ', password: 'AdminPass123!' });

    expect(loginRes.status).toBe(200);
    expect(loginRes.body.data.user.role).toBe('ADMIN');
    expect(loginRes.body.data.user.passwordHash).toBeUndefined();
    const { accessToken, refreshToken } = loginRes.body.data;

    // Access protected /me
    const meRes = await request(app)
      .get('/test-api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.loginId).toBe('admin@school.edu.ng');
    expect(meRes.body.data.user.passwordHash).toBeUndefined();

    // Rotate refresh token
    const refreshRes = await request(app)
      .post('/test-api/v1/auth/refresh')
      .send({ refreshToken });
    expect(refreshRes.status).toBe(200);
    const rotatedRefresh = refreshRes.body.data.refreshToken;
    expect(rotatedRefresh).not.toBe(refreshToken);

    // Reusing old refresh token must fail
    const reuseRes = await request(app)
      .post('/test-api/v1/auth/refresh')
      .send({ refreshToken });
    expect(reuseRes.status).toBe(401);

    // Logout revokes the rotated refresh token
    const logoutRes = await request(app)
      .post('/test-api/v1/auth/logout')
      .send({ refreshToken: rotatedRefresh });
    expect(logoutRes.status).toBe(200);

    const afterLogoutRes = await request(app)
      .post('/test-api/v1/auth/refresh')
      .send({ refreshToken: rotatedRefresh });
    expect(afterLogoutRes.status).toBe(401);
  });

  it('allows Student login with admissionNumber and no email', async () => {
    const res = await request(app)
      .post('/test-api/v1/auth/login')
      .send({ loginId: 'SCH-2026-0001', password: 'StudentPass123!' });

    expect(res.status).toBe(200);
    expect(res.body.data.user.role).toBe('STUDENT');
    expect(res.body.data.user.email).toBeNull();
    expect(res.body.data.user.passwordHash).toBeUndefined();
  });

  it('changes password and invalidates existing access and refresh tokens immediately', async () => {
    const loginRes = await request(app)
      .post('/test-api/v1/auth/login')
      .send({ loginId: 'teacher@school.edu.ng', password: 'TeacherPass123!' });
    const { accessToken, refreshToken } = loginRes.body.data;

    const wrongRes = await request(app)
      .patch('/test-api/v1/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ currentPassword: 'WrongPassword!', newPassword: 'NewTeacherPass456!' });
    expect(wrongRes.status).toBe(401);

    const changeRes = await request(app)
      .patch('/test-api/v1/auth/change-password')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ currentPassword: 'TeacherPass123!', newPassword: 'NewTeacherPass456!' });
    expect(changeRes.status).toBe(200);

    // Old access token rejected immediately
    const oldMeRes = await request(app)
      .get('/test-api/v1/auth/me')
      .set('Authorization', `Bearer ${accessToken}`);
    expect(oldMeRes.status).toBe(401);
    expect(oldMeRes.body.error.code).toBe('TOKEN_INVALIDATED');

    // Old refresh token rejected
    const oldRefreshRes = await request(app)
      .post('/test-api/v1/auth/refresh')
      .send({ refreshToken });
    expect(oldRefreshRes.status).toBe(401);

    // Login with new password succeeds and new access token works immediately
    const reloginRes = await request(app)
      .post('/test-api/v1/auth/login')
      .send({ loginId: 'teacher@school.edu.ng', password: 'NewTeacherPass456!' });
    expect(reloginRes.status).toBe(200);

    const newMeRes = await request(app)
      .get('/test-api/v1/auth/me')
      .set('Authorization', `Bearer ${reloginRes.body.data.accessToken}`);
    expect(newMeRes.status).toBe(200);
  });

  it('enforces RBAC on /users/:id/status and immediately blocks deactivated users', async () => {
    const adminLogin = await request(app)
      .post('/test-api/v1/auth/login')
      .send({ loginId: 'admin@school.edu.ng', password: 'AdminPass123!' });
    const studentLogin = await request(app)
      .post('/test-api/v1/auth/login')
      .send({ loginId: 'SCH-2026-0001', password: 'StudentPass123!' });

    const adminToken = adminLogin.body.data.accessToken;
    const studentToken = studentLogin.body.data.accessToken;
    const studentRefresh = studentLogin.body.data.refreshToken;

    // Non-admin blocked
    const forbiddenRes = await request(app)
      .patch(`/test-api/v1/users/${teacherId}/status`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ isActive: false });
    expect(forbiddenRes.status).toBe(403);

    // Admin cannot deactivate self
    const selfDeactivateRes = await request(app)
      .patch(`/test-api/v1/users/${adminId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(selfDeactivateRes.status).toBe(400);
    expect(selfDeactivateRes.body.error.code).toBe('CANNOT_DEACTIVATE_SELF');

    // Admin deactivates student
    const deactivateRes = await request(app)
      .patch(`/test-api/v1/users/${studentId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false });
    expect(deactivateRes.status).toBe(200);
    expect(deactivateRes.body.data.user.isActive).toBe(false);
    expect(deactivateRes.body.data.user.passwordHash).toBeUndefined();

    // Student immediately blocked on /me, /refresh, and /login
    const blockedMe = await request(app)
      .get('/test-api/v1/auth/me')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(blockedMe.status).toBe(403);
    expect(blockedMe.body.error.code).toBe('ACCOUNT_DEACTIVATED');

    const blockedRefresh = await request(app)
      .post('/test-api/v1/auth/refresh')
      .send({ refreshToken: studentRefresh });
    expect(blockedRefresh.status).toBe(401);

    const blockedLogin = await request(app)
      .post('/test-api/v1/auth/login')
      .send({ loginId: 'SCH-2026-0001', password: 'StudentPass123!' });
    expect(blockedLogin.status).toBe(403);
  });

  it('rejects missing token on protected routes and invalid credentials on login', async () => {
    const noTokenRes = await request(app).get('/test-api/v1/auth/me');
    expect(noTokenRes.status).toBe(401);

    const badLoginRes = await request(app)
      .post('/test-api/v1/auth/login')
      .send({ loginId: 'nobody@school.edu.ng', password: 'WrongPassword1!' });
    expect(badLoginRes.status).toBe(401);
    expect(badLoginRes.body.error.code).toBe('INVALID_CREDENTIALS');
  });
});
