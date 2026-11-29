import { Hono } from 'hono'
import type { AppEnv } from '../env.js'
import { runDigest } from '../lib/digest.js'
import { requireAuth, requireRole } from '../middleware/auth.js'

const router = new Hono<AppEnv>()

// POST /api/admin/run-digest — admin only, fires the daily digest email on demand.
// (Pages Functions have no cron triggers, so this button is the digest's trigger for now.)
router.post('/run-digest', requireAuth, requireRole('ADMIN'), async (c) => {
  try {
    await runDigest(c.env)
    return c.json({ success: true, message: 'Digest run complete' })
  } catch (error) {
    console.error('Manual digest run failed:', error)
    return c.json({ success: false, error: 'Failed to run digest' }, 500)
  }
})

export default router
