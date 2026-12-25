export const ROLES = Object.freeze({
  ADMIN: 'ADMIN',
  TEACHER: 'TEACHER',
  BURSAR: 'BURSAR',
  PARENT: 'PARENT',
  STUDENT: 'STUDENT',
});

export const STREAMS = Object.freeze({
  GENERAL: 'GENERAL',
  SCIENCE: 'SCIENCE',
  ART: 'ART',
});

export const LEVELS = Object.freeze({
  JSS1: 'JSS1',
  JSS2: 'JSS2',
  JSS3: 'JSS3',
  SS1: 'SS1',
  SS2: 'SS2',
  SS3: 'SS3',
});

export const LEVEL_GROUPS = Object.freeze({
  JSS: 'JSS',
  SS: 'SS',
  BOTH: 'BOTH',
});

export const FEE_STREAMS = Object.freeze({
  ALL: 'ALL',
  SCIENCE: 'SCIENCE',
  ART: 'ART',
});

export const ENROLLMENT_STATUS = Object.freeze({
  ACTIVE: 'ACTIVE',
  TRANSFERRED: 'TRANSFERRED',
  WITHDRAWN: 'WITHDRAWN',
});

export const PROMOTION_STATUS = Object.freeze({
  PENDING: 'PENDING',
  PROMOTED: 'PROMOTED',
  REPEATED: 'REPEATED',
  GRADUATED: 'GRADUATED',
});

export const ATTENDANCE_STATUS = Object.freeze({
  PRESENT: 'PRESENT',
  ABSENT: 'ABSENT',
  LATE: 'LATE',
  EXCUSED: 'EXCUSED',
});

export const INVOICE_STATUS = Object.freeze({
  UNPAID: 'UNPAID',
  PARTIAL: 'PARTIAL',
  PAID: 'PAID',
  VOIDED: 'VOIDED',
});

export const PAYMENT_STATUS = Object.freeze({
  PENDING: 'PENDING',
  SUCCEEDED: 'SUCCEEDED',
  FAILED: 'FAILED',
  CANCELLED: 'CANCELLED',
  ADJUSTED: 'ADJUSTED',
});

export const PAYMENT_METHODS = Object.freeze({
  PAYSTACK: 'PAYSTACK',
  CASH: 'CASH',
  BANK_TRANSFER: 'BANK_TRANSFER',
  REFUND: 'REFUND',
  DISPUTE: 'DISPUTE',
});

export const WEBHOOK_STATUS = Object.freeze({
  RECEIVED: 'RECEIVED',
  PROCESSED: 'PROCESSED',
  FAILED: 'FAILED',
});

export const CURRENCY = 'NGN';
export const TIMEZONE = 'Africa/Lagos';
export const API_PREFIX = '/api/v1';
export const PAYSTACK_WEBHOOK_PATH = '/webhooks/paystack';
export const PAYSTACK_SIGNATURE_TOLERANCE_SECONDS = 300;
export const DEFAULT_CA_MAX = 40;
export const DEFAULT_EXAM_MAX = 60;
export const BCRYPT_SALT_ROUNDS = 12;
export const SSE_HEARTBEAT_MS = 25_000;
