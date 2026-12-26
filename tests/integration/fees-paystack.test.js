import crypto from 'node:crypto';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../src/app.js';
import { createPaymentReconciler } from '../../src/jobs/reconcilePayments.js';
import { createFeesController } from '../../src/modules/fees/fees.controller.js';
import { createFeesRouters } from '../../src/modules/fees/fees.routes.js';
import { createFeesService } from '../../src/modules/fees/fees.service.js';
import { createPaystackWebhookRouter } from '../../src/modules/webhooks/paystack.webhook.js';
import { sseRegistry } from '../../src/utils/sseRegistry.js';

function applySelect(row, select) {
  if (!row || !select) return row ? { ...row } : null;
  const out = {};
  for (const [k, v] of Object.entries(select)) {
    if (v) out[k] = row[k];
  }
  return out;
}

function makeTable(map, { compositeKey = null, uniqueFields = [], autoIntId = false } = {}) {
  let intSeq = 1;
  const matches = (row, where = {}) => {
    for (const [k, val] of Object.entries(where)) {
      if (compositeKey && k === compositeKey) {
        for (const [ck, cv] of Object.entries(val)) {
          if (row[ck] !== cv) return false;
        }
        continue;
      }
      if (val && typeof val === 'object' && !(val instanceof Date)) {
        if ('in' in val && !val.in.includes(row[k])) return false;
        if ('lte' in val && row[k] > val.lte) return false;
        if ('lt' in val && !(row[k] < val.lt)) return false;
        continue;
      }
      if (row[k] !== val) return false;
    }
    return true;
  };

  return {
    async create({ data, select }) {
      for (const field of uniqueFields) {
        if (data[field] !== undefined && data[field] !== null) {
          for (const existing of map.values()) {
            if (existing[field] === data[field]) {
              throw Object.assign(new Error(`Unique constraint failed on ${field}`), {
                code: 'P2002',
                meta: { target: [field] },
              });
            }
          }
        }
      }
      const now = new Date();
      const id = autoIntId ? intSeq++ : crypto.randomUUID();
      const row = { id, createdAt: now, updatedAt: now, ...data };
      map.set(id, row);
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
    async delete({ where }) {
      for (const [id, row] of map.entries()) {
        if (matches(row, where)) {
          map.delete(id);
          return row;
        }
      }
      throw Object.assign(new Error('Not found'), { code: 'P2025' });
    },
  };
}

function createInMemoryFinanceDb() {
  const _tables = {
    users: new Map(),
    counters: new Map(),
    terms: new Map(),
    classRooms: new Map(),
    enrollments: new Map(),
    students: new Map(),
    parents: new Map(),
    studentParents: new Map(),
    feeItems: new Map(),
    invoices: new Map(),
    invoiceItems: new Map(),
    payments: new Map(),
    webhookEvents: new Map(),
    auditLogs: new Map(),
  };

  const db = {
    _tables,
    user: makeTable(_tables.users),
    term: makeTable(_tables.terms),
    classRoom: makeTable(_tables.classRooms),
    enrollment: makeTable(_tables.enrollments, { compositeKey: 'studentId_termId' }),
    student: makeTable(_tables.students),
    parent: makeTable(_tables.parents),
    studentParent: makeTable(_tables.studentParents, { compositeKey: 'studentId_parentId' }),
    feeItem: makeTable(_tables.feeItems),
    invoice: makeTable(_tables.invoices, {
      compositeKey: 'studentId_termId',
      uniqueFields: ['invoiceNumber'],
    }),
    invoiceItem: makeTable(_tables.invoiceItems),
    payment: makeTable(_tables.payments, {
      uniqueFields: ['reference', 'receiptNumber', 'proofReference'],
    }),
    webhookEvent: makeTable(_tables.webhookEvents, {
      uniqueFields: ['dedupeKey'],
      autoIntId: true,
    }),
    auditLog: makeTable(_tables.auditLogs),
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
    async $transaction(fn) {
      return fn(db);
    },
  };

  return db;
}

describe('Fees, Invoices & Live Paystack Payments (Phase 6)', () => {
  const webhookSecret = 'whsec_test_secret';
  let db;
  let app;
  let currentUser;
  let paystackMock;
  let feesService;
  let pendingAsync;

  const ids = {
    bursarUser: crypto.randomUUID(),
    parentUser: crypto.randomUUID(),
    otherParentUser: crypto.randomUUID(),
    parent: crypto.randomUUID(),
    otherParent: crypto.randomUUID(),
    student: crypto.randomUUID(),
    term: crypto.randomUUID(),
    classRoom: crypto.randomUUID(),
  };

  const fakeAuthenticate = (req, _res, next) => {
    req.user = currentUser;
    next();
  };

  function signWebhook(bodyStr, timestamp = Math.floor(Date.now() / 1000)) {
    const hmac = crypto
      .createHmac('sha256', webhookSecret)
      .update(`${timestamp}.${bodyStr}`, 'utf8')
      .digest('hex');
    return `t=${timestamp},v1=whk_live1:${hmac}`;
  }

  beforeEach(() => {
    db = createInMemoryFinanceDb();
    pendingAsync = [];

    db._tables.users.set(ids.parentUser, {
      id: ids.parentUser,
      email: 'parent@example.com',
      loginId: 'parent@example.com',
    });
    db._tables.parents.set(ids.parent, { id: ids.parent, userId: ids.parentUser });
    db._tables.parents.set(ids.otherParent, { id: ids.otherParent, userId: ids.otherParentUser });
    db._tables.students.set(ids.student, {
      id: ids.student,
      admissionNumber: 'SCH-2026-0001',
      firstName: 'Zara',
      lastName: 'Bello',
    });
    db._tables.studentParents.set('sp1', {
      id: 'sp1',
      studentId: ids.student,
      parentId: ids.parent,
    });
    db._tables.terms.set(ids.term, {
      id: ids.term,
      name: 'First Term',
      number: 1,
      startDate: new Date(Date.UTC(2026, 8, 1)),
      endDate: new Date(Date.UTC(2026, 11, 18)),
      feeDeadline: new Date(Date.UTC(2026, 9, 15)), // past date relative to Dec 2026 -> overdue!
      minPartPaymentKobo: 2_000_000n, // NGN 20,000
    });
    db._tables.classRooms.set(ids.classRoom, {
      id: ids.classRoom,
      name: 'SS 1 Science',
      level: 'SS1',
      stream: 'SCIENCE',
    });
    db._tables.enrollments.set('en1', {
      id: 'en1',
      studentId: ids.student,
      classRoomId: ids.classRoom,
      termId: ids.term,
      status: 'ACTIVE',
    });

    paystackMock = {
      initializeTransaction: vi.fn(async ({ reference }) => ({
        authorizationUrl: `https://checkout.paystack.com/${reference}`,
        accessCode: `ACC_${reference}`,
        reference,
      })),
      verifyTransaction: vi.fn(),
    };

    feesService = createFeesService({ db, paystack: paystackMock, sse: sseRegistry });
    const feesRouters = createFeesRouters({
      controller: createFeesController(feesService, sseRegistry),
      authenticate: fakeAuthenticate,
    });
    const webhookRouter = createPaystackWebhookRouter({
      db,
      fees: feesService,
      webhookSecret,
      runAsync: (fn) => pendingAsync.push(fn),
    });

    currentUser = { id: ids.bursarUser, role: 'BURSAR', isActive: true };

    app = createApp({
      pingDb: async () => true,
      webhookRouter,
      extraRoutes: (expressApp) => {
        const base = '/test-api/v1';
        expressApp.use(`${base}/fee-items`, feesRouters.feeItems);
        expressApp.use(`${base}/invoices`, feesRouters.invoices);
        expressApp.use(`${base}/payments`, feesRouters.payments);
        expressApp.use(`${base}/reports`, feesRouters.reports);
      },
    });
  });

  async function setupInvoice() {
    // Tuition 50,000 NGN (ALL) + Lab fee 10,000 NGN (SCIENCE) = 60,000 NGN (6,000,000 kobo)
    // Art fee 5,000 NGN (ART) should NOT be added to SS1 Science invoice
    await request(app).post('/test-api/v1/fee-items').send({
      termId: ids.term,
      level: 'SS1',
      stream: 'ALL',
      name: 'Tuition Fee',
      amountKobo: 5_000_000,
    });
    await request(app).post('/test-api/v1/fee-items').send({
      termId: ids.term,
      level: 'SS1',
      stream: 'SCIENCE',
      name: 'Science Lab Fee',
      amountKobo: 1_000_000,
    });
    await request(app).post('/test-api/v1/fee-items').send({
      termId: ids.term,
      level: 'SS1',
      stream: 'ART',
      name: 'Art Studio Fee',
      amountKobo: 500_000,
    });

    const bulk = await request(app)
      .post('/test-api/v1/invoices/issue-bulk')
      .send({ termId: ids.term });
    expect(bulk.status).toBe(201);
    expect(bulk.body.data.issuedCount).toBe(1);
    const invoice = bulk.body.data.invoices[0];
    expect(invoice.totalKobo).toBe(6_000_000);
    expect(invoice.items.length).toBe(2);
    expect(invoice.isOverdue).toBe(true);
    return invoice;
  }

  it('handles Paystack success, failure, duplicate webhook delivery, and receipt generation', async () => {
    const invoice = await setupInvoice();

    // Unlinked parent cannot access invoice
    currentUser = { id: ids.otherParentUser, role: 'PARENT', isActive: true };
    expect((await request(app).get(`/test-api/v1/invoices/${invoice.id}`)).status).toBe(403);

    // Linked parent cannot pay below minimum part payment
    currentUser = { id: ids.parentUser, role: 'PARENT', isActive: true };
    const tooSmall = await request(app)
      .post(`/test-api/v1/invoices/${invoice.id}/pay`)
      .send({ amountKobo: 1_000_000 });
    expect(tooSmall.status).toBe(400);

    // Valid part payment: 25,000 NGN (2,500,000 kobo)
    const payInit = await request(app)
      .post(`/test-api/v1/invoices/${invoice.id}/pay`)
      .send({ amountKobo: 2_500_000 });
    expect(payInit.status).toBe(201);
    const reference = payInit.body.data.payment.reference;

    // Invalid webhook signature rejected with 401
    const bodyStr = JSON.stringify({
      id: 'evt_1',
      event: 'charge.success',
      data: { reference },
    });
    const badSig = await request(app)
      .post('/webhooks/paystack')
      .set('Content-Type', 'application/json')
      .set('Paystack-Signature', 't=1,v1=whk_1:deadbeef')
      .send(bodyStr);
    expect(badSig.status).toBe(401);

    // Valid signed webhook accepted -> credited ONCE even when delivered twice
    paystackMock.verifyTransaction.mockResolvedValue({
      status: 'success',
      reference,
      currency: 'NGN',
      channel: 'card',
      requestedAmountKobo: 2_500_000n,
      feeKobo: 37_500n,
      grossAmountKobo: 2_537_500n,
      paidAt: new Date(),
    });

    const sig = signWebhook(bodyStr);
    const wh1 = await request(app)
      .post('/webhooks/paystack')
      .set('Content-Type', 'application/json')
      .set('Paystack-Signature', sig)
      .send(bodyStr);
    expect(wh1.status).toBe(200);
    expect(wh1.body.duplicate).toBe(false);

    // Duplicate delivery
    const wh2 = await request(app)
      .post('/webhooks/paystack')
      .set('Content-Type', 'application/json')
      .set('Paystack-Signature', sig)
      .send(bodyStr);
    expect(wh2.status).toBe(200);
    expect(wh2.body.duplicate).toBe(true);

    // Flush async processor
    for (const task of pendingAsync) task();
    await new Promise((r) => setTimeout(r, 30));

    // Check receipt & invoice balance (6,000,000 - 2,500,000 = 3,500,000)
    const receiptRes = await request(app).get(`/test-api/v1/payments/${reference}/receipt`);
    expect(receiptRes.status).toBe(200);
    expect(receiptRes.body.data.receiptNumber).toMatch(/^RCP-\d{4}-000001$/);
    expect(receiptRes.body.data.amountKobo).toBe(2_500_000);
    expect(receiptRes.body.data.feeKobo).toBe(37_500);
    expect(receiptRes.body.data.grossAmountKobo).toBe(2_537_500);

    // Second Paystack payment fails
    const payFail = await request(app)
      .post(`/test-api/v1/invoices/${invoice.id}/pay`)
      .send({ amountKobo: 2_000_000 });
    const failRef = payFail.body.data.payment.reference;
    paystackMock.verifyTransaction.mockResolvedValueOnce({
      status: 'failed',
      reference: failRef,
      currency: 'NGN',
      channel: 'card',
      requestedAmountKobo: 2_000_000n,
      feeKobo: 0n,
      grossAmountKobo: 2_000_000n,
      paidAt: null,
    });
    const verifyFail = await request(app).post(`/test-api/v1/payments/${failRef}/verify`);
    expect(verifyFail.status).toBe(200);
    expect(verifyFail.body.data.payment.status).toBe('FAILED');

    const invAfter = await request(app).get(`/test-api/v1/invoices/${invoice.id}`);
    expect(invAfter.body.data.paidKobo).toBe(2_500_000);
    expect(invAfter.body.data.balanceKobo).toBe(3_500_000);
    expect(invAfter.body.data.status).toBe('PARTIAL');
  });

  it('recovers missed webhook via reconciliation job and flags concurrent overpayment', async () => {
    const invoice = await setupInvoice();

    // Initialize two concurrent payments of 4,000,000 each against 6,000,000 invoice
    currentUser = { id: ids.parentUser, role: 'PARENT', isActive: true };
    const p1 = (
      await request(app).post(`/test-api/v1/invoices/${invoice.id}/pay`).send({ amountKobo: 4_000_000 })
    ).body.data.payment;
    const p2 = (
      await request(app).post(`/test-api/v1/invoices/${invoice.id}/pay`).send({ amountKobo: 4_000_000 })
    ).body.data.payment;

    // Backdate createdAt to simulate missed webhooks older than staleMs
    const oldDate = new Date(Date.now() - 10 * 60 * 1000);
    db._tables.payments.set(p1.id, { ...db._tables.payments.get(p1.id), createdAt: oldDate });
    db._tables.payments.set(p2.id, { ...db._tables.payments.get(p2.id), createdAt: oldDate });

    paystackMock.verifyTransaction.mockImplementation(async (ref) => ({
      status: 'success',
      reference: ref,
      currency: 'NGN',
      channel: 'bank_transfer',
      requestedAmountKobo: 4_000_000n,
      feeKobo: 10_000n,
      grossAmountKobo: 4_010_000n,
      paidAt: new Date(),
    }));

    const reconciler = createPaymentReconciler({ db, fees: feesService, staleMs: 60_000 });
    const runResult = await reconciler.runOnce();
    expect(runResult.reconciledPayments).toBe(2);

    const invAfter = db._tables.invoices.get(invoice.id);
    expect(invAfter.paidKobo).toBe(8_000_000n);
    expect(invAfter.overpaidKobo).toBe(2_000_000n);
    expect(invAfter.flaggedForBursar).toBe(true);
    expect(invAfter.status).toBe('PAID');
  });

  it('records manual bank payment with unique proofReference, processes immutable refund, and reconciles reports', async () => {
    const invoice = await setupInvoice();

    // Missing proofReference for BANK_TRANSFER rejected
    const missingProof = await request(app)
      .post(`/test-api/v1/invoices/${invoice.id}/manual-payments`)
      .send({ method: 'BANK_TRANSFER', amountKobo: 2_500_000 });
    expect(missingProof.status).toBe(400);

    // Valid bank transfer
    const manual1 = await request(app)
      .post(`/test-api/v1/invoices/${invoice.id}/manual-payments`)
      .send({
        method: 'BANK_TRANSFER',
        amountKobo: 2_500_000,
        proofReference: 'GTB-TXN-998877',
        notes: 'Verified on bank statement',
      });
    expect(manual1.status).toBe(201);
    const paymentId = manual1.body.data.payment.id;

    // Duplicate proofReference rejected with 409
    const dupProof = await request(app)
      .post(`/test-api/v1/invoices/${invoice.id}/manual-payments`)
      .send({
        method: 'BANK_TRANSFER',
        amountKobo: 2_000_000,
        proofReference: 'GTB-TXN-998877',
      });
    expect(dupProof.status).toBe(409);

    // Debtors report reconciles to exact kobo (6,000,000 - 2,500,000 = 3,500,000)
    const debtors1 = await request(app).get(`/test-api/v1/reports/debtors?termId=${ids.term}`);
    expect(debtors1.status).toBe(200);
    expect(debtors1.body.data.totalOutstandingKobo).toBe(3_500_000);

    // Refund 1,000,000 kobo -> original payment stays SUCCEEDED, new ADJUSTED row inserted
    const refundRes = await request(app)
      .post(`/test-api/v1/payments/${paymentId}/refund`)
      .send({ method: 'REFUND', amountKobo: 1_000_000, reason: 'Duplicate partial transfer' });
    expect(refundRes.status).toBe(201);
    expect(refundRes.body.data.adjustment.status).toBe('ADJUSTED');
    expect(db._tables.payments.get(paymentId).status).toBe('SUCCEEDED');

    // Collections & debtors reports reconcile cleanly to exact kobo
    const collections = await request(app).get(`/test-api/v1/reports/collections?termId=${ids.term}`);
    expect(collections.status).toBe(200);
    expect(collections.body.data.totalCollectedKobo).toBe(2_500_000);
    expect(collections.body.data.totalAdjustmentsKobo).toBe(1_000_000);
    expect(collections.body.data.netCollectedKobo).toBe(1_500_000);

    const debtors2 = await request(app).get(`/test-api/v1/reports/debtors?termId=${ids.term}`);
    expect(debtors2.body.data.totalOutstandingKobo).toBe(4_500_000);
  });
});
