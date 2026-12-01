import 'server-only';
import nodemailer, { type Transporter } from 'nodemailer';
import { env } from '@/lib/env';
import { sha256 } from '@/lib/crypto';

let cached: { key: string; t: Transporter } | null = null;
/** Port 465 speaks TLS from the first byte; any other port must upgrade with STARTTLS unless it is a local test server. */
function transport(): Transporter {
  const e = env(), local = e.APP_ENV === 'local' && ['localhost', '127.0.0.1'].includes(e.SMTP_HOST!), key = [local, e.SMTP_HOST, e.SMTP_PORT, e.SMTP_SECURE, e.SMTP_USER, sha256(e.SMTP_PASS ?? '')].join('|');
  if (cached?.key === key) return cached.t;
  cached?.t.close();
  const t = nodemailer.createTransport({
    host: e.SMTP_HOST, port: e.SMTP_PORT, secure: e.SMTP_SECURE || e.SMTP_PORT === 465, requireTLS: !local && !(e.SMTP_SECURE || e.SMTP_PORT === 465), ignoreTLS: local && !e.SMTP_SECURE,
    auth: e.SMTP_USER ? { user: e.SMTP_USER, pass: e.SMTP_PASS ?? '' } : undefined,
    pool: true, maxConnections: 2, maxMessages: 50, connectionTimeout: 10_000, greetingTimeout: 10_000, socketTimeout: 20_000,
    disableFileAccess: true, disableUrlAccess: true,
  });
  cached = { key, t };
  return t;
}
export interface SmtpResult { ok: boolean; id?: string; permanent?: boolean; bounce?: boolean; error?: string }
const code = (e: any) => Number(e?.responseCode ?? 0);
/** Accepted by the server is the most SMTP can tell us: it is never reported as delivered or read. */
export async function sendSmtp(m: { to: string; subject: string; text: string; html: string; dedupeKey: string }): Promise<SmtpResult> {
  const e = env(), domain = /@([^>\s]+)>?$/.exec(e.EMAIL_FROM ?? '')?.[1] ?? 'clientspace.local';
  try {
    // A stable Message-ID per message lets a receiving server recognise a retry of the same mail.
    const r = await transport().sendMail({ from: e.EMAIL_FROM, to: m.to, replyTo: e.EMAIL_REPLY_TO, subject: m.subject, text: m.text, html: m.html, messageId: '<' + sha256(m.dedupeKey).slice(0, 32) + '@' + domain + '>', headers: { 'Auto-Submitted': 'auto-generated' } });
    if (!r.accepted?.length) return { ok: false, permanent: true, error: 'REJECTED' };
    return { ok: true, id: r.messageId };
  } catch (err: any) {
    const c = code(err), text = String(err?.response ?? '');
    // 5.1.x = the address itself is bad. Auth and connection problems are ours and must not suppress a recipient.
    const bounce = c >= 550 && c <= 553 && /\b5\.1\.[0-9]\b|user unknown|no such user|mailbox (?:unavailable|not found)/i.test(text);
    return { ok: false, permanent: c >= 500, bounce, error: err?.code === 'EAUTH' ? 'SMTP_AUTH' : ['ECONNECTION', 'ETIMEDOUT', 'ESOCKET', 'EDNS', 'ECONNREFUSED'].includes(err?.code) ? 'SMTP_CONNECT' : err?.code === 'ETLS' ? 'SMTP_TLS' : c ? 'SMTP_' + c : 'SMTP_ERROR' };
  }
}
/** Used by `npm run mail:test` and the admin console: opens a connection and signs in without sending anything. */
export async function verifySmtp(): Promise<{ ok: boolean; error?: string }> {
  try { await transport().verify(); return { ok: true }; } catch (e: any) { return { ok: false, error: String(e?.code ?? 'SMTP_ERROR') }; }
}
export function closeSmtp() { cached?.t.close(); cached = null; }
