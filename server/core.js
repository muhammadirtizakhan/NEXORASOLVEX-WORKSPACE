import { PrismaClient } from './generated/prisma/client.js';
import { PrismaPg } from '@prisma/adapter-pg';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { databaseConnectionOptions } from './database-options.js';

const adapter = new PrismaPg({
  ...databaseConnectionOptions(process.env.DATABASE_URL, process.env.SUPABASE_DB_CA_CERT_BASE64),
  max: process.env.VERCEL === '1' ? 2 : 8,
  connectionTimeoutMillis: 5000,
}, { schema: 'nexora' });

export const db = new PrismaClient({ adapter });
export const person = { id: true, name: true };
export const directory = { ...person, email: true, jobTitle: true, team: true, role: true, active: true, createdAt: true };
export const privateProfile = { ...directory, phone: true, location: true, bio: true };
export const taskHref = id => '/taskDetails?id=' + id;
export const projectHref = id => '/projectsDetail?id=' + id;
export const title = z.string().trim().min(1).max(160);
export const bodyText = z.string().trim().max(10000);
export const id = z.string().min(1).max(128);
export const date = z.iso.date().or(z.literal('')).transform(value => value ? new Date(value + 'T00:00:00Z') : null);
export const priority = z.enum(['LOW', 'MEDIUM', 'HIGH']);
export const role = z.enum(['ADMIN', 'EMPLOYEE']);
export const categories = ['assignment', 'deadline', 'progress', 'review', 'announcement', 'onboarding'];
export const taskStatus = z.enum(['TODO', 'IN_PROGRESS', 'DONE']);
export const percentage = z.number().int().min(0).max(100);

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

export function requireValue(value, status, message) {
  if (!value) throw new HttpError(status, message);
  return value;
}

export const adminOnly = (req, _res, next) => {
  requireValue(req.user.role === 'ADMIN', 403, 'Admin access is required.');
  next();
};

export const audit = (tx, actorId, action, entityId, details = {}) =>
  tx.activity.create({ data: { actorId, action, entityId, details } });

export async function notify(tx, users, category, title, href, eventKey = randomUUID()) {
  if (!users.length) return;
  const settings = await tx.organization.findUniqueOrThrow({ where: { id: 1 } });
  if (!settings.alerts.includes(category)) return;
  await tx.notification.createMany({
    data: [...new Set(users)].map(userId => ({ userId, title, href, eventKey, category })),
    skipDuplicates: true,
  });
}

export const admins = async tx => (await tx.user.findMany({
  where: { active: true, role: 'ADMIN' }, select: { id: true },
})).map(user => user.id);

export const projectAccess = user => ({
  deletedAt: null, ...(user.role === 'ADMIN' ? {} : { members: { some: { userId: user.id } }, archivedAt: null }),
});

export const taskAccess = user => ({
  deletedAt: null, project: projectAccess(user),
  ...(user.role === 'ADMIN' ? {} : { assigneeId: user.id, archivedAt: null }),
});

export const submissionAccess = user => ({
  withdrawnAt: null, task: { deletedAt: null, project: { deletedAt: null } },
  ...(user.role === 'ADMIN' ? {} : { userId: user.id }),
});

// A single company row serializes conflicting writes. Recheck the actor after waiting for it.
export function writeAs(user, operation) {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM nexora."Organization" WHERE id = 1 FOR UPDATE`;
    const actor = await tx.user.findUnique({ where: { id: user.id } });
    requireValue(actor?.active && actor.role === user.role, 403, 'Your access changed. Refresh and try again.');
    return operation(tx);
  });
}
