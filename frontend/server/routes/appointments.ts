import { Hono } from 'hono'
import { count, eq } from 'drizzle-orm'
import { z } from 'zod'
import { appointments, auditLogs, leads } from '../db/schema.js'
import { background, getDb, parsePaging, readJson, siteLang, type AppEnv } from '../env.js'
import { sendAppointmentConfirmationEmail, sendNewAppointmentEmail } from '../lib/email.js'
import { requireAuth } from '../middleware/auth.js'

const router = new Hono<AppEnv>()

const APPOINTMENT_STATUSES = ['SCHEDULED', 'CONFIRMED', 'COMPLETED', 'CANCELLED', 'NO_SHOW'] as const
type AppointmentStatus = typeof APPOINTMENT_STATUSES[number]

const createAppointmentSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  phone: z.string().min(7, 'Invalid phone number'),
  country: z.string().optional(),
  destinationInterest: z.string().min(1, 'Destination is required'),
  scheduledAt: z.string().datetime({ message: 'Invalid date/time' }),
  notes: z.string().optional(),
})

const updateAppointmentSchema = z.object({
  scheduledAt: z.string().datetime().optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  counselorId: z.number().optional(),
  notes: z.string().optional(),
})

// ── POST /api/appointments — public: book a consultation ─────────────────────
router.post('/', async (c) => {
  const parsed = createAppointmentSchema.safeParse(await readJson(c))
  if (!parsed.success) {
    return c.json({ success: false, error: 'Validation failed', details: parsed.error.errors }, 400)
  }
  const validated = parsed.data
  const db = getDb(c.env)

  let lead = await db.query.leads.findFirst({ where: eq(leads.email, validated.email) })
  if (!lead) {
    ;[lead] = await db.insert(leads).values({
      name: validated.name,
      email: validated.email,
      phone: validated.phone,
      country: validated.country,
      destinationInterest: validated.destinationInterest,
      status: 'CONSULTATION_SCHEDULED',
    }).returning()
  } else if (['NEW', 'CONTACTED'].includes(lead.status)) {
    ;[lead] = await db.update(leads).set({ status: 'CONSULTATION_SCHEDULED' }).where(eq(leads.id, lead.id)).returning()
  }

  const [appointment] = await db.insert(appointments).values({
    leadId: lead.id,
    scheduledAt: new Date(validated.scheduledAt),
    type: 'INITIAL_CONSULTATION',
    destination: validated.destinationInterest,
    notes: validated.notes,
  }).returning()

  await db.insert(auditLogs).values({
    leadId: lead.id,
    action: 'APPOINTMENT_BOOKED',
    newValue: JSON.stringify(appointment),
    performedBy: 'public_form',
  })

  const lang = siteLang(c)
  background(c, 'Email', sendNewAppointmentEmail(c.env, lang, { ...validated, scheduledAt: appointment.scheduledAt }))
  background(c, 'Confirmation email', sendAppointmentConfirmationEmail(c.env, lang, {
    name: validated.name,
    email: validated.email,
    phone: validated.phone,
    destinationInterest: validated.destinationInterest,
    scheduledAt: appointment.scheduledAt,
  }))

  return c.json({
    success: true,
    data: appointment,
    message: 'Consultation booked. We will send a confirmation shortly.',
  }, 201)
})

// ── GET /api/appointments — admin/counselor only ──────────────────────────────
router.get('/', requireAuth, async (c) => {
  const { status, page, limit } = c.req.query()
  const { pageNum, limitNum, offset } = parsePaging(page, limit)
  const where = status && APPOINTMENT_STATUSES.includes(status as AppointmentStatus)
    ? eq(appointments.status, status)
    : undefined
  const db = getDb(c.env)

  const [list, [{ total }]] = await Promise.all([
    db.query.appointments.findMany({
      where,
      with: { lead: true, student: true, counselor: true },
      orderBy: (a, { asc }) => [asc(a.scheduledAt)],
      limit: limitNum,
      offset,
    }),
    db.select({ total: count() }).from(appointments).where(where),
  ])

  return c.json({
    success: true,
    data: list,
    meta: { total, page: pageNum, limit: limitNum, pages: Math.ceil(total / limitNum) },
  })
})

// ── PATCH /api/appointments/:id — admin/counselor only ────────────────────────
router.patch('/:id', requireAuth, async (c) => {
  const id = parseInt(c.req.param('id'))
  const parsed = updateAppointmentSchema.safeParse(await readJson(c))
  if (!parsed.success) {
    return c.json({ success: false, error: 'Validation failed', details: parsed.error.errors }, 400)
  }
  const validated = parsed.data
  const db = getDb(c.env)

  const existing = await db.query.appointments.findFirst({ where: eq(appointments.id, id) })
  if (!existing) return c.json({ success: false, error: 'Appointment not found' }, 404)

  const [updated] = await db.update(appointments)
    .set({
      ...(validated.scheduledAt && { scheduledAt: new Date(validated.scheduledAt) }),
      ...(validated.status && { status: validated.status }),
      ...(validated.counselorId !== undefined && { counselorId: validated.counselorId }),
      ...(validated.notes !== undefined && { notes: validated.notes }),
    })
    .where(eq(appointments.id, id))
    .returning()

  return c.json({ success: true, data: updated, message: 'Appointment updated successfully' })
})

export default router
