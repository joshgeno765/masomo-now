import { and, asc, desc, gte, lt } from 'drizzle-orm'
import { appointments, digestRuns, leads } from '../db/schema.js'
import { getDb, type Bindings } from '../env.js'
import { sendDailyDigestEmail } from './email.js'

export async function runDigest(env: Bindings): Promise<void> {
  const db = getDb(env)
  try {
    const [lastRun] = await db.select().from(digestRuns).orderBy(desc(digestRuns.lastRunAt)).limit(1)
    const since = lastRun?.lastRunAt ?? new Date(Date.now() - 24 * 60 * 60 * 1000)
    const now = new Date()

    const [newLeads, newAppointments] = await Promise.all([
      db.select().from(leads)
        .where(and(gte(leads.createdAt, since), lt(leads.createdAt, now)))
        .orderBy(asc(leads.createdAt)),
      db.query.appointments.findMany({
        where: and(gte(appointments.createdAt, since), lt(appointments.createdAt, now)),
        orderBy: (a, { asc }) => [asc(a.createdAt)],
        with: { lead: true },
      }),
    ])

    if (newLeads.length > 0 || newAppointments.length > 0) {
      await sendDailyDigestEmail(env, { since, until: now, leads: newLeads, appointments: newAppointments })
    } else {
      console.log(`Daily digest: no new activity ${since.toISOString()}–${now.toISOString()}, skipping send`)
    }

    await db.insert(digestRuns).values({
      lastRunAt: now,
      newLeadsCount: newLeads.length,
      newAppointmentsCount: newAppointments.length,
    })
  } catch (err) {
    console.error('Daily digest run failed:', err)
    // Deliberately do not write a DigestRun row on failure — the next run's `since`
    // then naturally reaches back to the last successful run instead of
    // silently losing a window's leads from the digest.
  }
}
