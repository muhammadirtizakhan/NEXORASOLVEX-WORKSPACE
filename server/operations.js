import { Router } from 'express';
import { z } from 'zod';
import {
  adminOnly, admins, audit, categories, db, id, person, projectHref, taskHref, title, writeAs,
} from './core.js';

export const operations = Router();
operations.get('/activity', adminOnly, async (req, res) => {
  const accountActions = ['Invitation issued', 'Invitation revoked', 'Invitation accepted', 'Role changed', 'Account activated',
    'Account deactivated', 'First Admin provisioned', 'Employee profile updated'];
  const scope = z.enum(['all', 'accounts', 'project']).default('all').parse(req.query.scope);
  const projectId = scope === 'project' ? id.parse(req.query.projectId) : null;
  const where = scope === 'accounts' ? { action: { in: accountActions } } : {};
  if (projectId) {
    const [tasks, milestones, submissions] = await Promise.all([
      db.task.findMany({ where: { projectId }, select: { id: true } }),
      db.milestone.findMany({ where: { projectId }, select: { id: true } }),
      db.submission.findMany({ where: { task: { projectId } }, select: { id: true } }),
    ]);
    where.entityId = { in: [projectId, ...[...tasks, ...milestones, ...submissions].map(row => row.id)] };
  }
  res.json(await db.activity.findMany({ where, orderBy: { createdAt: 'desc' }, take: 100, include: { actor: { select: person } } }));
});

operations.get('/settings', adminOnly, async (_req, res) => res.json(await db.organization.findUniqueOrThrow({ where: { id: 1 } })));
operations.patch('/settings', adminOnly, async (req, res) => {
  const data = z.strictObject({ name: title, reminderDays: z.number().int().min(0).max(30), alerts: z.array(z.enum(categories)).max(categories.length) }).parse(req.body);
  res.json(await writeAs(req.user, async tx => {
    const settings = await tx.organization.update({ where: { id: 1 }, data: { ...data, alerts: [...new Set(data.alerts)] } });
    await audit(tx, req.user.id, 'Workspace settings changed', 'organization', data);
    return settings;
  }));
});

operations.get('/notifications/unread-count', async (req, res) => {
  res.json({ unread: await db.notification.count({ where: { userId: req.user.id, readAt: null } }) });
});
operations.get('/notifications', async (req, res) => {
  const cursor = z.string().max(128).optional().parse(req.query.cursor);
  const view = z.enum(['all', 'unread']).default('all').parse(req.query.view);
  const where = { userId: req.user.id };
  if (cursor) await db.notification.findFirstOrThrow({ where: { id: cursor, ...where } });
  const [rows, unread] = await Promise.all([
    db.notification.findMany({ where: { ...where, ...(view === 'unread' ? { readAt: null } : {}) }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 51, ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}) }),
    db.notification.count({ where: { ...where, readAt: null } }),
  ]);
  res.json({ rows: rows.slice(0, 50), unread, next: rows.length > 50 ? rows[49].id : null });
});
operations.patch('/notifications/read', async (req, res) => {
  const notificationId = id.optional().parse(req.body.id);
  await writeAs(req.user, tx => tx.notification.updateMany({
    where: { userId: req.user.id, readAt: null, ...(notificationId ? { id: notificationId } : {}) },
    data: { readAt: new Date() },
  }));
  res.json({ ok: true });
});

export async function runReminders(now = new Date()) {
  return db.$transaction(async tx => {
    // Only one worker performs each scan. Unique event keys deduplicate repeats across runs.
    const [lock] = await tx.$queryRaw`SELECT pg_try_advisory_xact_lock(394221) AS acquired`;
    if (!lock.acquired) return;
    const settings = await tx.organization.findUniqueOrThrow({ where: { id: 1 } });
    const today = new Date(now.toISOString().slice(0, 10) + 'T00:00:00Z');
    const horizon = new Date(+today + 86_400_000 * settings.reminderDays);
    const activeProject = { deletedAt: null, archivedAt: null, status: { notIn: ['COMPLETED', 'CANCELLED'] } };
    const management = await admins(tx);
    const events = [];
    function add(users, title, href, eventKey, category = 'deadline') {
      events.push(...[...new Set(users)].map(userId => ({ userId, title, href, eventKey, category })));
    }
    if (settings.alerts.includes('deadline')) {
      const tasks = await tx.task.findMany({
        where: { status: { not: 'DONE' }, archivedAt: null, deletedAt: null, due_date: { lte: horizon }, project: activeProject },
        select: { id: true, title: true, due_date: true, assignee: { select: { id: true, active: true } } },
      });
      const milestones = await tx.milestone.findMany({
        where: { completed: false, due_date: { lte: horizon }, project: activeProject },
        include: { project: { include: { members: { where: { user: { active: true } } } } } },
      });
      for (const task of tasks) {
        const late = task.due_date < today;
        add([...management, ...(task.assignee?.active ? [task.assignee.id] : [])], (late ? 'Overdue task: ' : 'Upcoming task: ') + task.title,
          taskHref(task.id), ['task', task.id, task.due_date.toISOString(), late].join(':'));
      }
      for (const milestone of milestones) {
        const late = milestone.due_date < today;
        add([...management, ...milestone.project.members.map(member => member.userId)], (late ? 'Overdue milestone: ' : 'Milestone approaching: ') + milestone.title,
          projectHref(milestone.projectId) + '&tab=milestones', ['milestone', milestone.id, milestone.due_date.toISOString(), late].join(':'));
      }
    }
    if (settings.alerts.includes('onboarding')) {
      const expired = await tx.invitation.findMany({ where: { expiresAt: { lte: now }, acceptedAt: null, revokedAt: null }, select: { id: true, email: true, role: true } });
      for (const invite of expired) {
        add(management, 'Invitation expired: ' + invite.email, invite.role === 'ADMIN' ? '/admins' : '/team', 'invite-expired:' + invite.id, 'onboarding');
      }
    }
    for (let index = 0; index < events.length; index += 500) {
      await tx.notification.createMany({ data: events.slice(index, index + 500), skipDuplicates: true });
    }
  }, { timeout: 30_000 });
}
