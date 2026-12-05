import { once } from 'node:events';
import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { db } from './core.js';
import { removeAbandonedUploads, verifyStorage } from './storage.js';
import { runCalendarReminders } from './calendar.js';
import { runReminders } from './operations.js';

const config = loadConfig();
await db.organization.findUniqueOrThrow({ where: { id: 1 } });
await verifyStorage(config);
const local = process.argv.includes('--local');
const server = createApp(config).listen(config.PORT, local ? '127.0.0.1' : undefined);
await once(server, 'listening');
console.log(local
  ? 'NEXORA SOLVEX API ready at http://127.0.0.1:' + config.PORT
  : 'NEXORA SOLVEX listening on port ' + config.PORT);

const scan = () => {
  void runReminders().catch(error => console.error('Reminder scan failed:', error.code || error.name));
  void removeAbandonedUploads(config).catch(error => console.error('Storage cleanup scan failed:', error.code || error.name));
};
const scanCalendar = () => {
  void runCalendarReminders().catch(error => console.error('Calendar reminder scan failed:', error.code || error.name));
};
scan();
scanCalendar();
const calendarTimer = setInterval(scanCalendar, 30_000);
const timer = setInterval(scan, 15 * 60_000);
function shutdown() {
  clearInterval(timer);
  clearInterval(calendarTimer);
  server.close(async () => { await db.$disconnect(); });
}
process.once('SIGTERM', shutdown);
process.once('SIGINT', shutdown);
