import { z } from 'zod';
import { db, transaction } from '@mirova/database';
import { currentUser } from '@/lib/auth';

const schema = z.object({ role: z.enum(['owner', 'editor', 'commenter', 'viewer']) });
async function isOwner(workspaceId: string, userId: string) {
  const result = await db.query("SELECT 1 FROM workspace_members WHERE workspace_id=$1 AND user_id=$2 AND role='owner'", [workspaceId, userId]);
  return !!result.rowCount;
}
export async function PATCH(request: Request, { params }: { params: Promise<{ workspaceId: string; userId: string }> }) {
  const user = await currentUser(); if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { workspaceId, userId } = await params;
  if (!(await isOwner(workspaceId, user.id))) return Response.json({ error: 'Owner access required.' }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Invalid workspace role.' }, { status: 400 });
  const result = await db.query('UPDATE workspace_members SET role=$3 WHERE workspace_id=$1 AND user_id=$2 RETURNING user_id,role', [workspaceId, userId, parsed.data.role]);
  if (!result.rowCount) return Response.json({ error: 'Member not found.' }, { status: 404 });
  return Response.json({ member: result.rows[0] });
}
export async function DELETE(_request: Request, { params }: { params: Promise<{ workspaceId: string; userId: string }> }) {
  const user = await currentUser(); if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { workspaceId, userId } = await params;
  if (!(await isOwner(workspaceId, user.id))) return Response.json({ error: 'Owner access required.' }, { status: 403 });
  try {
    await transaction(async (client) => {
      const target = await client.query('SELECT role FROM workspace_members WHERE workspace_id=$1 AND user_id=$2 FOR UPDATE', [workspaceId, userId]);
      if (!target.rowCount) throw new Error('MEMBER_NOT_FOUND');
      if (target.rows[0].role === 'owner') {
        const owners = await client.query("SELECT count(*)::int AS count FROM workspace_members WHERE workspace_id=$1 AND role='owner'", [workspaceId]);
        if (owners.rows[0].count <= 1) throw new Error('LAST_OWNER');
      }
      await client.query('DELETE FROM workspace_members WHERE workspace_id=$1 AND user_id=$2', [workspaceId, userId]);
    });
    return Response.json({ removed: true });
  } catch (error) {
    if (error instanceof Error && error.message === 'MEMBER_NOT_FOUND') return Response.json({ error: 'Member not found.' }, { status: 404 });
    if (error instanceof Error && error.message === 'LAST_OWNER') return Response.json({ error: 'A workspace must keep at least one owner.' }, { status: 409 });
    return Response.json({ error: 'Could not remove member.' }, { status: 500 });
  }
}
