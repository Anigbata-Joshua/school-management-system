import {
  CURRENCY,
  ENROLLMENT_STATUS,
  FEE_STREAMS,
  INVOICE_STATUS,
  PAYMENT_METHODS,
  PAYMENT_STATUS,
  ROLES,
} from '../../config/constants.js';
import { prisma } from '../../config/db.js';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../../errors/httpErrors.js';
import { paystackClient as defaultPaystackClient } from '../../integrations/paystack.client.js';
import { formatSequenceId, nextSequence } from '../../utils/counter.js';
import { generateReference } from '../../utils/crypto.js';
import { formatDateOnly, getLagosDateString, isAfterDateOnly } from '../../utils/date.js';
import {
  computeInvoiceBalances,
  toKoboBigInt,
  validatePartPayment,
} from '../../utils/money.js';
import { buildPaginationMeta, parsePagination } from '../../utils/pagination.js';
import { sseRegistry as defaultSseRegistry } from '../../utils/sseRegistry.js';
import { createAuditService } from '../audit/audit.service.js';

function computeInvoiceStatus(totalKobo, paidKobo, currentStatus = INVOICE_STATUS.UNPAID) {
  if (currentStatus === INVOICE_STATUS.VOIDED) return INVOICE_STATUS.VOIDED;
  if (paidKobo <= 0n) return INVOICE_STATUS.UNPAID;
  if (paidKobo >= totalKobo) return INVOICE_STATUS.PAID;
  return INVOICE_STATUS.PARTIAL;
}

function enrichInvoice(invoice, term) {
  const balances = computeInvoiceBalances({
    totalKobo: invoice.totalKobo,
    paidKobo: invoice.paidKobo,
  });
  const feeDeadline = term?.feeDeadline ? formatDateOnly(term.feeDeadline) : null;
  const lagosToday = getLagosDateString();
  const isOverdue = Boolean(
    feeDeadline &&
      invoice.status !== INVOICE_STATUS.VOIDED &&
      invoice.paidKobo < invoice.totalKobo &&
      isAfterDateOnly(lagosToday, feeDeadline),
  );

  return {
    ...invoice,
    balanceKobo: balances.balanceKobo,
    overpaidKobo: invoice.overpaidKobo ?? balances.overpaidKobo,
    feeDeadline,
    isOverdue,
  };
}

export function createFeesService({
  db = prisma,
  paystack = defaultPaystackClient,
  sse = defaultSseRegistry,
} = {}) {
  const audit = createAuditService(db);

  async function ensureParentOwnsStudent(requester, studentId) {
    if (requester.role === ROLES.ADMIN || requester.role === ROLES.BURSAR) return;
    if (requester.role !== ROLES.PARENT) {
      throw new ForbiddenError('You do not have permission to access this billing record', {
        code: 'FORBIDDEN',
      });
    }
    const parent = await db.parent.findUnique({
      where: { userId: requester.id },
      select: { id: true },
    });
    if (!parent) throw new ForbiddenError('Parent profile not found', { code: 'FORBIDDEN' });

    const link = await db.studentParent.findUnique({
      where: { studentId_parentId: { studentId, parentId: parent.id } },
      select: { id: true },
    });
    if (!link) {
      throw new ForbiddenError('You can only access billing records for linked children', {
        code: 'FORBIDDEN',
      });
    }
  }

  function emitPaymentUpdate(payment, invoice) {
    if (!payment?.reference) return;
    const payload = {
      reference: payment.reference,
      status: payment.status,
      receiptNumber: payment.receiptNumber ?? null,
      invoiceId: payment.invoiceId,
      invoiceStatus: invoice?.status ?? null,
      paidKobo: invoice ? Number(invoice.paidKobo) : null,
      overpaidKobo: invoice ? Number(invoice.overpaidKobo) : null,
      flaggedForBursar: invoice?.flaggedForBursar ?? false,
    };

    sse.sendEvent(payment.reference, 'payment.updated', payload);
    if (
      payment.status === PAYMENT_STATUS.SUCCEEDED ||
      payment.status === PAYMENT_STATUS.FAILED ||
      payment.status === PAYMENT_STATUS.CANCELLED
    ) {
      sse.close(payment.reference);
    }
  }

  // ---------------- Fee Items ----------------
  async function createFeeItem(input) {
    const term = await db.term.findUnique({ where: { id: input.termId }, select: { id: true } });
    if (!term) throw new NotFoundError('Term not found', { code: 'TERM_NOT_FOUND' });

    return db.feeItem.create({
      data: {
        termId: input.termId,
        level: input.level,
        stream: input.stream,
        name: input.name,
        amountKobo: BigInt(input.amountKobo),
      },
    });
  }

  async function listFeeItems(query) {
    const paging = parsePagination(query, {
      allowedSortFields: ['createdAt', 'name', 'level'],
      defaultSort: 'createdAt',
      defaultOrder: 'desc',
    });
    const where = {
      ...(query.termId ? { termId: query.termId } : {}),
      ...(query.level ? { level: query.level } : {}),
      ...(query.stream ? { stream: query.stream } : {}),
    };

    const [rows, total] = await Promise.all([
      db.feeItem.findMany({ where, skip: paging.skip, take: paging.take, orderBy: paging.orderBy }),
      db.feeItem.count({ where }),
    ]);

    return {
      data: rows,
      meta: buildPaginationMeta({ page: paging.page, limit: paging.limit, total }),
    };
  }

  async function updateFeeItem(id, input) {
    const existing = await db.feeItem.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundError('Fee item not found', { code: 'FEE_ITEM_NOT_FOUND' });

    return db.feeItem.update({
      where: { id },
      data: {
        ...(input.level !== undefined ? { level: input.level } : {}),
        ...(input.stream !== undefined ? { stream: input.stream } : {}),
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.amountKobo !== undefined ? { amountKobo: BigInt(input.amountKobo) } : {}),
      },
    });
  }

  async function deleteFeeItem(id) {
    const existing = await db.feeItem.findUnique({ where: { id }, select: { id: true } });
    if (!existing) throw new NotFoundError('Fee item not found', { code: 'FEE_ITEM_NOT_FOUND' });
    await db.feeItem.delete({ where: { id } });
  }

  // ---------------- Invoices ----------------
  async function issueBulkInvoices({ termId, level, issuedById }) {
    const term = await db.term.findUnique({ where: { id: termId } });
    if (!term) throw new NotFoundError('Term not found', { code: 'TERM_NOT_FOUND' });

    const enrollments = await db.enrollment.findMany({
      where: { termId, status: ENROLLMENT_STATUS.ACTIVE },
    });

    if (enrollments.length === 0) {
      return { issuedCount: 0, skippedCount: 0, invoices: [] };
    }

    const classRoomIds = [...new Set(enrollments.map((e) => e.classRoomId))];
    const classRooms = await db.classRoom.findMany({
      where: { id: { in: classRoomIds } },
    });
    const classRoomMap = new Map(classRooms.map((c) => [c.id, c]));

    const feeItems = await db.feeItem.findMany({ where: { termId } });
    const year = formatDateOnly(term.startDate).slice(0, 4);

    return db.$transaction(async (tx) => {
      const created = [];
      let skippedCount = 0;

      for (const enrollment of enrollments) {
        const classRoom = classRoomMap.get(enrollment.classRoomId);
        if (!classRoom) continue;
        if (level && classRoom.level !== level) continue;

        const existing = await tx.invoice.findUnique({
          where: {
            studentId_termId: { studentId: enrollment.studentId, termId },
          },
          select: { id: true },
        });
        if (existing) {
          skippedCount += 1;
          continue;
        }

        const applicableFees = feeItems.filter(
          (f) =>
            f.level === classRoom.level &&
            (f.stream === FEE_STREAMS.ALL || f.stream === classRoom.stream),
        );
        if (applicableFees.length === 0) {
          skippedCount += 1;
          continue;
        }

        const totalKobo = applicableFees.reduce((sum, f) => sum + toKoboBigInt(f.amountKobo), 0n);
        const seq = await nextSequence(tx, `INV-${year}-T${term.number}`);
        const invoiceNumber = formatSequenceId(`INV-${year}-T${term.number}`, seq, 5);

        const invoice = await tx.invoice.create({
          data: {
            invoiceNumber,
            studentId: enrollment.studentId,
            termId,
            totalKobo,
            paidKobo: 0n,
            overpaidKobo: 0n,
            status: INVOICE_STATUS.UNPAID,
            flaggedForBursar: false,
            issuedById,
          },
        });

        const items = [];
        for (const fee of applicableFees) {
          items.push(
            await tx.invoiceItem.create({
              data: {
                invoiceId: invoice.id,
                name: fee.name,
                amountKobo: toKoboBigInt(fee.amountKobo),
              },
            }),
          );
        }

        created.push({ ...enrichInvoice(invoice, term), items });
      }

      return { issuedCount: created.length, skippedCount, invoices: created };
    });
  }

  async function listInvoices(query, requester) {
    const paging = parsePagination(query, {
      allowedSortFields: ['createdAt', 'status'],
      defaultSort: 'createdAt',
      defaultOrder: 'desc',
    });

    const where = {
      ...(query.termId ? { termId: query.termId } : {}),
      ...(query.studentId ? { studentId: query.studentId } : {}),
      ...(query.status ? { status: query.status } : {}),
      ...(query.flaggedForBursar !== undefined
        ? { flaggedForBursar: query.flaggedForBursar }
        : {}),
    };

    if (requester.role === ROLES.PARENT) {
      const parent = await db.parent.findUnique({
        where: { userId: requester.id },
        select: { id: true },
      });
      if (!parent) {
        return {
          data: [],
          meta: buildPaginationMeta({ page: paging.page, limit: paging.limit, total: 0 }),
        };
      }
      const links = await db.studentParent.findMany({
        where: { parentId: parent.id },
        select: { studentId: true },
      });
      const childIds = links.map((l) => l.studentId);
      if (query.studentId && !childIds.includes(query.studentId)) {
        throw new ForbiddenError('You can only view invoices for linked children', {
          code: 'FORBIDDEN',
        });
      }
      where.studentId = query.studentId ? query.studentId : { in: childIds };
    } else if (requester.role !== ROLES.ADMIN && requester.role !== ROLES.BURSAR) {
      throw new ForbiddenError('You do not have permission to list invoices', {
        code: 'FORBIDDEN',
      });
    }

    const [rows, total] = await Promise.all([
      db.invoice.findMany({ where, skip: paging.skip, take: paging.take, orderBy: paging.orderBy }),
      db.invoice.count({ where }),
    ]);

    const termIds = [...new Set(rows.map((r) => r.termId))];
    const terms =
      termIds.length > 0 ? await db.term.findMany({ where: { id: { in: termIds } } }) : [];
    const termMap = new Map(terms.map((t) => [t.id, t]));

    return {
      data: rows.map((inv) => enrichInvoice(inv, termMap.get(inv.termId))),
      meta: buildPaginationMeta({ page: paging.page, limit: paging.limit, total }),
    };
  }

  async function getInvoiceById(id, requester) {
    const invoice = await db.invoice.findUnique({ where: { id } });
    if (!invoice) throw new NotFoundError('Invoice not found', { code: 'INVOICE_NOT_FOUND' });

    await ensureParentOwnsStudent(requester, invoice.studentId);

    const [term, items, payments] = await Promise.all([
      db.term.findUnique({ where: { id: invoice.termId } }),
      db.invoiceItem.findMany({ where: { invoiceId: id } }),
      db.payment.findMany({ where: { invoiceId: id }, orderBy: { createdAt: 'desc' } }),
    ]);

    return {
      ...enrichInvoice(invoice, term),
      items,
      payments,
    };
  }

  // ---------------- Shared Atomic Settlement ----------------
  async function settlePayment({
    paymentId,
    channel = null,
    feeKobo = 0n,
    grossAmountKobo = null,
    paidAt = new Date(),
  }) {
    const result = await db.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({ where: { id: paymentId } });
      if (!payment) throw new NotFoundError('Payment not found', { code: 'PAYMENT_NOT_FOUND' });

      // Row-level lock on MySQL InnoDB to serialize concurrent settlements on the same invoice
      if (typeof tx.$executeRaw === 'function') {
        await tx.$executeRaw`SELECT id FROM invoices WHERE id = ${payment.invoiceId} FOR UPDATE`;
      }

      if (payment.status === PAYMENT_STATUS.SUCCEEDED) {
        const currentInvoice = await tx.invoice.findUnique({ where: { id: payment.invoiceId } });
        return { payment, invoice: currentInvoice, alreadySettled: true };
      }

      if (
        payment.status === PAYMENT_STATUS.ADJUSTED ||
        payment.status === PAYMENT_STATUS.CANCELLED
      ) {
        throw new ConflictError(`Cannot settle a payment in status ${payment.status}`, {
          code: 'INVALID_PAYMENT_STATE',
        });
      }

      const invoice = await tx.invoice.findUnique({ where: { id: payment.invoiceId } });
      if (!invoice) throw new NotFoundError('Invoice not found', { code: 'INVOICE_NOT_FOUND' });

      const year = getLagosDateString(paidAt).slice(0, 4);
      const seq = await nextSequence(tx, `RCP-${year}`);
      const receiptNumber = formatSequenceId(`RCP-${year}`, seq, 6);

      const requested = toKoboBigInt(payment.requestedAmountKobo);
      const gross =
        grossAmountKobo !== null && grossAmountKobo !== undefined
          ? toKoboBigInt(grossAmountKobo)
          : requested;

      const updatedPayment = await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PAYMENT_STATUS.SUCCEEDED,
          receiptNumber,
          channel,
          feeKobo: toKoboBigInt(feeKobo),
          grossAmountKobo: gross,
          paidAt,
        },
      });

      const newPaidKobo = toKoboBigInt(invoice.paidKobo) + requested;
      const balances = computeInvoiceBalances({
        totalKobo: invoice.totalKobo,
        paidKobo: newPaidKobo,
      });
      const isOverpaid = balances.overpaidKobo > 0n;
      const newStatus = computeInvoiceStatus(invoice.totalKobo, newPaidKobo, invoice.status);

      const updatedInvoice = await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          paidKobo: newPaidKobo,
          overpaidKobo: balances.overpaidKobo,
          status: newStatus,
          flaggedForBursar: invoice.flaggedForBursar || isOverpaid,
        },
      });

      if (isOverpaid && payment.recordedById) {
        await audit.writeLog(
          {
            actorId: payment.recordedById,
            action: 'INVOICE_OVERPAID_FLAGGED',
            entityType: 'Invoice',
            entityId: invoice.id,
            beforeJson: {
              paidKobo: invoice.paidKobo.toString(),
              overpaidKobo: invoice.overpaidKobo.toString(),
              flaggedForBursar: invoice.flaggedForBursar,
            },
            afterJson: {
              paidKobo: newPaidKobo.toString(),
              overpaidKobo: balances.overpaidKobo.toString(),
              flaggedForBursar: true,
              paymentReference: updatedPayment.reference,
            },
            reason: 'Concurrent payment resulted in overpayment; flagged for Bursar review',
          },
          tx,
        );
      }

      return { payment: updatedPayment, invoice: updatedInvoice, alreadySettled: false };
    });

    emitPaymentUpdate(result.payment, result.invoice);
    return result;
  }

  // ---------------- Paystack Initialize ----------------
  async function initializePaystackPayment({ invoiceId, amountKobo, callbackUrl, requester }) {
    const invoice = await db.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundError('Invoice not found', { code: 'INVOICE_NOT_FOUND' });

    await ensureParentOwnsStudent(requester, invoice.studentId);

    if (invoice.status === INVOICE_STATUS.VOIDED) {
      throw new ConflictError('Cannot pay a voided invoice', { code: 'INVOICE_VOIDED' });
    }

    const term = await db.term.findUnique({ where: { id: invoice.termId } });
    const { balanceKobo } = computeInvoiceBalances({
      totalKobo: invoice.totalKobo,
      paidKobo: invoice.paidKobo,
    });

    const requested = BigInt(amountKobo);
    const check = validatePartPayment({
      amountKobo: requested,
      balanceKobo,
      minPartPaymentKobo: toKoboBigInt(term?.minPartPaymentKobo ?? 0n),
    });
    if (!check.valid) {
      throw new BadRequestError(check.reason, { code: 'INVALID_PAYMENT_AMOUNT' });
    }

    const user = await db.user.findUnique({
      where: { id: requester.id },
      select: { email: true, loginId: true },
    });
    const email = user?.email ?? user?.loginId;

    const reference = generateReference('PAY');
    const payment = await db.payment.create({
      data: {
        invoiceId,
        reference,
        method: PAYMENT_METHODS.PAYSTACK,
        requestedAmountKobo: requested,
        feeKobo: 0n,
        grossAmountKobo: requested,
        currency: CURRENCY,
        status: PAYMENT_STATUS.PENDING,
        recordedById: requester.id,
      },
    });

    const init = await paystack.initializeTransaction({
      email,
      amountKobo: requested,
      reference,
      callbackUrl,
      metadata: {
        invoiceId: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        studentId: invoice.studentId,
      },
    });

    return {
      payment,
      authorizationUrl: init.authorizationUrl,
      accessCode: init.accessCode,
    };
  }

  // ---------------- Paystack Verify ----------------
  async function verifyPaystackPayment({ reference, requester = null }) {
    const payment = await db.payment.findUnique({ where: { reference } });
    if (!payment) throw new NotFoundError('Payment not found', { code: 'PAYMENT_NOT_FOUND' });

    if (requester) {
      const invoice = await db.invoice.findUnique({ where: { id: payment.invoiceId } });
      await ensureParentOwnsStudent(requester, invoice.studentId);
    }

    if (payment.status === PAYMENT_STATUS.SUCCEEDED) {
      const invoice = await db.invoice.findUnique({ where: { id: payment.invoiceId } });
      return { payment, invoice, alreadySettled: true };
    }

    const verified = await paystack.verifyTransaction(reference);

    if (verified.reference !== payment.reference) {
      throw new BadRequestError('Payment reference mismatch from provider', {
        code: 'PAYMENT_REFERENCE_MISMATCH',
      });
    }
    if (verified.currency !== CURRENCY) {
      throw new BadRequestError(`Unexpected currency ${verified.currency}`, {
        code: 'PAYMENT_CURRENCY_MISMATCH',
      });
    }

    if (verified.status === 'success') {
      const expectedAmount = toKoboBigInt(payment.requestedAmountKobo);
      if (
        verified.requestedAmountKobo === null ||
        verified.requestedAmountKobo !== expectedAmount
      ) {
        throw new BadRequestError('Verified payment amount does not match requested amount', {
          code: 'PAYMENT_AMOUNT_MISMATCH',
        });
      }

      return settlePayment({
        paymentId: payment.id,
        channel: verified.channel,
        feeKobo: verified.feeKobo,
        grossAmountKobo: verified.grossAmountKobo,
        paidAt: verified.paidAt ?? new Date(),
      });
    }

    if (verified.status === 'failed' || verified.status === 'abandoned') {
      const updated = await db.payment.update({
        where: { id: payment.id },
        data: { status: PAYMENT_STATUS.FAILED, channel: verified.channel },
      });
      const invoice = await db.invoice.findUnique({ where: { id: payment.invoiceId } });
      emitPaymentUpdate(updated, invoice);
      return { payment: updated, invoice, alreadySettled: false };
    }

    const invoice = await db.invoice.findUnique({ where: { id: payment.invoiceId } });
    return { payment, invoice, alreadySettled: false };
  }

  // ---------------- Manual Cash / Bank Payments ----------------
  async function recordManualPayment({
    invoiceId,
    method,
    amountKobo,
    proofReference = null,
    notes = null,
    recordedById,
  }) {
    const invoice = await db.invoice.findUnique({ where: { id: invoiceId } });
    if (!invoice) throw new NotFoundError('Invoice not found', { code: 'INVOICE_NOT_FOUND' });
    if (invoice.status === INVOICE_STATUS.VOIDED) {
      throw new ConflictError('Cannot record payment for a voided invoice', {
        code: 'INVOICE_VOIDED',
      });
    }

    if (method === PAYMENT_METHODS.BANK_TRANSFER && !proofReference) {
      throw new BadRequestError('proofReference is required for BANK_TRANSFER payments', {
        code: 'PROOF_REFERENCE_REQUIRED',
      });
    }

    if (proofReference) {
      const dup = await db.payment.findUnique({
        where: { proofReference },
        select: { id: true },
      });
      if (dup) {
        throw new ConflictError('A payment with this proofReference already exists', {
          code: 'DUPLICATE_PROOF_REFERENCE',
        });
      }
    }

    const term = await db.term.findUnique({ where: { id: invoice.termId } });
    const { balanceKobo } = computeInvoiceBalances({
      totalKobo: invoice.totalKobo,
      paidKobo: invoice.paidKobo,
    });

    const requested = BigInt(amountKobo);
    const check = validatePartPayment({
      amountKobo: requested,
      balanceKobo,
      minPartPaymentKobo: toKoboBigInt(term?.minPartPaymentKobo ?? 0n),
    });
    if (!check.valid) {
      throw new BadRequestError(check.reason, { code: 'INVALID_PAYMENT_AMOUNT' });
    }

    const reference = generateReference(method === PAYMENT_METHODS.CASH ? 'CSH' : 'BNK');
    const created = await db.payment.create({
      data: {
        invoiceId,
        reference,
        method,
        channel: method.toLowerCase(),
        requestedAmountKobo: requested,
        feeKobo: 0n,
        grossAmountKobo: requested,
        currency: CURRENCY,
        status: PAYMENT_STATUS.PENDING,
        recordedById,
        proofReference,
        notes,
      },
    });

    const settled = await settlePayment({
      paymentId: created.id,
      channel: method.toLowerCase(),
      feeKobo: 0n,
      grossAmountKobo: requested,
      paidAt: new Date(),
    });

    await audit.writeLog({
      actorId: recordedById,
      action: 'MANUAL_PAYMENT_RECORDED',
      entityType: 'Payment',
      entityId: settled.payment.id,
      afterJson: {
        invoiceId,
        reference: settled.payment.reference,
        receiptNumber: settled.payment.receiptNumber,
        method,
        amountKobo: requested.toString(),
        proofReference,
      },
      reason: notes,
      approvedById: recordedById,
    });

    return settled;
  }

  // ---------------- Refunds / Disputes (Immutable Adjustment Rows) ----------------
  async function refundPayment({ paymentId, method = 'REFUND', amountKobo, reason, actorId }) {
    const original = await db.payment.findUnique({ where: { id: paymentId } });
    if (!original) throw new NotFoundError('Payment not found', { code: 'PAYMENT_NOT_FOUND' });

    if (original.status !== PAYMENT_STATUS.SUCCEEDED) {
      throw new ConflictError('Only succeeded payments can be refunded or disputed', {
        code: 'PAYMENT_NOT_REFUNDABLE',
      });
    }

    const maxRefund = toKoboBigInt(original.requestedAmountKobo);
    const refundAmount = amountKobo !== undefined ? BigInt(amountKobo) : maxRefund;
    if (refundAmount <= 0n || refundAmount > maxRefund) {
      throw new BadRequestError('Refund amount must be positive and cannot exceed original payment', {
        code: 'INVALID_REFUND_AMOUNT',
      });
    }

    return db.$transaction(async (tx) => {
      if (typeof tx.$executeRaw === 'function') {
        await tx.$executeRaw`SELECT id FROM invoices WHERE id = ${original.invoiceId} FOR UPDATE`;
      }

      const invoice = await tx.invoice.findUnique({ where: { id: original.invoiceId } });
      if (!invoice) throw new NotFoundError('Invoice not found', { code: 'INVOICE_NOT_FOUND' });

      const adjustment = await tx.payment.create({
        data: {
          invoiceId: original.invoiceId,
          reference: generateReference(method === 'DISPUTE' ? 'DSP' : 'RFD'),
          method,
          channel: 'adjustment',
          requestedAmountKobo: refundAmount,
          feeKobo: 0n,
          grossAmountKobo: refundAmount,
          currency: CURRENCY,
          status: PAYMENT_STATUS.ADJUSTED,
          paidAt: new Date(),
          recordedById: actorId,
          notes: `Adjustment for ${original.reference}: ${reason}`,
        },
      });

      const currentPaid = toKoboBigInt(invoice.paidKobo);
      const newPaidKobo = currentPaid > refundAmount ? currentPaid - refundAmount : 0n;
      const balances = computeInvoiceBalances({
        totalKobo: invoice.totalKobo,
        paidKobo: newPaidKobo,
      });
      const newStatus = computeInvoiceStatus(invoice.totalKobo, newPaidKobo, invoice.status);

      const updatedInvoice = await tx.invoice.update({
        where: { id: invoice.id },
        data: {
          paidKobo: newPaidKobo,
          overpaidKobo: balances.overpaidKobo,
          status: newStatus,
        },
      });

      await audit.writeLog(
        {
          actorId,
          action: method === 'DISPUTE' ? 'PAYMENT_DISPUTED' : 'PAYMENT_REFUNDED',
          entityType: 'Payment',
          entityId: original.id,
          beforeJson: {
            paidKobo: currentPaid.toString(),
            status: invoice.status,
          },
          afterJson: {
            adjustmentId: adjustment.id,
            adjustmentReference: adjustment.reference,
            refundAmountKobo: refundAmount.toString(),
            paidKobo: newPaidKobo.toString(),
            status: newStatus,
          },
          reason,
          approvedById: actorId,
        },
        tx,
      );

      return { adjustment, invoice: updatedInvoice };
    });
  }

  // ---------------- Receipts ----------------
  async function getReceipt({ reference, requester }) {
    const payment = await db.payment.findUnique({ where: { reference } });
    if (!payment) throw new NotFoundError('Payment not found', { code: 'PAYMENT_NOT_FOUND' });

    const invoice = await db.invoice.findUnique({ where: { id: payment.invoiceId } });
    await ensureParentOwnsStudent(requester, invoice.studentId);

    if (payment.status !== PAYMENT_STATUS.SUCCEEDED) {
      throw new ConflictError('Receipt is only available for succeeded payments', {
        code: 'RECEIPT_UNAVAILABLE',
      });
    }

    const [student, term] = await Promise.all([
      db.student.findUnique({
        where: { id: invoice.studentId },
        select: { id: true, admissionNumber: true, firstName: true, lastName: true },
      }),
      db.term.findUnique({ where: { id: invoice.termId }, select: { id: true, name: true } }),
    ]);

    return {
      receiptNumber: payment.receiptNumber,
      reference: payment.reference,
      method: payment.method,
      channel: payment.channel,
      currency: payment.currency,
      amountKobo: payment.requestedAmountKobo,
      feeKobo: payment.feeKobo,
      grossAmountKobo: payment.grossAmountKobo,
      paidAt: payment.paidAt,
      invoice: {
        id: invoice.id,
        invoiceNumber: invoice.invoiceNumber,
        totalKobo: invoice.totalKobo,
        paidKobo: invoice.paidKobo,
        status: invoice.status,
      },
      student,
      term,
    };
  }

  // ---------------- Reports ----------------
  async function getDebtorsReport({ termId, level } = {}) {
    const where = {
      ...(termId ? { termId } : {}),
      status: { in: [INVOICE_STATUS.UNPAID, INVOICE_STATUS.PARTIAL] },
    };

    const invoices = await db.invoice.findMany({ where });
    const termIds = [...new Set(invoices.map((i) => i.termId))];
    const terms =
      termIds.length > 0 ? await db.term.findMany({ where: { id: { in: termIds } } }) : [];
    const termMap = new Map(terms.map((t) => [t.id, t]));

    let levelByStudent = null;
    if (level) {
      const enrollments = await db.enrollment.findMany({
        where: termId ? { termId } : {},
      });
      const classRooms = await db.classRoom.findMany({ where: { level } });
      const classIds = new Set(classRooms.map((c) => c.id));
      levelByStudent = new Set(
        enrollments.filter((e) => classIds.has(e.classRoomId)).map((e) => e.studentId),
      );
    }

    const debtors = [];
    let totalOutstandingKobo = 0n;

    for (const inv of invoices) {
      if (levelByStudent && !levelByStudent.has(inv.studentId)) continue;
      const enriched = enrichInvoice(inv, termMap.get(inv.termId));
      if (enriched.balanceKobo > 0n) {
        debtors.push(enriched);
        totalOutstandingKobo += enriched.balanceKobo;
      }
    }

    return {
      count: debtors.length,
      totalOutstandingKobo,
      debtors,
    };
  }

  async function getCollectionsReport({ termId } = {}) {
    const invoiceWhere = termId ? { termId } : {};
    const invoices = await db.invoice.findMany({ where: invoiceWhere });
    const invoiceIds = new Set(invoices.map((i) => i.id));

    const allPayments = await db.payment.findMany({});
    const payments = allPayments.filter((p) => invoiceIds.has(p.invoiceId));

    let totalCollectedKobo = 0n;
    let totalAdjustmentsKobo = 0n;
    const byMethod = {};

    for (const p of payments) {
      const amount = toKoboBigInt(p.requestedAmountKobo);
      if (p.status === PAYMENT_STATUS.SUCCEEDED) {
        totalCollectedKobo += amount;
        byMethod[p.method] = (byMethod[p.method] ?? 0n) + amount;
      } else if (p.status === PAYMENT_STATUS.ADJUSTED) {
        totalAdjustmentsKobo += amount;
        byMethod[p.method] = (byMethod[p.method] ?? 0n) + amount;
      }
    }

    return {
      termId: termId ?? null,
      totalCollectedKobo,
      totalAdjustmentsKobo,
      netCollectedKobo:
        totalCollectedKobo > totalAdjustmentsKobo
          ? totalCollectedKobo - totalAdjustmentsKobo
          : 0n,
      byMethod,
    };
  }

  // ---------------- SSE Ownership Check ----------------
  async function getPaymentForStream({ reference, requester }) {
    const payment = await db.payment.findUnique({ where: { reference } });
    if (!payment) throw new NotFoundError('Payment not found', { code: 'PAYMENT_NOT_FOUND' });

    const invoice = await db.invoice.findUnique({ where: { id: payment.invoiceId } });
    await ensureParentOwnsStudent(requester, invoice.studentId);

    return { payment, invoice };
  }

  return {
    createFeeItem,
    listFeeItems,
    updateFeeItem,
    deleteFeeItem,
    issueBulkInvoices,
    listInvoices,
    getInvoiceById,
    settlePayment,
    initializePaystackPayment,
    verifyPaystackPayment,
    recordManualPayment,
    refundPayment,
    getReceipt,
    getDebtorsReport,
    getCollectionsReport,
    getPaymentForStream,
  };
}

export const feesService = createFeesService();
