import { createClerkClient } from '@clerk/express';
import { db, audit, HttpError, requireValue } from './core.js';
import { verifiedIdentity } from './people.js';

try {
  const clerkId = process.env.BOOTSTRAP_ADMIN_CLERK_ID;
  requireValue(clerkId && process.env.CLERK_SECRET_KEY, 400, 'Set BOOTSTRAP_ADMIN_CLERK_ID and CLERK_SECRET_KEY first.');
  const clerk = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
  const identity = verifiedIdentity(await clerk.users.getUser(clerkId));
  const message = await db.$transaction(async tx => {
    const rows = await tx.$queryRaw`SELECT id FROM nexora."Organization" WHERE id = 1 FOR UPDATE`;
    requireValue(rows.length, 409, 'Apply the database migrations first.');
    const existing = await tx.user.findUnique({ where: { clerkId } });
    if (existing?.role === 'ADMIN' && existing.active) return 'The first Admin is already active.';
    requireValue(!await tx.user.count(), 409, 'Bootstrap requires an empty workspace directory. Manage access inside the app.');
    await clerk.users.updateUser(clerkId, { deleteSelfEnabled: false });
    const user = await tx.user.create({ data: { ...identity, role: 'ADMIN' } });
    await audit(tx, user.id, 'First Admin provisioned', user.id, { role: user.role });
    return 'First Admin provisioned.';
  }, { timeout: 20_000 });
  console.log(message);
} catch (error) {
  console.error(error instanceof HttpError ? error.message : 'Bootstrap failed. Check the database, Clerk keys, and verified user ID.');
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
