import { Router } from 'express';
import { z } from 'zod';
import { adminOnly, db, projectHref, requireValue, title, writeAs } from './core.js';

export const calendarRoutes = Router();
const base = '/projects/:id/reminders';
const fields = z.strictObject({
  title,
  dueAt: z.iso.datetime({ offset: true }).transform(value => new Date(value))
    .refine(date => date > new Date(), 'Choose a future date and time.'),
});
const scope = req => ({ userId: req.user.id, projectId: req.params.id });

calendarRoutes.get(base, adminOnly, async (req, res) => {
  await db.project.findUniqueOrThrow({ where: { id: req.params.id, deletedAt: null }, select: { id: true } });
  const where = scope(req);
  const [scheduled, sent] = await Promise.all([
    db.calendarReminder.findMany({ where: { ...where, firedAt: null }, orderBy: [{ dueAt: 'asc' }, { id: 'asc' }] }),
    db.calendarReminder.findMany({ where: { ...where, firedAt: { not: null } }, orderBy: [{ firedAt: 'desc' }, { id: 'desc' }], take: 25 }),
  ]);
  res.json({ scheduled, sent });
});

calendarRoutes.post(base, adminOnly, async (req, res) => {
  const data = fields.parse(req.body);
  res.status(201).json(await writeAs(req.user, async tx => {
    const project = await tx.project.findUniqueOrThrow({ where: { id: req.params.id, deletedAt: null }, select: { archivedAt: true } });
    requireValue(!project.archivedAt, 409, 'Restore this project before scheduling a reminder.');
    requireValue(await tx.calendarReminder.count({ where: { ...scope(req), firedAt: null } }) < 100,
      409, 'Remove a pending reminder before scheduling another.');
    return tx.calendarReminder.create({ data: { ...scope(req), ...data } });
  }));
});

calendarRoutes.patch(base + '/:reminderId', adminOnly, async (req, res) => {
  const data = fields.parse(req.body);
  res.json(await writeAs(req.user, tx => tx.calendarReminder.update({
    where: { id: req.params.reminderId, ...scope(req), firedAt: null, project: { archivedAt: null, deletedAt: null } }, data,
  })));
});

calendarRoutes.delete(base + '/:reminderId', adminOnly, async (req, res) => {
  await writeAs(req.user, tx => tx.calendarReminder.delete({
    where: { id: req.params.reminderId, ...scope(req), firedAt: null, project: { deletedAt: null } },
  }));
  res.json({ ok: true });
});

export async function runCalendarReminders(now = new Date()) {
  return db.$transaction(async tx => {
    const [lock] = await tx.$queryRaw`SELECT pg_try_advisory_xact_lock(394222) AS acquired`;
    if (!lock.acquired) return;
    await tx.$queryRaw`SELECT id FROM nexora."Organization" WHERE id = 1 FOR UPDATE`;
    const reminders = await tx.calendarReminder.findMany({
      where: { firedAt: null, dueAt: { lte: now }, user: { active: true, role: 'ADMIN' }, project: { archivedAt: null, deletedAt: null } },
      orderBy: [{ dueAt: 'asc' }, { id: 'asc' }], take: 100,
    });
    if (!reminders.length) return;
    await tx.notification.createMany({ skipDuplicates: true, data: reminders.map(reminder => ({
      userId: reminder.userId, title: reminder.title, category: 'calendar',
      href: projectHref(reminder.projectId) + '&tab=calendar#reminder-' + reminder.id,
      eventKey: 'calendar:' + reminder.id,
    })) });
    await tx.calendarReminder.updateMany({ where: { id: { in: reminders.map(reminder => reminder.id) } }, data: { firedAt: now } });
  }, { timeout: 15_000 });
}
