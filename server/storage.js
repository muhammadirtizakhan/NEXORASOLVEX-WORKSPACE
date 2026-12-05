import { createClient } from '@supabase/supabase-js';
import { randomUUID } from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import { db, HttpError, requireValue } from './core.js';

export function objectStorage(config) {
  return createClient(config.SUPABASE_URL, config.SUPABASE_SECRET_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(20_000) }) },
  }).storage;
}

export async function verifyStorage(config) {
  const { data, error } = await objectStorage(config).getBucket(config.SUPABASE_BUCKET);
  if (error || !data || data.public) {
    throw new Error('The configured Supabase bucket must exist, be private, and be accessible to the server key.');
  }
}

export async function removeAbandonedUploads(config) {
  const storage = objectStorage(config).from(config.SUPABASE_BUCKET);
  const batches = await db.uploadBatch.findMany({
    where: { OR: [
      { ownerId: null, createdAt: { lt: new Date(Date.now() - 3_600_000) } },
      { ownerId: { not: null }, createdAt: { lt: new Date(Date.now() - 3 * 3_600_000) } },
    ] },
    select: { id: true, paths: true }, orderBy: { createdAt: 'asc' }, take: 25,
  });
  for (let offset = 0; offset < batches.length; offset += 5) {
    await Promise.all(batches.slice(offset, offset + 5).map(async batch => {
      try {
        const { error } = await storage.remove(batch.paths);
        if (error) throw error;
        await db.uploadBatch.deleteMany({ where: { id: batch.id } });
      } catch {
        console.error('Upload cleanup will retry:', batch.id);
      }
    }));
  }
}

// Persist cleanup with the transaction, so a crash cannot orphan a deleted record's files.
export async function queueStorageRemoval(tx, files) {
  for (let offset = 0; offset < files.length; offset += 100) {
    await tx.uploadBatch.create({ data: {
      id: randomUUID(), paths: files.slice(offset, offset + 100).map(file => file.path),
      createdAt: new Date(Date.now() - 3_600_001),
    } });
  }
}

export async function verifyFile(file) {
  const detected = await fileTypeFromBuffer(file.buffer).catch(() => undefined);
  if (detected?.mime === file.mimetype) return;
  if (!detected && file.mimetype === 'text/plain' && file.size > 0) {
    try {
      const content = new TextDecoder('utf-8', { fatal: true }).decode(file.buffer);
      if (!content.includes(String.fromCharCode(0))) return;
    } catch {
      throw new HttpError(415, 'Text attachments must contain valid UTF-8 text.');
    }
  }
  throw new HttpError(415, 'An attachment does not match its declared file type.');
}

export async function storeFiles(storage, batchId, files, persist) {
  const metadata = files.map(file => ({
    path: batchId + '/' + randomUUID(),
    name: [...file.originalname].filter(character => character >= ' ' && character.charCodeAt(0) !== 127).join('').slice(0, 250) || 'attachment',
    mime: file.mimetype,
    size: file.size,
  }));
  if (!metadata.length) return persist(metadata);
  await db.uploadBatch.create({ data: { id: batchId, paths: metadata.map(file => file.path) } });
  try {
    for (const [index, file] of files.entries()) {
      const { error } = await storage.upload(metadata[index].path, file.buffer, { contentType: file.mimetype, upsert: false });
      requireValue(!error, 502, 'A file could not be uploaded. Check the file limits and try again.');
    }
    return await persist(metadata);
  } catch (error) {
    try {
      // The staging row is removed atomically with the successful publish.
      const batch = await db.uploadBatch.findUnique({ where: { id: batchId } });
      if (batch) {
        const cleanup = await storage.remove(batch.paths);
        if (cleanup.error) throw cleanup.error;
        await db.uploadBatch.deleteMany({ where: { id: batchId } });
      }
    } catch {
      console.error('Upload cleanup will retry:', batchId);
    }
    throw error;
  }
}
