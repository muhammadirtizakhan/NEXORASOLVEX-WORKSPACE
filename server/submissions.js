import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import multer from 'multer';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import {
  adminOnly, admins, audit, bodyText, db, HttpError, notify, person, requireValue, submissionAccess, writeAs,
} from './core.js';
import { findTask } from './projects.js';
import { consumeDraft, draftId, sendPrivateFileUrl, reserveUpload, validateDraft } from './direct-upload.js';
import { objectStorage, storeFiles, verifyFile } from './storage.js';

const feedInclude = {
  user: { select: person },
  attachments: { select: { id: true, name: true, mime: true, size: true } },
  comments: { include: { user: { select: person } }, orderBy: { createdAt: 'asc' } },
  task: { select: { id: true, title: true, project: { select: { id: true, name: true } } } },
};
const feedback = z.strictObject({ text: bodyText.refine(Boolean, 'Enter feedback or a reply.'), decision: z.enum(['APPROVED', 'REVISION']).optional() });
const safeLink = z.url({ protocol: /^https?$/ }).max(2048);
const submissionFields = z.object({ text: bodyText.default(''), links: z.string().max(16384).default(''), draftId: draftId.optional() });

export function submissionRoutes(config, serverless = false) {
  const router = Router();
  const storage = objectStorage(config).from(config.SUPABASE_BUCKET);
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { files: config.UPLOAD_MAX_FILES, fileSize: config.UPLOAD_MAX_MB * 1024 * 1024, fields: 2, fieldSize: 20_000, parts: config.UPLOAD_MAX_FILES + 3 },
    fileFilter: (_req, file, done) => config.mimeTypes.includes(file.mimetype)
      ? done(null, true)
      : done(new HttpError(415, 'This file type is not allowed.')),
  }).array('files', config.UPLOAD_MAX_FILES);

  router.get('/submissions', async (req, res) => {
    const taskId = z.string().max(128).optional().parse(req.query.taskId);
    const cursor = z.string().max(128).optional().parse(req.query.cursor);
    const status = z.enum(['PENDING', 'REVISION', 'APPROVED']).optional().parse(req.query.status);
    const where = { ...submissionAccess(req.user), ...(taskId ? { taskId } : {}), ...(status ? { status } : {}) };
    if (cursor) await db.submission.findFirstOrThrow({ where: { ...where, id: cursor }, select: { id: true } });
    const rows = await db.submission.findMany({
      where, include: feedInclude,
      orderBy: [{ createdAt: taskId ? 'asc' : 'desc' }, { id: taskId ? 'asc' : 'desc' }],
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: 31,
    });
    res.json({ rows: rows.slice(0, 30), next: rows.length > 30 ? rows[29].id : null });
  });
  router.get('/submissions/:id', async (req, res) => {
    res.json(await db.submission.findFirstOrThrow({
      where: { id: req.params.id, ...submissionAccess(req.user) }, include: feedInclude,
    }));
  });
  const rules = { maxMB: config.UPLOAD_MAX_MB, maxFiles: config.UPLOAD_MAX_FILES, types: config.mimeTypes, direct: serverless };
  router.get('/upload-rules', (_req, res) => res.json(rules));

  async function writableTask(req) {
    const task = await findTask(db, req.user, req.params.id);
    requireValue(!task.archivedAt && !task.project.archivedAt, 409, 'Archived work is read-only.');
  }
  if (serverless) router.post('/tasks/:id/submissions/upload-draft',
    rateLimit({ windowMs: 60_000, limit: 12, keyGenerator: req => req.user.id }),
    async (req, res) => {
      await writableTask(req);
      res.status(201).json(await reserveUpload(storage, req.user, 'submission:' + req.params.id, req.body, rules));
    });

  let activeUploads = 0;
  function limitConcurrentUploads(_req, res, next) {
    requireValue(activeUploads < 4, 503, 'Several file uploads are in progress. Try again in a moment.');
    activeUploads++;
    res.once('close', () => { activeUploads--; });
    next();
  }

  router.post('/tasks/:id/submissions', rateLimit({ windowMs: 60_000, limit: 12, keyGenerator: req => req.user.id }),
    async (req, _res, next) => {
      await writableTask(req);
      next();
    }, limitConcurrentUploads, (req, res, next) => {
      if (serverless) {
        requireValue(!req.is('multipart/form-data'), 415, 'Refresh the page to use secure file uploads.');
        return next();
      }
      upload(req, res, next);
    }, async (req, res) => {
      const { text, links: rawLinks, draftId: pending } = submissionFields.parse(req.body);
      const scope = 'submission:' + req.params.id;
      const filesToStore = serverless ? await validateDraft(storage, req.user, scope, pending) : req.files ?? [];
      if (!serverless) for (const file of filesToStore) await verifyFile(file);
      const links = z.array(safeLink).max(8).parse(rawLinks.split(/\r?\n/).map(line => line.trim()).filter(Boolean));
      requireValue(text || links.length || filesToStore.length, 400, 'Add a progress note, URL, or file.');
      const submissionId = randomUUID();
      const entry = await storeFiles(storage, submissionId, filesToStore, files => writeAs(req.user, async tx => {
        const task = await findTask(tx, req.user, req.params.id);
        requireValue(!task.archivedAt && !task.project.archivedAt, 409, 'Archived work is read-only.');
        if (serverless) await consumeDraft(tx, req.user, scope, pending);
        const submission = await tx.submission.create({ data: {
          id: submissionId, taskId: task.id, userId: req.user.id, text, links, attachments: { create: files },
        }, include: feedInclude });
        if (files.length) await tx.uploadBatch.delete({ where: { id: submissionId } });
        await audit(tx, req.user.id, 'Work submitted', submission.id, { taskId: task.id, title: task.title, files: files.length, links: links.length });
        await notify(tx, (await admins(tx)).filter(userId => userId !== req.user.id), 'review',
          'Work awaiting review: ' + task.title, '/submission/' + submission.id);
        return submission;
      }));
      res.status(201).json(entry);
    });

  router.post('/submissions/:id/feedback', async (req, res) => {
    const { text, decision } = feedback.parse(req.body);
    if (decision) requireValue(req.user.role === 'ADMIN', 403, 'Only an Admin can record a review decision.');
    res.status(201).json(await writeAs(req.user, async tx => {
      const submission = await tx.submission.findFirstOrThrow({
        where: { id: req.params.id, ...submissionAccess(req.user) }, include: { task: true },
      });
      const comment = await tx.comment.create({ data: { submissionId: submission.id, userId: req.user.id, text, decision } });
      if (decision) await tx.submission.update({ where: { id: submission.id }, data: { status: decision } });
      await audit(tx, req.user.id, decision === 'REVISION' ? 'Revision requested' : decision === 'APPROVED' ? 'Work approved' : 'Feedback posted',
        submission.id, { taskId: submission.taskId, title: submission.task.title });
      const recipients = req.user.role === 'ADMIN' ? [submission.userId] : await admins(tx);
      await notify(tx, recipients.filter(id => id !== req.user.id), 'review',
        (decision === 'REVISION' ? 'Revision requested: ' : decision === 'APPROVED' ? 'Work approved: ' : 'New feedback: ') + submission.task.title,
        '/submission/' + submission.id);
      return comment;
    }));
  });
  router.get('/files/:id', async (req, res) => {
    const file = await db.attachment.findFirstOrThrow({
      where: { id: req.params.id, submission: submissionAccess(req.user) },
    });
    if (serverless) return sendPrivateFileUrl(res, storage, file, true);
    // Local downloads pass through the authenticated API.
    const { data, error } = await storage.download(file.path);
    requireValue(!error && data, 502, 'This file could not be downloaded. Try again later.');
    res.attachment(file.name).type('application/octet-stream').send(Buffer.from(await data.arrayBuffer()));
  });
  router.get('/review-count', adminOnly, async (req, res) => {
    const projectId = z.string().max(128).optional().parse(req.query.projectId);
    res.json(await db.submission.count({ where: { ...submissionAccess(req.user), status: 'PENDING', task: { ...submissionAccess(req.user).task, ...(projectId ? { projectId } : {}) } } }));
  });
  return router;
}
