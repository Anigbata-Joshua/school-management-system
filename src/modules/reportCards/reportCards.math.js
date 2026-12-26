import { ATTENDANCE_STATUS } from '../../config/constants.js';

export function round2(value) {
  if (value === null || value === undefined || Number.isNaN(value)) return null;
  return Math.round(value * 100) / 100;
}

/**
 * Computes the arithmetic mean of present numeric values only.
 * Null/undefined entries are excluded from the divisor so mid-session
 * transfer students are never penalized with zeros.
 */
export function computeAverage(values) {
  const present = values.filter((v) => typeof v === 'number' && Number.isFinite(v));
  if (present.length === 0) return null;
  const sum = present.reduce((acc, n) => acc + n, 0);
  return round2(sum / present.length);
}

/**
 * Builds per-subject cumulative fields across Terms 1, 2, and 3.
 */
export function buildCumulativeItem({
  termNumber,
  currentTotal,
  prevTerm1Total = null,
  prevTerm2Total = null,
}) {
  if (termNumber === 1) {
    return {
      term1Total: currentTotal,
      term2Total: null,
      term3Total: null,
      annualAverage: null,
    };
  }

  if (termNumber === 2) {
    return {
      term1Total: prevTerm1Total,
      term2Total: currentTotal,
      term3Total: null,
      annualAverage: null,
    };
  }

  // Term 3: cumulative annual average over available terms only
  return {
    term1Total: prevTerm1Total,
    term2Total: prevTerm2Total,
    term3Total: currentTotal,
    annualAverage: computeAverage([prevTerm1Total, prevTerm2Total, currentTotal]),
  };
}

/**
 * Computes overall term1Average, term2Average, term3Average, and sessionAverage.
 */
export function computeReportCardAverages({
  termNumber,
  currentTermAverage,
  prevTerm1Average = null,
  prevTerm2Average = null,
}) {
  if (termNumber === 1) {
    return {
      term1Average: round2(currentTermAverage),
      term2Average: null,
      term3Average: null,
      sessionAverage: null,
    };
  }

  if (termNumber === 2) {
    return {
      term1Average: round2(prevTerm1Average),
      term2Average: round2(currentTermAverage),
      term3Average: null,
      sessionAverage: null,
    };
  }

  return {
    term1Average: round2(prevTerm1Average),
    term2Average: round2(prevTerm2Average),
    term3Average: round2(currentTermAverage),
    sessionAverage: computeAverage([prevTerm1Average, prevTerm2Average, currentTermAverage]),
  };
}

export function countAttendanceStatuses(records) {
  let daysPresent = 0;
  let daysAbsent = 0;
  let daysLate = 0;
  let daysExcused = 0;

  for (const r of records) {
    if (r.status === ATTENDANCE_STATUS.PRESENT) daysPresent += 1;
    else if (r.status === ATTENDANCE_STATUS.ABSENT) daysAbsent += 1;
    else if (r.status === ATTENDANCE_STATUS.LATE) daysLate += 1;
    else if (r.status === ATTENDANCE_STATUS.EXCUSED) daysExcused += 1;
  }

  return { daysPresent, daysAbsent, daysLate, daysExcused };
}
