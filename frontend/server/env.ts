import { drizzle } from 'drizzle-orm/d1'
import type { Context } from 'hono'
import * as schema from './db/schema'

export interface Bindings {
  DB: D1Database
  JWT_SECRET: string
  RESEND_API_KEY?: string
}

export interface AuthUser {
  id: number
  email: string
  role: string
}

export type AppEnv = { Bindings: Bindings; Variables: { user: AuthUser } }

export const getDb = (env: Bindings) => drizzle(env.DB, { schema })
export type Db = ReturnType<typeof getDb>

// Run work after the response is sent (emails) — never block the visitor's form submission
export function background(c: Context<AppEnv>, label: string, work: Promise<unknown>) {
  c.executionCtx.waitUntil(work.catch((err) => console.error(`${label} failed:`, err)))
}

export async function readJson(c: Context<AppEnv>): Promise<unknown> {
  try {
    return await c.req.json()
  } catch {
    return {}
  }
}

export function parsePaging(page: string | undefined, limit: string | undefined) {
  const pageNum = Math.max(1, parseInt(page ?? '1') || 1)
  const limitNum = Math.min(200, Math.max(1, parseInt(limit ?? '50') || 50))
  return { pageNum, limitNum, offset: (pageNum - 1) * limitNum }
}
