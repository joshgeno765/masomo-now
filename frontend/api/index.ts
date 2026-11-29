// Vercel Function: every /api/* request goes to the Hono app
import { waitUntil } from '@vercel/functions'
import app from '../server/app.js'
import type { Bindings } from '../server/env.js'

const env: Bindings = {
  TURSO_DATABASE_URL: process.env.TURSO_DATABASE_URL ?? '',
  TURSO_AUTH_TOKEN: process.env.TURSO_AUTH_TOKEN,
  JWT_SECRET: process.env.JWT_SECRET ?? '',
  RESEND_API_KEY: process.env.RESEND_API_KEY,
}

// Lets server code keep using c.executionCtx.waitUntil (emails sent after the response)
const ctx = { waitUntil, passThroughOnException() {}, props: {} }

const handler = (request: Request) => app.fetch(request, env, ctx)

export const GET = handler
export const POST = handler
export const PUT = handler
export const PATCH = handler
export const DELETE = handler
export const OPTIONS = handler
