import { Hono } from 'hono'
import { asc, eq } from 'drizzle-orm'
import { z } from 'zod'
import { users } from '../db/schema.js'
import { getDb, readJson, type AppEnv } from '../env.js'
import { hashPassword } from '../lib/password.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

const router = new Hono<AppEnv>()

router.use('*', requireAuth, requireRole('ADMIN'))

const createUserSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  role: z.enum(['ADMIN', 'COUNSELOR']),
})

const staffColumns = { id: users.id, email: users.email, role: users.role, isActive: users.isActive, createdAt: users.createdAt }

// GET /api/users — list all users
router.get('/', async (c) => {
  const db = getDb(c.env)
  const list = await db.select(staffColumns).from(users).orderBy(asc(users.createdAt))
  return c.json({ success: true, data: list })
})

// POST /api/users — create a new counselor/admin account
router.post('/', async (c) => {
  const parsed = createUserSchema.safeParse(await readJson(c))
  if (!parsed.success) {
    return c.json({ success: false, error: parsed.error.errors[0].message }, 400)
  }
  const { email, password, role } = parsed.data
  const db = getDb(c.env)

  const existing = await db.query.users.findFirst({ where: eq(users.email, email) })
  if (existing) {
    return c.json({ success: false, error: 'An account with that email already exists' }, 409)
  }

  const [user] = await db.insert(users)
    .values({ email, password: await hashPassword(password), role, mustChangePassword: true })
    .returning(staffColumns)

  return c.json({ success: true, data: user }, 201)
})

// PATCH /api/users/:id — toggle active status
router.patch('/:id', async (c) => {
  const id = parseInt(c.req.param('id'))
  const parsed = z.object({ isActive: z.boolean() }).safeParse(await readJson(c))
  if (!parsed.success) {
    return c.json({ success: false, error: 'Failed to update user' }, 400)
  }
  const db = getDb(c.env)

  const [user] = await db.update(users)
    .set({ isActive: parsed.data.isActive })
    .where(eq(users.id, id))
    .returning({ id: users.id, email: users.email, role: users.role, isActive: users.isActive })
  if (!user) return c.json({ success: false, error: 'User not found' }, 404)

  return c.json({ success: true, data: user })
})

export default router
