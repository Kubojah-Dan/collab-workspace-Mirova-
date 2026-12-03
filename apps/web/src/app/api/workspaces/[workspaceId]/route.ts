import { z } from 'zod';
import { db } from '@mirova/database';
import { currentUser } from '@/lib/auth';

const schema = z.object({ name: z.string().trim().min(1).max(100) });
export async function PATCH(request: Request, { params }: { params: Promise<{ workspaceId: string }> }) {
  const user = await currentUser(); if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { workspaceId } = await params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'A workspace name is required.' }, { status: 400 });
  const result = await db.query("UPDATE workspaces w SET name=$3,updated_at=now() FROM workspace_members m WHERE w.id=$1 AND m.workspace_id=w.id AND m.user_id=$2 AND m.role='owner' RETURNING w.id,w.name", [workspaceId, user.id, parsed.data.name]);
  if (!result.rowCount) return Response.json({ error: 'Workspace not found or owner access required.' }, { status: 404 });
  return Response.json({ workspace: result.rows[0] });
}
export async function DELETE(_request: Request, { params }: { params: Promise<{ workspaceId: string }> }) {
  const user = await currentUser(); if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { workspaceId } = await params;
  const result = await db.query("DELETE FROM workspaces w USING workspace_members m WHERE w.id=$1 AND m.workspace_id=w.id AND m.user_id=$2 AND m.role='owner' RETURNING w.id", [workspaceId, user.id]);
  if (!result.rowCount) return Response.json({ error: 'Workspace not found or owner access required.' }, { status: 404 });
  return Response.json({ deleted: true });
}
