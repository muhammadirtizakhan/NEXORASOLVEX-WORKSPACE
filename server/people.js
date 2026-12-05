import { Router } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { invitationMessage, sendInvitationEmail } from './email.js';
import { adminOnly, admins, audit, db, directory, privateProfile, notify, requireValue, role, title, writeAs } from './core.js';

const hash = token => createHash('sha256').update(token).digest('hex');
const invitationInput = z.object({
  email: z.email().transform(email => email.toLowerCase()), role, confirmed: z.boolean().optional(),
});
const inviteSelect = {
  id: true, email: true, role: true, createdAt: true, expiresAt: true, revokedAt: true, acceptedAt: true,
  sentAt: true, error: true,
};

export function verifiedIdentity(identity) {
  const primary = identity.emailAddresses.find(address =>
    address.id === identity.primaryEmailAddressId && address.verification?.status === 'verified');
  requireValue(primary, 403, 'Verify the invited email as your primary Clerk email.');
  return {
    clerkId: identity.id,
    email: primary.emailAddress.toLowerCase(),
    name: [identity.firstName, identity.lastName].filter(Boolean).join(' ') || primary.emailAddress.split('@')[0],
  };
}

export async function acceptInvitation(identity, token) {
  return db.$transaction(async tx => {
    await tx.$queryRaw`SELECT id FROM nexora."Organization" WHERE id = 1 FOR UPDATE`;
    const invite = await tx.invitation.findUnique({ where: { tokenHash: hash(token) } });
    requireValue(invite && !invite.revokedAt && !invite.acceptedAt && invite.expiresAt > new Date(),
      409, 'This invitation is invalid, expired, revoked, or already used.');
    requireValue(invite.email === identity.email, 403, 'Sign in with the verified email address that received this invitation.');
    requireValue(!await tx.user.findFirst({ where: { OR: [{ email: identity.email }, { clerkId: identity.clerkId }] } }),
      409, 'This identity already has a workspace account. Contact an Admin for account changes.');
    const user = await tx.user.create({ data: { ...identity, role: invite.role } });
    await tx.invitation.update({ where: { id: invite.id }, data: { acceptedAt: new Date() } });
    await audit(tx, user.id, 'Invitation accepted', user.id, { role: user.role, invitedBy: invite.createdBy });
    await notify(tx, await admins(tx), 'onboarding', 'Account activated: ' + user.name, user.role === 'ADMIN' ? '/admins' : '/team');
    return user;
  });
}

export function onboardingRoutes(getIdentity, protectIdentity) {
  const router = Router();
  router.post('/accept-invitation', rateLimit({ windowMs: 15 * 60_000, limit: 25, keyGenerator: req => req.clerkId }), async (req, res) => {
    const token = z.string().regex(/^[a-f0-9]{64}$/).parse(req.body.token);
    const identity = verifiedIdentity(await getIdentity(req.clerkId));
    if (protectIdentity) {
      const pending = await db.invitation.findFirst({
        where: { tokenHash: hash(token), email: identity.email, acceptedAt: null, revokedAt: null, expiresAt: { gt: new Date() } },
        select: { id: true },
      });
      if (pending) await protectIdentity(req.clerkId);
    }
    const user = await acceptInvitation(identity, token);
    res.json({ id: user.id, role: user.role });
  });
  return router;
}

export function peopleRoutes(config) {
  const router = Router();
  router.use(['/people', '/invitations'], adminOnly);
  router.get('/invitations', async (_req, res) => {
    res.json(await db.invitation.findMany({ select: inviteSelect, orderBy: { createdAt: 'desc' }, take: 300 }));
  });

  router.post('/invitations', rateLimit({ windowMs: 600_000, limit: 25, keyGenerator: req => req.user.id }), async (req, res) => {
    const { email, role: assignedRole, confirmed } = invitationInput.parse(req.body);
    requireValue(assignedRole !== 'ADMIN' || confirmed, 400, 'Confirm the Admin invitation.');
    const token = randomBytes(32).toString('hex');
    const { invite, workspace } = await writeAs(req.user, async tx => {
      requireValue(!await tx.user.findUnique({ where: { email } }), 409, 'This email already has a workspace account.');
      const recent = await tx.invitation.findFirst({ where: { email, createdAt: { gt: new Date(Date.now() - 15_000) }, revokedAt: null } });
      requireValue(!recent, 409, 'Wait 15 seconds before reissuing this invitation.');
      await tx.invitation.updateMany({ where: { email, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
      const created = await tx.invitation.create({ data: {
        email, role: assignedRole, tokenHash: hash(token), createdBy: req.user.id,
        expiresAt: new Date(Date.now() + config.INVITE_HOURS * 3_600_000),
      } });
      await audit(tx, req.user.id, 'Invitation issued', created.id, { email, role: assignedRole });
      const organization = await tx.organization.findUniqueOrThrow({ where: { id: 1 }, select: { name: true } });
      return { invite: created, workspace: organization.name };
    });
    const link = config.APP_URL + '/accept-invitation#' + token;
    const failure = await sendInvitationEmail(config, {
      email,
      id: invite.id,
      ...invitationMessage({ workspace, role: assignedRole, email, link, hours: config.INVITE_HOURS }),
    });
    const updated = await db.invitation.update({
      where: { id: invite.id }, data: failure ? { error: failure } : { sentAt: new Date() }, select: inviteSelect,
    });
    res.status(201).json(updated);
  });

  router.patch('/invitations/:id/revoke', async (req, res) => {
    await writeAs(req.user, async tx => {
      const result = await tx.invitation.updateMany({ where: { id: req.params.id, acceptedAt: null, revokedAt: null }, data: { revokedAt: new Date() } });
      requireValue(result.count, 409, 'Only unused, unrevoked invitations can be revoked.');
      await audit(tx, req.user.id, 'Invitation revoked', req.params.id);
    });
    res.json({ ok: true });
  });

  router.patch('/people/:id', async (req, res) => {
    const data = z.strictObject({
      name: title.optional(), jobTitle: z.string().trim().max(120).optional(), team: z.string().trim().max(120).optional(),
      active: z.boolean().optional(), role: role.optional(), confirmed: z.boolean().optional(),
    }).parse(req.body);
    const { confirmed, ...changes } = data;
    res.json(await writeAs(req.user, async tx => {
      const target = await tx.user.findUniqueOrThrow({ where: { id: req.params.id } });
      const newRole = changes.role ?? target.role;
      const newActive = changes.active ?? target.active;
      const roleChanged = newRole !== target.role;
      const activeChanged = newActive !== target.active;
      if (roleChanged || activeChanged) {
        requireValue(target.id !== req.user.id, 403, 'Ask another Admin to change your access.');
        requireValue(confirmed, 400, 'Confirm this account change.');
        if (roleChanged && newRole === 'ADMIN') requireValue(target.active && newActive, 409, 'Activate the account before promoting it.');
        if (target.role === 'ADMIN' && target.active && (!newActive || newRole !== 'ADMIN')) {
          requireValue((await admins(tx)).length > 1, 409, 'The final active Admin cannot lose access.');
        }
      }
      const updated = await tx.user.update({ where: { id: target.id }, data: changes, select: directory });
      if ((!newActive || newRole !== 'ADMIN') && target.role === 'ADMIN') {
        await tx.project.updateMany({ where: { adminId: target.id }, data: { adminId: null } });
      }
      if (roleChanged && newRole === 'EMPLOYEE') {
        await tx.notification.deleteMany({ where: { userId: target.id } });
      }
      if (roleChanged) await audit(tx, req.user.id, 'Role changed', target.id, { name: target.name, from: target.role, to: newRole });
      if (activeChanged) await audit(tx, req.user.id, newActive ? 'Account activated' : 'Account deactivated', target.id, { name: target.name });
      if (changes.name || changes.team !== undefined || changes.jobTitle !== undefined) {
        await audit(tx, req.user.id, 'Employee profile updated', target.id, { name: updated.name });
      }
      return updated;
    }));
  });

  router.patch('/profile', async (req, res) => {
    const data = z.strictObject({
      name: title, phone: z.string().trim().max(32).regex(/^(?:\+?[0-9][0-9 ().-]*[0-9])?$/, 'Enter a valid phone number.').optional(),
      location: z.string().trim().max(100).optional(), bio: z.string().trim().max(500).optional(),
    }).parse(req.body);
    res.json(await writeAs(req.user, tx => tx.user.update({ where: { id: req.user.id }, data, select: privateProfile })));
  });
  return router;
}
