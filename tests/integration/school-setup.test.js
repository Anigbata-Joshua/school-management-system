import crypto from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createOwnershipGuards } from '../../src/middlewares/authorize.js';
import { createAcademicsController } from '../../src/modules/academics/academics.controller.js';
import { createAcademicsRouters } from '../../src/modules/academics/academics.routes.js';
import { createAcademicsService } from '../../src/modules/academics/academics.service.js';
import { createParentsController } from '../../src/modules/parents/parents.controller.js';
import { createParentsRouter } from '../../src/modules/parents/parents.routes.js';
import { createParentsService } from '../../src/modules/parents/parents.service.js';
import { createStudentsController } from '../../src/modules/students/students.controller.js';
import { createStudentsRouter } from '../../src/modules/students/students.routes.js';
import { createStudentsService } from '../../src/modules/students/students.service.js';
import { createTeachersController } from '../../src/modules/teachers/teachers.controller.js';
import { createTeachersRouter } from '../../src/modules/teachers/teachers.routes.js';
import { createTeachersService } from '../../src/modules/teachers/teachers.service.js';

function applySelect(row, select, db) {
  if (!row || !select) return row ? { ...row } : null;
  const out = {};
  for (const [k, v] of Object.entries(select)) {
    if (v === true) {
      out[k] = row[k];
    } else if (v && typeof v === 'object' && v.select) {
      if (k === 'user') {
        out.user = applySelect(db._tables.users.get(row.userId), v.select, db);
      } else if (k === 'children') {
        out.children = [...db._tables.studentParents.values()]
          .filter((sp) => sp.parentId === row.id)
          .map((sp) => ({
            id: sp.id,
            relationship: sp.relationship,
            student: applySelect(db._tables.students.get(sp.studentId), v.select.student.select, db),
          }));
      } else if (k === 'parents') {
        out.parents = [...db._tables.studentParents.values()]
          .filter((sp) => sp.studentId === row.id)
          .map((sp) => ({
            id: sp.id,
            relationship: sp.relationship,
            parent: applySelect(db._tables.parents.get(sp.parentId), v.select.parent.select, db),
          }));
      }
    }
  }
  return out;
}

function makeTable(map, db, { compositeKey = null } = {}) {
  const matches = (row, where = {}) => {
    for (const [k, val] of Object.entries(where)) {
      if (k === 'OR') {
        if (!val.some((cond) => matches(row, cond))) return false;
        continue;
      }
      if (compositeKey && k === compositeKey.name) {
        for (const [ck, cv] of Object.entries(val)) {
          if (row[ck] !== cv) return false;
        }
        continue;
      }
      if (val && typeof val === 'object' && !(val instanceof Date)) {
        if ('in' in val) {
          if (!val.in.includes(row[k])) return false;
        } else if ('contains' in val) {
          if (!String(row[k] ?? '').toLowerCase().includes(String(val.contains).toLowerCase())) {
            return false;
          }
        }
        continue;
      }
      if (row[k] !== val) return false;
    }
    return true;
  };

  return {
    async create({ data, select }) {
      const now = new Date();
      const row = { id: crypto.randomUUID(), createdAt: now, updatedAt: now, ...data };
      map.set(row.id, row);
      return applySelect(row, select, db);
    },
    async findUnique({ where, select }) {
      for (const row of map.values()) {
        if (matches(row, where)) return applySelect(row, select, db);
      }
      return null;
    },
    async findMany({ where = {}, skip = 0, take, select } = {}) {
      const rows = [...map.values()].filter((r) => matches(r, where));
      const sliced = take !== undefined ? rows.slice(skip, skip + take) : rows.slice(skip);
      return sliced.map((r) => applySelect(r, select, db));
    },
    async count({ where = {} } = {}) {
      return [...map.values()].filter((r) => matches(r, where)).length;
    },
    async update({ where, data, select }) {
      for (const [id, row] of map.entries()) {
        if (matches(row, where)) {
          const updated = { ...row, ...data, updatedAt: new Date() };
          map.set(id, updated);
          return applySelect(updated, select, db);
        }
      }
      throw Object.assign(new Error('Not found'), { code: 'P2025' });
    },
    async updateMany({ where = {}, data }) {
      let count = 0;
      for (const [id, row] of map.entries()) {
        if (matches(row, where)) {
          map.set(id, { ...row, ...data, updatedAt: new Date() });
          count += 1;
        }
      }
      return { count };
    },
    async delete({ where }) {
      for (const [id, row] of map.entries()) {
        if (matches(row, where)) {
          map.delete(id);
          return row;
        }
      }
      throw Object.assign(new Error('Not found'), { code: 'P2025' });
    },
    async deleteMany({ where = {} } = {}) {
      let count = 0;
      for (const [id, row] of map.entries()) {
        if (matches(row, where)) {
          map.delete(id);
          count += 1;
        }
      }
      return { count };
    },
  };
}

function createInMemorySchoolDb() {
  const _tables = {
    users: new Map(),
    refreshTokens: new Map(),
    counters: new Map(),
    sessions: new Map(),
    terms: new Map(),
    teachers: new Map(),
    parents: new Map(),
    students: new Map(),
    studentParents: new Map(),
    classRooms: new Map(),
    subjects: new Map(),
    subjectAssignments: new Map(),
    enrollments: new Map(),
    gradeScales: new Map(),
  };

  const db = {
    _tables,
    user: null,
    refreshToken: null,
    sequenceCounter: {
      async upsert({ where, create, update }) {
        const existing = _tables.counters.get(where.key);
        if (!existing) {
          const row = { ...create };
          _tables.counters.set(where.key, row);
          return row;
        }
        const inc = update.seq?.increment ?? 0n;
        const updated = { ...existing, seq: existing.seq + inc };
        _tables.counters.set(where.key, updated);
        return updated;
      },
    },
    session: null,
    term: null,
    teacher: null,
    parent: null,
    student: null,
    studentParent: null,
    classRoom: null,
    subject: null,
    subjectAssignment: null,
    enrollment: null,
    gradeScale: null,
    async $transaction(fn) {
      return fn(db);
    },
  };

  db.user = makeTable(_tables.users, db);
  db.refreshToken = makeTable(_tables.refreshTokens, db);
  db.session = makeTable(_tables.sessions, db);
  db.term = makeTable(_tables.terms, db);
  db.teacher = makeTable(_tables.teachers, db);
  db.parent = makeTable(_tables.parents, db);
  db.student = makeTable(_tables.students, db);
  db.studentParent = makeTable(_tables.studentParents, db, {
    compositeKey: { name: 'studentId_parentId' },
  });
  db.classRoom = makeTable(_tables.classRooms, db);
  db.subject = makeTable(_tables.subjects, db);
  db.subjectAssignment = makeTable(_tables.subjectAssignments, db);
  db.enrollment = makeTable(_tables.enrollments, db, {
    compositeKey: { name: 'studentId_termId' },
  });
  db.gradeScale = makeTable(_tables.gradeScales, db);

  return db;
}

describe('School Setup & People (Phase 3)', () => {
  let db;
  let app;
  let currentUser;

  const fakeAuthenticate = (req, _res, next) => {
    req.user = currentUser;
    next();
  };

  beforeEach(() => {
    db = createInMemorySchoolDb();
    currentUser = { id: 'admin-user-1', role: 'ADMIN', isActive: true };

    const academicsRouters = createAcademicsRouters({
      controller: createAcademicsController(createAcademicsService(db)),
      authenticate: fakeAuthenticate,
    });
    const teachersRouter = createTeachersRouter({
      controller: createTeachersController(createTeachersService(db)),
      authenticate: fakeAuthenticate,
    });
    const parentsRouter = createParentsRouter({
      controller: createParentsController(createParentsService(db)),
      authenticate: fakeAuthenticate,
    });
    const studentsRouter = createStudentsRouter({
      controller: createStudentsController(createStudentsService(db)),
      authenticate: fakeAuthenticate,
    });
    const guards = createOwnershipGuards(db);

    app = createApp({
      pingDb: async () => true,
      extraRoutes: (expressApp) => {
        const base = '/test-api/v1';
        expressApp.use(`${base}/sessions`, academicsRouters.sessions);
        expressApp.use(`${base}/terms`, academicsRouters.terms);
        expressApp.use(`${base}/classes`, academicsRouters.classes);
        expressApp.use(`${base}/subjects`, academicsRouters.subjects);
        expressApp.use(`${base}/subject-assignments`, academicsRouters.subjectAssignments);
        expressApp.use(`${base}/enrollments`, academicsRouters.enrollments);
        expressApp.use(`${base}/grade-scale`, academicsRouters.gradeScale);
        expressApp.use(`${base}/teachers`, teachersRouter);
        expressApp.use(`${base}/parents`, parentsRouter);
        expressApp.use(`${base}/students`, studentsRouter);

        // Guard verification route
        expressApp.get(
          `${base}/_guard/class/:classRoomId`,
          fakeAuthenticate,
          guards.requireClassTeacherOrAdmin((req) => req.params.classRoomId),
          (_req, res) => res.json({ ok: true }),
        );
      },
    });
  });

  it('returns 200 with empty array and pagination metadata for empty list endpoints', async () => {
    const res = await request(app).get('/test-api/v1/students');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data).toEqual([]);
    expect(res.body.meta).toEqual({
      page: 1,
      limit: 20,
      total: 0,
      totalPages: 0,
      hasNextPage: false,
      hasPrevPage: false,
    });
  });

  it('enforces single-active isCurrent for sessions and terms', async () => {
    const s1 = await request(app).post('/test-api/v1/sessions').send({
      name: '2025/2026',
      startDate: '2025-09-08',
      endDate: '2026-07-24',
      isCurrent: true,
    });
    expect(s1.status).toBe(201);

    const s2 = await request(app).post('/test-api/v1/sessions').send({
      name: '2026/2027',
      startDate: '2026-09-07',
      endDate: '2027-07-23',
      isCurrent: true,
    });
    expect(s2.status).toBe(201);

    const sessions = await request(app).get('/test-api/v1/sessions');
    const currentSessions = sessions.body.data.filter((s) => s.isCurrent);
    expect(currentSessions.length).toBe(1);
    expect(currentSessions[0].id).toBe(s2.body.data.id);

    const t1 = await request(app).post('/test-api/v1/terms').send({
      sessionId: s2.body.data.id,
      name: 'First Term',
      number: 1,
      startDate: '2026-09-07',
      endDate: '2026-12-18',
      feeDeadline: '2026-10-15',
      minPartPaymentKobo: 500000,
      isCurrent: true,
    });
    expect(t1.status).toBe(201);
    expect(t1.body.data.minPartPaymentKobo).toBe(500000);

    const t2 = await request(app).post('/test-api/v1/terms').send({
      sessionId: s2.body.data.id,
      name: 'Second Term',
      number: 2,
      startDate: '2027-01-11',
      endDate: '2027-04-09',
      feeDeadline: '2027-02-15',
      minPartPaymentKobo: 500000,
      isCurrent: false,
    });
    expect(t2.status).toBe(201);

    const activate = await request(app).patch(`/test-api/v1/terms/${t2.body.data.id}/activate`);
    expect(activate.status).toBe(200);

    const terms = await request(app).get('/test-api/v1/terms');
    const currentTerms = terms.body.data.filter((t) => t.isCurrent);
    expect(currentTerms.length).toBe(1);
    expect(currentTerms[0].id).toBe(t2.body.data.id);
  });

  it('sets up people, auto-generates admission numbers, validates compatibility, links parents, and prevents duplicate enrollment', async () => {
    // 1. Session + Term
    const session = (
      await request(app).post('/test-api/v1/sessions').send({
        name: '2026/2027',
        startDate: '2026-09-07',
        endDate: '2027-07-23',
        isCurrent: true,
      })
    ).body.data;
    const term = (
      await request(app).post('/test-api/v1/terms').send({
        sessionId: session.id,
        name: 'First Term',
        number: 1,
        startDate: '2026-09-07',
        endDate: '2026-12-18',
        feeDeadline: '2026-10-15',
        isCurrent: true,
      })
    ).body.data;

    // 2. Teacher + duplicate phone check
    const teacherRes = await request(app).post('/test-api/v1/teachers').send({
      email: 'ada@school.edu.ng',
      password: 'Password123!',
      fullName: 'Ada Okafor',
      phone: '08012345678',
    });
    expect(teacherRes.status).toBe(201);
    expect(teacherRes.body.data.user.passwordHash).toBeUndefined();

    const dupTeacher = await request(app).post('/test-api/v1/teachers').send({
      email: 'other@school.edu.ng',
      password: 'Password123!',
      fullName: 'Other Teacher',
      phone: '08012345678',
    });
    expect(dupTeacher.status).toBe(409);

    const otherTeacher = (
      await request(app).post('/test-api/v1/teachers').send({
        email: 'ben@school.edu.ng',
        password: 'Password123!',
        fullName: 'Ben Bello',
        phone: '08098765432',
      })
    ).body.data;

    // 3. Parent
    const parent = (
      await request(app).post('/test-api/v1/parents').send({
        email: 'parent@example.com',
        password: 'Password123!',
        fullName: 'Ngozi Eze',
        phone: '08055551111',
      })
    ).body.data;

    // 4. Student with auto-generated admission number & no email
    const studentRes = await request(app).post('/test-api/v1/students').send({
      password: 'Password123!',
      firstName: 'Chidi',
      lastName: 'Eze',
      gender: 'MALE',
      dob: '2012-04-10',
    });
    expect(studentRes.status).toBe(201);
    expect(studentRes.body.data.admissionNumber).toMatch(/^SCH-\d{4}-0001$/);
    expect(studentRes.body.data.user.email).toBeNull();
    expect(studentRes.body.data.user.passwordHash).toBeUndefined();
    const student = studentRes.body.data;

    // Link parent to student
    const linkRes = await request(app)
      .post(`/test-api/v1/students/${student.id}/parents`)
      .send({ parentId: parent.id, relationship: 'MOTHER' });
    expect(linkRes.status).toBe(201);

    // 5. Classroom + Subject compatibility
    const ssArt = (
      await request(app).post('/test-api/v1/classes').send({
        name: 'SS 1 Art',
        level: 'SS1',
        stream: 'ART',
        classTeacherId: teacherRes.body.data.id,
      })
    ).body.data;

    const physics = (
      await request(app).post('/test-api/v1/subjects').send({
        name: 'Physics',
        code: 'phy',
        stream: 'SCIENCE',
        levelGroup: 'SS',
      })
    ).body.data;
    expect(physics.code).toBe('PHY');

    const lit = (
      await request(app).post('/test-api/v1/subjects').send({
        name: 'Literature',
        code: 'lit',
        stream: 'ART',
        levelGroup: 'SS',
      })
    ).body.data;

    const badAssign = await request(app).post('/test-api/v1/subject-assignments').send({
      classRoomId: ssArt.id,
      subjectId: physics.id,
      teacherId: teacherRes.body.data.id,
      termId: term.id,
    });
    expect(badAssign.status).toBe(400);
    expect(badAssign.body.error.code).toBe('SUBJECT_INCOMPATIBLE_WITH_CLASS');

    const goodAssign = await request(app).post('/test-api/v1/subject-assignments').send({
      classRoomId: ssArt.id,
      subjectId: lit.id,
      teacherId: otherTeacher.id,
      termId: term.id,
    });
    expect(goodAssign.status).toBe(201);

    // 6. Enrollment uniqueness + bulk enrollment skip
    const enroll1 = await request(app).post('/test-api/v1/enrollments').send({
      studentId: student.id,
      classRoomId: ssArt.id,
      termId: term.id,
    });
    expect(enroll1.status).toBe(201);

    const enrollDup = await request(app).post('/test-api/v1/enrollments').send({
      studentId: student.id,
      classRoomId: ssArt.id,
      termId: term.id,
    });
    expect(enrollDup.status).toBe(409);

    const bulkRes = await request(app).post('/test-api/v1/enrollments/bulk').send({
      studentIds: [student.id],
      classRoomId: ssArt.id,
      termId: term.id,
    });
    expect(bulkRes.status).toBe(201);
    expect(bulkRes.body.data.createdCount).toBe(0);
    expect(bulkRes.body.data.skippedStudentIds).toEqual([student.id]);

    // 7. Class teacher ownership guard check
    currentUser = { id: teacherRes.body.data.userId, role: 'TEACHER', isActive: true };
    const ctOk = await request(app).get(`/test-api/v1/_guard/class/${ssArt.id}`);
    expect(ctOk.status).toBe(200);

    currentUser = { id: otherTeacher.userId, role: 'TEACHER', isActive: true };
    const stBlocked = await request(app).get(`/test-api/v1/_guard/class/${ssArt.id}`);
    expect(stBlocked.status).toBe(403);
    expect(stBlocked.body.error.code).toBe('NOT_CLASS_TEACHER');

    // 8. Scoped student read for linked parent
    currentUser = { id: parent.userId, role: 'PARENT', isActive: true };
    const parentReadOk = await request(app).get(`/test-api/v1/students/${student.id}`);
    expect(parentReadOk.status).toBe(200);

    // 9. Grade scale replace
    currentUser = { id: 'admin-user-1', role: 'ADMIN', isActive: true };
    const gsRes = await request(app)
      .put('/test-api/v1/grade-scale')
      .send({
        bands: [
          { minScore: 0, maxScore: 49, grade: 'f', remark: 'Fail' },
          { minScore: 50, maxScore: 100, grade: 'a', remark: 'Pass' },
        ],
      });
    expect(gsRes.status).toBe(200);
    expect(gsRes.body.data.length).toBe(2);
  });
});
