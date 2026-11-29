import { Hono } from 'hono'
import { eq } from 'drizzle-orm'
import { z } from 'zod'
import { users } from '../db/schema.js'
import { getDb, readJson, type AppEnv } from '../env.js'
import { hashPassword, verifyPassword } from '../lib/password.js'
import { requireAuth, signToken } from '../middleware/auth.js'

const router = new Hono<AppEnv>()

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
})

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'New password must be at least 8 characters'),
})

const updateProfileSchema = z.object({
  firstName: z.string().trim().min(1).max(60).optional(),
  lastName: z.string().trim().min(1).max(60).optional(),
  gender: z.string().trim().max(40).optional(),
  // Data URI for a resized/compressed photo — kept under D1's 2MB per-value limit
  avatarUrl: z.string().max(1_900_000).optional(),
})

const profileColumns = {
  id: users.id, email: users.email, role: users.role, isActive: users.isActive, mustChangePassword: users.mustChangePassword,
  firstName: users.firstName, lastName: users.lastName, gender: users.gender, avatarUrl: users.avatarUrl,
}

// POST /api/auth/login
router.post('/login', async (c) => {
  const parsed = loginSchema.safeParse(await readJson(c))
  if (!parsed.success) {
    return c.json({ success: false, error: 'Invalid email or password format' }, 400)
  }
  const { email, password } = parsed.data
  const db = getDb(c.env)

  const user = await db.query.users.findFirst({ where: eq(users.email, email) })
  if (!user) {
    return c.json({ success: false, error: 'No account found with that email' }, 401)
  }
  if (!user.isActive) {
    return c.json({ success: false, error: 'Account is inactive' }, 401)
  }
  if (!(await verifyPassword(password, user.password))) {
    return c.json({ success: false, error: 'Incorrect password' }, 401)
  }

  const token = await signToken({ id: user.id, email: user.email, role: user.role }, c.env.JWT_SECRET)

  return c.json({
    success: true,
    data: {
      token,
      user: {
        id: user.id, email: user.email, role: user.role, mustChangePassword: user.mustChangePassword,
        firstName: user.firstName, lastName: user.lastName, gender: user.gender, avatarUrl: user.avatarUrl,
      },
    },
  })
})

// GET /api/auth/me — verify current session
router.get('/me', requireAuth, async (c) => {
  const db = getDb(c.env)
  const [user] = await db.select(profileColumns).from(users).where(eq(users.id, c.get('user').id))
  if (!user) {
    return c.json({ success: false, error: 'User not found' }, 404)
  }
  return c.json({ success: true, data: user })
})

// POST /api/auth/change-password — self-service, also clears the forced-change flag
router.post('/change-password', requireAuth, async (c) => {
  const parsed = changePasswordSchema.safeParse(await readJson(c))
  if (!parsed.success) {
    return c.json({ success: false, error: parsed.error.errors[0].message }, 400)
  }
  const { currentPassword, newPassword } = parsed.data
  const db = getDb(c.env)

  const user = await db.query.users.findFirst({ where: eq(users.id, c.get('user').id) })
  if (!user) return c.json({ success: false, error: 'User not found' }, 404)

  if (!(await verifyPassword(currentPassword, user.password))) {
    return c.json({ success: false, error: 'Current password is incorrect' }, 401)
  }

  await db.update(users)
    .set({ password: await hashPassword(newPassword), mustChangePassword: false })
    .where(eq(users.id, user.id))

  return c.json({ success: true, message: 'Password updated successfully' })
})

// PATCH /api/auth/profile — self-service: name, gender, avatar
router.patch('/profile', requireAuth, async (c) => {
  const parsed = updateProfileSchema.safeParse(await readJson(c))
  if (!parsed.success) {
    return c.json({ success: false, error: parsed.error.errors[0].message }, 400)
  }
  const validated = parsed.data
  const db = getDb(c.env)

  const [user] = await db.update(users)
    .set({
      ...(validated.firstName !== undefined && { firstName: validated.firstName }),
      ...(validated.lastName !== undefined && { lastName: validated.lastName }),
      ...(validated.gender !== undefined && { gender: validated.gender }),
      ...(validated.avatarUrl !== undefined && { avatarUrl: validated.avatarUrl }),
    })
    .where(eq(users.id, c.get('user').id))
    .returning(profileColumns)

  return c.json({ success: true, data: user, message: 'Profile updated' })
})

export default router
