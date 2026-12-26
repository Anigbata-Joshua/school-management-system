import crypto from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createOwnershipGuards } from '../../src/middlewares/authorize.js';
import { createAttendanceController } from '../../src/modules/attendance/attendance.controller.js';
import { createAttendanceRouter } from '../../src/modules/attendance/attendance.routes.js';
import { createAttendanceService } from '../../src/modules/attendance/attendance.service.js';
import { createScoresController } from '../../src/modules/scores/scores.controller.js';
import { createScoresRouter } from '../../src/modules/scores/scores.routes.js';
import { createScoresService } from '../../src/modules/scores/scores.service.js';

function applySelect(row, select) {
  if (!row || !select) return row ? { ...row } : null;
  const out = {};
  for (const [k, v] of Object.entries(select)) {
    if (v) out[k] = row[k];
  }
  return out;
}

function sameValue(a, b) {
  if (a instanceof Date && b instanceof Date) return a.getTime() === b.getTime();
  return a === b;
}

function makeTable(map, { compositeKey = null } = {}) {
  const matches = (row, where = {}) => {
    for (const [k, val] of Object.entries(where)) {
      if (compositeKey && k === compositeKey) {
        for (const [ck, cv] of Object.entries(val)) {
          if (!sameValue(row[ck], cv)) return false;
        }
        continue;
      }
      if (val && typeof val === 'object' && !(val instanceof Date)) {
        if ('in' in val && !val.in.some((item) => sameValue(row[k], item))) return false;
        if ('gte' in val && row[k] < val.gte) return false;
        if ('lte' in val && row[k] > val.lte) return false;
        continue;
      }
      if (!sameValue(row[k], val)) return false;
    }
    return true;
  };

  return {
    async findUnique({ where, select }) {
      for (const row of map.values()) {
        if (matches(row, where)) return applySelect(row, select);
      }
      return null;
    },
    async findMany({ where = {}, select } = {}) {
      const rows = [...map.values()].filter((r) => matches(r, where));
      return rows.map((r) => applySelect(r, select));
    },
    async upsert({ where, create, update }) {
      for (const [id, row] of map.entries()) {
        if (matches(row, where)) {
          const updated = { ...row, ...update, updatedAt: new Date() };
          map.set(id, updated);
          return { ...updated };
        }
      }
      const now = new Date();
      const row = { id: crypto.randomUUID(), createdAt: now, updatedAt: now, ...create };
      map.set(row.id, row);
      return { ...row };
    },
  };
}

function createInMemoryAcademicDb() {
  const _tables = {
    teachers: new Map(),
    parents: new Map(),
    students: new Map(),
    studentParents: new Map(),
    classRooms: new Map(),
    terms: new Map(),
    subjectAssignments: new Map(),
    enrollments: new Map(),
    gradeScales: new Map(),
    attendance: new Map(),
    scores: new Map(),
  };

  const db = {
    _tables,
    teacher: makeTable(_tables.teachers),
    parent: makeTable(_tables.parents),
    student: makeTable(_tables.students),
    studentParent: makeTable(_tables.studentParents, { compositeKey: 'studentId_parentId' }),
    classRoom: makeTable(_tables.classRooms),
    term: makeTable(_tables.terms),
    subjectAssignment: makeTable(_tables.subjectAssignments),
    enrollment: makeTable(_tables.enrollments, { compositeKey: 'studentId_termId' }),
    gradeScale: makeTable(_tables.gradeScales),
    attendance: makeTable(_tables.attendance, { compositeKey: 'studentId_date' }),
    score: makeTable(_tables.scores, { compositeKey: 'studentId_assignmentId' }),
    async $transaction(fn) {
      return fn(db);
    },
  };

  return db;
}

describe('Daily Academics — Attendance & Scores (Phase 4)', () => {
  let db;
  let app;
  let currentUser;

  const ids = {
    adminUser: crypto.randomUUID(),
    ctUser: crypto.randomUUID(),
    stUser: crypto.randomUUID(),
    otherTeacherUser: crypto.randomUUID(),
    parentUser: crypto.randomUUID(),
    unlinkedParentUser: crypto.randomUUID(),
    student1User: crypto.randomUUID(),
    student2User: crypto.randomUUID(),
    ctTeacher: crypto.randomUUID(),
    stTeacher: crypto.randomUUID(),
    otherTeacher: crypto.randomUUID(),
    parent: crypto.randomUUID(),
    unlinkedParent: crypto.randomUUID(),
    student1: crypto.randomUUID(),
    student2: crypto.randomUUID(),
    unenrolledStudent: crypto.randomUUID(),
    classRoom: crypto.randomUUID(),
    term: crypto.randomUUID(),
    assignment: crypto.randomUUID(),
  };

  const fakeAuthenticate = (req, _res, next) => {
    req.user = currentUser;
    next();
  };

  beforeEach(() => {
    db = createInMemoryAcademicDb();

    db._tables.teachers.set(ids.ctTeacher, { id: ids.ctTeacher, userId: ids.ctUser });
    db._tables.teachers.set(ids.stTeacher, { id: ids.stTeacher, userId: ids.stUser });
    db._tables.teachers.set(ids.otherTeacher, { id: ids.otherTeacher, userId: ids.otherTeacherUser });

    db._tables.parents.set(ids.parent, { id: ids.parent, userId: ids.parentUser });
    db._tables.parents.set(ids.unlinkedParent, {
      id: ids.unlinkedParent,
      userId: ids.unlinkedParentUser,
    });

    db._tables.students.set(ids.student1, {
      id: ids.student1,
      userId: ids.student1User,
      admissionNumber: 'SCH-2026-0001',
      firstName: 'Ada',
      lastName: 'Obi',
    });
    db._tables.students.set(ids.student2, {
      id: ids.student2,
      userId: ids.student2User,
      admissionNumber: 'SCH-2026-0002',
      firstName: 'Bola',
      lastName: 'Ade',
    });

    db._tables.studentParents.set('sp1', {
      id: 'sp1',
      studentId: ids.student1,
      parentId: ids.parent,
      relationship: 'MOTHER',
    });

    db._tables.classRooms.set(ids.classRoom, {
      id: ids.classRoom,
      name: 'JSS 1A',
      classTeacherId: ids.ctTeacher,
    });

    db._tables.terms.set(ids.term, {
      id: ids.term,
      startDate: new Date(Date.UTC(2026, 8, 7)),
      endDate: new Date(Date.UTC(2026, 11, 18)),
      caMax: 40,
      examMax: 60,
      resultsPublished: false,
    });

    db._tables.subjectAssignments.set(ids.assignment, {
      id: ids.assignment,
      classRoomId: ids.classRoom,
      subjectId: crypto.randomUUID(),
      teacherId: ids.stTeacher,
      termId: ids.term,
    });

    db._tables.enrollments.set('e1', {
      id: 'e1',
      studentId: ids.student1,
      classRoomId: ids.classRoom,
      termId: ids.term,
      status: 'ACTIVE',
    });
    db._tables.enrollments.set('e2', {
      id: 'e2',
      studentId: ids.student2,
      classRoomId: ids.classRoom,
      termId: ids.term,
      status: 'ACTIVE',
    });

    db._tables.gradeScales.set('g1', { id: 'g1', minScore: 70, maxScore: 100, grade: 'A', remark: 'Excellent' });
    db._tables.gradeScales.set('g2', { id: 'g2', minScore: 50, maxScore: 69, grade: 'C', remark: 'Credit' });
    db._tables.gradeScales.set('g3', { id: 'g3', minScore: 0, maxScore: 49, grade: 'F', remark: 'Fail' });

    const guards = createOwnershipGuards(db);
    const attendanceRouter = createAttendanceRouter({
      controller: createAttendanceController(createAttendanceService(db)),
      authenticate: fakeAuthenticate,
      requireClassTeacherOrAdmin: guards.requireClassTeacherOrAdmin,
    });
    const scoresRouter = createScoresRouter({
      controller: createScoresController(createScoresService(db)),
      authenticate: fakeAuthenticate,
      requireSubjectTeacherOrAdmin: guards.requireSubjectTeacherOrAdmin,
    });

    currentUser = { id: ids.ctUser, role: 'TEACHER', isActive: true };

    app = createApp({
      pingDb: async () => true,
      extraRoutes: (expressApp) => {
        expressApp.use('/test-api/v1/attendance', attendanceRouter);
        expressApp.use('/test-api/v1/scores', scoresRouter);
      },
    });
  });

  it('upserts bulk attendance without duplicates and blocks subject teachers (403)', async () => {
    const payload = {
      classRoomId: ids.classRoom,
      termId: ids.term,
      date: '2026-09-14',
      records: [
        { studentId: ids.student1, status: 'PRESENT' },
        { studentId: ids.student2, status: 'ABSENT' },
      ],
    };

    // Class teacher marks attendance
    const first = await request(app).post('/test-api/v1/attendance/bulk').send(payload);
    expect(first.status).toBe(200);
    expect(first.body.data.count).toBe(2);

    // Re-marking same date updates cleanly without creating duplicate rows
    const second = await request(app)
      .post('/test-api/v1/attendance/bulk')
      .send({
        ...payload,
        records: [
          { studentId: ids.student1, status: 'LATE' },
          { studentId: ids.student2, status: 'PRESENT' },
        ],
      });
    expect(second.status).toBe(200);
    expect(db._tables.attendance.size).toBe(2);

    const classRes = await request(app).get(
      `/test-api/v1/attendance/class/${ids.classRoom}?date=2026-09-14`,
    );
    expect(classRes.status).toBe(200);
    expect(classRes.body.data.totals.LATE).toBe(1);
    expect(classRes.body.data.totals.PRESENT).toBe(1);

    // Subject teacher (not classTeacher) gets 403
    currentUser = { id: ids.stUser, role: 'TEACHER', isActive: true };
    const blockedWrite = await request(app).post('/test-api/v1/attendance/bulk').send(payload);
    expect(blockedWrite.status).toBe(403);
    expect(blockedWrite.body.error.code).toBe('NOT_CLASS_TEACHER');

    const blockedRead = await request(app).get(`/test-api/v1/attendance/class/${ids.classRoom}`);
    expect(blockedRead.status).toBe(403);

    // Unenrolled student rejected
    currentUser = { id: ids.adminUser, role: 'ADMIN', isActive: true };
    const unenrolledRes = await request(app)
      .post('/test-api/v1/attendance/bulk')
      .send({
        ...payload,
        records: [{ studentId: ids.unenrolledStudent, status: 'PRESENT' }],
      });
    expect(unenrolledRes.status).toBe(400);
    expect(unenrolledRes.body.error.code).toBe('STUDENT_NOT_ENROLLED');
  });

  it('scopes student attendance reads properly and computes term totals', async () => {
    await request(app)
      .post('/test-api/v1/attendance/bulk')
      .send({
        classRoomId: ids.classRoom,
        termId: ids.term,
        date: '2026-09-14',
        records: [{ studentId: ids.student1, status: 'PRESENT' }],
      });

    // Student self -> OK
    currentUser = { id: ids.student1User, role: 'STUDENT', isActive: true };
    const selfRes = await request(app).get(
      `/test-api/v1/attendance/student/${ids.student1}?termId=${ids.term}`,
    );
    expect(selfRes.status).toBe(200);
    expect(selfRes.body.data.totals.PRESENT).toBe(1);

    // Other student -> 403
    currentUser = { id: ids.student2User, role: 'STUDENT', isActive: true };
    expect(
      (await request(app).get(`/test-api/v1/attendance/student/${ids.student1}`)).status,
    ).toBe(403);

    // Linked parent -> OK
    currentUser = { id: ids.parentUser, role: 'PARENT', isActive: true };
    expect(
      (await request(app).get(`/test-api/v1/attendance/student/${ids.student1}`)).status,
    ).toBe(200);

    // Unlinked parent -> 403
    currentUser = { id: ids.unlinkedParentUser, role: 'PARENT', isActive: true };
    expect(
      (await request(app).get(`/test-api/v1/attendance/student/${ids.student1}`)).status,
    ).toBe(403);
  });

  it('enforces subject teacher ownership, score ranges, hides scores from students/parents, and locks after publish', async () => {
    // Unassigned teacher blocked
    currentUser = { id: ids.otherTeacherUser, role: 'TEACHER', isActive: true };
    const wrongTeacher = await request(app)
      .post('/test-api/v1/scores/bulk')
      .send({
        assignmentId: ids.assignment,
        records: [{ studentId: ids.student1, ca: 30, exam: 50 }],
      });
    expect(wrongTeacher.status).toBe(403);
    expect(wrongTeacher.body.error.code).toBe('NOT_SUBJECT_TEACHER');

    // Assigned subject teacher saves valid scores
    currentUser = { id: ids.stUser, role: 'TEACHER', isActive: true };
    const saveRes = await request(app)
      .post('/test-api/v1/scores/bulk')
      .send({
        assignmentId: ids.assignment,
        records: [
          { studentId: ids.student1, ca: 35, exam: 45 }, // 80 -> A
          { studentId: ids.student2, ca: 20, exam: 30 }, // 50 -> C
        ],
      });
    expect(saveRes.status).toBe(200);
    expect(saveRes.body.data.records[0].total).toBe(80);
    expect(saveRes.body.data.records[0].grade).toBe('A');
    expect(saveRes.body.data.records[1].total).toBe(50);
    expect(saveRes.body.data.records[1].grade).toBe('C');

    // Out-of-range CA (> 40) or Exam (> 60) -> 400
    const badRange = await request(app)
      .post('/test-api/v1/scores/bulk')
      .send({
        assignmentId: ids.assignment,
        records: [{ studentId: ids.student1, ca: 41, exam: 65 }],
      });
    expect(badRange.status).toBe(400);
    expect(badRange.body.error.code).toBe('SCORE_OUT_OF_RANGE');

    // Students and parents cannot view unpublished scores
    currentUser = { id: ids.student1User, role: 'STUDENT', isActive: true };
    expect((await request(app).get(`/test-api/v1/scores/assignment/${ids.assignment}`)).status).toBe(
      403,
    );
    currentUser = { id: ids.parentUser, role: 'PARENT', isActive: true };
    expect((await request(app).get(`/test-api/v1/scores/assignment/${ids.assignment}`)).status).toBe(
      403,
    );

    // Publish term -> editing scores now returns 409 locked
    const term = db._tables.terms.get(ids.term);
    db._tables.terms.set(ids.term, { ...term, resultsPublished: true });

    currentUser = { id: ids.stUser, role: 'TEACHER', isActive: true };
    const lockedRes = await request(app)
      .post('/test-api/v1/scores/bulk')
      .send({
        assignmentId: ids.assignment,
        records: [{ studentId: ids.student1, ca: 38, exam: 50 }],
      });
    expect(lockedRes.status).toBe(409);
    expect(lockedRes.body.error.code).toBe('TERM_RESULTS_PUBLISHED');
  });
});
