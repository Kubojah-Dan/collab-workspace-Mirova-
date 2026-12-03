import { db, resolveItemAccess } from '@mirova/database';
import { currentUser } from '@/lib/auth';
export async function POST(_request: Request, { params }: { params: Promise<{ commentId: string }> }) {
  const user = await currentUser(); if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { commentId } = await params;
  const target = await db.query('SELECT t.id,t.created_by,t.item_id FROM comments c JOIN comment_threads t ON t.id=c.thread_id WHERE c.id=$1', [commentId]);
  if (!target.rowCount) return Response.json({ error: 'Comment not found.' }, { status: 404 });
  const access = await resolveItemAccess(target.rows[0].item_id, user.id);
  if (!access) return Response.json({ error: 'Not found' }, { status: 404 });
  if (!['owner','editor'].includes(access.role) && target.rows[0].created_by !== user.id) return Response.json({ error: 'You cannot reopen this thread.' }, { status: 403 });
  await db.query('UPDATE comment_threads SET resolved_at=NULL,resolved_by=NULL,updated_at=now() WHERE id=$1', [target.rows[0].id]);
  return Response.json({ resolved: false });
}
