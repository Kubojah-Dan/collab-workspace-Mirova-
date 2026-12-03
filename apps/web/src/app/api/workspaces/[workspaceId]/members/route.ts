import { z } from 'zod';
import { db } from '@mirova/database';
import { currentUser } from '@/lib/auth';

const addSchema = z.object({ email: z.string().email().max(254), role: z.enum(['editor', 'commenter', 'viewer', 'owner']).default('editor') });
async function workspaceRole(workspaceId: string, userId: string) {
  const result = await db.query('SELECT role FROM workspace_members WHERE workspace_id=$1 AND user_id=$2', [workspaceId, userId]);
  return result.rows[0]?.role as string | undefined;
}
export async function GET(_request: Request, { params }: { params: Promise<{ workspaceId: string }> }) {
  const user = await currentUser(); if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { workspaceId } = await params; const role = await workspaceRole(workspaceId, user.id);
  if (!role) return Response.json({ error: 'Not found' }, { status: 404 });
  const result = await db.query('SELECT u.id,u.display_name,u.auth_subject AS email,m.role FROM workspace_members m JOIN users u ON u.id=m.user_id WHERE m.workspace_id=$1 ORDER BY m.role,u.display_name', [workspaceId]);
  return Response.json({ members: result.rows, canManage: role === 'owner' });
}
export async function POST(request: Request, { params }: { params: Promise<{ workspaceId: string }> }) {
  const user = await currentUser(); if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { workspaceId } = await params;
  if (await workspaceRole(workspaceId, user.id) !== 'owner') return Response.json({ error: 'Owner access required.' }, { status: 403 });
  const parsed = addSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Enter a valid email and role.' }, { status: 400 });
  const target = await db.query('SELECT id,display_name,auth_subject AS email FROM users WHERE auth_subject=lower($1)', [parsed.data.email]);
  if (!target.rowCount) return Response.json({ error: 'That person must create a Mirova account first.' }, { status: 404 });
  await db.query('INSERT INTO workspace_members(workspace_id,user_id,role) VALUES($1,$2,$3) ON CONFLICT(workspace_id,user_id) DO UPDATE SET role=EXCLUDED.role', [workspaceId, target.rows[0].id, parsed.data.role]);
  return Response.json({ member: { ...target.rows[0], role: parsed.data.role } }, { status: 201 });
}
