/**
 * Atomic sequence generator backed by the `SequenceCounter` MySQL table.
 * Call inside a Prisma transaction (`tx`) so gaps/races cannot occur on rollback.
 * Activated once the `SequenceCounter` model is migrated in Phase 2.
 */
export async function nextSequence(tx, key) {
  if (!tx?.sequenceCounter) {
    throw new Error('SequenceCounter model is not available on this Prisma transaction client');
  }

  const counter = await tx.sequenceCounter.upsert({
    where: { key },
    create: { key, seq: 1n },
    update: { seq: { increment: 1n } },
  });

  return counter.seq;
}

export function formatSequenceId(prefix, seq, width = 5) {
  return `${prefix}-${String(seq).padStart(width, '0')}`;
}
