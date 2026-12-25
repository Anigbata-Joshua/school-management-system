import { CURRENCY } from '../config/constants.js';
import { BadRequestError } from '../errors/httpErrors.js';

/**
 * Converts a whole-kobo value (bigint, integer number, or integer digit string)
 * to BigInt. Rejects floats, NaN, and non-numeric inputs.
 */
export function toKoboBigInt(value, fieldName = 'amountKobo') {
  if (typeof value === 'bigint') return value;

  if (typeof value === 'number') {
    if (!Number.isSafeInteger(value)) {
      throw new BadRequestError(`${fieldName} must be a whole integer in kobo`, {
        code: 'INVALID_AMOUNT',
      });
    }
    return BigInt(value);
  }

  if (typeof value === 'string' && /^-?\d+$/.test(value.trim())) {
    return BigInt(value.trim());
  }

  throw new BadRequestError(`${fieldName} must be a whole integer in kobo`, {
    code: 'INVALID_AMOUNT',
  });
}

export function assertPositiveKobo(value, fieldName = 'amountKobo') {
  const kobo = toKoboBigInt(value, fieldName);
  if (kobo <= 0n) {
    throw new BadRequestError(`${fieldName} must be greater than zero`, {
      code: 'INVALID_AMOUNT',
    });
  }
  return kobo;
}

export function assertNonNegativeKobo(value, fieldName = 'amountKobo') {
  const kobo = toKoboBigInt(value, fieldName);
  if (kobo < 0n) {
    throw new BadRequestError(`${fieldName} cannot be negative`, {
      code: 'INVALID_AMOUNT',
    });
  }
  return kobo;
}

/**
 * Formats whole kobo as an NGN display string (e.g. 150050n -> "NGN 1,500.50").
 */
export function formatNaira(koboValue) {
  const kobo = toKoboBigInt(koboValue);
  const isNegative = kobo < 0n;
  const abs = isNegative ? -kobo : kobo;
  const naira = abs / 100n;
  const remainder = String(abs % 100n).padStart(2, '0');
  const formattedNaira = naira.toLocaleString('en-NG');
  return `${isNegative ? '-' : ''}${CURRENCY} ${formattedNaira}.${remainder}`;
}

/**
 * Computes balance and overpayment without floating-point math.
 */
export function computeInvoiceBalances({ totalKobo, paidKobo }) {
  const total = assertNonNegativeKobo(totalKobo, 'totalKobo');
  const paid = assertNonNegativeKobo(paidKobo, 'paidKobo');
  const rawBalance = total - paid;

  return {
    balanceKobo: rawBalance > 0n ? rawBalance : 0n,
    overpaidKobo: rawBalance < 0n ? -rawBalance : 0n,
  };
}

/**
 * Validates a part-payment amount against remaining balance and minimum threshold.
 * Rule: amount must be <= balance, and either >= minPartPaymentKobo OR equal to
 * the exact remaining balance when remaining balance < minPartPaymentKobo.
 */
export function validatePartPayment({ amountKobo, balanceKobo, minPartPaymentKobo }) {
  const amount = assertPositiveKobo(amountKobo, 'amountKobo');
  const balance = assertNonNegativeKobo(balanceKobo, 'balanceKobo');
  const minimum = assertNonNegativeKobo(minPartPaymentKobo, 'minPartPaymentKobo');

  if (balance === 0n) {
    return { valid: false, reason: 'Invoice is already fully paid' };
  }

  if (amount > balance) {
    return { valid: false, reason: 'Payment amount exceeds the remaining balance' };
  }

  if (balance < minimum) {
    if (amount !== balance) {
      return {
        valid: false,
        reason: 'Remaining balance is below minimum part payment; please pay the exact balance',
      };
    }
    return { valid: true, reason: null };
  }

  if (amount < minimum) {
    return {
      valid: false,
      reason: `Payment amount must be at least ${formatNaira(minimum)}`,
    };
  }

  return { valid: true, reason: null };
}
