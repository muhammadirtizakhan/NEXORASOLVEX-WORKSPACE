import { Router } from 'express';
import { z } from 'zod';
import { adminOnly, audit, db, projectHref, requireValue, submissionAccess, taskHref, writeAs } from './core.js';
import { queueStorageRemoval } from './storage.js';

export const trashRoutes = Router();
const projectCounts = { tasks: true, milestones: true, announcements: true };
const taskCounts = { submissions: true };

trashRoutes.get('/trash', adminOnly, async (_req, res) => {
  const [projects, tasks] = await Promise.all([
    db.project.findMany({ where: { deletedAt: { not: null } }, orderBy: { deletedAt: 'desc' },
      select: { id: true, name: true, deletedAt: true, _count: { select: projectCounts } } }),
    db.task.findMany({ where: { deletedAt: { not: null }, project: { deletedAt: null } }, orderBy: { deletedAt: 'desc' },
      select: { id: true, title: true, deletedAt: true, project: { select: { name: true } }, _count: { select: taskCounts } } }),
  ]);
  res.json({ projects, tasks });
});

trashRoutes.get('/projects/:id/delete-impact', adminOnly, async (req, res) => {
  const project = await db.project.findUniqueOrThrow({ where: { id: req.params.id, deletedAt: null }, select: { _count: { select: projectCounts } } });
  const submissions = await db.submission.count({ where: { task: { projectId: req.params.id } } });
  res.json({ ...project._count, submissions });
});

trashRoutes.get('/tasks/:id/delete-impact', adminOnly, async (req, res) => {
  const task = await db.task.findUniqueOrThrow({ where: { id: req.params.id, deletedAt: null, project: { deletedAt: null } },
    select: { _count: { select: taskCounts } } });
  res.json(task._count);
});

async function removeSubmissions(tx, task) {
  const submission = { task };
  const rows = await tx.submission.findMany({ where: submission, select: { id: true, attachments: { select: { path: true } } } });
  await queueStorageRemoval(tx, rows.flatMap(row => row.attachments));
  await tx.attachment.deleteMany({ where: { submission } });
  await tx.comment.deleteMany({ where: { submission } });
  if (rows.length) await tx.notification.deleteMany({ where: { href: { in: rows.map(row => '/submission/' + row.id) } } });
  await tx.submission.deleteMany({ where: submission });
}

async function removeAnnouncements(tx, where) {
  const images = await tx.announcementImage.findMany({ where: { announcement: where }, select: { path: true } });
  await queueStorageRemoval(tx, images);
  await tx.announcementImage.deleteMany({ where: { announcement: where } });
  await tx.announcement.deleteMany({ where });
}

for (const kind of ['project', 'task']) {
  const plural = kind + 's';
  const nameField = kind === 'project' ? 'name' : 'title';
  const scope = kind === 'task' ? { project: { deletedAt: null } } : {};
  for (const restoring of [false, true]) {
    trashRoutes[restoring ? 'patch' : 'delete']('/' + plural + '/:id' + (restoring ? '/restore' : ''), adminOnly, async (req, res) => {
      await writeAs(req.user, async tx => {
        const record = await tx[kind].update({
          where: { id: req.params.id, ...scope, deletedAt: restoring ? { not: null } : null },
          data: { deletedAt: restoring ? null : new Date() },
        });
        await audit(tx, req.user.id, (restoring ? 'Restored from Trash: ' : 'Moved to Trash: ') + kind, record.id, { name: record[nameField] });
      });
      res.json({ ok: true });
    });
  }
  trashRoutes.delete('/trash/' + plural + '/:id', adminOnly, async (req, res) => {
    const { confirmation } = z.strictObject({ confirmation: z.string().min(1).max(160) }).parse(req.body);
    await writeAs(req.user, async tx => {
      const record = await tx[kind].findUniqueOrThrow({ where: { id: req.params.id, ...scope, deletedAt: { not: null } } });
      requireValue(confirmation === record[nameField], 400, 'Type the exact name to confirm permanent deletion.');
      const task = kind === 'task' ? { id: record.id } : { projectId: record.id };
      await removeSubmissions(tx, task);
      if (kind === 'project') {
        const tasks = await tx.task.findMany({ where: task, select: { id: true } });
        if (tasks.length) await tx.notification.deleteMany({ where: { href: { in: tasks.map(item => taskHref(item.id)) } } });
        await removeAnnouncements(tx, { projectId: record.id });
        await tx.calendarReminder.deleteMany({ where: { projectId: record.id } });
        await tx.projectMember.deleteMany({ where: { projectId: record.id } });
        await tx.task.deleteMany({ where: task });
        await tx.milestone.deleteMany({ where: { projectId: record.id } });
        const href = projectHref(record.id);
        await tx.notification.deleteMany({ where: { OR: [{ href }, { href: { startsWith: href + '&' } }] } });
      } else {
        await tx.notification.deleteMany({ where: { href: taskHref(record.id) } });
      }
      await tx[kind].delete({ where: { id: record.id } });
      await audit(tx, req.user.id, 'Permanently deleted ' + kind, record.id, { name: record[nameField] });
    });
    res.json({ ok: true });
  });
}

trashRoutes.delete('/milestones/:id', adminOnly, async (req, res) => {
  await writeAs(req.user, async tx => {
    const milestone = await tx.milestone.findUniqueOrThrow({ where: { id: req.params.id, project: { deletedAt: null, archivedAt: null } } });
    await tx.task.updateMany({ where: { milestoneId: milestone.id }, data: { milestoneId: null } });
    await tx.milestone.delete({ where: { id: milestone.id } });
    await audit(tx, req.user.id, 'Milestone deleted', milestone.projectId, { title: milestone.title });
  });
  res.json({ ok: true });
});

trashRoutes.delete('/announcements/:id', adminOnly, async (req, res) => {
  await writeAs(req.user, async tx => {
    const item = await tx.announcement.findFirstOrThrow({ where: { id: req.params.id,
      OR: [{ projectId: null }, { project: { deletedAt: null } }] } });
    await removeAnnouncements(tx, { id: item.id });
    const href = item.projectId ? projectHref(item.projectId) + '&tab=updates#' : '/announcements#';
    await tx.notification.deleteMany({ where: { href: href + item.id } });
    await audit(tx, req.user.id, 'Announcement deleted', item.projectId ?? item.id, { title: item.title });
  });
  res.json({ ok: true });
});

trashRoutes.patch('/submissions/:id/withdraw', async (req, res) => {
  requireValue(req.user.role === 'EMPLOYEE', 403, 'Only the submitting employee can withdraw work.');
  await writeAs(req.user, async tx => {
    const item = await tx.submission.findFirstOrThrow({ where: { id: req.params.id, ...submissionAccess(req.user) }, select: { id: true, status: true, task: { select: { title: true } } } });
    requireValue(item.status === 'PENDING', 409, 'Only submissions awaiting review can be withdrawn.');
    await tx.submission.update({ where: { id: item.id }, data: { withdrawnAt: new Date() } });
    await tx.notification.deleteMany({ where: { href: '/submission/' + item.id } });
    await audit(tx, req.user.id, 'Submission withdrawn', item.id, { title: item.task.title });
  });
  res.json({ ok: true });
});
