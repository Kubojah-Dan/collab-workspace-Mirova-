import { z } from 'zod';
import { db, resolveItemAccess } from '@mirova/database';
import { currentUser } from '@/lib/auth';

const schema = z.object({ body: z.string().trim().min(1).max(10000) });
export async function POST(request: Request, { params }: { params: Promise<{ commentId: string }> }) {
  const user = await currentUser(); if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { commentId } = await params;
  const target = await db.query('SELECT c.thread_id,t.item_id FROM comments c JOIN comment_threads t ON t.id=c.thread_id WHERE c.id=$1', [commentId]);
  if (!target.rowCount) return Response.json({ error: 'Comment not found.' }, { status: 404 });
  const access = await resolveItemAccess(target.rows[0].item_id, user.id);
  if (!access) return Response.json({ error: 'Not found' }, { status: 404 });
  if (!['owner','editor','commenter'].includes(access.role)) return Response.json({ error: 'Your role cannot reply.' }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Reply text is required.' }, { status: 400 });
  const result = await db.query('INSERT INTO comments(thread_id,parent_id,author_id,body) VALUES($1,$2,$3,$4) RETURNING id,thread_id,parent_id,body,created_at', [target.rows[0].thread_id, commentId, user.id, parsed.data.body]);
  return Response.json({ comment: result.rows[0] }, { status: 201 });
}
