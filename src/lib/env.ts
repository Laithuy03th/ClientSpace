import 'server-only';
import { z } from 'zod';

const bool = z.string().optional().transform((v) => v === 'true' || v === '1');
const opt = z.string().optional().transform((v) => (v && v.trim() ? v.trim() : undefined));
const num = (d: number) => z.string().optional().transform((v, c) => {
  if (!v) return d;
  const n = Number(v);
  if (!Number.isFinite(n) || n < 0) { c.addIssue({ code: 'custom', message: 'must be a non-negative number' }); return z.NEVER; }
  return n;
});

const schema = z.object({
  APP_ENV: z.enum(['local', 'staging', 'production']).default('local'),
  APP_URL: z.string().url().default('http://localhost:3000'),
  MONGODB_URI: z.string().min(1, 'MONGODB_URI is required'),
  MONGODB_DB_NAME: z.string().min(1).default('clientspace'),
  MONGODB_MAX_POOL: num(10),
  AUTH_SECRET: z.string().min(32, 'AUTH_SECRET needs at least 32 characters'),
  JWT_SECRET: opt.refine((v) => !v || v.length >= 32, 'JWT_SECRET needs at least 32 characters'), JWT_SECRET_PREVIOUS: opt,
  ENCRYPTION_KEYS: opt,
  JOBS_RUNNER_SECRET: opt,
  // Vercel Cron sends 'Authorization: Bearer $CRON_SECRET' when this is set (see vercel.json).
  CRON_SECRET: opt,
  // Run queued jobs right after the request that queued them. Default: on when running on Vercel (no worker there).
  JOBS_INLINE: z.enum(['true', 'false']).optional(),
  GOOGLE_CLIENT_ID: opt, GOOGLE_CLIENT_SECRET: opt,
  OIDC_ISSUER: opt, OIDC_CLIENT_ID: opt, OIDC_CLIENT_SECRET: opt, OIDC_LABEL: opt,
  AUTH_PASSWORD_ENABLED: bool,
  MEDIA_PROVIDER: z.enum(['cloudinary', 'local']).default('cloudinary'),
  CLOUDINARY_CLOUD_NAME: opt, CLOUDINARY_API_KEY: opt, CLOUDINARY_API_SECRET: opt,
  CLOUDINARY_FOLDER: z.string().default('clientspace').transform((v) => v.trim().split('/').map((s) => s.trim()).filter(Boolean).join('/')).refine((v) => v && !/[?&#%<>]/.test(v) && !v.includes('..'), 'must be a folder path like clientspace/dev'),
  // dynamic = folder is the asset_folder parameter; fixed = folder is the public_id path. Must match the account (spike:cloudinary checks it).
  CLOUDINARY_FOLDER_MODE: z.enum(['dynamic', 'fixed']).default('dynamic'),
  MEDIA_GRANT_TTL_SECONDS: num(600),
  MEDIA_MAX_IMAGE_BYTES: num(10 * 1024 * 1024),
  MEDIA_MAX_VIDEO_BYTES: num(50 * 1024 * 1024),
  MEDIA_MAX_RAW_BYTES: num(10 * 1024 * 1024),
  MEDIA_RAW_ENABLED: bool,
  MEDIA_PROVIDER_BUDGET_BYTES: num(10 * 1024 ** 3),
  // The provider account can be shared with other products: stop taking files at this share of the account's own quota.
  MEDIA_ACCOUNT_STOP_PERCENT: num(90),
  MEDIA_DELIVERY: z.enum(['redirect', 'proxy']).default('redirect'),
  EMAIL_PROVIDER: z.enum(['none', 'dev_outbox', 'smtp', 'resend']).default('none'),
  SMTP_HOST: opt, SMTP_PORT: num(587), SMTP_SECURE: bool, SMTP_USER: opt, SMTP_PASS: opt, EMAIL_REPLY_TO: opt,
  RESEND_API_KEY: opt, EMAIL_FROM: opt,
  SAAS_BANK_NAME: opt, SAAS_BANK_ACCOUNT: opt, SAAS_BANK_HOLDER: opt,
  PAYMENT_PROVIDER: z.enum(['none']).default('none'),
  PAYMENT_WEBHOOK_SECRET: opt,
  VAPID_PUBLIC_KEY: opt, VAPID_PRIVATE_KEY: opt, VAPID_SUBJECT: opt,
  AI_PROVIDER: z.enum(['none', 'anthropic']).default('none'),
  ANTHROPIC_API_KEY: opt, AI_MODEL: opt, AI_MONTHLY_CAP_CENTS: num(0),
  TRANSCRIBE_URL: opt, TRANSCRIBE_API_KEY: opt, TRANSCRIBE_MODEL: opt, TRANSCRIBE_MONTHLY_MINUTES: num(0),
  RETENTION_CLOSED_MEDIA_DAYS: num(0),
}).superRefine((e, c) => {
  if (e.APP_ENV === 'production') {
    if (e.MEDIA_PROVIDER === 'local') c.addIssue({ code: 'custom', path: ['MEDIA_PROVIDER'], message: 'local media is not allowed in production' });
    if (e.EMAIL_PROVIDER === 'dev_outbox') c.addIssue({ code: 'custom', path: ['EMAIL_PROVIDER'], message: 'dev_outbox is not allowed in production' });
    if (e.TRANSCRIBE_URL && !e.TRANSCRIBE_URL.startsWith('https://')) c.addIssue({ code: 'custom', path: ['TRANSCRIBE_URL'], message: 'must be https in production' });
    if (!e.APP_URL.startsWith('https://')) c.addIssue({ code: 'custom', path: ['APP_URL'], message: 'must be https in production' });
  }
});

export type Env = z.infer<typeof schema>;
let cached: Env | null = null;
export function env(): Env {
  if (cached) return cached;
  const blankless = Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== ''));
  const r = schema.safeParse(blankless);
  if (!r.success) {
    // Names and reasons only: never the values.
    throw new Error('Invalid environment: ' + r.error.issues.map((i) => i.path.join('.') + ': ' + i.message).join('; '));
  }
  cached = r.data;
  return cached;
}
export const isHttps = () => env().APP_URL.startsWith('https://');

/** What this deployment can actually do. Drives disabled states and the admin console. */
export function capabilities() {
  const e = env();
  return {
    google: !!(e.GOOGLE_CLIENT_ID && e.GOOGLE_CLIENT_SECRET),
    oidc: !!(e.OIDC_ISSUER && e.OIDC_CLIENT_ID),
    oidcLabel: e.OIDC_LABEL ?? 'SSO',
    password: e.AUTH_PASSWORD_ENABLED,
    media: e.MEDIA_PROVIDER === 'local' ? true : !!(e.CLOUDINARY_CLOUD_NAME && e.CLOUDINARY_API_KEY && e.CLOUDINARY_API_SECRET),
    mediaProvider: e.MEDIA_PROVIDER,
    raw: e.MEDIA_RAW_ENABLED,
    email: e.EMAIL_PROVIDER === 'resend' ? !!(e.RESEND_API_KEY && e.EMAIL_FROM) : e.EMAIL_PROVIDER === 'smtp' ? !!(e.SMTP_HOST && e.EMAIL_FROM) : e.EMAIL_PROVIDER === 'dev_outbox',
    emailProvider: e.EMAIL_PROVIDER,
    encryption: !!e.ENCRYPTION_KEYS,
    saasBank: !!(e.SAAS_BANK_NAME && e.SAAS_BANK_ACCOUNT && e.SAAS_BANK_HOLDER),
    paymentGateway: false,
    push: !!(e.VAPID_PUBLIC_KEY && e.VAPID_PRIVATE_KEY && e.VAPID_SUBJECT),
    ai: e.AI_PROVIDER === 'anthropic' && !!e.ANTHROPIC_API_KEY && !!e.AI_MODEL && e.AI_MONTHLY_CAP_CENTS > 0,
    transcribe: !!(e.TRANSCRIBE_URL && e.TRANSCRIBE_MODEL) && e.TRANSCRIBE_MONTHLY_MINUTES > 0,
    jobsEndpoint: !!e.JOBS_RUNNER_SECRET,
  };
}
