import { Hono } from 'hono'
import { count, desc, eq, inArray } from 'drizzle-orm'
import { z } from 'zod'
import { auditLogs, leads, users } from '../db/schema.js'
import { background, getDb, parsePaging, readJson, siteLang, type AppEnv, type AuthUser } from '../env.js'
import { toCsv } from '../lib/csv.js'
import { sendInquiryConfirmationEmail, sendNewLeadEmail } from '../lib/email.js'
import { getInsightsForUser, getTeamProgress } from '../lib/insights.js'
import { allOf, searchAny } from '../lib/query.js'
import { requireAuth } from '../middleware/auth.js'

const router = new Hono<AppEnv>()

const LEAD_STATUSES = ['NEW', 'CONTACTED', 'CONSULTATION_SCHEDULED', 'APPLICATION_STARTED', 'CONVERTED', 'CLOSED'] as const
type LeadStatus = typeof LEAD_STATUSES[number]

const createLeadSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  phone: z.string().min(7, 'Invalid phone number'),
  country: z.string().optional(),
  destinationInterest: z.string().min(1, 'Destination is required'),
  message: z.string().optional(),
})

const updateLeadSchema = z.object({
  name: z.string().min(2).optional(),
  email: z.string().email().optional(),
  phone: z.string().min(7).optional(),
  country: z.string().optional(),
  destinationInterest: z.string().optional(),
  message: z.string().optional(),
  status: z.enum(LEAD_STATUSES).optional(),
  notes: z.string().optional(),
  assignedCounselorId: z.number().nullable().optional(),
})

// A counselor only ever sees the leads assigned to them
const roleScope = (user: AuthUser) =>
  user.role === 'COUNSELOR' ? eq(leads.assignedCounselorId, user.id) : undefined

function listFilter(user: AuthUser, status?: string, search?: string) {
  return allOf([
    roleScope(user),
    status && LEAD_STATUSES.includes(status as LeadStatus) ? eq(leads.status, status) : undefined,
    search ? searchAny([leads.name, leads.email, leads.phone], search) : undefined,
  ])
}

// ── POST /api/leads — public: create lead from inquiry form ──────────────────
router.post('/', async (c) => {
  const parsed = createLeadSchema.safeParse(await readJson(c))
  if (!parsed.success) {
    return c.json({ success: false, error: 'Validation failed', details: parsed.error.errors }, 400)
  }
  const db = getDb(c.env)

  const [lead] = await db.insert(leads).values({ ...parsed.data, status: 'NEW' }).returning()

  await db.insert(auditLogs).values({
    leadId: lead.id,
    action: 'LEAD_CREATED',
    newValue: JSON.stringify(lead),
    performedBy: 'public_form',
  })

  const lang = siteLang(c)
  background(c, 'Email', sendNewLeadEmail(c.env, lang, lead))
  background(c, 'Confirmation email', sendInquiryConfirmationEmail(c.env, lang, lead))

  return c.json({
    success: true,
    data: lead,
    message: 'Inquiry submitted successfully. We will be in touch within 24 hours.',
  }, 201)
})

// ── GET /api/leads — admin/counselor only ────────────────────────────────────
router.get('/', requireAuth, async (c) => {
  const user = c.get('user')
  const { status, search, page, limit } = c.req.query()
  const { pageNum, limitNum, offset } = parsePaging(page, limit)
  const where = listFilter(user, status, search)
  const roleWhere = roleScope(user)
  const db = getDb(c.env)

  const [list, [{ total }], statusCounts, destinationCounts] = await Promise.all([
    db.select().from(leads).where(where).orderBy(desc(leads.createdAt)).limit(limitNum).offset(offset),
    db.select({ total: count() }).from(leads).where(where),
    // Summary counts per status, and per destination — scoped to the same assignment
    // restriction as the list itself (a counselor's dashboard reflects their own leads)
    db.select({ status: leads.status, n: count(leads.id) }).from(leads).where(roleWhere).groupBy(leads.status),
    db.select({ destinationInterest: leads.destinationInterest, n: count(leads.id) })
      .from(leads).where(roleWhere).groupBy(leads.destinationInterest).orderBy(desc(count(leads.id))),
  ])

  // Same shape Prisma's groupBy returned, which the dashboard reads
  const counts = statusCounts.map((r) => ({ status: r.status, _count: { id: r.n } }))
  const byDestination = destinationCounts.map((r) => ({ destinationInterest: r.destinationInterest, _count: { id: r.n } }))

  return c.json({
    success: true,
    data: list,
    meta: { total, page: pageNum, limit: limitNum, pages: Math.ceil(total / limitNum), counts, byDestination },
  })
})

// ── GET /api/leads/export — admin/counselor only — must sit before /:id ──────
router.get('/export', requireAuth, async (c) => {
  const { status, search } = c.req.query()
  const db = getDb(c.env)

  const list = await db.select().from(leads)
    .where(listFilter(c.get('user'), status, search))
    .orderBy(desc(leads.createdAt))

  const counselorIds = [...new Set(list.map((l) => l.assignedCounselorId).filter((id): id is number => id != null))]
  const counselors = counselorIds.length
    ? await db.select({ id: users.id, email: users.email }).from(users).where(inArray(users.id, counselorIds))
    : []
  const emailById = new Map(counselors.map((u) => [u.id, u.email]))

  const csv = toCsv(
    ['Lead ID', 'Name', 'Email', 'Phone', 'Country', 'Destination Interest', 'Status', 'Assigned Counselor', 'Created Date', 'Last Updated', 'Notes', 'Original Message'],
    list.map((l) => [
      l.id, l.name, l.email, l.phone, l.country ?? '', l.destinationInterest, l.status,
      l.assignedCounselorId != null ? (emailById.get(l.assignedCounselorId) ?? '') : 'Unassigned',
      l.createdAt.toISOString().slice(0, 10), l.updatedAt.toISOString().slice(0, 10),
      l.notes ?? '', l.message ?? '',
    ])
  )

  const filename = `leads-${new Date().toISOString().slice(0, 10)}.csv`
  return c.body(csv, 200, {
    'Content-Type': 'text/csv; charset=utf-8',
    'Content-Disposition': `attachment; filename="${filename}"`,
  })
})

// ── GET /api/leads/insights — admin/counselor only — must sit before /:id ────
router.get('/insights', requireAuth, async (c) => {
  const user = c.get('user')
  const db = getDb(c.env)
  const insights = await getInsightsForUser(db, user.id, user.role)
  const teamProgress = user.role === 'ADMIN' ? await getTeamProgress(db) : undefined
  return c.json({ success: true, data: { ...insights, teamProgress } })
})

// ── GET /api/leads/:id — admin/counselor only ────────────────────────────────
router.get('/:id', requireAuth, async (c) => {
  const id = parseInt(c.req.param('id'))
  const user = c.get('user')
  const db = getDb(c.env)

  const lead = await db.query.leads.findFirst({
    where: eq(leads.id, id),
    with: {
      appointments: true,
      auditLogs: { orderBy: (log, { desc }) => [desc(log.createdAt)], limit: 20 },
    },
  })
  if (!lead) return c.json({ success: false, error: 'Lead not found' }, 404)
  if (user.role === 'COUNSELOR' && lead.assignedCounselorId !== user.id) {
    return c.json({ success: false, error: 'Forbidden' }, 403)
  }
  return c.json({ success: true, data: lead })
})

// ── PATCH /api/leads/:id — admin/counselor only ──────────────────────────────
router.patch('/:id', requireAuth, async (c) => {
  const id = parseInt(c.req.param('id'))
  const user = c.get('user')
  const parsed = updateLeadSchema.safeParse(await readJson(c))
  if (!parsed.success) {
    return c.json({ success: false, error: 'Validation failed', details: parsed.error.errors }, 400)
  }
  const validated = parsed.data
  const db = getDb(c.env)

  const existing = await db.query.leads.findFirst({ where: eq(leads.id, id) })
  if (!existing) return c.json({ success: false, error: 'Lead not found' }, 404)

  if (user.role === 'COUNSELOR') {
    if (existing.assignedCounselorId !== user.id) {
      return c.json({ success: false, error: 'Forbidden' }, 403)
    }
    if (validated.assignedCounselorId !== undefined) {
      return c.json({ success: false, error: 'Only administrators can reassign leads' }, 403)
    }
  }

  const [updated] = await db.update(leads)
    .set({
      ...(validated.name && { name: validated.name }),
      ...(validated.email && { email: validated.email }),
      ...(validated.phone && { phone: validated.phone }),
      ...(validated.country !== undefined && { country: validated.country }),
      ...(validated.destinationInterest && { destinationInterest: validated.destinationInterest }),
      ...(validated.message !== undefined && { message: validated.message }),
      ...(validated.status && { status: validated.status }),
      ...(validated.notes !== undefined && { notes: validated.notes }),
      ...(validated.assignedCounselorId !== undefined && { assignedCounselorId: validated.assignedCounselorId }),
    })
    .where(eq(leads.id, id))
    .returning()

  if (validated.status && validated.status !== existing.status) {
    await db.insert(auditLogs).values({
      leadId: id,
      action: 'STATUS_CHANGED',
      oldValue: existing.status,
      newValue: validated.status,
      performedBy: user.email ?? 'admin',
    })
  }

  return c.json({ success: true, data: updated, message: 'Lead updated successfully' })
})

// ── DELETE /api/leads/:id — soft close ───────────────────────────────────────
router.delete('/:id', requireAuth, async (c) => {
  const id = parseInt(c.req.param('id'))
  const user = c.get('user')
  const db = getDb(c.env)

  const existing = await db.query.leads.findFirst({ where: eq(leads.id, id) })
  if (!existing) return c.json({ success: false, error: 'Lead not found' }, 404)
  if (user.role === 'COUNSELOR' && existing.assignedCounselorId !== user.id) {
    return c.json({ success: false, error: 'Forbidden' }, 403)
  }

  await db.update(leads).set({ status: 'CLOSED' }).where(eq(leads.id, id))
  await db.insert(auditLogs).values({ leadId: id, action: 'LEAD_CLOSED', performedBy: user.email ?? 'admin' })
  return c.json({ success: true, message: 'Lead closed successfully' })
})

export default router
