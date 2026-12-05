import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { db, requireValue, writeAs } from './core.js';
import { verifyFile } from './storage.js';

const lifetime = 30 * 60_000;
const draftAge = () => new Date(Date.now() - lifetime);
export const draftId = z.uuid();

export async function reserveUpload(storage, user, scope, input, rules) {
  const fields = z.strictObject({
    files: z.array(z.strictObject({
      name: z.string().min(1).max(250),
      mime: z.enum(rules.types),
      size: z.number().int().min(1).max(rules.maxMB * 1024 * 1024),
    })).min(1).max(rules.maxFiles),
  }).parse(input);
  const id = randomUUID();
  const manifest = fields.files.map(file => ({ ...file, path: 'staged/' + id + '/' + randomUUID() }));
  await writeAs(user, async tx => {
    const pending = await tx.uploadBatch.count({
      where: { ownerId: user.id, scope: { not: null }, createdAt: { gte: new Date(Date.now() - 3 * 3_600_000) } },
    });
    requireValue(pending < 20, 429, 'Too many unfinished uploads. Finish an existing upload or try again later.');
    await tx.uploadBatch.create({ data: { id, ownerId: user.id, scope, manifest, paths: manifest.map(file => file.path) } });
  });
  const urls = await Promise.all(manifest.map(async file => {
    const { data, error } = await storage.createSignedUploadUrl(file.path, { upsert: false });
    requireValue(!error && data?.signedUrl, 502, 'Could not open a secure upload. Try again.');
    return data.signedUrl;
  }));
  return { draftId: id, urls };
}

const draftWhere = (user, scope, id) => ({ id, ownerId: user.id, scope, createdAt: { gte: draftAge() } });

export async function validateDraft(storage, user, scope, id) {
  if (!id) return [];
  const draft = await db.uploadBatch.findFirst({ where: draftWhere(user, scope, id), select: { manifest: true } });
  requireValue(draft, 409, 'This upload is expired, already sent, or unavailable. Select the files again.');
  const files = [];
  for (const entry of draft.manifest) {
    const { data, error } = await storage.download(entry.path).asStream();
    requireValue(!error && data, 400, 'Upload all the selected files first.');
    const chunks = [];
    const reader = data.getReader();
    let size = 0;
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        size += value.byteLength;
        requireValue(size <= entry.size, 400, 'An uploaded file does not match its reserved size.');
        chunks.push(value);
      }
    } finally {
      await reader.cancel().catch(() => {});
      reader.releaseLock();
    }
    requireValue(size === entry.size, 400, 'An uploaded file does not match its reserved size.');
    const file = { originalname: entry.name, mimetype: entry.mime, size, buffer: Buffer.concat(chunks, size) };
    await verifyFile(file);
    files.push(file);
  }
  return files;
}

export async function consumeDraft(tx, user, scope, id) {
  if (!id) return;
  const result = await tx.uploadBatch.updateMany({
    where: draftWhere(user, scope, id),
    // Keep the staged paths until every signed PUT has expired.
    data: { scope: null },
  });
  requireValue(result.count === 1, 409, 'This upload was already sent or has expired.');
}

export async function sendPrivateFileUrl(res, storage, file, download = false) {
  const { data, error } = await storage.createSignedUrl(file.path, 60, download ? { download: file.name } : {});
  requireValue(!error && data?.signedUrl, 502, 'This file could not be loaded. Try again later.');
  res.json({ downloadUrl: data.signedUrl });
}
