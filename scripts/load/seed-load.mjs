#!/usr/bin/env node
// Fills the TEST COPY database with load-test companies. Never the owner's database or Supabase: see copy-db.mjs.
//
//   node scripts/load/seed-load.mjs                       1000 companies x 50 people
//   node scripts/load/seed-load.mjs --companies 200 --people 20
//   node scripts/load/seed-load.mjs --clean               only remove the load companies
//
// Companies have slugs load-0001..., ids load-o-0001..., all on PRO_MAX so every read is allowed.
// People sign in as u01@load-0001.test ... u50@load-0001.test with password123:
// u01 is HR_ADMIN, u02-u04 are MANAGERs (they manage u05 onwards), the rest EMPLOYEEs.
import { parseArgs } from "node:util";
import { assertCopy, query, runSql, COPY_DB } from "./copy-db.mjs";

const { values } = parseArgs({
  options: {
    companies: { type: "string", default: "1000" },
    people: { type: "string", default: "50" },
    clean: { type: "boolean", default: false },
  },
});
const COMPANIES = Number(values.companies);
const PEOPLE = Number(values.people);
if (!Number.isInteger(COMPANIES) || COMPANIES < 1 || COMPANIES > 9999 || !Number.isInteger(PEOPLE) || PEOPLE < 5 || PEOPLE > 99) {
  console.error("--companies must be 1-9999 and --people 5-99");
  process.exit(1);
}

assertCopy();

const LOAD_ORGS = `(SELECT id FROM organizations WHERE slug LIKE 'load-%')`;
const LOAD_EMPLOYEES = `(SELECT id FROM employees WHERE "orgId" IN ${LOAD_ORGS})`;

// Same order as organizations/company-data.ts deleteCompany: rows with orgId but no link to the company first.
const CLEAN = `
DELETE FROM performance_reviews WHERE "revieweeId" IN ${LOAD_EMPLOYEES};
DELETE FROM video_calls WHERE "orgId" IN ${LOAD_ORGS};
DELETE FROM meetings WHERE "orgId" IN ${LOAD_ORGS};
DELETE FROM tasks WHERE "orgId" IN ${LOAD_ORGS};
DELETE FROM projects WHERE "orgId" IN ${LOAD_ORGS};
DELETE FROM courses WHERE "orgId" IN ${LOAD_ORGS};
DELETE FROM job_postings WHERE "orgId" IN ${LOAD_ORGS};
DELETE FROM channels WHERE "orgId" IN ${LOAD_ORGS};
DELETE FROM direct_conversations WHERE "orgId" IN ${LOAD_ORGS};
DELETE FROM ai_conversations WHERE "orgId" IN ${LOAD_ORGS};
DELETE FROM activity_logs WHERE "orgId" IN ${LOAD_ORGS};
DELETE FROM organizations WHERE slug LIKE 'load-%';
`;

// cc = company number, pp = person number, both zero-padded, so ids and emails are predictable.
const PEOPLE_GRID = `
  SELECT c, p, lpad(c::text, 4, '0') AS cc, lpad(p::text, 2, '0') AS pp
  FROM generate_series(1, ${COMPANIES}) c, generate_series(1, ${PEOPLE}) p`;

const SEED = `
CREATE TEMP TABLE load_hash ON COMMIT DROP AS
  SELECT "passwordHash" AS hash FROM users WHERE "orgId" NOT LIKE 'load-%' ORDER BY "createdAt" LIMIT 1;
DO $$ BEGIN IF NOT EXISTS (SELECT 1 FROM load_hash) THEN RAISE EXCEPTION 'no user in the copy to borrow a password hash from'; END IF; END $$;

INSERT INTO organizations (id, name, slug, plan, "createdAt", "updatedAt")
SELECT 'load-o-' || lpad(c::text, 4, '0'), 'Load Company ' || lpad(c::text, 4, '0'), 'load-' || lpad(c::text, 4, '0'),
       'PRO_MAX'::"Plan", now(), now()
FROM generate_series(1, ${COMPANIES}) c;

INSERT INTO departments (id, name, "orgId", "createdAt", "updatedAt")
SELECT 'load-d-' || lpad(c::text, 4, '0') || '-' || k, (ARRAY['Engineering','Sales','Operations','Finance','People'])[k],
       'load-o-' || lpad(c::text, 4, '0'), now(), now()
FROM generate_series(1, ${COMPANIES}) c, generate_series(1, 5) k;

INSERT INTO users (id, email, "passwordHash", role, "orgId", "isActive", "tokenVersion", "mustChangePassword", "createdAt", "updatedAt")
SELECT 'load-u-' || cc || '-' || pp, 'u' || pp || '@load-' || cc || '.test', (SELECT hash FROM load_hash),
       (CASE WHEN p = 1 THEN 'HR_ADMIN' WHEN p <= 4 THEN 'MANAGER' ELSE 'EMPLOYEE' END)::"UserRole",
       'load-o-' || cc, true, 0, false, now(), now()
FROM (${PEOPLE_GRID}) g;

INSERT INTO employees (id, "userId", "orgId", "employeeCode", "firstName", "lastName", email, title, "departmentId", "managerId",
                       "employmentType", "startDate", salary, "isActive", "createdAt", "updatedAt")
SELECT 'load-e-' || cc || '-' || pp, 'load-u-' || cc || '-' || pp, 'load-o-' || cc, 'EMP-' || lpad(p::text, 4, '0'),
       'P' || pp, 'Co' || cc, 'u' || pp || '@load-' || cc || '.test',
       CASE WHEN p = 1 THEN 'HR Lead' WHEN p <= 4 THEN 'Team Lead' ELSE 'Associate' END,
       'load-d-' || cc || '-' || (p % 5 + 1), NULL,
       'Full-time', now() - make_interval(days => 30 + p * 7), 600000 + p * 1000, true, now(), now()
FROM (${PEOPLE_GRID}) g;

UPDATE employees SET "managerId" = 'load-e-' || substr(id, 8, 4) || '-' || lpad((substr(id, 13, 2)::int % 3 + 2)::text, 2, '0')
WHERE "orgId" IN ${LOAD_ORGS} AND substr(id, 13, 2)::int > 4;

INSERT INTO attendance_records (id, "employeeId", date, "checkIn", "checkOut", status, "hoursWorked", "createdAt")
SELECT 'load-a-' || cc || '-' || pp || '-' || d, 'load-e-' || cc || '-' || pp, current_date - d,
       (current_date - d) + time '09:00', (current_date - d) + time '18:00', 'PRESENT'::"AttendanceStatus", 9, now()
FROM (${PEOPLE_GRID}) g, generate_series(1, 5) d;

INSERT INTO leave_requests (id, "employeeId", "leaveType", "startDate", "endDate", days, reason, status, "createdAt", "updatedAt")
SELECT 'load-l-' || cc || '-' || pp, 'load-e-' || cc || '-' || pp, 'ANNUAL'::"LeaveType",
       current_date + (p % 20), current_date + (p % 20), 1, 'Load test',
       (ARRAY['PENDING','APPROVED','REJECTED'])[p % 3 + 1]::"LeaveStatus", now(), now()
FROM (${PEOPLE_GRID}) g WHERE p % 5 = 0;

INSERT INTO claims (id, "employeeId", category, amount, date, description, status, "createdAt", "updatedAt")
SELECT 'load-c-' || cc || '-' || pp, 'load-e-' || cc || '-' || pp, 'TRAVEL'::"ClaimCategory", 1000 + p * 10,
       current_date - (p % 10), 'Load test claim', (ARRAY['PENDING','APPROVED','REJECTED'])[p % 3 + 1]::"ClaimStatus", now(), now()
FROM (${PEOPLE_GRID}) g WHERE p % 4 = 0;

INSERT INTO meetings (id, "orgId", title, type, "scheduledAt", "durationMins", platform, "createdById", "createdAt")
SELECT 'load-m-' || lpad(c::text, 4, '0') || '-' || k, 'load-o-' || lpad(c::text, 4, '0'), 'Load meeting ' || k, 'Team',
       now() + make_interval(days => k), 30, 'Zoom', 'load-u-' || lpad(c::text, 4, '0') || '-01', now()
FROM generate_series(1, ${COMPANIES}) c, generate_series(1, 3) k;

INSERT INTO meeting_participants (id, "meetingId", "employeeId")
SELECT 'load-mp-' || lpad(c::text, 4, '0') || '-' || k || '-' || lpad(p::text, 2, '0'),
       'load-m-' || lpad(c::text, 4, '0') || '-' || k, 'load-e-' || lpad(c::text, 4, '0') || '-' || lpad(p::text, 2, '0')
FROM generate_series(1, ${COMPANIES}) c, generate_series(1, 3) k, generate_series(1, LEAST(10, ${PEOPLE})) p;
`;

const started = Date.now();
console.log(`Removing old load companies from ${COPY_DB} ...`);
runSql(CLEAN);
if (values.clean) {
  console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)}s.`);
  process.exit(0);
}
console.log(`Adding ${COMPANIES} companies x ${PEOPLE} people ...`);
runSql(SEED);
const [[orgs, people, attendance, leave, claims, meetings]] = query(`
  SELECT (SELECT count(*) FROM organizations WHERE slug LIKE 'load-%'),
         (SELECT count(*) FROM employees WHERE "orgId" LIKE 'load-o-%'),
         (SELECT count(*) FROM attendance_records WHERE id LIKE 'load-a-%'),
         (SELECT count(*) FROM leave_requests WHERE id LIKE 'load-l-%'),
         (SELECT count(*) FROM claims WHERE id LIKE 'load-c-%'),
         (SELECT count(*) FROM meetings WHERE id LIKE 'load-m-%')`);
console.log(`Done in ${((Date.now() - started) / 1000).toFixed(1)}s: ${orgs} companies, ${people} people, ${attendance} attendance days, ${leave} leave requests, ${claims} claims, ${meetings} meetings.`);
console.log("Sign in as u01@load-0001.test (HR admin) ... u50@load-0001.test with password123.");
