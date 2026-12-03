import { z } from 'zod';
import { db, resolveItemAccess } from '@mirova/database';
import { currentUser, jsonError } from '@/lib/auth';
import { requestRoomAction } from '@/lib/sync-admin';

const shareSchema = z.object({ email: z.string().trim().email().max(254), role: z.enum(['editor', 'commenter', 'viewer']) });

export async function GET(_request: Request, { params }: { params: Promise<{ itemId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { itemId } = await params;
  const access = await resolveItemAccess(itemId, user.id);
  if (!access) return Response.json({ error: 'Not found' }, { status: 404 });
  if (access.role !== 'owner') return Response.json({ error: 'Only owners can manage sharing.' }, { status: 403 });
  try {
    const result = await db.query(
      `SELECT a.user_id,a.role,u.display_name,u.auth_subject AS email
       FROM item_acl a JOIN users u ON u.id=a.user_id WHERE a.item_id=$1 ORDER BY u.display_name`,
      [itemId],
    );
    return Response.json({ shares: result.rows });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request, { params }: { params: Promise<{ itemId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { itemId } = await params;
  const access = await resolveItemAccess(itemId, user.id);
  if (!access) return Response.json({ error: 'Not found' }, { status: 404 });
  if (access.role !== 'owner') return Response.json({ error: 'Only owners can manage sharing.' }, { status: 403 });
  const parsed = shareSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Provide a valid email and role.' }, { status: 400 });
  try {
    const target = await db.query('SELECT id,display_name,auth_subject FROM users WHERE auth_subject=lower($1)', [parsed.data.email]);
    if (!target.rowCount) return Response.json({ error: 'That person must create a Mirova account before direct sharing.' }, { status: 404 });
    const targetUser = target.rows[0] as { id: string; display_name: string; auth_subject: string };
    if (targetUser.id === user.id) return Response.json({ error: 'You already own this item.' }, { status: 400 });
    await db.query(
      `INSERT INTO item_acl(item_id,user_id,role) VALUES($1,$2,$3)
       ON CONFLICT(item_id,user_id) DO UPDATE SET role=EXCLUDED.role`,
      [itemId, targetUser.id, parsed.data.role],
    );
    await requestRoomAction(itemId, access.active_generation, 'revoke');
    return Response.json({ share: { userId: targetUser.id, name: targetUser.display_name, email: targetUser.auth_subject, role: parsed.data.role } }, { status: 201 });
  } catch (error) { return jsonError(error); }
}
