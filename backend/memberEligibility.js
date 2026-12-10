/**
 * Shared Academic & Organization Eligibility Validation (backend/memberEligibility.js)
 *
 * Strictly validates existing College -> Department -> Program hierarchies,
 * WMSU email domains, year levels, and organization membership/eligibility rules.
 * Never auto-creates colleges, departments, or programs from untrusted input.
 */
const db = require('./db');
const { resolvePositiveInt } = require('./utils');

const WMSU_EMAIL_RE = /^[^\s@]+@wmsu\.edu\.ph$/i;

function isWmsuEmail(email) {
  return WMSU_EMAIL_RE.test(String(email || '').trim());
}

/**
 * Strictly parses year level into integer 1..6. Returns null if invalid.
 */
function parseStrictYearLevel(value) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') {
    if (!Number.isInteger(value) || value < 1 || value > 6) return null;
    return value;
  }
  const str = String(value).trim();
  const match = str.match(/^([1-6])(?:\s*(?:st|nd|rd|th)?\s*(?:year|yr)?)?$/i);
  if (!match) return null;
  const num = parseInt(match[1], 10);
  return num >= 1 && num <= 6 ? num : null;
}

function extractParenCode(label) {
  const match = String(label || '').trim().match(/\(([^)]+)\)\s*$/);
  return match ? match[1].trim() : String(label || '').split('—')[0].trim();
}

/**
 * Strictly resolves College, Department, and Program against existing DB tables.
 * Requires College, Department, and Program to be provided and consistent with
 * the database hierarchy (Program -> Department -> College). Never inserts rows.
 */
async function resolveStrictAcademicProfile(input = {}, queryable = db) {
  const collegeIdIn = resolvePositiveInt(input.college_id ?? input.collegeId);
  const collegeLabel = String(input.college ?? input.college_name ?? input.collegeName ?? '').trim();
  const deptIdIn = resolvePositiveInt(input.department_id ?? input.departmentId);
  const deptLabel = String(input.department ?? input.department_name ?? input.departmentName ?? '').trim();
  const progIdIn = resolvePositiveInt(input.program_id ?? input.programId);
  const progLabel = String(input.program ?? input.program_name ?? input.programName ?? '').trim();

  if (!collegeIdIn && !collegeLabel) {
    return { ok: false, error: 'College is required.' };
  }
  if (!deptIdIn && !deptLabel) {
    return { ok: false, error: 'Department is required.' };
  }
  if (!progIdIn && !progLabel) {
    return { ok: false, error: 'Program / Course is required.' };
  }

  // 1. Resolve College
  let collegeRow = null;
  if (collegeIdIn) {
    const res = await queryable.query('SELECT id, name, acronym FROM colleges WHERE id = $1 LIMIT 1', [collegeIdIn]);
    collegeRow = res.rows[0] || null;
  } else {
    const code = extractParenCode(collegeLabel);
    const res = await queryable.query(
      `SELECT id, name, acronym
         FROM colleges
        WHERE lower(acronym) = lower($1)
           OR lower(name) = lower($1)
           OR lower(acronym) = lower($2)
           OR lower(name) = lower($2)
        LIMIT 1`,
      [collegeLabel, code]
    );
    collegeRow = res.rows[0] || null;
  }
  if (!collegeRow) {
    return { ok: false, error: `College "${collegeLabel || collegeIdIn}" was not found in the university directory.` };
  }

  // 2. Resolve Department (must belong to the resolved College)
  let deptRow = null;
  if (deptIdIn) {
    const res = await queryable.query(
      'SELECT id, college_id, name, acronym FROM departments WHERE id = $1 LIMIT 1',
      [deptIdIn]
    );
    deptRow = res.rows[0] || null;
  } else {
    const code = extractParenCode(deptLabel);
    const res = await queryable.query(
      `SELECT id, college_id, name, acronym
         FROM departments
        WHERE college_id = $1
          AND (lower(COALESCE(acronym, '')) = lower($2)
               OR lower(name) = lower($2)
               OR lower(COALESCE(acronym, '')) = lower($3)
               OR lower(name) = lower($3))
        LIMIT 1`,
      [collegeRow.id, deptLabel, code]
    );
    deptRow = res.rows[0] || null;
  }
  if (!deptRow) {
    return {
      ok: false,
      error: `Department "${deptLabel || deptIdIn}" was not found under ${collegeRow.acronym || collegeRow.name}.`,
    };
  }
  if (Number(deptRow.college_id) !== Number(collegeRow.id)) {
    return {
      ok: false,
      error: `Department "${deptRow.name}" does not belong to ${collegeRow.name}.`,
    };
  }

  // 3. Resolve Program (must belong to the resolved Department)
  let progRow = null;
  if (progIdIn) {
    const res = await queryable.query(
      'SELECT id, department_id, name, acronym, level FROM programs WHERE id = $1 LIMIT 1',
      [progIdIn]
    );
    progRow = res.rows[0] || null;
  } else {
    const code = extractParenCode(progLabel);
    const res = await queryable.query(
      `SELECT id, department_id, name, acronym, level
         FROM programs
        WHERE department_id = $1
          AND (lower(acronym) = lower($2)
               OR lower(name) = lower($2)
               OR lower(acronym) = lower($3)
               OR lower(name) = lower($3))
        LIMIT 1`,
      [deptRow.id, progLabel, code]
    );
    progRow = res.rows[0] || null;
  }
  if (!progRow) {
    return {
      ok: false,
      error: `Program "${progLabel || progIdIn}" was not found under ${deptRow.name}.`,
    };
  }
  if (Number(progRow.department_id) !== Number(deptRow.id)) {
    return {
      ok: false,
      error: `Program "${progRow.acronym || progRow.name}" does not belong to ${deptRow.name}.`,
    };
  }

  return {
    ok: true,
    collegeId: Number(collegeRow.id),
    collegeName: collegeRow.name,
    collegeAcronym: collegeRow.acronym,
    departmentId: Number(deptRow.id),
    departmentName: deptRow.name,
    departmentAcronym: deptRow.acronym,
    programId: Number(progRow.id),
    programName: progRow.name,
    programAcronym: progRow.acronym,
    programLevel: String(progRow.level || 'UNDERGRADUATE').toUpperCase(),
  };
}

/**
 * Checks whether a student profile is eligible to be directly enrolled into
 * `org` at `position` (MEMBER or Officer rank).
 */
function checkDirectEnrollmentEligibility(org, studentProfile, position = 'MEMBER') {
  if (!org) {
    return { ok: false, error: 'Organization not found.' };
  }
  if (String(org.status || '').toUpperCase() !== 'ACTIVE') {
    return { ok: false, error: 'Cannot enroll students into an inactive organization.' };
  }

  const membershipType = String(org.membership_type || 'WIDE').toUpperCase();
  const pos = String(position || 'MEMBER').toUpperCase();
  if (membershipType === 'OFFICER_ONLY' && pos === 'MEMBER') {
    return {
      ok: false,
      error: 'This is an Officer-Accepting-Only organization. Assign an officer position (Ranks 1–7) instead of Regular Member.',
    };
  }

  if (!studentProfile) {
    return { ok: false, error: 'Student academic profile (college, department, program, year level) is required.' };
  }

  const scope = String(org.scope || 'UNIVERSITY').toUpperCase();
  if ((scope === 'COLLEGE' || scope === 'DEPARTMENT') && org.college_id) {
    if (Number(studentProfile.collegeId) !== Number(org.college_id)) {
      return {
        ok: false,
        error: `Eligibility mismatch: "${org.name}" is restricted to its designated college${org.college_name ? ` (${org.college_name})` : ''}.`,
      };
    }
  }
  if (scope === 'DEPARTMENT' && org.department_id) {
    if (Number(studentProfile.departmentId) !== Number(org.department_id)) {
      return {
        ok: false,
        error: `Eligibility mismatch: "${org.name}" is restricted to its designated department${org.department_name ? ` (${org.department_name})` : ''}.`,
      };
    }
  }

  if (org.eligible_level && studentProfile.programLevel) {
    if (String(studentProfile.programLevel).toUpperCase() !== String(org.eligible_level).toUpperCase()) {
      return {
        ok: false,
        error: `Eligibility mismatch: "${org.name}" is restricted to ${String(org.eligible_level).toLowerCase()} students.`,
      };
    }
  }

  const yearLevel = Number(studentProfile.yearLevel);
  if (org.min_year_level && (!Number.isFinite(yearLevel) || yearLevel < Number(org.min_year_level))) {
    return {
      ok: false,
      error: `Eligibility mismatch: Students must be at least Year ${org.min_year_level} to join "${org.name}".`,
    };
  }
  if (org.max_year_level && (!Number.isFinite(yearLevel) || yearLevel > Number(org.max_year_level))) {
    return {
      ok: false,
      error: `Eligibility mismatch: Students must be Year ${org.max_year_level} or below to join "${org.name}".`,
    };
  }

  return { ok: true };
}

module.exports = {
  WMSU_EMAIL_RE,
  isWmsuEmail,
  parseStrictYearLevel,
  resolveStrictAcademicProfile,
  checkDirectEnrollmentEligibility,
};
