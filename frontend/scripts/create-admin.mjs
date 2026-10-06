// Creates the first admin account in D1 without the password ever touching the terminal.
//
//   node scripts/create-admin.mjs <email> <credentials-file> <sql-file>
//   npx wrangler d1 execute masomo-now-db --remote --file <sql-file>
//
// Writes a random password to <credentials-file> (keep it outside the repo) and an INSERT
// with only the PBKDF2 hash to <sql-file>. Hash format matches server/lib/password.ts.
// The account must change its password on first login. Existing emails are left untouched.
import { randomBytes, webcrypto } from 'node:crypto'
import { writeFileSync } from 'node:fs'

const [email, credentialsFile, sqlFile] = process.argv.slice(2)
if (!email || !credentialsFile || !sqlFile) {
  console.error('Usage: node scripts/create-admin.mjs <email> <credentials-file> <sql-file>')
  process.exit(1)
}

const ITERATIONS = 100_000
const password = randomBytes(12).toString('base64url')
const salt = webcrypto.getRandomValues(new Uint8Array(16))
const key = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveBits'])
const bits = await webcrypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, key, 256)
const hash = `pbkdf2_sha256$${ITERATIONS}$${Buffer.from(salt).toString('base64')}$${Buffer.from(bits).toString('base64')}`

const quotedEmail = `'${email.replace(/'/g, "''")}'`
writeFileSync(sqlFile,
  `INSERT INTO users ("email", "password", "role", "mustChangePassword") VALUES (${quotedEmail}, '${hash}', 'ADMIN', 1) ON CONFLICT("email") DO NOTHING;\n`)
writeFileSync(credentialsFile, `Admin login\nemail:    ${email}\npassword: ${password}\n(You'll be asked to change it on first login.)\n`)

console.log(`Credentials written to ${credentialsFile}`)
console.log(`SQL written to ${sqlFile}`)
