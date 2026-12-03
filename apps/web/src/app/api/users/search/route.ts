import { z } from 'zod';
import { db } from '@mirova/database';
import { currentUser } from '@/lib/auth';

const querySchema = z.string().trim().min(2).max(100);
export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const query = querySchema.safeParse(new URL(request.url).searchParams.get('q') ?? '');
  if (!query.success) return Response.json({ users: [] });
  const result = await db.query(
    `SELECT id,display_name,auth_subject AS email FROM users
     WHERE id<>$1 AND (auth_subject ILIKE $2 OR display_name ILIKE $2)
     ORDER BY display_name LIMIT 10`,
    [user.id, `%${query.data}%`],
  );
  return Response.json({ users: result.rows });
}
