import bcrypt from 'bcryptjs';
import { NextResponse } from 'next/server';
import { SESSION_COOKIE, sessionCookieOptions, signSession } from '@/lib/session';

export const MIN_PASSWORD_LENGTH = 10;

// Compared against when the email is unknown, so response time does not reveal which emails exist.
let dummyHash: string | undefined;
export const dummyPasswordHash = () => (dummyHash ??= bcrypt.hashSync('no-such-user-placeholder', 12));

export function hashPassword(password: string) {
  return bcrypt.hash(password, 12);
}

/** JSON response that also sets the session cookie for this user in this company. */
export async function signedInResponse(user: { id: string; tokenVersion: number }, organizationId: string, data: unknown, status = 200) {
  const token = await signSession({ sub: user.id, org: organizationId, tv: user.tokenVersion });
  const response = NextResponse.json({ ok: true, data }, { status });
  response.cookies.set(SESSION_COOKIE, token, sessionCookieOptions());
  return response;
}
