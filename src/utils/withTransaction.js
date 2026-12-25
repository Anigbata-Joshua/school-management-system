import { prisma } from '../config/db.js';

const DEFAULT_OPTIONS = {
  maxWait: 5_000,
  timeout: 15_000,
};

/**
 * Runs a Prisma interactive transaction with sensible defaults and optional
 * retry on transient MySQL deadlock/write-conflict errors (P2034).
 */
export async function withTransaction(fn, { retries = 2, ...txOptions } = {}) {
  const options = { ...DEFAULT_OPTIONS, ...txOptions };
  let attempt = 0;

  while (true) {
    try {
      return await prisma.$transaction(fn, options);
    } catch (error) {
      const isConflict = error?.code === 'P2034';
      if (isConflict && attempt < retries) {
        attempt += 1;
        continue;
      }
      throw error;
    }
  }
}
