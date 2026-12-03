import { db, resolveItemAccess } from '@mirova/database';
import { currentUser } from '@/lib/auth';
async function setResolved(request: Request, commentId: string, resolved: boolean) {
  const user = await currentUser(); if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const target = await db.query('SELECT t.id,t.created_by,t.item_id FROM comments c JOIN comment_threads t ON t.id=c.thread_id WHERE c.id=$1', [commentId]);
  if (!target.rowCount) return Response.json({ error: 'Comment not found.' }, { status: 404 });
  const access = await resolveItemAccess(target.rows[0].item_id, user.id);
  if (!access) return Response.json({ error: 'Not found' }, { status: 404 });
  if (!['owner','editor'].includes(access.role) && target.rows[0].created_by !== user.id) return Response.json({ error: 'You cannot change this thread status.' }, { status: 403 });
  await db.query('UPDATE comment_threads SET resolved_at=$2,resolved_by=$3,updated_at=now() WHERE id=$1', [target.rows[0].id, resolved ? new Date() : null, resolved ? user.id : null]);
  return Response.json({ resolved });
}
export async function POST(request: Request, { params }: { params: Promise<{ commentId: string }> }) { return setResolved(request, (await params).commentId, true); }
