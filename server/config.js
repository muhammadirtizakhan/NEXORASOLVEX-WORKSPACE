import { z } from 'zod';
import { parseBrevoSender } from './email.js';

export function loadConfig() {
  const required = z.string().trim().min(1);
  const optionalNumber = (fallback, min, max) => z.preprocess(
    value => value || fallback, z.coerce.number().int().min(min).max(max),
  );
  const env = z.object({
    APP_URL: z.url().refine(value => /^https?:\/\//.test(value) && new URL(value).origin === value,
      'Use an origin without a trailing slash.'),
    CRON_SECRET: z.string().min(32).optional(),
    VERCEL_DEMO_MODE: z.enum(['0', '1']).optional(),
    PORT: optionalNumber(3001, 1, 65535),
    DATABASE_URL: required,
    DIRECT_URL: required,
    VITE_CLERK_PUBLISHABLE_KEY: required,
    CLERK_SECRET_KEY: required,
    SUPABASE_URL: z.url(),
    SUPABASE_SECRET_KEY: required,
    SUPABASE_BUCKET: required,
    EMAIL_PROVIDER: z.preprocess(value => value || 'resend', z.enum(['resend', 'brevo'])),
    RESEND_API_KEY: z.string().trim().optional(),
    BREVO_API_KEY: z.string().trim().optional(),
    MAIL_FROM: required,
    INVITE_HOURS: optionalNumber(72, 1, 168),
    UPLOAD_MAX_MB: optionalNumber(10, 1, 20),
    UPLOAD_MAX_FILES: optionalNumber(3, 1, 5),
    UPLOAD_MIME_TYPES: z.string().optional(),
  }).safeParse(process.env);
  if (!env.success) throw new Error('Check environment configuration: ' + env.error.issues.map(issue => issue.path.join('.')).join(', '));
  const config = env.data;
  if (config.EMAIL_PROVIDER === 'brevo') {
    if (!config.BREVO_API_KEY) throw new Error('Set BREVO_API_KEY when EMAIL_PROVIDER=brevo.');
    if (!parseBrevoSender(config.MAIL_FROM)) throw new Error('Set MAIL_FROM to your verified Brevo sender address.');
  } else if (!config.RESEND_API_KEY) {
    throw new Error('Set RESEND_API_KEY when EMAIL_PROVIDER=resend.');
  }
  if (process.env.NODE_ENV === 'production') {
    const appUrl = new URL(config.APP_URL);
    if (config.VERCEL_DEMO_MODE === '1') {
      if (process.env.VERCEL !== '1' || appUrl.protocol !== 'https:' ||
          !appUrl.hostname.endsWith('.vercel.app') || appUrl.port ||
          !config.VITE_CLERK_PUBLISHABLE_KEY.startsWith('pk_test_') || !config.CLERK_SECRET_KEY.startsWith('sk_test_')) {
        throw new Error('Vercel demo mode requires a Vercel HTTPS app URL and Clerk test keys.');
      }
    } else if (appUrl.protocol !== 'https:' || !config.VITE_CLERK_PUBLISHABLE_KEY.startsWith('pk_live_') ||
        !config.CLERK_SECRET_KEY.startsWith('sk_live_')) {
      throw new Error('Production requires an HTTPS origin and live Clerk keys.');
    }
  }
  return {
    ...config,
    mimeTypes: (config.UPLOAD_MIME_TYPES || 'application/pdf,image/png,image/jpeg,image/webp,text/plain,application/zip').split(',').map(type => type.trim()).filter(Boolean),
  };
}
