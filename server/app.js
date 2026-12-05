import express from 'express';
import helmet from 'helmet';
import { clerkMiddleware, getAuth, createClerkClient } from '@clerk/express';
import { rateLimit } from 'express-rate-limit';
import { ZodError } from 'zod';
import multer from 'multer';
import { resolve } from 'node:path';
import { db, privateProfile, HttpError, requireValue } from './core.js';
import { onboardingRoutes, peopleRoutes } from './people.js';
import { workspace, projectRoutes, taskRoutes } from './projects.js';
import { submissionRoutes } from './submissions.js';
import { operations } from './operations.js';
import { announcementRoutes } from './announcements.js';
import { calendarRoutes } from './calendar.js';
import { attendanceRoutes } from './attendance.js';
import { trashRoutes } from './trash.js';
import { registerCron } from './cron.js';

export function createApp(config, { sessionMiddleware, readIdentity, jwtKey, serverless = false } = {}) {
  const app = express();
  app.disable('x-powered-by');
  // Clerk loads its own JS, frames, and styles. The rest of the app is same-origin.
  app.use(helmet({
    contentSecurityPolicy: false,
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    referrerPolicy: { policy: 'no-referrer' },
    strictTransportSecurity: process.env.NODE_ENV === 'production' ? undefined : false,
  }));
  app.get(serverless ? '/api/healthz' : '/healthz', async (_req, res) => {
    await db.organization.findUniqueOrThrow({ where: { id: 1 }, select: { id: true } });
    res.json({ ok: true });
  });
  if (serverless) registerCron(app, config);
  const api = express.Router();
  api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.use((req, _res, next) => {
    const origin = req.get('Origin');
    requireValue(!origin || origin === config.APP_URL, 403, 'This request origin is not allowed.');
    requireValue(/^Bearer \S+$/.test(req.get('Authorization') || ''), 401, 'Sign in to continue.');
    next();
  });
  const clerk = createClerkClient({ secretKey: config.CLERK_SECRET_KEY });
  api.use(sessionMiddleware || clerkMiddleware({
    secretKey: config.CLERK_SECRET_KEY, publishableKey: config.VITE_CLERK_PUBLISHABLE_KEY,
    authorizedParties: [config.APP_URL], jwtKey,
  }), (req, _res, next) => {
    const clerkId = sessionMiddleware ? req.clerkId : getAuth(req, { acceptsToken: 'session_token' }).userId;
    req.clerkId = requireValue(clerkId, 401, 'Sign in to continue.');
    next();
  });
  api.use(rateLimit({ windowMs: 60_000, limit: 180, keyGenerator: req => req.clerkId }));
  api.use(express.json({ limit: '64kb' }));
  api.use(onboardingRoutes(
    readIdentity || (clerkId => clerk.users.getUser(clerkId)),
    readIdentity ? undefined : async clerkId => {
      try {
        await clerk.users.updateUser(clerkId, { deleteSelfEnabled: false });
      } catch {
        throw new HttpError(502, 'Clerk could not finish securing this account. Try again or contact an Admin.');
      }
    },
  ));
  api.use(async (req, _res, next) => {
    req.user = await db.user.findUnique({ where: { clerkId: req.clerkId }, select: privateProfile });
    requireValue(req.user?.active, 403, req.user ? 'This workspace account is inactive.' : 'Accept a workspace invitation to get access.');
    next();
  });
  api.get('/workspace', async (req, res) => res.json({ user: req.user, workspace: await workspace(req.user) }));
  api.use(peopleRoutes(config), projectRoutes, taskRoutes, submissionRoutes(config, serverless), operations, announcementRoutes(config, serverless), calendarRoutes, attendanceRoutes, trashRoutes);
  api.use((_req, _res, next) => next(new HttpError(404, 'This API route does not exist.')));
  app.use('/api', api);
  if (!serverless && process.env.NODE_ENV === 'production') {
    app.use(express.static(resolve('dist'), { index: false }));
    app.get('/{*path}', (_req, res) => res.set('Cache-Control', 'no-cache').sendFile(resolve('dist/index.html')));
  }
  app.use((error, _req, res, next) => {
    if (res.headersSent) return next(error);
    if (error instanceof HttpError) return res.status(error.status).json({ error: error.message });
    if (error instanceof ZodError) return res.status(400).json({
      error: error.issues.map(issue => (issue.path.length ? issue.path.join('.') + ': ' : '') + issue.message).join(' '),
    });
    if (error instanceof multer.MulterError) return res.status(400).json({ error: 'Upload exceeds the file count or size limit, or includes an unsupported field.' });
    if (error.code === 'P2025') return res.status(404).json({ error: 'This record is unavailable to your account.' });
    if (error.code === 'P2002') return res.status(409).json({ error: 'A record with those details already exists.' });
    if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') return res.status(error.status).json({ error: 'The request body is invalid or too large.' });
    if (error.code === 'P2028' || error.code === 'P2034') return res.status(503).json({ error: 'The database is busy. Try again in a moment.' });
    console.error('Request failed:', error.code || error.name || 'Unknown error');
    return res.status(500).json({ error: 'The request could not be completed.' });
  });
  return app;
}
