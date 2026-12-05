import { z } from 'zod';

export function parseBrevoSender(from) {
  const namedAddress = /^([^<>]+)<([^<>]+)>$/.exec(from);
  const email = z.email().safeParse((namedAddress?.[2] ?? from).trim());
  if (!email.success) return null;
  const name = namedAddress?.[1].trim();
  return { email: email.data, ...(name ? { name } : {}) };
}

const escapeHtml = value => String(value).replace(/[&<>"']/g, character =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]);

export function invitationMessage({ workspace, role, email, link, hours }) {
  const name = workspace.replace(/\s+/g, ' ').trim();
  const access = role === 'ADMIN' ? 'Admin' : 'Employee';
  const htmlName = escapeHtml(name);
  const htmlLink = escapeHtml(link);
  const duration = hours === 1 ? '1 hour' : hours + ' hours';
  const subject = 'You’re invited to join ' + name;
  const text = subject + '\n\nYour access: ' + access + '\nUse ' + email + ' to verify your account and accept this invitation within ' + duration +
    '.\n\nIf you weren’t expecting this invitation, you can ignore this email.\n\n' + link;
  const html = `<!doctype html>
<html lang="en"><body style="margin:0;background:#f5f2ee;color:#241b17;font-family:Arial,Helvetica,sans-serif">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f5f2ee"><tr><td align="center" style="padding:26px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:560px;background:#fffaf5;border:1px solid #e6d9cf;border-radius:16px">
<tr><td style="padding:28px 26px;background:#241b17;color:#fff7f0;border-top:5px solid #ed8b48">
<p style="margin:0 0 14px;color:#ffac75;font-size:13px;letter-spacing:1px;font-weight:bold">${htmlName}</p>
<h1 style="margin:0;font-size:30px;line-height:1.2">You’re invited to join the team</h1></td></tr>
<tr><td style="padding:26px">
<p style="margin:0 0 18px;font-size:16px;line-height:1.55">Join <strong>${htmlName}</strong> as an <strong>${access}</strong>. Sign in with <strong>${escapeHtml(email)}</strong> and verify that email to accept your invitation.</p>
<table role="presentation" cellspacing="0" cellpadding="0"><tr><td bgcolor="#8e3c16" style="border-radius:8px">
<a href="${htmlLink}" style="display:inline-block;padding:14px 20px;font-weight:bold;color:#fff;text-decoration:none">Accept workspace invitation</a>
</td></tr></table>
<p style="margin:16px 0 0;color:#62483b;font-size:14px">This invitation expires in ${duration}.</p>
<p style="margin:22px 0 6px;color:#62483b;font-size:13px">If the button doesn’t open, copy this link into your browser.</p>
<a href="${htmlLink}" style="color:#803b1a;font-size:13px;overflow-wrap:anywhere;word-break:break-all">${htmlLink}</a>
</td></tr><tr><td style="padding:16px 26px;background:#f2e8df;color:#62483b;font-size:13px;line-height:1.5">If you weren’t expecting this invitation, you can ignore this email.</td></tr>
</table></td></tr></table></body></html>`;
  return { subject, text, html };
}

export async function sendInvitationEmail(config, { email, subject, text, html, id }) {
  const brevo = config.EMAIL_PROVIDER === 'brevo';
  const provider = brevo ? 'Brevo' : 'Resend';
  const headers = brevo
    ? { 'api-key': config.BREVO_API_KEY }
    : { Authorization: 'Bearer ' + config.RESEND_API_KEY, 'Idempotency-Key': id };
  const body = brevo
    ? { sender: parseBrevoSender(config.MAIL_FROM), to: [{ email }], subject, textContent: text, htmlContent: html }
    : { from: config.MAIL_FROM, to: [email], subject, text, html };

  try {
    const response = await fetch(brevo ? 'https://api.brevo.com/v3/smtp/email' : 'https://api.resend.com/emails', {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) return null;
    return provider + ' returned HTTP ' + response.status + '. Check the verified sender and API key, then reissue the invitation.';
  } catch {
    return provider + ' timed out or could not be reached. Reissue the invitation to invalidate the previous link.';
  }
}
