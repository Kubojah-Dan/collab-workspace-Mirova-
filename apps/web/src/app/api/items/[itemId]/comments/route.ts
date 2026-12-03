import { z } from 'zod';
import { db, resolveItemAccess, transaction } from '@mirova/database';
import { currentUser } from '@/lib/auth';

const commentSchema = z.object({
  body: z.string().trim().min(1).max(10000),
  anchorType: z.enum(['document', 'shape', 'canvas', 'unanchored']).default('unanchored'),
  anchorData: z.record(z.unknown()).default({}),
  quotedText: z.string().max(10000).optional(),
});
const canComment = (role: string) => ['owner', 'editor', 'commenter'].includes(role);

export async function GET(_request: Request, { params }: { params: Promise<{ itemId: string }> }) {
  const user = await currentUser(); if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { itemId } = await params; const access = await resolveItemAccess(itemId, user.id);
  if (!access) return Response.json({ error: 'Not found' }, { status: 404 });
  const threads = await db.query(
    `SELECT t.id,t.anchor_type,t.anchor_data,t.quoted_text,t.created_by,t.resolved_at,t.created_at,u.display_name AS author_name
     FROM comment_threads t JOIN users u ON u.id=t.created_by WHERE t.item_id=$1 ORDER BY t.created_at DESC LIMIT 100`,
    [itemId],
  );
  const ids = threads.rows.map((thread) => thread.id);
  const comments = ids.length ? await db.query(
    `SELECT c.id,c.thread_id,c.parent_id,c.author_id,c.body,c.created_at,c.edited_at,u.display_name AS author_name
     FROM comments c JOIN users u ON u.id=c.author_id WHERE c.thread_id=ANY($1::uuid[]) ORDER BY c.created_at`,
    [ids],
  ) : { rows: [] };
  return Response.json({ threads: threads.rows.map((thread) => ({ ...thread, comments: comments.rows.filter((comment) => comment.thread_id === thread.id) })) });
}

export async function POST(request: Request, { params }: { params: Promise<{ itemId: string }> }) {
  const user = await currentUser(); if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { itemId } = await params; const access = await resolveItemAccess(itemId, user.id);
  if (!access) return Response.json({ error: 'Not found' }, { status: 404 });
  if (!canComment(access.role)) return Response.json({ error: 'Your role cannot comment on this page.' }, { status: 403 });
  const parsed = commentSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Comment text is required.' }, { status: 400 });
  const created = await transaction(async (client) => {
    const thread = await client.query(
      'INSERT INTO comment_threads(item_id,anchor_type,anchor_data,quoted_text,created_by) VALUES($1,$2,$3,$4,$5) RETURNING id',
      [itemId, parsed.data.anchorType, JSON.stringify(parsed.data.anchorData), parsed.data.quotedText ?? null, user.id],
    );
    const comment = await client.query('INSERT INTO comments(thread_id,author_id,body) VALUES($1,$2,$3) RETURNING id,thread_id,body,created_at', [thread.rows[0].id, user.id, parsed.data.body]);
    return { threadId: thread.rows[0].id, comment: comment.rows[0] };
  });
  return Response.json({ thread: created }, { status: 201 });
}
