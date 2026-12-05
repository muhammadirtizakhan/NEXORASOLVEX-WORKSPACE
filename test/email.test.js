import assert from 'node:assert/strict';
import test from 'node:test';
import { invitationMessage, sendInvitationEmail } from '../server/email.js';

const email = 'employee@example.test';
const link = 'https://workspace.example.test/accept-invitation#private-token';
const invitation = {
  id: 'invite-id', email, ...invitationMessage({ workspace: 'NEXORA SOLVEX', role: 'EMPLOYEE', email, link, hours: 72 }),
};
const sender = 'NEXORA SOLVEX <workspace@example.test>';

test('Brevo invitation uses the selected sender and transactional key', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 201 }));

  const result = await sendInvitationEmail({ EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'fixture', MAIL_FROM: sender }, invitation);

  assert.equal(result, null);
  const [[url, request]] = fetch.mock.calls.map(call => call.arguments);
  assert.equal(url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(request.headers['api-key'], 'fixture');
  assert.deepEqual(JSON.parse(request.body), {
    sender: { email: 'workspace@example.test', name: 'NEXORA SOLVEX' },
    to: [{ email: invitation.email }],
    subject: invitation.subject,
    textContent: invitation.text,
    htmlContent: invitation.html,
  });
});

test('Resend remains usable when the provider is omitted', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 200 }));

  assert.equal(await sendInvitationEmail({ RESEND_API_KEY: 'fixture', MAIL_FROM: sender }, invitation), null);
  const [url, request] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://api.resend.com/emails');
  assert.equal(request.headers['Idempotency-Key'], invitation.id);
  const body = JSON.parse(request.body);
  assert.equal(body.from, sender);
  assert.match(body.html, /Accept workspace invitation/);
  assert.ok(body.text.endsWith(link));
});

test('provider rejection is surfaced as a resendable invitation failure', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(null, { status: 403 }));

  const error = await sendInvitationEmail({ EMAIL_PROVIDER: 'brevo', BREVO_API_KEY: 'fixture', MAIL_FROM: sender }, invitation);
  assert.match(error, /Brevo returned HTTP 403/);
});

test('workspace branding is escaped and the email carries the full invite link', () => {
  const message = invitationMessage({ workspace: 'R&D <Team>', role: 'ADMIN', email, link, hours: 1 });
  assert.match(message.html, /R&amp;D &lt;Team&gt;/);
  assert.match(message.html, /1 hour[.<]/);
  assert.ok(message.html.includes('href="' + link + '"'));
  assert.ok(message.text.endsWith(link));
});
