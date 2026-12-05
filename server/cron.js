import { timingSafeEqual } from 'node:crypto';
import { runCalendarReminders } from './calendar.js';
import { runReminders } from './operations.js';
import { removeAbandonedUploads } from './storage.js';

export function registerCron(app, config) {
  app.get('/api/internal/cron/:job', async (req, res) => {
    res.set('Cache-Control', 'no-store');
    const secret = config.CRON_SECRET;
    const actual = Buffer.from(req.get('Authorization') || '');
    const expected = Buffer.from('Bearer ' + secret);
    if (!secret || actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
      return res.status(401).json({ error: 'Unauthorized.' });
    }
    if (req.params.job === 'calendar') await runCalendarReminders();
    else if (req.params.job === 'maintenance') {
      await Promise.all([runReminders(), removeAbandonedUploads(config)]);
    } else return res.status(404).json({ error: 'Unknown job.' });
    res.json({ ok: true });
  });
}
