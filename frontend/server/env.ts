import { createClient, type Client } from '@libsql/client/web'
import { drizzle } from 'drizzle-orm/libsql'
import type { Context } from 'hono'
import * as schema from './db/schema.js'

// Read from Vercel environment variables (see api/index.ts)
export interface Bindings {
  TURSO_DATABASE_URL: string
  TURSO_AUTH_TOKEN?: string
  JWT_SECRET: string
  RESEND_API_KEY?: string
}

export interface AuthUser {
  id: number
  email: string
  role: string
}

export type AppEnv = { Bindings: Bindings; Variables: { user: AuthUser } }

// One Turso client per warm function instance, reused across requests
let client: Client | undefined
export const getDb = (env: Bindings) => {
  client ??= createClient({ url: env.TURSO_DATABASE_URL, authToken: env.TURSO_AUTH_TOKEN })
  return drizzle(client, { schema })
}
export type Db = ReturnType<typeof getDb>

// Run work after the response is sent (emails) — never block the visitor's form submission
export function background(c: Context<AppEnv>, label: string, work: Promise<unknown>) {
  c.executionCtx.waitUntil(work.catch((err) => console.error(`${label} failed:`, err)))
}

// Which version of the site the visitor used (sent by src/lib/api.ts as X-Site-Lang)
export function siteLang(c: Context<AppEnv>): 'en' | 'fr' {
  return c.req.header('X-Site-Lang')?.toLowerCase().startsWith('fr') ? 'fr' : 'en'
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
