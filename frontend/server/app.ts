// Masomo Now API on Cloudflare Pages Functions (Hono + D1).
// Port of backend/src/index.ts — same routes, served same-origin under /api.
import { Hono } from 'hono'
import { secureHeaders } from 'hono/secure-headers'
import type { AppEnv } from './env.js'
import adminRouter from './routes/admin.js'
import appointmentsRouter from './routes/appointments.js'
import authRouter from './routes/auth.js'
import leadsRouter from './routes/leads.js'
import pathwayFinderRouter from './routes/pathwayFinder.js'
import usersRouter from './routes/users.js'

const app = new Hono<AppEnv>().basePath('/api')

app.use('*', secureHeaders())

app.get('/health', (c) => c.json({ status: 'ok', service: 'Masomo Now API', version: '2.0.0' }))

app.route('/auth', authRouter)
app.route('/leads', leadsRouter)
app.route('/users', usersRouter)
app.route('/appointments', appointmentsRouter)
app.route('/pathway-finder', pathwayFinderRouter)
app.route('/admin', adminRouter)

app.notFound((c) => c.json({ success: false, error: 'Route not found' }, 404))

app.onError((err, c) => {
  console.error('Unhandled error:', err)
  return c.json({ success: false, error: 'Internal server error' }, 500)
})

export default app
