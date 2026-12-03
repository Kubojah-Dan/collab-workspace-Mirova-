import { z } from 'zod';
import { db, transaction } from '@mirova/database';
import { currentUser, jsonError } from '@/lib/auth';
const workspaceSchema = z.object({ name: z.string().trim().min(1).max(100) });
export async function GET() {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  try {
    const rows = await db.query(
      'SELECT w.id,w.name,w.created_at,wm.role FROM workspaces w JOIN workspace_members wm ON wm.workspace_id=w.id WHERE wm.user_id=$1 ORDER BY w.created_at DESC',
      [user.id],
    );
    return Response.json({ workspaces: rows.rows });
  } catch (e) {
    return jsonError(e);
  }
}
export async function POST(request: Request) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const body = await request.json().catch(() => null);
  const parsed = workspaceSchema.safeParse(body);
  if (!parsed.success)
    return Response.json(
      { error: 'Workspace name is required.' },
      { status: 400 },
    );
  try {
    const workspace = await transaction(async (client) => {
      const result = await client.query(
        'INSERT INTO workspaces(name) VALUES($1) RETURNING id,name,created_at',
        [parsed.data.name],
      );
      const row = result.rows[0];
      await client.query(
        "INSERT INTO workspace_members(workspace_id,user_id,role) VALUES($1,$2,'owner')",
        [row.id, user.id],
      );
      return row;
    });
    return Response.json({ workspace }, { status: 201 });
  } catch (e) {
    return jsonError(e);
  }
}
