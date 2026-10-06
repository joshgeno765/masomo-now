// Drizzle mirror of migrations/0001_init.sql (itself a port of backend/prisma/schema.prisma)
import { relations } from 'drizzle-orm'
import { integer, real, sqliteTable, text } from 'drizzle-orm/sqlite-core'

const id = () => integer('id').primaryKey({ autoIncrement: true })
const createdAt = () => integer('createdAt', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date())
const updatedAt = () =>
  integer('updatedAt', { mode: 'timestamp_ms' }).notNull().$defaultFn(() => new Date()).$onUpdateFn(() => new Date())

// role: ADMIN | COUNSELOR | STUDENT
export const users = sqliteTable('users', {
  id: id(),
  email: text('email').notNull().unique(),
  password: text('password').notNull(),
  role: text('role').notNull().default('STUDENT'),
  isActive: integer('isActive', { mode: 'boolean' }).notNull().default(true),
  mustChangePassword: integer('mustChangePassword', { mode: 'boolean' }).notNull().default(false),
  firstName: text('firstName'),
  lastName: text('lastName'),
  gender: text('gender'),
  avatarUrl: text('avatarUrl'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

// status: NEW | CONTACTED | CONSULTATION_SCHEDULED | APPLICATION_STARTED | CONVERTED | CLOSED
export const leads = sqliteTable('leads', {
  id: id(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull(),
  country: text('country'),
  destinationInterest: text('destinationInterest').notNull(),
  message: text('message'),
  status: text('status').notNull().default('NEW'),
  assignedCounselorId: integer('assignedCounselorId'),
  notes: text('notes'),
  quizAnswers: text('quizAnswers'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

// status: ACTIVE | INACTIVE | ENROLLED | DEFERRED
export const students = sqliteTable('students', {
  id: id(),
  userId: integer('userId').notNull().unique().references(() => users.id),
  firstName: text('firstName').notNull(),
  lastName: text('lastName').notNull(),
  dateOfBirth: integer('dateOfBirth', { mode: 'timestamp_ms' }),
  nationality: text('nationality'),
  phone: text('phone'),
  highestEdu: text('highestEdu'),
  institution: text('institution'),
  gpa: text('gpa'),
  graduationYear: integer('graduationYear'),
  destCountry: text('destCountry'),
  program: text('program'),
  intake: text('intake'),
  status: text('status').notNull().default('ACTIVE'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const counselors = sqliteTable('counselors', {
  id: id(),
  userId: integer('userId').notNull().unique().references(() => users.id),
  firstName: text('firstName').notNull(),
  lastName: text('lastName').notNull(),
  phone: text('phone'),
  isActive: integer('isActive', { mode: 'boolean' }).notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

// type: INITIAL_CONSULTATION | FOLLOW_UP | VISA_PREP | PRE_DEPARTURE
// status: SCHEDULED | CONFIRMED | COMPLETED | CANCELLED | NO_SHOW
export const appointments = sqliteTable('appointments', {
  id: id(),
  leadId: integer('leadId').references(() => leads.id),
  studentId: integer('studentId').references(() => students.id),
  counselorId: integer('counselorId').references(() => counselors.id),
  scheduledAt: integer('scheduledAt', { mode: 'timestamp_ms' }).notNull(),
  duration: integer('duration').notNull().default(30),
  type: text('type').notNull().default('INITIAL_CONSULTATION'),
  status: text('status').notNull().default('SCHEDULED'),
  notes: text('notes'),
  destination: text('destination'),
  program: text('program'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

// status: DRAFT | AWAITING_DOCUMENTS | READY_FOR_SUBMISSION | SUBMITTED | UNDER_REVIEW | OFFER_RECEIVED | ACCEPTED | REJECTED
export const applications = sqliteTable('applications', {
  id: id(),
  studentId: integer('studentId').notNull().references(() => students.id),
  university: text('university').notNull(),
  program: text('program').notNull(),
  intake: text('intake').notNull(),
  tuition: real('tuition'),
  status: text('status').notNull().default('DRAFT'),
  notes: text('notes'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
})

export const notifications = sqliteTable('notifications', {
  id: id(),
  studentId: integer('studentId').notNull().references(() => students.id),
  title: text('title').notNull(),
  message: text('message').notNull(),
  isRead: integer('isRead', { mode: 'boolean' }).notNull().default(false),
  createdAt: createdAt(),
})

export const auditLogs = sqliteTable('audit_logs', {
  id: id(),
  leadId: integer('leadId').references(() => leads.id),
  action: text('action').notNull(),
  oldValue: text('oldValue'),
  newValue: text('newValue'),
  performedBy: text('performedBy'),
  createdAt: createdAt(),
})

export const digestRuns = sqliteTable('digest_runs', {
  id: id(),
  lastRunAt: integer('lastRunAt', { mode: 'timestamp_ms' }).notNull(),
  newLeadsCount: integer('newLeadsCount').notNull().default(0),
  newAppointmentsCount: integer('newAppointmentsCount').notNull().default(0),
  createdAt: createdAt(),
})

// ── Relations (used by db.query.*.findMany({ with: ... })) ───────────────────
export const leadsRelations = relations(leads, ({ many }) => ({
  appointments: many(appointments),
  auditLogs: many(auditLogs),
}))

export const studentsRelations = relations(students, ({ many }) => ({
  appointments: many(appointments),
}))

export const counselorsRelations = relations(counselors, ({ many }) => ({
  appointments: many(appointments),
}))

export const appointmentsRelations = relations(appointments, ({ one }) => ({
  lead: one(leads, { fields: [appointments.leadId], references: [leads.id] }),
  student: one(students, { fields: [appointments.studentId], references: [students.id] }),
  counselor: one(counselors, { fields: [appointments.counselorId], references: [counselors.id] }),
}))

export const auditLogsRelations = relations(auditLogs, ({ one }) => ({
  lead: one(leads, { fields: [auditLogs.leadId], references: [leads.id] }),
}))
