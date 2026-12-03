import { z } from 'zod';
import { db, resolveItemAccess } from '@mirova/database';
import { currentUser, jsonError } from '@/lib/auth';
import { requestRoomAction } from '@/lib/sync-admin';

const schema = z.object({ role: z.enum(['editor', 'commenter', 'viewer']) });
async function ownerAccess(itemId: string, userId: string) {
  const access = await resolveItemAccess(itemId, userId);
  return access?.role === 'owner' ? access : null;
}

export async function PATCH(request: Request, { params }: { params: Promise<{ itemId: string; userId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { itemId, userId } = await params;
  const access = await ownerAccess(itemId, user.id);
  if (!access) return Response.json({ error: 'Not found or owner access required.' }, { status: 404 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Invalid role.' }, { status: 400 });
  try {
    const result = await db.query('UPDATE item_acl SET role=$3 WHERE item_id=$1 AND user_id=$2 RETURNING user_id,role', [itemId, userId, parsed.data.role]);
    if (!result.rowCount) return Response.json({ error: 'Direct share not found.' }, { status: 404 });
    await requestRoomAction(itemId, access.active_generation, 'revoke');
    return Response.json({ share: result.rows[0], accessChanged: true });
  } catch (error) { return jsonError(error); }
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ itemId: string; userId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { itemId, userId } = await params;
  const access = await ownerAccess(itemId, user.id);
  if (!access) return Response.json({ error: 'Not found or owner access required.' }, { status: 404 });
  try {
    const result = await db.query('DELETE FROM item_acl WHERE item_id=$1 AND user_id=$2 RETURNING user_id', [itemId, userId]);
    if (!result.rowCount) return Response.json({ error: 'Direct share not found.' }, { status: 404 });
    await requestRoomAction(itemId, access.active_generation, 'revoke');
    return Response.json({ removed: true, accessChanged: true });
  } catch (error) { return jsonError(error); }
}
