import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from '@mirova/database';
import { setSession } from '@/lib/auth';
const schema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().email().max(254),
  password: z.string().min(8).max(128),
});
export async function POST(request: Request) {
  const form = await request.formData();
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return Response.json(
      { error: 'Check your details and try again.' },
      { status: 400 },
    );
  try {
    const hash = await bcrypt.hash(parsed.data.password, 12);
    const result = await db.query(
      'INSERT INTO users(auth_subject,display_name,password_hash) VALUES(lower($1),$2,$3) RETURNING id,display_name,auth_subject',
      [parsed.data.email, parsed.data.name, hash],
    );
    const user = result.rows[0] as {
      id: string;
      display_name: string;
      auth_subject: string;
    };
    await setSession({
      id: user.id,
      displayName: user.display_name,
      email: user.auth_subject,
    });
    return Response.redirect(new URL('/dashboard', request.url), 303);
  } catch (error) {
    console.error(
      JSON.stringify({
        level: 'error',
        message: 'Registration failed',
        error: error instanceof Error ? error.message : 'unknown',
      }),
    );
    return Response.json(
      { error: 'An account with that email may already exist.' },
      { status: 409 },
    );
  }
}
