import { LEVEL_GROUPS, STREAMS } from '../../config/constants.js';

const JSS_LEVELS = new Set(['JSS1', 'JSS2', 'JSS3']);

export function isJssLevel(level) {
  return JSS_LEVELS.has(level);
}

/**
 * Validates that a set of grade scale bands covers 0–100 with zero gaps,
 * zero overlaps, valid ranges, and unique grade labels.
 */
export function validateGradeScaleBands(bands) {
  if (!Array.isArray(bands) || bands.length === 0) {
    return { valid: false, reason: 'At least one grade scale band is required' };
  }

  const seenGrades = new Set();
  for (const band of bands) {
    if (
      !Number.isInteger(band.minScore) ||
      !Number.isInteger(band.maxScore) ||
      band.minScore < 0 ||
      band.maxScore > 100 ||
      band.minScore > band.maxScore
    ) {
      return {
        valid: false,
        reason: `Invalid score range for grade ${band.grade}: must be integers in 0-100 with minScore <= maxScore`,
      };
    }

    const gradeKey = String(band.grade ?? '').trim().toUpperCase();
    if (!gradeKey) {
      return { valid: false, reason: 'Grade label cannot be empty' };
    }
    if (seenGrades.has(gradeKey)) {
      return { valid: false, reason: `Duplicate grade label: ${gradeKey}` };
    }
    seenGrades.add(gradeKey);
  }

  const sorted = [...bands].sort((a, b) => a.minScore - b.minScore);

  if (sorted[0].minScore !== 0) {
    return { valid: false, reason: `Grade scale must start at 0 (starts at ${sorted[0].minScore})` };
  }

  for (let i = 1; i < sorted.length; i += 1) {
    const prev = sorted[i - 1];
    const curr = sorted[i];
    if (curr.minScore <= prev.maxScore) {
      return {
        valid: false,
        reason: `Overlapping grade bands between ${prev.grade} (${prev.minScore}-${prev.maxScore}) and ${curr.grade} (${curr.minScore}-${curr.maxScore})`,
      };
    }
    if (curr.minScore !== prev.maxScore + 1) {
      return {
        valid: false,
        reason: `Gap in grade scale between ${prev.maxScore} and ${curr.minScore}`,
      };
    }
  }

  const last = sorted[sorted.length - 1];
  if (last.maxScore !== 100) {
    return { valid: false, reason: `Grade scale must end at 100 (ends at ${last.maxScore})` };
  }

  return { valid: true, reason: null, sorted };
}

/**
 * Looks up the grade band for a numeric score (0–100).
 */
export function lookupGrade(score, bands) {
  const matched = bands.find((band) => score >= band.minScore && score <= band.maxScore);
  return matched ?? null;
}

/**
 * Validates subject stream & levelGroup compatibility with a classroom:
 * - JSS: subject levelGroup in (JSS, BOTH) AND stream === GENERAL
 * - SS:  subject levelGroup in (SS, BOTH) AND (stream === GENERAL OR stream === classRoom.stream)
 */
export function isSubjectCompatibleWithClass(subject, classRoom) {
  if (isJssLevel(classRoom.level)) {
    if (subject.levelGroup !== LEVEL_GROUPS.JSS && subject.levelGroup !== LEVEL_GROUPS.BOTH) {
      return {
        compatible: false,
        reason: `Subject ${subject.code} (${subject.levelGroup}) cannot be assigned to ${classRoom.level}`,
      };
    }
    if (subject.stream !== STREAMS.GENERAL) {
      return {
        compatible: false,
        reason: `JSS class ${classRoom.name} can only take GENERAL subjects (got ${subject.stream})`,
      };
    }
    return { compatible: true, reason: null };
  }

  // Senior Secondary (SS1–SS3)
  if (subject.levelGroup !== LEVEL_GROUPS.SS && subject.levelGroup !== LEVEL_GROUPS.BOTH) {
    return {
      compatible: false,
      reason: `Subject ${subject.code} (${subject.levelGroup}) cannot be assigned to ${classRoom.level}`,
    };
  }

  if (subject.stream !== STREAMS.GENERAL && subject.stream !== classRoom.stream) {
    return {
      compatible: false,
      reason: `Subject ${subject.code} (${subject.stream}) is incompatible with ${classRoom.name} (${classRoom.stream})`,
    };
  }

  return { compatible: true, reason: null };
}
