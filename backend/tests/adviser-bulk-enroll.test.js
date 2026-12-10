const { describe, it } = require('node:test');
const assert = require('node:assert/strict');
const {
  isWmsuEmail,
  parseStrictYearLevel,
  checkDirectEnrollmentEligibility,
  resolveStrictAcademicProfile,
} = require('../memberEligibility');

describe('Adviser Bulk Student Enrollment — Eligibility & Strict Validation', () => {
  it('enforces @wmsu.edu.ph email domain strictly', () => {
    assert.equal(isWmsuEmail('juan.delacruz@wmsu.edu.ph'), true);
    assert.equal(isWmsuEmail('STUDENT01@WMSU.EDU.PH'), true);
    assert.equal(isWmsuEmail('juan@gmail.com'), false);
    assert.equal(isWmsuEmail('juan@wmsu.edu.ph.evil.com'), false);
    assert.equal(isWmsuEmail(''), false);
  });

  it('parses year levels strictly from 1 to 6 without silently defaulting invalid values', () => {
    assert.equal(parseStrictYearLevel(1), 1);
    assert.equal(parseStrictYearLevel('2nd Year'), 2);
    assert.equal(parseStrictYearLevel('4'), 4);
    assert.equal(parseStrictYearLevel('6th yr'), 6);
    assert.equal(parseStrictYearLevel(0), null);
    assert.equal(parseStrictYearLevel(7), null);
    assert.equal(parseStrictYearLevel('Freshman'), null);
    assert.equal(parseStrictYearLevel(''), null);
  });

  it('blocks ineligible students based on college, department, year level, org status, and OFFICER_ONLY rules', () => {
    const collegeOrg = {
      id: 10,
      name: 'CCS Student Council',
      status: 'ACTIVE',
      scope: 'COLLEGE',
      college_id: 1,
      college_name: 'College of Computing Studies',
      department_id: null,
      eligible_level: 'UNDERGRADUATE',
      min_year_level: 2,
      max_year_level: 4,
      membership_type: 'OFFICER_ONLY',
    };

    const validStudent = {
      collegeId: 1,
      departmentId: 5,
      programId: 12,
      programLevel: 'UNDERGRADUATE',
      yearLevel: 3,
    };

    // Valid officer passes
    assert.equal(checkDirectEnrollmentEligibility(collegeOrg, validStudent, 'SECRETARY').ok, true);

    // Regular member blocked on OFFICER_ONLY org
    const memberRes = checkDirectEnrollmentEligibility(collegeOrg, validStudent, 'MEMBER');
    assert.equal(memberRes.ok, false);
    assert.match(memberRes.error, /Officer-Accepting-Only/i);

    // Wrong college blocked
    const wrongCollege = checkDirectEnrollmentEligibility(
      collegeOrg,
      { ...validStudent, collegeId: 2 },
      'SECRETARY'
    );
    assert.equal(wrongCollege.ok, false);
    assert.match(wrongCollege.error, /designated college/i);

    // Too low year level blocked
    const tooYoung = checkDirectEnrollmentEligibility(
      collegeOrg,
      { ...validStudent, yearLevel: 1 },
      'SECRETARY'
    );
    assert.equal(tooYoung.ok, false);
    assert.match(tooYoung.error, /at least Year 2/i);

    // Inactive org blocked
    const inactiveRes = checkDirectEnrollmentEligibility(
      { ...collegeOrg, status: 'INACTIVE' },
      validStudent,
      'SECRETARY'
    );
    assert.equal(inactiveRes.ok, false);
    assert.match(inactiveRes.error, /inactive organization/i);
  });

  it('resolves existing College -> Department -> Program strictly and rejects unknown or mismatched hierarchy', async () => {
    const mockDb = {
      async query(sql, params) {
        if (sql.includes('FROM colleges')) {
          if (Number(params[0]) === 1) return { rows: [{ id: 1, name: 'College of Computing Studies', acronym: 'CCS' }] };
          return { rows: [] };
        }
        if (sql.includes('FROM departments')) {
          if (Number(params[0]) === 10) return { rows: [{ id: 10, college_id: 1, name: 'Dept of CS', acronym: 'DCS' }] };
          if (Number(params[0]) === 99) return { rows: [{ id: 99, college_id: 2, name: 'Other Dept', acronym: 'OD' }] };
          return { rows: [] };
        }
        if (sql.includes('FROM programs')) {
          if (Number(params[0]) === 100) return { rows: [{ id: 100, department_id: 10, name: 'BSCS', acronym: 'BSCS', level: 'UNDERGRADUATE' }] };
          return { rows: [] };
        }
        return { rows: [] };
      },
    };

    const ok = await resolveStrictAcademicProfile(
      { college_id: 1, department_id: 10, program_id: 100 },
      mockDb
    );
    assert.equal(ok.ok, true);
    assert.equal(ok.programId, 100);

    const mismatchedDept = await resolveStrictAcademicProfile(
      { college_id: 1, department_id: 99, program_id: 100 },
      mockDb
    );
    assert.equal(mismatchedDept.ok, false);
    assert.match(mismatchedDept.error, /does not belong/i);

    const missingProg = await resolveStrictAcademicProfile(
      { college_id: 1, department_id: 10, program: 'BSC5' },
      mockDb
    );
    assert.equal(missingProg.ok, false);
    assert.match(missingProg.error, /was not found/i);
  });
});
