import { NextResponse, type NextRequest } from 'next/server';

/** Request id, per-request CSP nonce, and noindex for anything private. No database and no authorisation here. */
export function proxy(req: NextRequest) {
  const nonce = btoa(crypto.randomUUID());
  const dev = process.env.NODE_ENV !== 'production';
  const csp = [
    "default-src 'self'",
    "script-src 'self' 'nonce-" + nonce + "' 'strict-dynamic'" + (dev ? " 'unsafe-eval'" : ''),
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://api.cloudinary.com https://res.cloudinary.com",
    "media-src 'self' blob: https://api.cloudinary.com https://res.cloudinary.com",
    "font-src 'self'",
    "connect-src 'self' https://api.cloudinary.com" + (dev ? ' ws: wss:' : ''),
    "worker-src 'self'", "object-src 'none'", "base-uri 'self'", "form-action 'self'", "frame-ancestors 'none'",
  ].join('; ');
  const h = new Headers(req.headers);
  h.set('x-nonce', nonce);
  h.set('x-request-id', crypto.randomUUID().replace(/-/g, '').slice(0, 20));
  h.set('x-pathname', req.nextUrl.pathname);
  h.set('content-security-policy', csp);
  const res = NextResponse.next({ request: { headers: h } });
  res.headers.set('Content-Security-Policy', csp);
  if (/^\/(w|p|g|guest|admin|account|onboarding|invite|login|signup|api)(\/|$)/.test(req.nextUrl.pathname)) {
    res.headers.set('X-Robots-Tag', 'noindex, nofollow');
    if (!req.nextUrl.pathname.startsWith('/api/')) res.headers.set('Cache-Control', 'private, no-store');
  }
  return res;
}
export const config = { matcher: [{ source: '/((?!_next/static|_next/image|favicon.ico|icon|manifest).*)', missing: [{ type: 'header', key: 'next-router-prefetch' }] }] };
