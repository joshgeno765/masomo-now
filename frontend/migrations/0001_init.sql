-- D1 (SQLite) port of backend/prisma/schema.prisma.
-- Timestamps are Unix epoch milliseconds; booleans are 0/1.

CREATE TABLE users (
  "id"                 INTEGER PRIMARY KEY AUTOINCREMENT,
  "email"              TEXT    NOT NULL UNIQUE,
  "password"           TEXT    NOT NULL,
  "role"               TEXT    NOT NULL DEFAULT 'STUDENT',
  "isActive"           INTEGER NOT NULL DEFAULT 1,
  "mustChangePassword" INTEGER NOT NULL DEFAULT 0,
  "firstName"          TEXT,
  "lastName"           TEXT,
  "gender"             TEXT,
  "avatarUrl"          TEXT,
  "createdAt"          INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  "updatedAt"          INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
);

CREATE TABLE leads (
  "id"                  INTEGER PRIMARY KEY AUTOINCREMENT,
  "name"                TEXT    NOT NULL,
  "email"               TEXT    NOT NULL,
  "phone"               TEXT    NOT NULL,
  "country"             TEXT,
  "destinationInterest" TEXT    NOT NULL,
  "message"             TEXT,
  "status"              TEXT    NOT NULL DEFAULT 'NEW',
  "assignedCounselorId" INTEGER,
  "notes"               TEXT,
  "quizAnswers"         TEXT,
  "createdAt"           INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  "updatedAt"           INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
);
CREATE INDEX leads_email_idx ON leads ("email");
CREATE INDEX leads_createdAt_idx ON leads ("createdAt");
CREATE INDEX leads_assignedCounselorId_idx ON leads ("assignedCounselorId");

CREATE TABLE students (
  "id"             INTEGER PRIMARY KEY AUTOINCREMENT,
  "userId"         INTEGER NOT NULL UNIQUE REFERENCES users ("id"),
  "firstName"      TEXT    NOT NULL,
  "lastName"       TEXT    NOT NULL,
  "dateOfBirth"    INTEGER,
  "nationality"    TEXT,
  "phone"          TEXT,
  "highestEdu"     TEXT,
  "institution"    TEXT,
  "gpa"            TEXT,
  "graduationYear" INTEGER,
  "destCountry"    TEXT,
  "program"        TEXT,
  "intake"         TEXT,
  "status"         TEXT    NOT NULL DEFAULT 'ACTIVE',
  "createdAt"      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  "updatedAt"      INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
);

CREATE TABLE counselors (
  "id"        INTEGER PRIMARY KEY AUTOINCREMENT,
  "userId"    INTEGER NOT NULL UNIQUE REFERENCES users ("id"),
  "firstName" TEXT    NOT NULL,
  "lastName"  TEXT    NOT NULL,
  "phone"     TEXT,
  "isActive"  INTEGER NOT NULL DEFAULT 1,
  "createdAt" INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  "updatedAt" INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
);

CREATE TABLE appointments (
  "id"          INTEGER PRIMARY KEY AUTOINCREMENT,
  "leadId"      INTEGER REFERENCES leads ("id"),
  "studentId"   INTEGER REFERENCES students ("id"),
  "counselorId" INTEGER REFERENCES counselors ("id"),
  "scheduledAt" INTEGER NOT NULL,
  "duration"    INTEGER NOT NULL DEFAULT 30,
  "type"        TEXT    NOT NULL DEFAULT 'INITIAL_CONSULTATION',
  "status"      TEXT    NOT NULL DEFAULT 'SCHEDULED',
  "notes"       TEXT,
  "destination" TEXT,
  "program"     TEXT,
  "createdAt"   INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  "updatedAt"   INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
);
CREATE INDEX appointments_leadId_idx ON appointments ("leadId");
CREATE INDEX appointments_scheduledAt_idx ON appointments ("scheduledAt");

CREATE TABLE applications (
  "id"         INTEGER PRIMARY KEY AUTOINCREMENT,
  "studentId"  INTEGER NOT NULL REFERENCES students ("id"),
  "university" TEXT    NOT NULL,
  "program"    TEXT    NOT NULL,
  "intake"     TEXT    NOT NULL,
  "tuition"    REAL,
  "status"     TEXT    NOT NULL DEFAULT 'DRAFT',
  "notes"      TEXT,
  "createdAt"  INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
  "updatedAt"  INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
);

CREATE TABLE notifications (
  "id"        INTEGER PRIMARY KEY AUTOINCREMENT,
  "studentId" INTEGER NOT NULL REFERENCES students ("id"),
  "title"     TEXT    NOT NULL,
  "message"   TEXT    NOT NULL,
  "isRead"    INTEGER NOT NULL DEFAULT 0,
  "createdAt" INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
);

CREATE TABLE audit_logs (
  "id"          INTEGER PRIMARY KEY AUTOINCREMENT,
  "leadId"      INTEGER REFERENCES leads ("id"),
  "action"      TEXT    NOT NULL,
  "oldValue"    TEXT,
  "newValue"    TEXT,
  "performedBy" TEXT,
  "createdAt"   INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
);
CREATE INDEX audit_logs_leadId_idx ON audit_logs ("leadId");
CREATE INDEX audit_logs_action_createdAt_idx ON audit_logs ("action", "createdAt");

CREATE TABLE digest_runs (
  "id"                   INTEGER PRIMARY KEY AUTOINCREMENT,
  "lastRunAt"            INTEGER NOT NULL,
  "newLeadsCount"        INTEGER NOT NULL DEFAULT 0,
  "newAppointmentsCount" INTEGER NOT NULL DEFAULT 0,
  "createdAt"            INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000)
);
