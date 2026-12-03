import { z } from 'zod';
import { db, resolveItemAccess } from '@mirova/database';
import { currentUser } from '@/lib/auth';

const schema = z.object({ body: z.string().trim().min(1).max(10000) });
async function canManage(commentId: string, userId: string) {
  const result = await db.query('SELECT c.author_id,t.item_id FROM comments c JOIN comment_threads t ON t.id=c.thread_id WHERE c.id=$1', [commentId]);
  if (!result.rowCount) return null;
  const access = await resolveItemAccess(result.rows[0].item_id, userId);
  if (!access) return null;
  return { owner: access.role === 'owner', author: result.rows[0].author_id === userId };
}
export async function PATCH(request: Request, { params }: { params: Promise<{ commentId: string }> }) {
  const user = await currentUser(); if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { commentId } = await params; const permission = await canManage(commentId, user.id);
  if (!permission) return Response.json({ error: 'Comment not found.' }, { status: 404 });
  if (!permission.author && !permission.owner) return Response.json({ error: 'You cannot edit this comment.' }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Comment text is required.' }, { status: 400 });
  await db.query('UPDATE comments SET body=$2,edited_at=now() WHERE id=$1', [commentId, parsed.data.body]);
  return Response.json({ updated: true });
}
export async function DELETE(_request: Request, { params }: { params: Promise<{ commentId: string }> }) {
  const user = await currentUser(); if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { commentId } = await params; const permission = await canManage(commentId, user.id);
  if (!permission) return Response.json({ error: 'Comment not found.' }, { status: 404 });
  if (!permission.author && !permission.owner) return Response.json({ error: 'You cannot delete this comment.' }, { status: 403 });
  await db.query('DELETE FROM comments WHERE id=$1', [commentId]);
  return Response.json({ deleted: true });
}
