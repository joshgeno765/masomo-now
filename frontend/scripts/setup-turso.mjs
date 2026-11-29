// One-time Turso setup: creates the tables, then the first admin account.
//
//   vercel env pull .env.production.local --environment production
//   node --env-file=.env.production.local scripts/setup-turso.mjs <admin-email> <credentials-file>
//
// The admin password is random, written only to <credentials-file> (keep it outside the repo),
// and must be changed on first login. Safe to re-run: skips tables/admin that already exist.
import { createClient } from '@libsql/client'
import { randomBytes, webcrypto } from 'node:crypto'
import { readFileSync, writeFileSync } from 'node:fs'

const [email, credentialsFile] = process.argv.slice(2)
if (!email || !credentialsFile) {
  console.error('Usage: node --env-file=<env> scripts/setup-turso.mjs <admin-email> <credentials-file>')
  process.exit(1)
}
const url = process.env.TURSO_DATABASE_URL
if (!url) {
  console.error('TURSO_DATABASE_URL is not set — pull the Vercel env vars first.')
  process.exit(1)
}
const db = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN })

// 1. Tables
const existing = await db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name='users'")
if (existing.rows.length === 0) {
  await db.executeMultiple(readFileSync(new URL('../migrations/0001_init.sql', import.meta.url), 'utf8'))
  console.log('Tables created.')
} else {
  console.log('Tables already exist — skipped.')
}

// 2. Admin (hash format matches server/lib/password.ts)
const taken = await db.execute({ sql: 'SELECT id FROM users WHERE email = ?', args: [email] })
if (taken.rows.length > 0) {
  console.log(`${email} already exists — skipped.`)
} else {
  const ITERATIONS = 100_000
  const password = randomBytes(12).toString('base64url')
  const salt = webcrypto.getRandomValues(new Uint8Array(16))
  const key = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
  const bits = await webcrypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, key, 256)
  const hash = `pbkdf2_sha256$${ITERATIONS}$${Buffer.from(salt).toString('base64')}$${Buffer.from(bits).toString('base64')}`
  const now = Date.now()
  await db.execute({
    sql: `INSERT INTO users ("email", "password", "role", "mustChangePassword", "createdAt", "updatedAt") VALUES (?, ?, 'ADMIN', 1, ?, ?)`,
    args: [email, hash, now, now],
  })
  writeFileSync(credentialsFile, `Admin login\nemail:    ${email}\npassword: ${password}\n(You'll be asked to change it on first login.)\n`)
  console.log(`Admin created. Credentials written to ${credentialsFile}`)
}
