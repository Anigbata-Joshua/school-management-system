import { describe, expect, it } from 'vitest';
import {
  isSubjectCompatibleWithClass,
  lookupGrade,
  validateGradeScaleBands,
} from '../../src/modules/academics/academics.rules.js';
import { studentDobSchema } from '../../src/utils/validators.js';

const validScale = [
  { minScore: 70, maxScore: 100, grade: 'A', remark: 'Excellent' },
  { minScore: 60, maxScore: 69, grade: 'B', remark: 'Very Good' },
  { minScore: 50, maxScore: 59, grade: 'C', remark: 'Credit' },
  { minScore: 45, maxScore: 49, grade: 'D', remark: 'Pass' },
  { minScore: 40, maxScore: 44, grade: 'E', remark: 'Fair' },
  { minScore: 0, maxScore: 39, grade: 'F', remark: 'Fail' },
];

describe('academics.rules — grade scale', () => {
  it('accepts contiguous 0-100 bands regardless of input order and looks up grades', () => {
    const res = validateGradeScaleBands(validScale);
    expect(res.valid).toBe(true);
    expect(lookupGrade(85, res.sorted)?.grade).toBe('A');
    expect(lookupGrade(40, res.sorted)?.grade).toBe('E');
    expect(lookupGrade(0, res.sorted)?.grade).toBe('F');
  });

  it('rejects gaps, overlaps, missing 0 or 100 bounds, and duplicate grades', () => {
    expect(
      validateGradeScaleBands([
        { minScore: 0, maxScore: 49, grade: 'F', remark: 'Fail' },
        { minScore: 51, maxScore: 100, grade: 'A', remark: 'Pass' },
      ]).valid,
    ).toBe(false);

    expect(
      validateGradeScaleBands([
        { minScore: 0, maxScore: 50, grade: 'F', remark: 'Fail' },
        { minScore: 50, maxScore: 100, grade: 'A', remark: 'Pass' },
      ]).valid,
    ).toBe(false);

    expect(
      validateGradeScaleBands([{ minScore: 10, maxScore: 100, grade: 'A', remark: 'Pass' }]).valid,
    ).toBe(false);

    expect(
      validateGradeScaleBands([
        { minScore: 0, maxScore: 49, grade: 'A', remark: 'One' },
        { minScore: 50, maxScore: 100, grade: 'a', remark: 'Two' },
      ]).valid,
    ).toBe(false);
  });
});

describe('academics.rules — subject/class compatibility', () => {
  it('allows GENERAL + JSS/BOTH subjects for JSS classes and rejects SS/SCIENCE subjects', () => {
    const jss1 = { name: 'JSS 1A', level: 'JSS1', stream: 'GENERAL' };

    expect(
      isSubjectCompatibleWithClass({ code: 'MTH', stream: 'GENERAL', levelGroup: 'BOTH' }, jss1)
        .compatible,
    ).toBe(true);
    expect(
      isSubjectCompatibleWithClass({ code: 'BST', stream: 'GENERAL', levelGroup: 'JSS' }, jss1)
        .compatible,
    ).toBe(true);
    expect(
      isSubjectCompatibleWithClass({ code: 'PHY', stream: 'SCIENCE', levelGroup: 'SS' }, jss1)
        .compatible,
    ).toBe(false);
    expect(
      isSubjectCompatibleWithClass({ code: 'LIT', stream: 'ART', levelGroup: 'BOTH' }, jss1)
        .compatible,
    ).toBe(false);
  });

  it('matches SS stream compatibility properly', () => {
    const ss2Science = { name: 'SS 2 Science', level: 'SS2', stream: 'SCIENCE' };
    const ss2Art = { name: 'SS 2 Art', level: 'SS2', stream: 'ART' };

    expect(
      isSubjectCompatibleWithClass(
        { code: 'ENG', stream: 'GENERAL', levelGroup: 'BOTH' },
        ss2Science,
      ).compatible,
    ).toBe(true);
    expect(
      isSubjectCompatibleWithClass({ code: 'PHY', stream: 'SCIENCE', levelGroup: 'SS' }, ss2Science)
        .compatible,
    ).toBe(true);
    expect(
      isSubjectCompatibleWithClass({ code: 'PHY', stream: 'SCIENCE', levelGroup: 'SS' }, ss2Art)
        .compatible,
    ).toBe(false);
    expect(
      isSubjectCompatibleWithClass({ code: 'BST', stream: 'GENERAL', levelGroup: 'JSS' }, ss2Art)
        .compatible,
    ).toBe(false);
  });
});

describe('studentDobSchema', () => {
  it('accepts valid secondary-school DOB and rejects invalid, future, or underage dates', () => {
    expect(studentDobSchema.safeParse('2012-05-14').success).toBe(true);
    expect(studentDobSchema.safeParse('2012-02-31').success).toBe(false);
    expect(studentDobSchema.safeParse('2030-01-01').success).toBe(false);
    expect(studentDobSchema.safeParse('2024-06-01').success).toBe(false);
  });
});
