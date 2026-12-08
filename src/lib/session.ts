/**
 * Signed session cookie (HS256 JWT via `jose`). Edge-safe: used by middleware and route handlers.
 * The token says who you are and which company you are working in. Route handlers re-read the
 * user and their membership, so disabled accounts, role changes and password changes
 * (tokenVersion) take effect on the next request.
 */
import { jwtVerify, SignJWT } from 'jose';

export const SESSION_COOKIE = 'crm_session';
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7;

export interface SessionClaims {
  sub: string; // user id
  org: string; // organization id
  tv: number; // user.tokenVersion at sign-in
}

const DEV_FALLBACK = 'local-development-only-secret-do-not-use-in-production';

function secretKey(): Uint8Array {
  const secret = process.env.AUTH_SECRET;
  if (process.env.NODE_ENV === 'production') {
    // Fail closed: a missing or short secret would let anyone forge an admin session.
    if (!secret || secret.length < 32) throw new Error('AUTH_SECRET must be set to a random value of 32+ characters');
  }
  return new TextEncoder().encode(secret || DEV_FALLBACK);
}

export async function signSession(claims: SessionClaims, ttlSeconds = SESSION_TTL_SECONDS): Promise<string> {
  return new SignJWT({ org: claims.org, tv: claims.tv })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(claims.sub)
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + ttlSeconds)
    .sign(secretKey());
}

export async function verifySession(token: string | undefined | null): Promise<SessionClaims | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secretKey(), { algorithms: ['HS256'] });
    if (typeof payload.sub !== 'string' || typeof payload.org !== 'string' || typeof payload.tv !== 'number') return null;
    return { sub: payload.sub, org: payload.org, tv: payload.tv };
  } catch {
    return null;
  }
}

export function sessionCookieOptions(maxAge = SESSION_TTL_SECONDS) {
  return {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: process.env.NODE_ENV === 'production',
    path: '/',
    maxAge,
  };
}
