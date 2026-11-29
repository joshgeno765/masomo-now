import { createMiddleware } from 'hono/factory'
import { sign, verify } from 'hono/jwt'
import type { AppEnv, AuthUser } from '../env.js'

const TOKEN_TTL_SECONDS = 24 * 60 * 60

export async function signToken(user: AuthUser, secret: string): Promise<string> {
  const exp = Math.floor(Date.now() / 1000) + TOKEN_TTL_SECONDS
  return sign({ id: user.id, email: user.email, role: user.role, exp }, secret, 'HS256')
}

export const requireAuth = createMiddleware<AppEnv>(async (c, next) => {
  const header = c.req.header('Authorization')
  if (!header?.startsWith('Bearer ')) {
    return c.json({ success: false, error: 'Unauthorized' }, 401)
  }
  try {
    const payload = await verify(header.slice(7), c.env.JWT_SECRET, 'HS256')
    c.set('user', { id: Number(payload.id), email: String(payload.email), role: String(payload.role) })
  } catch {
    return c.json({ success: false, error: 'Invalid or expired token' }, 401)
  }
  await next()
})

export function requireRole(...roles: string[]) {
  return createMiddleware<AppEnv>(async (c, next) => {
    const user = c.get('user')
    if (!user || !roles.includes(user.role)) {
      return c.json({ success: false, error: 'Forbidden' }, 403)
    }
    await next()
  })
}
