import { and, asc, count, eq, gte, inArray, lt } from 'drizzle-orm'
import { appointments, auditLogs, leads, users } from '../db/schema.js'
import type { Db } from '../env.js'

const CONVERSION_TARGET = 10
const CONSULTATION_TARGET = 15
const RESPONSE_TARGET_HOURS = 48
const STALE_DAYS_THRESHOLD = 5

function monthRange(date = new Date()): { start: Date; end: Date } {
  const start = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1))
  const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1))
  return { start, end }
}

export interface CounselorInsights {
  monthLabel: string
  conversions: { current: number; target: number }
  consultationsBooked: { current: number; target: number }
  avgResponseHours: { current: number | null; target: number }
  staleLeads: Array<{ id: number; name: string; daysSinceUpdate: number }>
}

// Equivalent of Prisma's `lead: { assignedCounselorId }` relation filter
const leadsAssignedTo = (db: Db, userId: number) =>
  db.select({ id: leads.id }).from(leads).where(eq(leads.assignedCounselorId, userId))

export async function getInsightsForUser(db: Db, userId: number, role: string): Promise<CounselorInsights> {
  const { start, end } = monthRange()
  const isCounselor = role === 'COUNSELOR'

  const [[{ conversions }], [{ consultationsBooked }], contactedLogs] = await Promise.all([
    db.select({ conversions: count() }).from(auditLogs).where(and(
      eq(auditLogs.action, 'STATUS_CHANGED'),
      eq(auditLogs.newValue, 'CONVERTED'),
      gte(auditLogs.createdAt, start),
      lt(auditLogs.createdAt, end),
      isCounselor ? inArray(auditLogs.leadId, leadsAssignedTo(db, userId)) : undefined,
    )),
    db.select({ consultationsBooked: count() }).from(appointments).where(and(
      gte(appointments.createdAt, start),
      lt(appointments.createdAt, end),
      isCounselor ? inArray(appointments.leadId, leadsAssignedTo(db, userId)) : undefined,
    )),
    db.query.auditLogs.findMany({
      where: and(
        eq(auditLogs.action, 'STATUS_CHANGED'),
        eq(auditLogs.newValue, 'CONTACTED'),
        gte(auditLogs.createdAt, start),
        lt(auditLogs.createdAt, end),
        isCounselor ? inArray(auditLogs.leadId, leadsAssignedTo(db, userId)) : undefined,
      ),
      with: { lead: true },
    }),
  ])

  const responseHours = contactedLogs
    .map((log) => (log.lead ? (log.createdAt.getTime() - log.lead.createdAt.getTime()) / 3_600_000 : null))
    .filter((h): h is number => h !== null)
  const avgResponseHours = responseHours.length
    ? Math.round((responseHours.reduce((a, b) => a + b, 0) / responseHours.length) * 10) / 10
    : null

  const staleThreshold = new Date(Date.now() - STALE_DAYS_THRESHOLD * 24 * 60 * 60 * 1000)
  const staleLeadsRaw = await db.select().from(leads).where(and(
    inArray(leads.status, ['NEW', 'CONTACTED', 'CONSULTATION_SCHEDULED']),
    lt(leads.updatedAt, staleThreshold),
    isCounselor ? eq(leads.assignedCounselorId, userId) : undefined,
  )).orderBy(asc(leads.updatedAt)).limit(5)

  return {
    monthLabel: start.toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' }),
    conversions: { current: conversions, target: CONVERSION_TARGET },
    consultationsBooked: { current: consultationsBooked, target: CONSULTATION_TARGET },
    avgResponseHours: { current: avgResponseHours, target: RESPONSE_TARGET_HOURS },
    staleLeads: staleLeadsRaw.map((l) => ({
      id: l.id,
      name: l.name,
      daysSinceUpdate: Math.floor((Date.now() - l.updatedAt.getTime()) / (24 * 60 * 60 * 1000)),
    })),
  }
}

export async function getTeamProgress(db: Db): Promise<Array<{ email: string; conversions: number }>> {
  const { start, end } = monthRange()
  const counselors = await db.select({ id: users.id, email: users.email }).from(users)
    .where(and(eq(users.role, 'COUNSELOR'), eq(users.isActive, true)))

  const results = await Promise.all(
    counselors.map(async (u) => {
      const [{ conversions }] = await db.select({ conversions: count() }).from(auditLogs).where(and(
        eq(auditLogs.action, 'STATUS_CHANGED'),
        eq(auditLogs.newValue, 'CONVERTED'),
        gte(auditLogs.createdAt, start),
        lt(auditLogs.createdAt, end),
        inArray(auditLogs.leadId, leadsAssignedTo(db, u.id)),
      ))
      return { email: u.email, conversions }
    })
  )

  return results.sort((a, b) => b.conversions - a.conversions)
}
