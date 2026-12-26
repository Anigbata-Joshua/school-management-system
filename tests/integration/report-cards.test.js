import crypto from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../../src/app.js';
import { createAuditController } from '../../src/modules/audit/audit.controller.js';
import { createAuditRouter } from '../../src/modules/audit/audit.routes.js';
import { createAuditService } from '../../src/modules/audit/audit.service.js';
import { createReportCardsController } from '../../src/modules/reportCards/reportCards.controller.js';
import { createReportCardsRouters } from '../../src/modules/reportCards/reportCards.routes.js';
import { createReportCardsService } from '../../src/modules/reportCards/reportCards.service.js';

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
    async create({ data, select }) {
      const now = new Date();
      const row = { id: crypto.randomUUID(), createdAt: now, updatedAt: now, ...data };
      map.set(row.id, row);
      return applySelect(row, select);
    },
    async findUnique({ where, select }) {
      for (const row of map.values()) {
        if (matches(row, where)) return applySelect(row, select);
      }
      return null;
    },
    async findMany({ where = {}, skip = 0, take, select } = {}) {
      const rows = [...map.values()].filter((r) => matches(r, where));
      const sliced = take !== undefined ? rows.slice(skip, skip + take) : rows.slice(skip);
      return sliced.map((r) => applySelect(r, select));
    },
    async count({ where = {} } = {}) {
      return [...map.values()].filter((r) => matches(r, where)).length;
    },
    async update({ where, data, select }) {
      for (const [id, row] of map.entries()) {
        if (matches(row, where)) {
          const updated = { ...row, ...data, updatedAt: new Date() };
          map.set(id, updated);
          return applySelect(updated, select);
        }
      }
      throw Object.assign(new Error('Not found'), { code: 'P2025' });
    },
  };
}

function createInMemoryResultsDb() {
  const _tables = {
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
    scores: new Map(),
    attendance: new Map(),
    reportCards: new Map(),
    reportCardItems: new Map(),
    auditLogs: new Map(),
  };

  const db = {
    _tables,
    term: makeTable(_tables.terms),
    teacher: makeTable(_tables.teachers),
    parent: makeTable(_tables.parents),
    student: makeTable(_tables.students),
    studentParent: makeTable(_tables.studentParents, { compositeKey: 'studentId_parentId' }),
    classRoom: makeTable(_tables.classRooms),
    subject: makeTable(_tables.subjects),
    subjectAssignment: makeTable(_tables.subjectAssignments),
    enrollment: makeTable(_tables.enrollments, { compositeKey: 'studentId_termId' }),
    gradeScale: makeTable(_tables.gradeScales),
    score: makeTable(_tables.scores, { compositeKey: 'studentId_assignmentId' }),
    attendance: makeTable(_tables.attendance, { compositeKey: 'studentId_date' }),
    reportCard: makeTable(_tables.reportCards, { compositeKey: 'studentId_termId' }),
    reportCardItem: makeTable(_tables.reportCardItems),
    auditLog: makeTable(_tables.auditLogs),
    async $transaction(fn) {
      return fn(db);
    },
  };

  return db;
}

describe('Term Publishing, Cumulative Term 3, Amendments & Audit (Phase 5)', () => {
  let db;
  let app;
  let currentUser;

  const ids = {
    session: crypto.randomUUID(),
    t1: crypto.randomUUID(),
    t2: crypto.randomUUID(),
    t3: crypto.randomUUID(),
    classRoom: crypto.randomUUID(),
    subject: crypto.randomUUID(),
    teacher: crypto.randomUUID(),
    teacherUser: crypto.randomUUID(),
    adminUser: crypto.randomUUID(),
    parentUser: crypto.randomUUID(),
    parent: crypto.randomUUID(),
    returningStudent: crypto.randomUUID(),
    returningUser: crypto.randomUUID(),
    transferStudent: crypto.randomUUID(),
    transferUser: crypto.randomUUID(),
    a1: crypto.randomUUID(),
    a2: crypto.randomUUID(),
    a3: crypto.randomUUID(),
    e1Ret: crypto.randomUUID(),
    e2Ret: crypto.randomUUID(),
    e3Ret: crypto.randomUUID(),
    e2Trf: crypto.randomUUID(),
    e3Trf: crypto.randomUUID(),
  };

  const fakeAuthenticate = (req, _res, next) => {
    req.user = currentUser;
    next();
  };

  beforeEach(() => {
    db = createInMemoryResultsDb();

    db._tables.teachers.set(ids.teacher, { id: ids.teacher, userId: ids.teacherUser });
    db._tables.parents.set(ids.parent, { id: ids.parent, userId: ids.parentUser });
    db._tables.students.set(ids.returningStudent, {
      id: ids.returningStudent,
      userId: ids.returningUser,
    });
    db._tables.students.set(ids.transferStudent, {
      id: ids.transferStudent,
      userId: ids.transferUser,
    });
    db._tables.studentParents.set('sp1', {
      id: 'sp1',
      studentId: ids.returningStudent,
      parentId: ids.parent,
    });

    db._tables.classRooms.set(ids.classRoom, {
      id: ids.classRoom,
      name: 'JSS 1A',
      classTeacherId: ids.teacher,
    });
    db._tables.subjects.set(ids.subject, {
      id: ids.subject,
      code: 'MTH',
      name: 'Mathematics',
    });

    db._tables.terms.set(ids.t1, {
      id: ids.t1,
      sessionId: ids.session,
      number: 1,
      caMax: 40,
      examMax: 60,
      startDate: new Date(Date.UTC(2026, 8, 1)),
      endDate: new Date(Date.UTC(2026, 11, 1)),
      resultsPublished: false,
      publishedAt: null,
    });
    db._tables.terms.set(ids.t2, {
      id: ids.t2,
      sessionId: ids.session,
      number: 2,
      caMax: 40,
      examMax: 60,
      startDate: new Date(Date.UTC(2027, 0, 1)),
      endDate: new Date(Date.UTC(2027, 3, 1)),
      resultsPublished: false,
      publishedAt: null,
    });
    db._tables.terms.set(ids.t3, {
      id: ids.t3,
      sessionId: ids.session,
      number: 3,
      caMax: 40,
      examMax: 60,
      startDate: new Date(Date.UTC(2027, 4, 1)),
      endDate: new Date(Date.UTC(2027, 6, 30)),
      resultsPublished: false,
      publishedAt: null,
    });

    db._tables.subjectAssignments.set(ids.a1, {
      id: ids.a1,
      classRoomId: ids.classRoom,
      subjectId: ids.subject,
      teacherId: ids.teacher,
      termId: ids.t1,
    });
    db._tables.subjectAssignments.set(ids.a2, {
      id: ids.a2,
      classRoomId: ids.classRoom,
      subjectId: ids.subject,
      teacherId: ids.teacher,
      termId: ids.t2,
    });
    db._tables.subjectAssignments.set(ids.a3, {
      id: ids.a3,
      classRoomId: ids.classRoom,
      subjectId: ids.subject,
      teacherId: ids.teacher,
      termId: ids.t3,
    });

    // Returning student in all 3 terms; transfer student joins in Term 2
    db._tables.enrollments.set(ids.e1Ret, {
      id: ids.e1Ret,
      studentId: ids.returningStudent,
      classRoomId: ids.classRoom,
      termId: ids.t1,
      status: 'ACTIVE',
      promotionStatus: 'PENDING',
    });
    db._tables.enrollments.set(ids.e2Ret, {
      id: ids.e2Ret,
      studentId: ids.returningStudent,
      classRoomId: ids.classRoom,
      termId: ids.t2,
      status: 'ACTIVE',
      promotionStatus: 'PENDING',
    });
    db._tables.enrollments.set(ids.e3Ret, {
      id: ids.e3Ret,
      studentId: ids.returningStudent,
      classRoomId: ids.classRoom,
      termId: ids.t3,
      status: 'ACTIVE',
      promotionStatus: 'PENDING',
    });
    db._tables.enrollments.set(ids.e2Trf, {
      id: ids.e2Trf,
      studentId: ids.transferStudent,
      classRoomId: ids.classRoom,
      termId: ids.t2,
      status: 'ACTIVE',
      promotionStatus: 'PENDING',
    });
    db._tables.enrollments.set(ids.e3Trf, {
      id: ids.e3Trf,
      studentId: ids.transferStudent,
      classRoomId: ids.classRoom,
      termId: ids.t3,
      status: 'ACTIVE',
      promotionStatus: 'PENDING',
    });

    // Scores:
    // Returning student: T1=60, T2=70, T3=80 -> annualAverage=70
    // Transfer student:  T1=N/A, T2=70, T3=90 -> annualAverage=80 (divides by 2)
    db._tables.scores.set('s1', {
      id: 's1',
      studentId: ids.returningStudent,
      assignmentId: ids.a1,
      ca: 20,
      exam: 40,
      total: 60,
      grade: 'B',
    });
    db._tables.scores.set('s2', {
      id: 's2',
      studentId: ids.returningStudent,
      assignmentId: ids.a2,
      ca: 30,
      exam: 40,
      total: 70,
      grade: 'A',
    });
    db._tables.scores.set('s3', {
      id: 's3',
      studentId: ids.returningStudent,
      assignmentId: ids.a3,
      ca: 30,
      exam: 50,
      total: 80,
      grade: 'A',
    });
    db._tables.scores.set('s4', {
      id: 's4',
      studentId: ids.transferStudent,
      assignmentId: ids.a2,
      ca: 30,
      exam: 40,
      total: 70,
      grade: 'A',
    });
    db._tables.scores.set('s5', {
      id: 's5',
      studentId: ids.transferStudent,
      assignmentId: ids.a3,
      ca: 40,
      exam: 50,
      total: 90,
      grade: 'A',
    });

    // Attendance for returning student: 1 day per term -> 3 total in Term 3
    db._tables.attendance.set('at1', {
      id: 'at1',
      studentId: ids.returningStudent,
      date: new Date(Date.UTC(2026, 9, 1)),
      status: 'PRESENT',
    });
    db._tables.attendance.set('at2', {
      id: 'at2',
      studentId: ids.returningStudent,
      date: new Date(Date.UTC(2027, 1, 1)),
      status: 'PRESENT',
    });
    db._tables.attendance.set('at3', {
      id: 'at3',
      studentId: ids.returningStudent,
      date: new Date(Date.UTC(2027, 5, 1)),
      status: 'PRESENT',
    });

    // Grade scale
    db._tables.gradeScales.set('g1', { id: 'g1', minScore: 70, maxScore: 100, grade: 'A', remark: 'Excellent' });
    db._tables.gradeScales.set('g2', { id: 'g2', minScore: 55, maxScore: 69, grade: 'B', remark: 'Very Good' });
    db._tables.gradeScales.set('g3', { id: 'g3', minScore: 0, maxScore: 54, grade: 'F', remark: 'Fail' });

    const rcRouters = createReportCardsRouters({
      controller: createReportCardsController(createReportCardsService(db)),
      authenticate: fakeAuthenticate,
    });
    const auditRouter = createAuditRouter({
      controller: createAuditController(createAuditService(db)),
      authenticate: fakeAuthenticate,
    });

    currentUser = { id: ids.adminUser, role: 'ADMIN', isActive: true };

    app = createApp({
      pingDb: async () => true,
      extraRoutes: (expressApp) => {
        const base = '/test-api/v1';
        expressApp.use(`${base}/terms`, rcRouters.termsPublish);
        expressApp.use(`${base}/report-cards`, rcRouters.reportCards);
        expressApp.use(`${base}/enrollments`, rcRouters.enrollmentsPromote);
        expressApp.use(`${base}/audit-logs`, auditRouter);
      },
    });
  });

  it('freezes snapshots on publish, computes Term 3 cumulative averages (including transfer student), logs amendments & promotions', async () => {
    // Student blocked before publish
    currentUser = { id: ids.returningUser, role: 'STUDENT', isActive: true };
    const beforePub = await request(app).get(
      `/test-api/v1/report-cards/${ids.returningStudent}/${ids.t1}`,
    );
    expect(beforePub.status).toBe(403);
    expect(beforePub.body.error.code).toBe('RESULTS_NOT_PUBLISHED');

    // Admin publishes Term 1
    currentUser = { id: ids.adminUser, role: 'ADMIN', isActive: true };
    const pub1 = await request(app).post(`/test-api/v1/terms/${ids.t1}/publish`);
    expect(pub1.status).toBe(200);
    expect(pub1.body.data.publishedCount).toBe(1);

    // Mutate Subject name & GradeScale AFTER publishing Term 1
    db._tables.subjects.set(ids.subject, {
      id: ids.subject,
      code: 'MTH',
      name: 'Renamed Mathematics',
    });
    db._tables.gradeScales.set('g2', {
      id: 'g2',
      minScore: 55,
      maxScore: 69,
      grade: 'C',
      remark: 'Changed Remark',
    });

    // Frozen Term 1 report card MUST stay intact
    currentUser = { id: ids.parentUser, role: 'PARENT', isActive: true };
    const t1Card = await request(app).get(
      `/test-api/v1/report-cards/${ids.returningStudent}/${ids.t1}`,
    );
    expect(t1Card.status).toBe(200);
    expect(t1Card.body.data.items[0].subjectName).toBe('Mathematics');
    expect(t1Card.body.data.items[0].grade).toBe('B');
    expect(t1Card.body.data.items[0].remark).toBe('Very Good');

    // Publish Term 2 & Term 3
    currentUser = { id: ids.adminUser, role: 'ADMIN', isActive: true };
    expect((await request(app).post(`/test-api/v1/terms/${ids.t2}/publish`)).status).toBe(200);
    expect((await request(app).post(`/test-api/v1/terms/${ids.t3}/publish`)).status).toBe(200);

    // Returning student Term 3: (60+70+80)/3 = 70, daysPresent = 3
    const retCard = await request(app).get(
      `/test-api/v1/report-cards/${ids.returningStudent}/${ids.t3}`,
    );
    expect(retCard.status).toBe(200);
    expect(retCard.body.data.sessionAverage).toBe(70);
    expect(retCard.body.data.daysPresent).toBe(3);
    expect(retCard.body.data.items[0].annualAverage).toBe(70);

    // Transfer student Term 3: (70+90)/2 = 80 (Term 1 null excluded from divisor)
    const trfCard = await request(app).get(
      `/test-api/v1/report-cards/${ids.transferStudent}/${ids.t3}`,
    );
    expect(trfCard.status).toBe(200);
    expect(trfCard.body.data.term1Average).toBeNull();
    expect(trfCard.body.data.term2Average).toBe(70);
    expect(trfCard.body.data.term3Average).toBe(90);
    expect(trfCard.body.data.sessionAverage).toBe(80);
    expect(trfCard.body.data.items[0].annualAverage).toBe(80);

    // Post-publish amendment creates before/after AuditLog
    const amendRes = await request(app)
      .patch(`/test-api/v1/report-cards/${trfCard.body.data.id}/amend`)
      .send({
        reason: 'Re-mark approved by exam committee',
        items: [{ subjectCode: 'MTH', ca: 35, exam: 45 }], // total 80 -> annualAvg (70+80)/2 = 75
      });
    expect(amendRes.status).toBe(200);
    expect(amendRes.body.data.sessionAverage).toBe(75);
    expect(amendRes.body.data.items[0].annualAverage).toBe(75);

    // Promotion updates enrollment & syncs report card
    const promoteRes = await request(app)
      .patch(`/test-api/v1/enrollments/${ids.e3Ret}/promote`)
      .send({ promotionStatus: 'PROMOTED', reason: 'Met promotion criteria' });
    expect(promoteRes.status).toBe(200);
    expect(promoteRes.body.data.promotionStatus).toBe('PROMOTED');

    const retCardAfter = await request(app).get(
      `/test-api/v1/report-cards/${ids.returningStudent}/${ids.t3}`,
    );
    expect(retCardAfter.body.data.promotionStatus).toBe('PROMOTED');

    // Audit log check (Admin only)
    const auditRes = await request(app).get('/test-api/v1/audit-logs?action=REPORT_CARD_AMENDED');
    expect(auditRes.status).toBe(200);
    expect(auditRes.body.data.length).toBe(1);
    expect(auditRes.body.data[0].reason).toBe('Re-mark approved by exam committee');
    expect(auditRes.body.data[0].beforeJson.sessionAverage).toBe(80);
    expect(auditRes.body.data[0].afterJson.sessionAverage).toBe(75);

    // Non-admin blocked from audit logs
    currentUser = { id: ids.teacherUser, role: 'TEACHER', isActive: true };
    expect((await request(app).get('/test-api/v1/audit-logs')).status).toBe(403);
  });
});
