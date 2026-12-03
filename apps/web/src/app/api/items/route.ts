import { z } from 'zod';
import { db, transaction } from '@mirova/database';
import { currentUser, jsonError } from '@/lib/auth';
const schema = z.object({
  title: z.string().trim().min(1).max(180),
  kind: z.enum(['document', 'whiteboard']),
  workspaceId: z.string().uuid().nullable().optional(),
});
export async function GET(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const workspace = new URL(request.url).searchParams.get('workspaceId');
  try {
    const result = await db.query(
      `SELECT DISTINCT i.id,i.title,i.kind,i.workspace_id,i.active_generation,i.created_at,i.updated_at FROM items i LEFT JOIN workspace_members wm ON wm.workspace_id=i.workspace_id LEFT JOIN item_acl acl ON acl.item_id=i.id AND acl.user_id=$1 WHERE i.deleted_at IS NULL AND (i.created_by=$1 OR (i.workspace_id IS NOT NULL AND (wm.user_id=$1 OR acl.user_id=$1))) AND ($2::uuid IS NULL OR i.workspace_id=$2) ORDER BY i.updated_at DESC`,
      [user.id, workspace],
    );
    return Response.json({ items: result.rows });
  } catch (e) {
    return jsonError(e);
  }
}
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await request.json().catch(() => null);
  const parsed = schema.safeParse(body);
  if (!parsed.success)
    return Response.json({ error: 'Invalid item details.' }, { status: 400 });
  try {
    const item = await transaction(async (client) => {
      const { workspaceId, title, kind } = parsed.data;
      if (workspaceId) {
        const access = await client.query(
          'SELECT 1 FROM workspace_members WHERE workspace_id=$1 AND user_id=$2',
          [workspaceId, user.id],
        );
        if (!access.rowCount) throw new Error('FORBIDDEN');
      }
      const result = await client.query(
        'INSERT INTO items(workspace_id,kind,title,created_by) VALUES($1,$2,$3,$4) RETURNING id,title,kind,workspace_id,active_generation,created_at',
        [workspaceId ?? null, kind, title, user.id],
      );
      const row = result.rows[0];
      await client.query('SET CONSTRAINTS active_item_state_fk DEFERRED');
      await client.query(
        'INSERT INTO item_states(item_id,generation,schema_version,y_state) VALUES($1,1,1,$2)',
        [row.id, Buffer.from([0, 0])],
      );
      return row;
    });
    return Response.json({ item }, { status: 201 });
  } catch (e) {
    if (e instanceof Error && e.message === 'FORBIDDEN')
      return Response.json(
        { error: 'Workspace access denied.' },
        { status: 403 },
      );
    return jsonError(e);
  }
}
