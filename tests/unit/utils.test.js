import crypto from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { serializeBigInt } from '../../src/utils/apiResponse.js';
import { verifyPaystackSignature } from '../../src/utils/crypto.js';
import {
  getLagosDateString,
  isAfterDateOnly,
  isValidCalendarDate,
  parseDateOnlyToUTC,
  formatDateOnly,
} from '../../src/utils/date.js';
import {
  computeInvoiceBalances,
  formatNaira,
  toKoboBigInt,
  validatePartPayment,
} from '../../src/utils/money.js';
import { buildPaginationMeta, parsePagination } from '../../src/utils/pagination.js';

describe('apiResponse.serializeBigInt', () => {
  it('converts safe BigInt to number and oversized BigInt to string', () => {
    const now = new Date('2026-01-15T10:00:00.000Z');
    const result = serializeBigInt({
      paidKobo: 500000n,
      huge: 99999999999999999999n,
      createdAt: now,
      nested: [{ amount: 250n }],
    });

    expect(result).toEqual({
      paidKobo: 500000,
      huge: '99999999999999999999',
      createdAt: '2026-01-15T10:00:00.000Z',
      nested: [{ amount: 250 }],
    });
  });
});

describe('date utils (Africa/Lagos)', () => {
  it('shifts UTC midnight boundary into Africa/Lagos (UTC+1)', () => {
    const instant = new Date('2026-03-31T23:30:00.000Z');
    expect(getLagosDateString(instant)).toBe('2026-04-01');
  });

  it('validates real calendar dates and rejects impossible ones', () => {
    expect(isValidCalendarDate('2026-02-28')).toBe(true);
    expect(isValidCalendarDate('2026-02-31')).toBe(false);
    expect(isValidCalendarDate('2026-13-01')).toBe(false);
  });

  it('round-trips date-only strings through UTC midnight Date', () => {
    const dt = parseDateOnlyToUTC('2026-09-14');
    expect(formatDateOnly(dt)).toBe('2026-09-14');
    expect(isAfterDateOnly('2026-09-15', '2026-09-14')).toBe(true);
    expect(isAfterDateOnly('2026-09-14', '2026-09-14')).toBe(false);
  });
});

describe('money utils (whole kobo)', () => {
  it('rejects floats and converts integers cleanly', () => {
    expect(toKoboBigInt(1500)).toBe(1500n);
    expect(toKoboBigInt('250000')).toBe(250000n);
    expect(() => toKoboBigInt(15.5)).toThrow(/whole integer/);
  });

  it('formats kobo in NGN and computes balances/overpayment', () => {
    expect(formatNaira(150050n)).toBe('NGN 1,500.50');
    expect(computeInvoiceBalances({ totalKobo: 100000n, paidKobo: 40000n })).toEqual({
      balanceKobo: 60000n,
      overpaidKobo: 0n,
    });
    expect(computeInvoiceBalances({ totalKobo: 100000n, paidKobo: 120000n })).toEqual({
      balanceKobo: 0n,
      overpaidKobo: 20000n,
    });
  });

  it('enforces part-payment minimum and exact final-balance rule', () => {
    expect(
      validatePartPayment({ amountKobo: 10000n, balanceKobo: 50000n, minPartPaymentKobo: 20000n })
        .valid,
    ).toBe(false);
    expect(
      validatePartPayment({ amountKobo: 20000n, balanceKobo: 50000n, minPartPaymentKobo: 20000n })
        .valid,
    ).toBe(true);
    // Remaining balance below minimum -> must pay exact balance
    expect(
      validatePartPayment({ amountKobo: 10000n, balanceKobo: 15000n, minPartPaymentKobo: 20000n })
        .valid,
    ).toBe(false);
    expect(
      validatePartPayment({ amountKobo: 15000n, balanceKobo: 15000n, minPartPaymentKobo: 20000n })
        .valid,
    ).toBe(true);
    expect(
      validatePartPayment({ amountKobo: 60000n, balanceKobo: 50000n, minPartPaymentKobo: 20000n })
        .valid,
    ).toBe(false);
  });
});

describe('pagination utils', () => {
  it('caps limit and ignores non-allowlisted sort fields', () => {
    const parsed = parsePagination(
      { page: '2', limit: '500', sortBy: 'passwordHash', sortOrder: 'asc' },
      { allowedSortFields: ['createdAt', 'fullName'] },
    );
    expect(parsed).toEqual({
      page: 2,
      limit: 100,
      skip: 100,
      take: 100,
      sortBy: 'createdAt',
      sortOrder: 'asc',
      orderBy: { createdAt: 'asc' },
    });
    expect(buildPaginationMeta({ page: 2, limit: 20, total: 45 })).toEqual({
      page: 2,
      limit: 20,
      total: 45,
      totalPages: 3,
      hasNextPage: true,
      hasPrevPage: true,
    });
  });
});

describe('crypto.verifyPaystackSignature', () => {
  const secret = 'whsec_test_key';
  const body = JSON.stringify({ event: 'charge.success', data: { reference: 'PAY-1' } });
  const now = 1_760_000_000;

  function sign(timestamp, payload, key = secret) {
    return crypto.createHmac('sha256', key).update(`${timestamp}.${payload}`, 'utf8').digest('hex');
  }

  it('accepts valid whk_ prefixed signature and handles key rotation', () => {
    const validSig = sign(now, body);
    const header = `t=${now},v1=whk_old:000000,v1=whk_current:${validSig}`;
    const result = verifyPaystackSignature({
      rawBody: Buffer.from(body),
      signatureHeader: header,
      webhookSecret: secret,
      nowSeconds: now + 10,
    });
    expect(result).toEqual({ valid: true, timestamp: now, keyId: 'whk_current' });
  });

  it('rejects tampered body and stale timestamps (>300s)', () => {
    const sig = sign(now, body);
    const header = `t=${now},v1=whk_1:${sig}`;

    expect(
      verifyPaystackSignature({
        rawBody: Buffer.from(body + ' '),
        signatureHeader: header,
        webhookSecret: secret,
        nowSeconds: now,
      }).valid,
    ).toBe(false);

    expect(
      verifyPaystackSignature({
        rawBody: Buffer.from(body),
        signatureHeader: header,
        webhookSecret: secret,
        nowSeconds: now + 301,
      }).valid,
    ).toBe(false);
  });
});
