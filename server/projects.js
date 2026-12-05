import { Router } from 'express';
import { z } from 'zod';
import {
  db, id, title, bodyText, date, priority, taskStatus, percentage, person, directory,
  adminOnly, requireValue, writeAs, projectAccess, taskAccess, audit, notify, admins, taskHref, projectHref,
} from './core.js';

const projectFields = z.object({
  name: title, description: bodyText, status: z.enum(['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'CANCELLED']),
  priority, start_date: date, end_date: date, adminId: id.or(z.literal('')).transform(value => value || null),
}).refine(data => !data.start_date || !data.end_date || data.start_date <= data.end_date,
  { message: 'End date must be on or after the start date.', path: ['end_date'] });
const taskFields = z.object({
  title, description: bodyText, type: z.enum(['TASK', 'BUG', 'FEATURE', 'IMPROVEMENT', 'OTHER']),
  priority, status: taskStatus, due_date: date,
  assigneeId: id.or(z.literal('')).transform(value => value || null),
  milestoneId: id.or(z.literal('')).transform(value => value || null).optional(),
});
const progressFields = z.strictObject({ status: taskStatus, progress: percentage, blocker: bodyText });
const milestoneFields = z.object({ title, due_date: date.refine(Boolean, 'A deadline is required.'), completed: z.boolean() });

export async function workspace(user) {
  const admin = user.role === 'ADMIN';
  const [organization, members, projects] = await Promise.all([
    db.organization.findUniqueOrThrow({ where: { id: 1 }, select: { name: true } }),
    admin ? db.user.findMany({ select: directory, orderBy: { name: 'asc' } }) : [],
    db.project.findMany({
      where: projectAccess(user), orderBy: { updatedAt: 'desc' },
      include: {
        admin: { select: person },
        members: admin ? { include: { user: { select: directory } } } : false,
        milestones: { orderBy: { due_date: 'asc' } },
        tasks: {
          where: { ...taskAccess(user), archivedAt: null }, orderBy: { updatedAt: 'desc' },
          include: { assignee: { select: person }, milestone: true },
        },
      },
    }),
  ]);
  return {
    name: organization.name,
    members: members.map(user => ({ id: user.id, role: user.role, user })),
    projects: projects.map(project => ({
      ...project, members: project.members || [],
      tasks: project.tasks.map(task => ({ ...task, readOnly: Boolean(project.archivedAt) })),
      progress: project.tasks.length ? Math.round(project.tasks.reduce((total, task) => total + task.progress, 0) / project.tasks.length) : 0,
    })),
  };
}

async function validateAdmin(tx, adminId) {
  if (!adminId) return;
  requireValue(await tx.user.findFirst({ where: { id: adminId, role: 'ADMIN', active: true } }), 400, 'Select an active Admin.');
}

export const projectRoutes = Router();
projectRoutes.post('/projects', adminOnly, async (req, res) => {
  const data = projectFields.parse(req.body);
  const memberIds = z.array(id).max(250).parse(req.body.memberIds ?? []);
  const project = await writeAs(req.user, async tx => {
    await validateAdmin(tx, data.adminId);
    const uniqueIds = [...new Set(memberIds)];
    requireValue(await tx.user.count({ where: { id: { in: uniqueIds }, active: true } }) === uniqueIds.length,
      400, 'All project members must have active accounts.');
    const created = await tx.project.create({
      data: { ...data, members: { create: uniqueIds.map(userId => ({ userId })) } },
    });
    await audit(tx, req.user.id, 'Project created', created.id, { name: data.name, memberIds: uniqueIds, adminId: data.adminId });
    await notify(tx, [...uniqueIds, data.adminId].filter(Boolean), 'assignment', 'Project assignment: ' + data.name, projectHref(created.id));
    return created;
  });
  res.status(201).json(project);
});

projectRoutes.patch('/projects/:id', adminOnly, async (req, res) => {
  const data = projectFields.parse(req.body);
  res.json(await writeAs(req.user, async tx => {
    await validateAdmin(tx, data.adminId);
    const old = await tx.project.findUniqueOrThrow({ where: { id: req.params.id, deletedAt: null } });
    const project = await tx.project.update({ where: { id: old.id }, data });
    await audit(tx, req.user.id, 'Project updated', project.id, { name: project.name, status: project.status });
    if (data.adminId && data.adminId !== old.adminId) {
      await notify(tx, [data.adminId], 'assignment', 'Project administration assigned: ' + project.name, projectHref(project.id));
    }
    if (+old.end_date !== +project.end_date) {
      const members = await tx.projectMember.findMany({ where: { projectId: project.id } });
      await notify(tx, members.map(member => member.userId), 'deadline', 'Project deadline changed: ' + project.name, projectHref(project.id));
    }
    return project;
  }));
});

projectRoutes.patch('/projects/:id/archive', adminOnly, async (req, res) => {
  const archived = z.boolean().parse(req.body.archived);
  await writeAs(req.user, async tx => {
    const project = await tx.project.update({ where: { id: req.params.id, deletedAt: null }, data: { archivedAt: archived ? new Date() : null } });
    await audit(tx, req.user.id, archived ? 'Project archived' : 'Project restored', project.id, { name: project.name });
  });
  res.json({ ok: true });
});

projectRoutes.put('/projects/:id/members/:userId', adminOnly, async (req, res) => {
  const add = z.boolean().parse(req.body.add);
  await writeAs(req.user, async tx => {
    const project = await tx.project.findUniqueOrThrow({ where: { id: req.params.id, deletedAt: null } });
    const user = await tx.user.findUniqueOrThrow({ where: { id: req.params.userId } });
    const key = { projectId: project.id, userId: user.id };
    if (add) {
      requireValue(user.active && !project.archivedAt, 409, 'The project and account must be active.');
      const result = await tx.projectMember.createMany({ data: [key], skipDuplicates: true });
      if (!result.count) return;
      await notify(tx, [user.id], 'assignment', 'Project assignment: ' + project.name, projectHref(project.id));
    } else {
      const result = await tx.projectMember.deleteMany({ where: key });
      if (!result.count) return;
      await tx.task.updateMany({ where: { projectId: project.id, assigneeId: user.id }, data: { assigneeId: null } });
    }
    await audit(tx, req.user.id, add ? 'Project member added' : 'Project member removed', project.id, { user: user.name, project: project.name });
  });
  res.json({ ok: true });
});

projectRoutes.post('/projects/:id/milestones', adminOnly, async (req, res) => {
  const data = milestoneFields.parse(req.body);
  res.status(201).json(await writeAs(req.user, async tx => {
    const project = await tx.project.findUniqueOrThrow({ where: { id: req.params.id, deletedAt: null } });
    requireValue(!project.archivedAt, 409, 'Restore this project before planning milestones.');
    const milestone = await tx.milestone.create({ data: { ...data, projectId: project.id } });
    await audit(tx, req.user.id, 'Milestone created', milestone.id, { projectId: project.id, title: milestone.title });
    return milestone;
  }));
});

projectRoutes.patch('/milestones/:id', adminOnly, async (req, res) => {
  const data = milestoneFields.partial().refine(fields => Object.keys(fields).length > 0, 'Enter a milestone change.').parse(req.body);
  res.json(await writeAs(req.user, async tx => {
    const old = await tx.milestone.findUniqueOrThrow({ where: { id: req.params.id, project: { deletedAt: null } }, include: { project: { include: { members: true } } } });
    requireValue(!old.project.archivedAt, 409, 'Archived projects are read-only.');
    const milestone = await tx.milestone.update({ where: { id: old.id }, data });
    await audit(tx, req.user.id, 'Milestone updated', milestone.id, { title: milestone.title, completed: milestone.completed });
    if (+old.due_date !== +milestone.due_date) {
      await notify(tx, old.project.members.map(member => member.userId), 'deadline', 'Milestone deadline changed: ' + milestone.title, projectHref(old.projectId) + '&tab=milestones');
    }
    return milestone;
  }));
});

export const taskRoutes = Router();
export async function findTask(tx, user, id) {
  return tx.task.findFirstOrThrow({ where: { id, ...taskAccess(user) }, include: { project: true } });
}

async function validateAssignment(tx, projectId, data) {
  if (data.assigneeId) {
    requireValue(await tx.projectMember.findFirst({
      where: { projectId, userId: data.assigneeId, user: { active: true } },
    }), 400, 'The assignee must be an active project member.');
  }
  if (data.milestoneId) {
    requireValue(await tx.milestone.findFirst({ where: { id: data.milestoneId, projectId } }), 400, 'Select a milestone in this project.');
  }
}

export function normalizeProgress(status, progress) {
  if (status === 'DONE' || (status === 'IN_PROGRESS' && progress === 100)) return { status: 'DONE', progress: 100 };
  if (status === 'TODO') return { status, progress: 0 };
  return { status, progress };
}

taskRoutes.post('/projects/:id/tasks', adminOnly, async (req, res) => {
  const data = taskFields.parse(req.body);
  res.status(201).json(await writeAs(req.user, async tx => {
    const project = await tx.project.findUniqueOrThrow({ where: { id: req.params.id, deletedAt: null } });
    requireValue(!project.archivedAt, 409, 'Restore this project before adding tasks.');
    await validateAssignment(tx, project.id, data);
    const task = await tx.task.create({ data: { ...data, ...normalizeProgress(data.status, 0), projectId: project.id } });
    await audit(tx, req.user.id, 'Task created', task.id, { title: task.title, assigneeId: task.assigneeId });
    if (task.assigneeId) await notify(tx, [task.assigneeId], 'assignment', 'Task assignment: ' + task.title, taskHref(task.id));
    return task;
  }));
});

taskRoutes.patch('/tasks/:id', adminOnly, async (req, res) => {
  const data = taskFields.parse(req.body);
  res.json(await writeAs(req.user, async tx => {
    const old = await findTask(tx, req.user, req.params.id);
    requireValue(!old.archivedAt && !old.project.archivedAt, 409, 'Restore archived work before editing.');
    await validateAssignment(tx, old.projectId, data);
    const task = await tx.task.update({ where: { id: old.id }, data: {
      ...data, ...normalizeProgress(data.status, old.progress === 100 ? 0 : old.progress),
    } });
    await audit(tx, req.user.id, 'Task updated', task.id, { title: task.title, assigneeId: task.assigneeId, status: task.status, progress: task.progress });
    if (task.assigneeId && task.assigneeId !== old.assigneeId) {
      await notify(tx, [task.assigneeId], 'assignment', 'Task assignment: ' + task.title, taskHref(task.id));
    } else if (task.assigneeId && +task.due_date !== +old.due_date) {
      await notify(tx, [task.assigneeId], 'deadline', 'Task deadline changed: ' + task.title, taskHref(task.id));
    }
    return task;
  }));
});

taskRoutes.patch('/tasks/:id/progress', async (req, res) => {
  const data = progressFields.parse(req.body);
  res.json(await writeAs(req.user, async tx => {
    const old = await findTask(tx, req.user, req.params.id);
    requireValue(!old.archivedAt && !old.project.archivedAt, 409, 'Archived work is read-only.');
    const next = { ...normalizeProgress(data.status, data.progress), blocker: data.blocker };
    if (old.status === next.status && old.progress === next.progress && old.blocker === next.blocker) return old;
    const task = await tx.task.update({ where: { id: old.id }, data: next });
    await audit(tx, req.user.id, 'Task progress updated', task.id, { title: task.title, ...next });
    if (req.user.role === 'EMPLOYEE') {
      await notify(tx, await admins(tx), 'progress', 'Progress updated: ' + task.title, taskHref(task.id));
    }
    return task;
  }));
});

taskRoutes.patch('/tasks/archive', adminOnly, async (req, res) => {
  const ids = [...new Set(z.array(id).min(1).max(500).parse(req.body.ids))];
  await writeAs(req.user, async tx => {
    const tasks = await tx.task.findMany({ where: { id: { in: ids }, archivedAt: null, deletedAt: null, project: { deletedAt: null } }, select: { id: true, title: true } });
    await tx.task.updateMany({ where: { id: { in: tasks.map(task => task.id) } }, data: { archivedAt: new Date() } });
    if (tasks.length) await tx.activity.createMany({ data: tasks.map(task => ({
      actorId: req.user.id, action: 'Task archived', entityId: task.id, details: { title: task.title },
    })) });
  });
  res.json({ ok: true });
});

taskRoutes.get('/tasks/:id', async (req, res) => {
  const task = await db.task.findFirstOrThrow({
    where: { id: req.params.id, ...taskAccess(req.user) },
    include: {
      project: { select: { id: true, name: true, archivedAt: true, status: true, start_date: true } },
      assignee: { select: person }, milestone: true,
    },
  });
  res.json(task);
});

taskRoutes.patch('/tasks/:id/archive', adminOnly, async (req, res) => {
  const archived = z.boolean().parse(req.body.archived);
  await writeAs(req.user, async tx => {
    const task = await tx.task.update({ where: { id: req.params.id, deletedAt: null, project: { deletedAt: null } }, data: { archivedAt: archived ? new Date() : null } });
    await audit(tx, req.user.id, archived ? 'Task archived' : 'Task restored', task.id, { title: task.title });
  });
  res.json({ ok: true });
});

taskRoutes.get('/archived-tasks', adminOnly, async (_req, res) => {
  res.json(await db.task.findMany({ where: { archivedAt: { not: null }, deletedAt: null, project: { deletedAt: null } }, orderBy: { archivedAt: 'desc' }, include: { project: { select: { id: true, name: true } } } }));
});
