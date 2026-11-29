import { Hono } from 'hono'
import { desc, eq, isNotNull } from 'drizzle-orm'
import { z } from 'zod'
import { auditLogs, leads } from '../db/schema.js'
import { background, getDb, readJson, siteLang, type AppEnv } from '../env.js'
import { sendNewPathwayResultEmail, sendPathwayConfirmationEmail } from '../lib/email.js'
import { requireAuth } from '../middleware/auth.js'

const router = new Hono<AppEnv>()

const quizAnswersSchema = z.object({
  homeCountry: z.string().min(1),
  languagePreference: z.enum(['French', 'English', 'Both / Not sure']),
  studyGoal: z.enum(['Associate & UT Programs', 'High School, Upgrading & Language Proficiency', 'Degrees & Diplomas', 'Trades & Apprenticeship', 'Not sure yet']),
  fieldOfInterest: z.enum(['Technical / Trades', 'Business & Management', 'University / Academic', 'Not sure yet']),
  budget: z.enum(['Most affordable option', 'Budget flexible', 'Not sure']),
  timeline: z.enum(['As soon as possible', 'Within the next year', 'Just exploring']),
})

const matchedResultSchema = z.object({
  country: z.string().min(1),
  schools: z.array(z.string()),
  isFmcPathway: z.boolean(),
})

const createPathwayFinderSchema = z.object({
  name: z.string().min(2, 'Name must be at least 2 characters'),
  email: z.string().email('Invalid email address'),
  phone: z.string().min(7, 'Invalid phone number'),
  country: z.string().optional(),
  destinationInterest: z.string().min(1, 'Destination is required'),
  message: z.string().optional(),
  quizAnswers: quizAnswersSchema,
  matchedResult: matchedResultSchema,
})

// ── POST /api/pathway-finder — public: submit pathway-finder result ──────────
router.post('/', async (c) => {
  const parsed = createPathwayFinderSchema.safeParse(await readJson(c))
  if (!parsed.success) {
    return c.json({ success: false, error: 'Validation failed', details: parsed.error.errors }, 400)
  }
  const validated = parsed.data
  const quizAnswers = JSON.stringify({ answers: validated.quizAnswers, result: validated.matchedResult })
  const db = getDb(c.env)

  let lead = await db.query.leads.findFirst({ where: eq(leads.email, validated.email) })
  if (!lead) {
    ;[lead] = await db.insert(leads).values({
      name: validated.name,
      email: validated.email,
      phone: validated.phone,
      country: validated.country,
      destinationInterest: validated.destinationInterest,
      message: validated.message,
      quizAnswers,
      status: 'NEW',
    }).returning()
  } else {
    ;[lead] = await db.update(leads)
      .set({ destinationInterest: validated.destinationInterest, quizAnswers })
      .where(eq(leads.id, lead.id))
      .returning()
  }

  await db.insert(auditLogs).values({
    leadId: lead.id,
    action: 'PATHWAY_FINDER_COMPLETED',
    newValue: JSON.stringify(lead),
    performedBy: 'public_form',
  })

  // French if they browsed the French site OR chose French in the quiz
  const lang = siteLang(c) === 'fr' || validated.quizAnswers.languagePreference === 'French' ? 'fr' : 'en'
  const matches = validated.matchedResult.schools
  background(c, 'Confirmation email', sendPathwayConfirmationEmail(c.env, lang, {
    name: validated.name,
    email: validated.email,
    destinationInterest: validated.destinationInterest,
    fieldOfInterest: validated.quizAnswers.fieldOfInterest,
    timeline: validated.quizAnswers.timeline,
    matches,
  }))
  background(c, 'Email', sendNewPathwayResultEmail(c.env, lang, {
    name: validated.name,
    email: validated.email,
    phone: validated.phone,
    country: validated.country,
    destinationInterest: validated.destinationInterest,
    matches,
    quizAnswers: validated.quizAnswers,
  }))

  return c.json({
    success: true,
    data: lead,
    message: 'Thanks — a counselor will follow up on your matched pathway shortly.',
  }, 201)
})

// ── GET /api/pathway-finder — admin/counselor only (leads with quiz data) ────
router.get('/', requireAuth, async (c) => {
  const db = getDb(c.env)
  const list = await db.select().from(leads).where(isNotNull(leads.quizAnswers)).orderBy(desc(leads.createdAt))
  return c.json({ success: true, data: list })
})

export default router
