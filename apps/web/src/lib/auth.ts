import { cookies } from 'next/headers';
import { SignJWT, jwtVerify } from 'jose';
import { db } from '@mirova/database';

const secret = () => {
  const value = process.env.SESSION_SECRET;
  if (!value || value.length < 32)
    throw new Error('SESSION_SECRET must contain at least 32 characters');
  return new TextEncoder().encode(value);
};
export type Identity = { id: string; displayName: string; email: string };
export async function setSession(user: Identity) {
  const token = await new SignJWT({ name: user.displayName, email: user.email })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(secret());
  (await cookies()).set('mirova_session', token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 7,
  });
}
export async function currentUser(): Promise<Identity | null> {
  const token = (await cookies()).get('mirova_session')?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, secret());
    const result = await db.query(
      'SELECT id, display_name, auth_subject FROM users WHERE id=$1',
      [payload.sub],
    );
    const row = result.rows[0] as
      { id: string; display_name: string; auth_subject: string } | undefined;
    return row
      ? { id: row.id, displayName: row.display_name, email: row.auth_subject }
      : null;
  } catch {
    return null;
  }
}
export function jsonError(error: unknown) {
  console.error(
    JSON.stringify({
      level: 'error',
      message: error instanceof Error ? error.message : 'Request failed',
    }),
  );
  return Response.json({ error: 'Request failed' }, { status: 500 });
}
