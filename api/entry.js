import { createApp } from '../server/app.js';
import { loadConfig } from '../server/config.js';

export const config = { maxDuration: 180 };

const configs = loadConfig();
if (process.env.NODE_ENV === 'production' && !configs.CRON_SECRET) throw new Error('Set CRON_SECRET for the scheduled jobs.');
const app = createApp(configs, { serverless: true });

export default function handler(req, res) {
  const url = new URL(req.url, 'http://workspace.internal');
  const pathKey = '__nexora_path';
  // Use the incoming API path if preserved. The rewrite also passes it explicitly
  // for runtimes that deliver the destination URL to the handler.
  if (url.pathname === '/api/entry' || url.pathname === '/api/entry.js') {
    const path = url.searchParams.get(pathKey) ?? req.query?.[pathKey];
    const segments = typeof path === 'string' ? path.split('/').filter(Boolean) : [];
    if (!segments.length || segments.some(segment => segment === '.' || segment === '..')) {
      res.writeHead(404, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      return res.end(JSON.stringify({ error: 'This API route does not exist.' }));
    }
    url.pathname = '/api/' + segments.map(encodeURIComponent).join('/');
  }
  url.searchParams.delete(pathKey);
  req.url = url.pathname + url.search;
  return app(req, res);
}
