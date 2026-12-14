import { NextResponse, type NextRequest } from 'next/server';
import { SESSION_COOKIE, verifySession } from '@/lib/session';

/** Reachable without a session. Everything else needs a valid signed cookie. */
const PUBLIC_PREFIXES = [
  '/login',
  '/signup',
  '/invite/',
  '/api/auth/login',
  '/api/auth/signup',
  '/api/auth/forgot',
  '/api/auth/reset',
  '/forgot-password',
  '/reset-password/',
  '/api/invitations/accept',
  '/api/health',
  '/api/cron/', // checks its own secret
  '/api/webhooks/',
  '/api/public/',
  '/widget/',
  '/landing/',
];

function isPublic(pathname: string) {
  return PUBLIC_PREFIXES.some((p) => pathname === p || pathname.startsWith(p.endsWith('/') ? p : `${p}/`));
}

function securityHeaders(response: NextResponse, embeddable = false) {
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  // The website chat widget is meant to be framed on the company's own site.
  if (embeddable) response.headers.set('Content-Security-Policy', 'frame-ancestors *');
  else response.headers.set('X-Frame-Options', 'SAMEORIGIN');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  if (process.env.NODE_ENV === 'production') response.headers.set('Strict-Transport-Security', 'max-age=31536000');
  return response;
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isApi = pathname.startsWith('/api/');

  // Reject cross-site writes that ride on the user's cookie (CSRF).
  // Webhooks and the public website-form endpoint are cookie-free by design, so they accept any origin.
  const crossSiteOk = pathname.startsWith('/api/webhooks/') || pathname.startsWith('/api/public/leads/');
  if (isApi && !['GET', 'HEAD', 'OPTIONS'].includes(request.method) && !crossSiteOk) {
    const origin = request.headers.get('origin');
    const host = request.headers.get('x-forwarded-host') || request.headers.get('host');
    if (origin && host) {
      let originHost = '';
      try {
        originHost = new URL(origin).host;
      } catch {}
      if (originHost !== host) {
        return securityHeaders(NextResponse.json({ ok: false, error: 'Cross-site request rejected.' }, { status: 403 }));
      }
    }
  }

  if (isPublic(pathname)) return securityHeaders(NextResponse.next(), pathname.startsWith('/widget/'));

  // Cheap signature check here; handlers re-check the user, role and token version.
  const session = await verifySession(request.cookies.get(SESSION_COOKIE)?.value);
  // Visitors without a session see the public landing page at the root; signed-in people go to the app.
  if (!session && pathname === '/') {
    return securityHeaders(NextResponse.rewrite(new URL('/landing/index.html', request.url)));
  }
  if (!session) {
    if (isApi) return securityHeaders(NextResponse.json({ ok: false, error: 'Please sign in.' }, { status: 401 }));
    const login = new URL('/login', request.url);
    if (pathname !== '/') login.searchParams.set('next', pathname);
    return securityHeaders(NextResponse.redirect(login));
  }

  return securityHeaders(NextResponse.next());
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|icons/|manifest.webmanifest).*)'],
};
