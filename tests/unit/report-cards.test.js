import { describe, expect, it } from 'vitest';
import {
  buildCumulativeItem,
  computeAverage,
  computeReportCardAverages,
  countAttendanceStatuses,
} from '../../src/modules/reportCards/reportCards.math.js';

describe('reportCards.math', () => {
  it('excludes null/undefined terms when computing averages (transfer student rule)', () => {
    expect(computeAverage([60, 70, 80])).toBe(70);
    expect(computeAverage([null, 70, 90])).toBe(80);
    expect(computeAverage([null, null, 75])).toBe(75);
    expect(computeAverage([null, undefined])).toBeNull();
  });

  it('builds cumulative subject fields across terms', () => {
    expect(buildCumulativeItem({ termNumber: 1, currentTotal: 60 })).toEqual({
      term1Total: 60,
      term2Total: null,
      term3Total: null,
      annualAverage: null,
    });

    expect(
      buildCumulativeItem({ termNumber: 2, currentTotal: 70, prevTerm1Total: 60 }),
    ).toEqual({
      term1Total: 60,
      term2Total: 70,
      term3Total: null,
      annualAverage: null,
    });

    expect(
      buildCumulativeItem({
        termNumber: 3,
        currentTotal: 80,
        prevTerm1Total: 60,
        prevTerm2Total: 70,
      }),
    ).toEqual({
      term1Total: 60,
      term2Total: 70,
      term3Total: 80,
      annualAverage: 70,
    });

    // Mid-session transfer student joining in Term 2 -> divides by 2, not 3
    expect(
      buildCumulativeItem({
        termNumber: 3,
        currentTotal: 90,
        prevTerm1Total: null,
        prevTerm2Total: 70,
      }),
    ).toEqual({
      term1Total: null,
      term2Total: 70,
      term3Total: 90,
      annualAverage: 80,
    });
  });

  it('computes overall term and session averages', () => {
    expect(
      computeReportCardAverages({
        termNumber: 3,
        currentTermAverage: 90,
        prevTerm1Average: null,
        prevTerm2Average: 70,
      }),
    ).toEqual({
      term1Average: null,
      term2Average: 70,
      term3Average: 90,
      sessionAverage: 80,
    });
  });

  it('counts attendance statuses accurately', () => {
    expect(
      countAttendanceStatuses([
        { status: 'PRESENT' },
        { status: 'PRESENT' },
        { status: 'ABSENT' },
        { status: 'LATE' },
        { status: 'EXCUSED' },
      ]),
    ).toEqual({
      daysPresent: 2,
      daysAbsent: 1,
      daysLate: 1,
      daysExcused: 1,
    });
  });
});
