import { randomUUID } from 'node:crypto';
import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import multer from 'multer';
import { z } from 'zod';
import { adminOnly, admins, audit, bodyText, db, HttpError, id, notify, person, projectAccess, projectHref, requireValue, title, writeAs } from './core.js';
import { consumeDraft, draftId, sendPrivateFileUrl, reserveUpload, validateDraft } from './direct-upload.js';
import { objectStorage, storeFiles, verifyFile } from './storage.js';

const include = {
  project: { select: { id: true, name: true } },
  author: { select: person },
  images: { orderBy: { position: 'asc' }, select: { id: true, name: true, size: true } },
};
const fields = z.strictObject({
  title, text: bodyText.refine(Boolean, 'Enter an announcement message.'),
  projectId: id.nullable().or(z.literal('').transform(() => null)), draftId: draftId.optional(),
});
const visible = user => ({ OR: [{ projectId: null }, { project: { is: projectAccess(user) } }] });

export function announcementRoutes(config, serverless = false) {
  const router = Router();
  const storage = objectStorage(config).from(config.SUPABASE_BUCKET);
  const types = ['image/jpeg', 'image/png', 'image/webp'].filter(type => config.mimeTypes.includes(type));
  const maxFiles = Math.min(4, config.UPLOAD_MAX_FILES);
  const maxMB = Math.min(5, config.UPLOAD_MAX_MB);
  const upload = multer({
    storage: multer.memoryStorage(),
    limits: { files: maxFiles, fileSize: maxMB * 1024 * 1024, fields: 3, fieldSize: 40_000, parts: maxFiles + 4 },
    fileFilter: (_req, file, done) => types.includes(file.mimetype)
      ? done(null, true)
      : done(new HttpError(415, 'Choose a supported JPEG, PNG, or WebP image.')),
  }).array('images', maxFiles);

  const rules = { maxFiles, maxMB, types, direct: serverless };
  router.get('/announcement-image-rules', adminOnly, (_req, res) => res.json(rules));
  if (serverless) router.post('/announcements/upload-draft', adminOnly,
    rateLimit({ windowMs: 60_000, limit: 12, keyGenerator: req => req.user.id }),
    async (req, res) => res.status(201).json(await reserveUpload(storage, req.user, 'announcement', req.body, rules)));
  router.get('/announcements', async (req, res) => {
    const projectId = id.optional().parse(req.query.projectId);
    const cursor = id.optional().parse(req.query.cursor);
    const limit = z.coerce.number().int().min(1).max(100).default(100).parse(req.query.limit);
    const where = { ...visible(req.user), ...(projectId ? { projectId } : {}) };
    if (cursor) await db.announcement.findFirstOrThrow({ where: { ...where, id: cursor }, select: { id: true } });
    res.json(await db.announcement.findMany({
      where, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: limit, include,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    }));
  });
  router.get('/announcements/:id', async (req, res) => {
    const projectId = id.optional().parse(req.query.projectId);
    res.json(await db.announcement.findFirstOrThrow({
      where: { ...visible(req.user), id: req.params.id, ...(projectId ? { projectId } : {}) }, include,
    }));
  });
  let activePublishes = 0;
  router.post('/announcements', adminOnly,
    rateLimit({ windowMs: 60_000, limit: 12, keyGenerator: req => req.user.id }),
    (req, res, next) => {
      if (!req.is('multipart/form-data')) return next();
      requireValue(!serverless, 415, 'Refresh the page to use secure image uploads.');
      requireValue(activePublishes < 4, 503, 'Several image uploads are in progress. Try again shortly.');
      activePublishes += 1;
      res.once('close', () => { activePublishes -= 1; });
      upload(req, res, next);
    },
    async (req, res) => {
      const { draftId: pending, ...data } = fields.parse(req.body);
      const files = serverless ? await validateDraft(storage, req.user, 'announcement', pending) : req.files ?? [];
      if (!serverless) for (const file of files) await verifyFile(file);
      const announcementId = randomUUID();
      const entry = await storeFiles(storage, announcementId, files, images => writeAs(req.user, async tx => {
        let recipients;
        if (data.projectId) {
          const project = await tx.project.findUniqueOrThrow({
            where: { id: data.projectId, deletedAt: null }, include: { members: { where: { user: { active: true } }, select: { userId: true } } },
          });
          requireValue(!project.archivedAt, 409, 'Restore this project before posting updates.');
          recipients = [...project.members.map(member => member.userId), ...await admins(tx)];
        } else {
          recipients = (await tx.user.findMany({ where: { active: true }, select: { id: true } })).map(user => user.id);
        }
        if (serverless) await consumeDraft(tx, req.user, 'announcement', pending);
        const item = await tx.announcement.create({ data: {
          ...data, id: announcementId, authorId: req.user.id,
          images: { create: images.map((image, position) => ({ ...image, position })) },
        }, include });
        if (images.length) await tx.uploadBatch.delete({ where: { id: announcementId } });
        const target = data.projectId ? projectHref(data.projectId) + '&tab=updates#' + item.id : '/announcements#' + item.id;
        await notify(tx, recipients.filter(userId => userId !== req.user.id), 'announcement', item.title, target);
        await audit(tx, req.user.id, 'Announcement published', data.projectId ?? item.id, { title: item.title, announcementId: item.id });
        return item;
      }));
      res.status(201).json(entry);
    });
  router.get('/announcements/:id/images/:imageId', async (req, res) => {
    const image = await db.announcementImage.findFirstOrThrow({ where: {
      id: req.params.imageId, announcementId: req.params.id, announcement: visible(req.user),
    } });
    if (serverless) return sendPrivateFileUrl(res, storage, image);
    const { data, error } = await storage.download(image.path);
    requireValue(!error && data, 502, 'This image could not be loaded. Try again later.');
    res.type(image.mime).send(Buffer.from(await data.arrayBuffer()));
  });
  return router;
}
