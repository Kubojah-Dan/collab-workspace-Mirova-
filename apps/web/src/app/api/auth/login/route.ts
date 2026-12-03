import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { db } from '@mirova/database';
import { setSession } from '@/lib/auth';
const schema = z.object({
  email: z.string().email(),
  password: z.string().min(1).max(128),
});
export async function POST(request: Request) {
  const form = await request.formData();
  const parsed = schema.safeParse(Object.fromEntries(form));
  if (!parsed.success)
    return Response.json(
      { error: 'Invalid email or password.' },
      { status: 400 },
    );
  const result = await db.query(
    'SELECT id,display_name,auth_subject,password_hash FROM users WHERE auth_subject=lower($1)',
    [parsed.data.email],
  );
  const user = result.rows[0] as
    | {
        id: string;
        display_name: string;
        auth_subject: string;
        password_hash: string;
      }
    | undefined;
  if (
    !user ||
    !(await bcrypt.compare(parsed.data.password, user.password_hash))
  )
    return Response.json(
      { error: 'Invalid email or password.' },
      { status: 401 },
    );
  await setSession({
    id: user.id,
    displayName: user.display_name,
    email: user.auth_subject,
  });
  const requested = form.get('returnTo');
  const returnTo = typeof requested === 'string' && requested.startsWith('/') && !requested.startsWith('//') ? requested : '/dashboard';
  return Response.redirect(new URL(returnTo, request.url), 303);
}
