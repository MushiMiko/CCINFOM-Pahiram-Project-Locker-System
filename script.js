/* =====================================================================
   LCSG Pahiram Locker Management System (EKR & UH)
   The "tables" below live in memory; each action also prints the SQL
   that a real DBMS would run (see the SQL console at the bottom).
   ===================================================================== */

/* ---------- 1. Constants and in-memory tables ---------- */
const TERM_ID = 1;
const OFFICER_ID = 11900001;

const db = {
  users: [],
  lockers: [],
  applications: [],
  assignments: [],
  lockCuts: [],
  maintenance: []
};

const nextId = { application: 0, assignment: 0, lockCut: 0, report: 0 };

let currentTab = 'Dashboard';
let filters = {};          // Lockers tab filters: building, floor, status, search
let sqlLog = [];
let logEnabled = true;     // switched off while seeding the demo data

/* ---------- 2. Small helpers ---------- */
function esc(text) {
  const map = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };
  return String(text).replace(/[&<>"]/g, ch => map[ch]);
}

function logSql(statement) {
  if (!logEnabled) return;
  sqlLog.unshift(statement);
  document.getElementById('log-body').innerHTML = sqlLog
    .slice(0, 25)
    .map(s => `<pre style="margin:0 0 6px;white-space:pre-wrap">${esc(s)}</pre>`)
    .join('');
}

// Small SQL runner for the demo's in-memory tables. It intentionally supports
// single-table SELECT statements; the app has no persistent database server.
const SQL_TABLES = {
  Users: 'users', Lockers: 'lockers', Locker_Applications: 'applications',
  Locker_Assignments: 'assignments', LockCut_And_Confiscation_Logs: 'lockCuts',
  Maintenance_Reports: 'maintenance'
};
let sqlResult = '';

function runSql() {
  const input = document.getElementById('sql-editor');
  const output = document.getElementById('sql-result');
  if (!input || !output) return;
  const statement = input.value.trim().replace(/;$/, '');
  try {
    const match = statement.match(/^SELECT\s+(\*|[\w,\s.]+)\s+FROM\s+([\w]+)(?:\s+WHERE\s+(.+?))?(?:\s+ORDER\s+BY\s+([\w.]+)(?:\s+(ASC|DESC))?)?(?:\s+LIMIT\s+(\d+))?$/i);
    if (!match) throw new Error('Supported syntax: SELECT columns FROM table [WHERE column = value] [ORDER BY column] [LIMIT n].');
    const [, selected, tableName, whereText, orderColumn, orderDirection, limitText] = match;
    const key = Object.keys(SQL_TABLES).find(name => name.toLowerCase() === tableName.toLowerCase());
    if (!key) throw new Error(`Unknown table: ${tableName}`);
    let rows = db[SQL_TABLES[key]].map(row => ({ ...row }));
    const normalize = name => name.trim().split('.').pop().replace(/"/g, '').toLowerCase();
    const valueFor = (row, name) => {
      const column = normalize(name);
      const found = Object.keys(row).find(k => k.toLowerCase() === column);
      if (!found) throw new Error(`Unknown column: ${name}`);
      return row[found];
    };
    if (whereText) {
      const condition = whereText.match(/^([\w.]+)\s*(=|!=|<>|>=|<=|>|<|LIKE)\s*(.+)$/i);
      if (!condition) throw new Error('WHERE supports one comparison: =, !=, <>, >, <, >=, <=, or LIKE.');
      const [, column, operator, raw] = condition;
      const expected = raw.trim().replace(/^'(.*)'$/s, '$1').replace(/^"(.*)"$/s, '$1');
      rows = rows.filter(row => {
        const actual = valueFor(row, column);
        const a = actual == null ? '' : String(actual);
        const b = String(expected);
        switch (operator.toUpperCase()) {
          case '=': return a.toLowerCase() === b.toLowerCase();
          case '!=': case '<>': return a.toLowerCase() !== b.toLowerCase();
          case '>': return Number(a) > Number(b);
          case '<': return Number(a) < Number(b);
          case '>=': return Number(a) >= Number(b);
          case '<=': return Number(a) <= Number(b);
          case 'LIKE': return new RegExp('^' + b.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/%/g, '.*').replace(/_/g, '.') + '$', 'i').test(a);
          default: return false;
        }
      });
    }
    if (orderColumn) {
      const direction = /^DESC$/i.test(orderDirection || '') ? -1 : 1;
      rows.sort((a, b) => String(valueFor(a, orderColumn) ?? '').localeCompare(String(valueFor(b, orderColumn) ?? ''), undefined, { numeric: true }) * direction);
    }
    if (limitText) rows = rows.slice(0, Number(limitText));
    const columns = selected.trim() === '*' ? (rows[0] ? Object.keys(rows[0]) : Object.keys(db[SQL_TABLES[key]][0] || {})) : selected.split(',').map(s => s.trim());
    const values = rows.map(row => columns.map(column => {
      const value = valueFor(row, column);
      return value == null ? 'NULL' : String(value);
    }));
    output.innerHTML = `<p>${rows.length} row(s)</p>${table(columns.map(c => esc(c.split('.').pop())), values.map(row => row.map(value => esc(value))))}`;
    logSql(statement + ';');
    sqlResult = output.innerHTML;
  } catch (error) {
    output.innerHTML = `<p class="sql-error">${esc(error.message)}</p>`;
  }
}

function showMessage(text) {
  document.getElementById('toast').textContent = text;
}

const findLocker = id => db.lockers.find(l => l.locker_id == id);
const findUser = id => db.users.find(u => u.user_id == id);

function badge(status) {
  let color = '';
  if (/Overdue|Lock|Rejected|Maint|Open/.test(status)) color = 'red';
  else if (/Pending|Wait|Reserved|Progress|Unclaimed/.test(status)) color = 'yellow';
  return `<span class="badge ${color}">${status}</span>`;
}

function table(headers, rows) {
  const head = headers.map(h => `<th>${h}</th>`).join('');
  const body = rows.length
    ? rows.map(r => `<tr>${r.map(c => `<td>${c}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${headers.length}">No rows</td></tr>`;
  return `<div class="table-wrap"><table><tr>${head}</tr>${body}</table></div>`;
}

function sqlBox(statement, label = 'View SQL') {
  return `<details><summary>${label}</summary><pre>${esc(statement)}</pre></details>`;
}

function options(list, selected) {
  return list.map(x => `<option ${x === selected ? 'selected' : ''}>${x}</option>`).join('');
}

/* ---------- 3. Seed data ---------- */
const STUDENT_NAMES = [
  'Ana Reyes', 'Ben Cruz', 'Cara Lim', 'Dan Tan', 'Ella Go', 'Finn Sy', 'Gia Uy',
  'Hugo Ong', 'Ivy Dy', 'Jon Co', 'Kai Yu', 'Liz Ang', 'Mio Sia', 'Nat Chua',
  'Ora Lao', 'Pia Tiu', 'Qin Wu', 'Rex Ko', 'Sol Ty', 'Tom An'
];
const COLLEGES = ['CCS', 'COB', 'GCOE', 'CLA', 'COS', 'BAGCED'];

STUDENT_NAMES.forEach((name, i) => {
  db.users.push({
    user_id: 12345001 + i,
    full_name: name,
    dlsu_email: name.toLowerCase().replace(' ', '_') + '@dlsu.edu.ph',
    college: COLLEGES[i % COLLEGES.length],
    role: 'Student',
    is_blacklisted: 0
  });
});
db.users.push({
  user_id: OFFICER_ID, full_name: 'LCSG Officer', dlsu_email: 'lcsg@dlsu.edu.ph',
  college: 'LCSG', role: 'LCSG_Officer', is_blacklisted: 0
});

// Official 7th LCSG locker codes: EKR101-116, UH101-178, UH201-278, UH301-378
const LOCKER_CODES = [];
for (let n = 101; n <= 116; n++) LOCKER_CODES.push(['EKR', n]);
[100, 200, 300].forEach(base => {
  for (let n = base + 1; n <= base + 78; n++) LOCKER_CODES.push(['UH', n]);
});
LOCKER_CODES.forEach(([building, number], i) => {
  db.lockers.push({
    locker_id: i + 1,
    building_code: building,
    floor_zone: String(number)[0] + 'F',     // first digit of the code = floor
    locker_number: building + number,
    status: 'Available'
  });
});

/* ---------- 4. Business logic (each function logs its SQL) ---------- */

// Try to give the application an available locker in the preferred building.
function allocateLocker(app) {
  const locker = db.lockers.find(
    l => l.building_code === app.preferred_building && l.status === 'Available'
  );

  logSql(`SELECT locker_id FROM Lockers
WHERE building_code = '${app.preferred_building}' AND status = 'Available'
ORDER BY locker_id LIMIT 1;`);

  if (!locker) {
    app.status = 'Waitlisted';
    logSql(`UPDATE Locker_Applications SET status = 'Waitlisted'
WHERE application_id = ${app.application_id};`);
    return false;
  }

  app.status = 'Approved';
  locker.status = 'Reserved';
  db.assignments.push({
    assignment_id: ++nextId.assignment,
    application_id: app.application_id,
    locker_id: locker.locker_id,
    assigned_by: OFFICER_ID,
    date_assigned: '2026-11-28',
    clearance_status: 'Active',
    id_verified_by: null
  });

  logSql(`BEGIN;
UPDATE Locker_Applications SET status = 'Approved' WHERE application_id = ${app.application_id};
UPDATE Lockers SET status = 'Reserved' WHERE locker_id = ${locker.locker_id};
INSERT INTO Locker_Assignments (application_id, locker_id, assigned_by, date_assigned, clearance_status)
VALUES (${app.application_id}, ${locker.locker_id}, ${OFFICER_ID}, CURRENT_DATE, 'Active');
COMMIT;`);
  return true;
}

function applyForLocker(userId, building) {
  showMessage('');
  if (!userId) return showMessage('Select a student.');
  if (findUser(userId).is_blacklisted) return showMessage('Blacklisted students cannot apply.');

  // Rule: 1 locker per student per term (UNIQUE user_id, term_id)
  if (db.applications.find(a => a.user_id == userId && a.term_id === TERM_ID)) {
    logSql(`INSERT INTO Locker_Applications (user_id, term_id, preferred_building, status)
VALUES (${userId}, ${TERM_ID}, '${building}', 'Pending');
-- ERROR: duplicate key violates UNIQUE (user_id, term_id)`);
    return showMessage('Rule violated: 1 locker per student per term (UNIQUE user_id, term_id).');
  }

  const app = {
    application_id: ++nextId.application,
    user_id: userId,
    term_id: TERM_ID,
    preferred_building: building,
    application_date: '2026-11-28',
    status: 'Pending'
  };
  db.applications.push(app);
  logSql(`INSERT INTO Locker_Applications (user_id, term_id, preferred_building, status)
VALUES (${userId}, ${TERM_ID}, '${building}', 'Pending');`);

  allocateLocker(app);
  render();
}

function assignLockerFromForm() {
  showMessage('');
  const userId = Number(document.getElementById('form-user-id').value.trim());
  const fullName = document.getElementById('form-full-name').value.trim();
  const email = document.getElementById('form-email').value.trim();
  const college = document.getElementById('form-college').value.trim();
  const lockerNumber = document.getElementById('form-locker').value.trim().toUpperCase();
  const locker = db.lockers.find(l => l.locker_number.toUpperCase() === lockerNumber);
  if (!Number.isSafeInteger(userId) || !fullName || !email || !college || !lockerNumber) {
    return showMessage('Enter the student ID, name, email, college, and locker number from the form response.');
  }
  if (!/@dlsu\.edu\.ph$/i.test(email)) return showMessage('Enter a valid @dlsu.edu.ph email address.');
  if (!locker) return showMessage(`Locker ${lockerNumber} was not found.`);
  if (locker.status === 'Under Maintenance' || locker.status === 'For Lock-Cut') {
    return showMessage(`${lockerNumber} cannot be assigned while it is ${locker.status}.`);
  }

  let user = findUser(userId);
  if (!user) {
    user = { user_id: userId, full_name: fullName, dlsu_email: email, college, role: 'Student', is_blacklisted: 0 };
    db.users.push(user);
    logSql(`INSERT INTO Users (user_id, full_name, dlsu_email, college, role)\nVALUES (${userId}, '${fullName.replace(/'/g, "''")}', '${email.replace(/'/g, "''")}', '${college.replace(/'/g, "''")}', 'Student');`);
  } else {
    if (user.is_blacklisted) return showMessage('This student is blacklisted and cannot be assigned a locker.');
    user.full_name = fullName;
    user.dlsu_email = email;
    user.college = college;
    logSql(`UPDATE Users SET full_name = '${fullName.replace(/'/g, "''")}', dlsu_email = '${email.replace(/'/g, "''")}', college = '${college.replace(/'/g, "''")}'\nWHERE user_id = ${userId};`);
  }

  let application = db.applications.find(a => a.user_id === userId && a.term_id === TERM_ID);
  if (!application) {
    application = { application_id: ++nextId.application, user_id: userId, term_id: TERM_ID,
      preferred_building: locker.building_code, application_date: '2026-11-28', status: 'Approved' };
    db.applications.push(application);
    logSql(`INSERT INTO Locker_Applications (user_id, term_id, preferred_building, status)\nVALUES (${userId}, ${TERM_ID}, '${locker.building_code}', 'Approved');`);
  } else {
    const otherActive = db.assignments.find(a => a.application_id === application.application_id &&
      ['Active', 'Renewed', 'Overdue'].includes(a.clearance_status));
    if (otherActive && otherActive.locker_id !== locker.locker_id) {
      return showMessage('This student already has another active locker assignment. Clear it first.');
    }
    application.preferred_building = locker.building_code;
    application.status = 'Approved';
  }

  const liveAssignment = db.assignments.find(a => a.locker_id === locker.locker_id &&
    ['Active', 'Renewed', 'Overdue'].includes(a.clearance_status));
  if (liveAssignment) {
    liveAssignment.clearance_status = 'Cleared';
    logSql(`UPDATE Locker_Assignments SET clearance_status = 'Cleared' WHERE assignment_id = ${liveAssignment.assignment_id};`);
  }
  const assignment = { assignment_id: ++nextId.assignment, application_id: application.application_id,
    locker_id: locker.locker_id, assigned_by: OFFICER_ID, date_assigned: '2026-11-28',
    clearance_status: 'Active', id_verified_by: OFFICER_ID };
  db.assignments.push(assignment);
  locker.status = 'Occupied';
  logSql(`INSERT INTO Locker_Assignments (application_id, locker_id, assigned_by, date_assigned, clearance_status, id_verified_by)\nVALUES (${application.application_id}, ${locker.locker_id}, ${OFFICER_ID}, CURRENT_DATE, 'Active', ${OFFICER_ID});\nUPDATE Lockers SET status = 'Occupied' WHERE locker_id = ${locker.locker_id};`);
  showMessage(`Assigned ${lockerNumber} to ${fullName} (${userId}).`);
  render();
}

// Officer verifies the student's ID, then the locker is released (Occupied).
function verifyId(assignmentId) {
  const assignment = db.assignments.find(a => a.assignment_id == assignmentId);
  const locker = findLocker(assignment.locker_id);
  assignment.id_verified_by = OFFICER_ID;

  logSql(`UPDATE Locker_Assignments
SET id_verified_by = ${OFFICER_ID}, date_id_verified = CURRENT_DATE
WHERE assignment_id = ${assignmentId};`);

  if (locker.status === 'Reserved') {
    locker.status = 'Occupied';
    logSql(`UPDATE Lockers SET status = 'Occupied' WHERE locker_id = ${locker.locker_id};`);
  }
  render();
}

// Clearance actions: Cleared, Renewed, Overdue, Lock_Cut
function updateClearance(assignmentId, status) {
  const assignment = db.assignments.find(a => a.assignment_id == assignmentId);
  const locker = findLocker(assignment.locker_id);
  assignment.clearance_status = status;

  logSql(`UPDATE Locker_Assignments SET clearance_status = '${status}'
WHERE assignment_id = ${assignmentId};`);

  if (status === 'Cleared') {
    locker.status = 'Available';
    logSql(`UPDATE Lockers SET status = 'Available' WHERE locker_id = ${locker.locker_id};`);
  }

  if (status === 'Lock_Cut') {
    const notes = document.getElementById('notes').value || '(no items found)';
    locker.status = 'For Lock-Cut';
    db.lockCuts.push({
      log_id: ++nextId.lockCut,
      assignment_id: assignmentId,
      cut_date: '2026-11-28',
      witness_officer_id: OFFICER_ID,
      items_inventory_notes: notes,
      claim_status: 'Unclaimed',
      claimed_date: null
    });
    logSql(`UPDATE Lockers SET status = 'For Lock-Cut' WHERE locker_id = ${locker.locker_id};
INSERT INTO LockCut_And_Confiscation_Logs
  (assignment_id, cut_date, witness_officer_id, items_inventory_notes, claim_status)
VALUES (${assignmentId}, CURRENT_DATE, ${OFFICER_ID}, '${notes.replace(/'/g, "''")}', 'Unclaimed');`);
  }
  render();
}

function claimItems(logId) {
  const entry = db.lockCuts.find(c => c.log_id == logId);
  const assignment = db.assignments.find(a => a.assignment_id == entry.assignment_id);
  entry.claim_status = 'Claimed';
  entry.claimed_date = '2026-11-28';
  findLocker(assignment.locker_id).status = 'Available';

  logSql(`UPDATE LockCut_And_Confiscation_Logs
SET claim_status = 'Claimed', claimed_date = CURRENT_DATE WHERE log_id = ${logId};
UPDATE Lockers SET status = 'Available' WHERE locker_id = ${assignment.locker_id};`);
  render();
}

function reportIssue() {
  showMessage('');
  const lockerId = +document.getElementById('issue-locker').value;
  const description = document.getElementById('issue-text').value.trim();
  if (!description) return showMessage('Describe the issue.');
  if (db.maintenance.find(m => m.locker_id === lockerId && m.status !== 'Resolved')) {
    return showMessage('This locker already has an open ticket.');
  }

  const locker = findLocker(lockerId);
  if (locker.status === 'Occupied' || locker.status === 'Reserved') {
    showMessage('Note: locker is assigned; the borrower should be relocated.');
  }

  db.maintenance.push({
    report_id: ++nextId.report,
    locker_id: lockerId,
    reported_by: OFFICER_ID,
    issue_description: description,
    status: 'Open',
    date_reported: '2026-11-28',
    date_resolved: null
  });
  locker.status = 'Under Maintenance';   // pulled out of the available pool

  logSql(`INSERT INTO Maintenance_Reports (locker_id, reported_by, issue_description, status)
VALUES (${lockerId}, ${OFFICER_ID}, '${description.replace(/'/g, "''")}', 'Open');
UPDATE Lockers SET status = 'Under Maintenance' WHERE locker_id = ${lockerId};`);
  render();
}

function setTicketStatus(reportId, status) {
  const ticket = db.maintenance.find(m => m.report_id == reportId);
  ticket.status = status;
  logSql(`UPDATE Maintenance_Reports SET status = '${status}'${status === 'Resolved' ? ', date_resolved = CURRENT_DATE' : ''}
WHERE report_id = ${reportId};`);

  if (status === 'Resolved') {
    ticket.date_resolved = '2026-11-28';
    const locker = findLocker(ticket.locker_id);
    const stillAssigned = db.assignments.find(
      a => a.locker_id === locker.locker_id && ['Active', 'Renewed'].includes(a.clearance_status)
    );
    locker.status = stillAssigned ? 'Occupied' : 'Available';
    logSql(`UPDATE Lockers SET status = '${locker.status}' WHERE locker_id = ${locker.locker_id};`);
  }
  render();
}

function seedDemoData() {
  logEnabled = false;
  // UH101 (locker 17) starts with a broken latch
  db.maintenance.push({
    report_id: ++nextId.report, locker_id: 17, reported_by: OFFICER_ID,
    issue_description: 'Broken latch', status: 'Open',
    date_reported: '2026-11-20', date_resolved: null
  });
  findLocker(17).status = 'Under Maintenance';

  // 17 students apply to EKR (only 16 lockers, so the 17th is waitlisted)
  for (let i = 1; i <= 17; i++) applyForLocker(12345000 + i, 'EKR');
  applyForLocker(12345018, 'UH');
  applyForLocker(12345019, 'UH');

  // First 14 assignments already ID-verified
  db.assignments.filter(a => a.assignment_id <= 14).forEach(a => verifyId(a.assignment_id));

  logEnabled = true;
  sqlLog = [];
  document.getElementById('log-body').innerHTML =
    '<pre style="margin:0">-- Perform an action to see its SQL here.</pre>';
}

/* ---------- 5. Schema (CREATE TABLE script shown in the Schema tab) ---------- */
const SCHEMA_SQL = `-- LCSG Pahiram Locker Management System (PostgreSQL)
CREATE TABLE Users (
  user_id         BIGINT PRIMARY KEY,                -- DLSU ID
  full_name       VARCHAR(100) NOT NULL,
  dlsu_email      VARCHAR(100) UNIQUE NOT NULL CHECK (dlsu_email LIKE '%@dlsu.edu.ph'),
  college         VARCHAR(10),
  contact_no      VARCHAR(15),
  role            VARCHAR(15) NOT NULL CHECK (role IN ('Student','LCSG_Officer','Admin')),
  is_blacklisted  BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE Academic_Terms (
  term_id            SERIAL PRIMARY KEY,
  acad_year          VARCHAR(9) NOT NULL,
  term_number        SMALLINT NOT NULL CHECK (term_number BETWEEN 1 AND 3),
  start_date         DATE NOT NULL,
  clearance_deadline DATE NOT NULL,
  is_active          BOOLEAN DEFAULT FALSE,
  UNIQUE (acad_year, term_number)
);

CREATE TABLE Lockers (
  locker_id     SERIAL PRIMARY KEY,
  building_code VARCHAR(3) NOT NULL CHECK (building_code IN ('EKR','UH')),
  floor_zone    VARCHAR(10) NOT NULL,
  locker_number VARCHAR(20) NOT NULL,                -- e.g. EKR101, UH215
  status        VARCHAR(20) NOT NULL DEFAULT 'Available'
    CHECK (status IN ('Available','Reserved','Occupied','Under Maintenance','For Lock-Cut')),
  UNIQUE (building_code, locker_number)
);

CREATE TABLE Locker_Applications (
  application_id     SERIAL PRIMARY KEY,
  user_id            BIGINT NOT NULL REFERENCES Users(user_id),
  term_id            INT NOT NULL REFERENCES Academic_Terms(term_id),
  preferred_building VARCHAR(3) NOT NULL CHECK (preferred_building IN ('EKR','UH')),
  application_date   TIMESTAMP NOT NULL DEFAULT NOW(),   -- waitlist order
  status             VARCHAR(12) NOT NULL DEFAULT 'Pending'
    CHECK (status IN ('Pending','Approved','Waitlisted','Rejected')),
  UNIQUE (user_id, term_id)                              -- 1 locker per student per term
);

CREATE TABLE Locker_Assignments (
  assignment_id    SERIAL PRIMARY KEY,
  application_id   INT UNIQUE NOT NULL REFERENCES Locker_Applications(application_id),
  locker_id        INT NOT NULL REFERENCES Lockers(locker_id),
  assigned_by      BIGINT NOT NULL REFERENCES Users(user_id),
  date_assigned    DATE NOT NULL DEFAULT CURRENT_DATE,
  clearance_status VARCHAR(10) NOT NULL DEFAULT 'Active'
    CHECK (clearance_status IN ('Active','Renewed','Cleared','Overdue','Lock_Cut')),
  id_verified_by   BIGINT REFERENCES Users(user_id),     -- officer who verified the student ID
  date_id_verified DATE
);

CREATE UNIQUE INDEX one_live_assignment_per_locker ON Locker_Assignments (locker_id)
  WHERE clearance_status IN ('Active','Renewed','Overdue');

CREATE TABLE LockCut_And_Confiscation_Logs (
  log_id                SERIAL PRIMARY KEY,
  assignment_id         INT NOT NULL REFERENCES Locker_Assignments(assignment_id),
  cut_date              DATE NOT NULL,
  witness_officer_id    BIGINT NOT NULL REFERENCES Users(user_id),
  items_inventory_notes TEXT,
  claim_status          VARCHAR(10) NOT NULL DEFAULT 'Unclaimed'
    CHECK (claim_status IN ('Unclaimed','Claimed')),
  claimed_date          DATE
);

CREATE TABLE Maintenance_Reports (
  report_id         SERIAL PRIMARY KEY,
  locker_id         INT NOT NULL REFERENCES Lockers(locker_id),
  reported_by       BIGINT NOT NULL REFERENCES Users(user_id),
  issue_description TEXT NOT NULL,
  status            VARCHAR(12) NOT NULL DEFAULT 'Open'
    CHECK (status IN ('Open','In_Progress','Resolved')),
  date_reported     DATE NOT NULL DEFAULT CURRENT_DATE,
  date_resolved     DATE
);

-- Locker codes: EKR101-116; UH101-178, 201-278, 301-378 (first digit = floor).
-- Trigger idea: AFTER INSERT ON Maintenance_Reports -> UPDATE Lockers SET status = 'Under Maintenance'.`;

function downloadSchema() {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([SCHEMA_SQL], { type: 'text/plain' }));
  link.download = 'lcsg_pahiram_schema.sql';
  link.click();
}

/* ---------- 6. Views (one function per tab) ---------- */
const VIEWS = {

  Dashboard() {
    const count = status => db.lockers.filter(l => l.status === status).length;
    const kpis = `
      <div class="card kpi">
        <div><b>${db.lockers.length}</b>Lockers</div>
        <div><b>${count('Available')}</b>Available</div>
        <div><b>${count('Occupied') + count('Reserved')}</b>In use</div>
        <div><b>${count('Under Maintenance')}</b>Maintenance</div>
        <div><b>${db.applications.filter(a => a.status === 'Waitlisted').length}</b>Waitlisted</div>
      </div>`;

    const reports = [
      {
        title: '1. Building Utilization Report',
        sql: `SELECT l.building_code, COUNT(*) AS total,
  SUM(l.status IN ('Reserved','Occupied')) AS in_use,
  ROUND(100.0 * SUM(l.status IN ('Reserved','Occupied')) / COUNT(*), 1) AS util_pct,
  (SELECT COUNT(*) FROM Locker_Applications a
    WHERE a.status = 'Waitlisted' AND a.preferred_building = l.building_code
      AND a.term_id = 1) AS waitlist
FROM Lockers l
GROUP BY l.building_code;`,
        html: table(['Building', 'Total', 'In use', 'Utilization', 'Waitlist'],
          ['EKR', 'UH'].map(b => {
            const all = db.lockers.filter(l => l.building_code === b);
            const used = all.filter(l => /Reserved|Occupied/.test(l.status)).length;
            const waiting = db.applications.filter(
              a => a.status === 'Waitlisted' && a.preferred_building === b
            ).length;
            return [b, all.length, used, (100 * used / all.length).toFixed(1) + '%', waiting];
          }))
      },
      {
        title: '2. Term-End Clearance & Lock-Cut Summary',
        sql: `SELECT u.user_id, u.full_name, la.clearance_status, t.clearance_deadline,
  COUNT(*) OVER (PARTITION BY u.user_id) AS violations
FROM Locker_Assignments la
JOIN Locker_Applications a ON a.application_id = la.application_id
JOIN Users u ON u.user_id = a.user_id
JOIN Academic_Terms t ON t.term_id = a.term_id
WHERE la.clearance_status IN ('Overdue','Lock_Cut');`,
        html: table(['Student', 'Status', 'Locker'],
          db.assignments
            .filter(g => /Overdue|Lock_Cut/.test(g.clearance_status))
            .map(g => {
              const app = db.applications.find(a => a.application_id === g.application_id);
              return [findUser(app.user_id).full_name, badge(g.clearance_status),
                findLocker(g.locker_id).locker_number];
            })) + `<p>Total lock-cuts: <b>${db.lockCuts.length}</b></p>`
      },
      {
        title: '3. Application & Waitlist Summary',
        sql: `SELECT preferred_building, status, COUNT(*) AS applications
FROM Locker_Applications
WHERE term_id = 1
GROUP BY preferred_building, status
ORDER BY preferred_building, status;`,
        html: table(['Building', 'Approved', 'Waitlisted', 'Rejected', 'ID-verified'],
          ['EKR', 'UH'].map(b => {
            const apps = db.applications.filter(a => a.preferred_building === b);
            const countStatus = s => apps.filter(a => a.status === s).length;
            const verified = db.assignments.filter(
              g => g.id_verified_by && apps.some(a => a.application_id === g.application_id)
            ).length;
            return [b, countStatus('Approved'), countStatus('Waitlisted'), countStatus('Rejected'), verified];
          }))
      },
      {
        title: '4. Locker Maintenance & Downtime Report',
        sql: `SELECT l.building_code, l.floor_zone, l.locker_number, COUNT(*) AS reports,
  AVG(COALESCE(m.date_resolved, CURRENT_DATE) - m.date_reported) AS avg_days_down
FROM Maintenance_Reports m
JOIN Lockers l ON l.locker_id = m.locker_id
GROUP BY l.building_code, l.floor_zone, l.locker_number
HAVING COUNT(*) >= 1
ORDER BY reports DESC;`,
        html: table(['Locker', 'Reports', 'Open'],
          [...new Set(db.maintenance.map(m => m.locker_id))].map(id => [
            findLocker(id).locker_number,
            db.maintenance.filter(m => m.locker_id === id).length,
            db.maintenance.filter(m => m.locker_id === id && m.status !== 'Resolved').length
          ]))
      }
    ];

    return kpis + reports.map(r => `
      <div class="card">
        <b>${r.title}</b>
        ${r.html}
        ${sqlBox(r.sql)}
      </div>`).join('');
  },

  Lockers() {
    const f = filters;
    const search = (f.search || '').toUpperCase();
    const rows = db.lockers.filter(l =>
      (!f.building || l.building_code === f.building) &&
      (!f.floor || l.floor_zone === f.floor) &&
      (!f.status || l.status === f.status) &&
      (!search || l.locker_number.includes(search)));

    const tableRows = rows.map(l => {
      const assignment = db.assignments.find(
        a => a.locker_id === l.locker_id && /Active|Renewed|Overdue|Lock_Cut/.test(a.clearance_status)
      );
      const borrower = assignment
        ? findUser(db.applications.find(a => a.application_id === assignment.application_id).user_id).full_name
        : '—';
      return [l.locker_id, `<b>${l.locker_number}</b>`, l.building_code, l.floor_zone, badge(l.status), borrower];
    });

    return `
      <div class="card">
        <div class="row">
          <select onchange="setFilter('building', this.value)">
            <option value="">All buildings</option>${options(['EKR', 'UH'], f.building)}
          </select>
          <select onchange="setFilter('floor', this.value)">
            <option value="">All floors</option>${options(['1F', '2F', '3F'], f.floor)}
          </select>
          <select onchange="setFilter('status', this.value)">
            <option value="">All statuses</option>
            ${options(['Available', 'Reserved', 'Occupied', 'Under Maintenance', 'For Lock-Cut'], f.status)}
          </select>
          <input value="${esc(f.search || '')}" placeholder="Search code e.g. UH215"
                 onchange="setFilter('search', this.value)">
          <small>${rows.length} of ${db.lockers.length} lockers</small>
        </div>
        ${table(['ID', 'Locker code', 'Building', 'Floor', 'Status', 'Borrower'], tableRows)}
        ${sqlBox(`-- Real-time availability per building/floor (students see this before applying)
SELECT building_code, floor_zone, COUNT(*) AS available
FROM Lockers
WHERE status = 'Available'
GROUP BY building_code, floor_zone
ORDER BY building_code, floor_zone;

-- Registry list with current borrower
SELECT l.locker_number, l.building_code, l.floor_zone, l.status, u.full_name
FROM Lockers l
LEFT JOIN Locker_Assignments la ON la.locker_id = l.locker_id
  AND la.clearance_status IN ('Active','Renewed','Overdue')
LEFT JOIN Locker_Applications a ON a.application_id = la.application_id
LEFT JOIN Users u ON u.user_id = a.user_id
WHERE l.locker_number LIKE 'UH2%';`)}
      </div>`;
  },

  Applications() {
    const available = b => db.lockers.filter(l => l.building_code === b && l.status === 'Available').length;
    const studentOptions = db.users
      .filter(u => u.role === 'Student')
      .map(u => `<option value="${u.user_id}">${u.user_id} – ${u.full_name}</option>`)
      .join('');

    const rows = db.applications.map(a => {
      const assignment = db.assignments.find(g => g.application_id === a.application_id);
      let action = '';
      if (a.status === 'Waitlisted') {
        action = `<button onclick="retryWaitlist(${a.application_id})">Try allocate</button>`;
      } else if (assignment && !assignment.id_verified_by) {
        action = `<button onclick="verifyId(${assignment.assignment_id})">Verify ID &amp; release</button>`;
      }
      return [
        a.application_id,
        findUser(a.user_id).full_name,
        a.preferred_building,
        a.application_date,
        badge(a.status),
        assignment ? `<b>${findLocker(assignment.locker_id).locker_number}</b>` : '—',
        assignment ? (assignment.id_verified_by ? 'Verified' : badge('Pending ID check')) : '—',
        action
      ];
    });

    return `
      <div class="card">
        <b>Apply for a locker</b> — EKR available: ${available('EKR')} · UH available: ${available('UH')}
        <div class="row" style="margin-top:8px">
          <select id="apply-user"><option value="">Select student…</option>${studentOptions}</select>
          <select id="apply-building"><option>EKR</option><option>UH</option></select>
          <button class="primary"
            onclick="applyForLocker(+document.getElementById('apply-user').value,
                                    document.getElementById('apply-building').value)">
            Submit application
          </button>
        </div>
        <small>
          Rule: 1 locker per student per term. If the building is full, the applicant is
          auto-waitlisted (ordered by application_date). An approved locker stays Reserved
          until an officer verifies the student ID.
        </small>
      </div>
      <div class="card">
        ${table(['App', 'Student', 'Preferred', 'Applied', 'Status', 'Locker', 'ID check', 'Action'], rows)}
        ${sqlBox(`SELECT a.application_id, u.full_name, a.preferred_building, a.application_date,
       a.status, l.locker_number, la.id_verified_by
FROM Locker_Applications a
JOIN Users u ON u.user_id = a.user_id
LEFT JOIN Locker_Assignments la ON la.application_id = a.application_id
LEFT JOIN Lockers l ON l.locker_id = la.locker_id
WHERE a.term_id = 1
ORDER BY a.application_date;

-- Waitlist queue per building (FIFO)
SELECT preferred_building, application_id,
  ROW_NUMBER() OVER (PARTITION BY preferred_building ORDER BY application_date) AS queue_pos
FROM Locker_Applications
WHERE status = 'Waitlisted';`)}
      </div>`;
  },

  'Google Form Intake'() {
    const active = db.assignments.filter(a => ['Active', 'Renewed', 'Overdue'].includes(a.clearance_status));
    const rows = active.map(a => {
      const app = db.applications.find(x => x.application_id === a.application_id);
      const student = findUser(app.user_id);
      return [findLocker(a.locker_id).locker_number, student.full_name, student.user_id,
        student.dlsu_email, badge(a.clearance_status)];
    });
    return `<div class="card">
      <b>Assign or reassign a locker from a Google Form response</b>
      <p>Copy the submitted response into these fields. The response should provide: Student ID, full name, DLSU email, college, and requested locker code.</p>
      <div class="row"><label>Student ID <input id="form-user-id" inputmode="numeric" placeholder="12345678"></label>
        <label>Full name <input id="form-full-name" placeholder="Student name"></label>
        <label>DLSU email <input id="form-email" type="email" placeholder="name@dlsu.edu.ph"></label>
        <label>College <input id="form-college" placeholder="CCS"></label>
        <label>Locker code <input id="form-locker" placeholder="UH215"></label>
        <button class="primary" onclick="assignLockerFromForm()">Assign locker</button></div>
      <small>Reassigning an occupied locker closes its current assignment and records a new one. Demo data remains in memory and resets on reload; this page does not connect directly to Google Forms.</small>
    </div><div class="card"><b>Current assignments</b>${table(['Locker', 'Student', 'Student ID', 'Email', 'Status'], rows)}</div>`;
  },

  Clearance() {
    const assignmentRows = db.assignments.map(g => {
      const app = db.applications.find(a => a.application_id === g.application_id);
      const finished = /Cleared|Lock_Cut/.test(g.clearance_status);
      const buttons = ['Cleared', 'Renewed', 'Overdue', 'Lock_Cut']
        .map(s => `<button onclick="updateClearance(${g.assignment_id}, '${s}')">${s.replace('_', '-')}</button>`)
        .join(' ');
      return [g.assignment_id, findUser(app.user_id).full_name, findLocker(g.locker_id).locker_number,
        badge(g.clearance_status), finished ? '—' : buttons];
    });

    const cutRows = db.lockCuts.map(c => [
      c.log_id, c.assignment_id, c.cut_date, esc(c.items_inventory_notes), badge(c.claim_status),
      c.claim_status === 'Unclaimed'
        ? `<button onclick="claimItems(${c.log_id})">Mark claimed</button>`
        : c.claimed_date
    ]);

    return `
      <div class="card">
        <div class="row">
          <label>Items inventory notes (for lock-cut):
            <input id="notes" placeholder="e.g. 1 umbrella, 2 notebooks">
          </label>
        </div>
        ${table(['Asg', 'Student', 'Locker', 'Status', 'Actions'], assignmentRows)}
      </div>
      <div class="card">
        <b>Lock-cut &amp; confiscation logs</b>
        ${table(['Log', 'Asg', 'Cut date', 'Items', 'Claim', 'Action'], cutRows)}
        ${sqlBox(`-- Uncleared lockers past the deadline
SELECT la.assignment_id, u.full_name, l.locker_number
FROM Locker_Assignments la
JOIN Locker_Applications a ON a.application_id = la.application_id
JOIN Academic_Terms t ON t.term_id = a.term_id
JOIN Users u ON u.user_id = a.user_id
JOIN Lockers l ON l.locker_id = la.locker_id
WHERE la.clearance_status IN ('Active','Overdue')
  AND CURRENT_DATE > t.clearance_deadline;

-- Unclaimed confiscated items
SELECT * FROM LockCut_And_Confiscation_Logs WHERE claim_status = 'Unclaimed';`)}
      </div>`;
  },

  Maintenance() {
    const lockerOptions = db.lockers
      .map(l => `<option value="${l.locker_id}">${l.locker_number} (${l.status})</option>`)
      .join('');

    const rows = db.maintenance.map(m => [
      m.report_id,
      findLocker(m.locker_id).locker_number,
      esc(m.issue_description),
      badge(m.status.replace('_', ' ')),
      m.date_reported,
      m.status === 'Resolved'
        ? m.date_resolved
        : `<button onclick="setTicketStatus(${m.report_id}, 'In_Progress')">In progress</button>
           <button onclick="setTicketStatus(${m.report_id}, 'Resolved')">Resolve</button>`
    ]);

    return `
      <div class="card">
        <b>Report an issue</b>
        <div class="row" style="margin-top:8px">
          <select id="issue-locker">${lockerOptions}</select>
          <input id="issue-text" placeholder="Broken latch, jammed door, lost key…" size="30">
          <button class="primary" onclick="reportIssue()">Submit ticket</button>
        </div>
        <small>Filing a ticket locks the unit out of the Available pool until it is resolved.</small>
      </div>
      <div class="card">
        ${table(['ID', 'Locker', 'Issue', 'Status', 'Reported', 'Action'], rows)}
        ${sqlBox(`SELECT m.report_id, l.locker_number, m.issue_description, m.status, m.date_reported
FROM Maintenance_Reports m
JOIN Lockers l ON l.locker_id = m.locker_id
ORDER BY (m.status = 'Resolved'), m.date_reported;`)}
      </div>`;
  },

  'Schema (SQL)'() {
    return `
      <div class="card">
        <b>Run a query</b>
        <p>Try: <code>SELECT locker_number, status FROM Lockers WHERE status = 'Available' LIMIT 10;</code></p>
        <textarea id="sql-editor" spellcheck="false">${esc(document.getElementById('sql-editor')?.value || "SELECT locker_number, status FROM Lockers WHERE status = 'Available' LIMIT 10;")}</textarea>
        <div class="row"><button class="primary" onclick="runSql()">Run SQL</button></div>
        <div id="sql-result">${sqlResult || '<p>Query results appear here.</p>'}</div>
        <small>Supports single-table SELECT queries with WHERE, ORDER BY, and LIMIT. Data is in memory and resets when the page reloads.</small>
      </div>
      <div class="card">
        <div class="row"><button class="primary" onclick="downloadSchema()">Download schema.sql</button></div>
        <pre>${esc(SCHEMA_SQL)}</pre>
      </div>`;
  }
};

/* ---------- 7. UI plumbing ---------- */
function setFilter(name, value) {
  filters[name] = value;
  render();
}

function retryWaitlist(applicationId) {
  const app = db.applications.find(a => a.application_id === applicationId);
  if (allocateLocker(app)) render();
  else showMessage(`Still no available locker in ${app.preferred_building}.`);
}

function selectTab(name) {
  currentTab = name;
  showMessage('');
  render();
}

function render() {
  document.getElementById('nav').innerHTML = Object.keys(VIEWS)
    .map(name => `<button class="${name === currentTab ? 'on' : ''}" onclick="selectTab('${name}')">${name}</button>`)
    .join('');
  document.getElementById('view').innerHTML = VIEWS[currentTab]();
}

/* ---------- 8. Start the app ---------- */
render();
seedDemoData();
render();
