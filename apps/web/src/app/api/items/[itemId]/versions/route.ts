import { z } from 'zod';
import { db, resolveItemAccess, transaction } from '@mirova/database';
import { canEdit } from '@mirova/shared';
import { currentUser, jsonError } from '@/lib/auth';
import { requestRoomState } from '@/lib/sync-admin';

const schema = z.object({ label: z.string().trim().min(1).max(120) });

export async function GET(request: Request, { params }: { params: Promise<{ itemId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { itemId } = await params;
  const access = await resolveItemAccess(itemId, user.id);
  if (!access) return Response.json({ error: 'Not found' }, { status: 404 });
  const url = new URL(request.url);
  const limit = Math.max(1, Math.min(100, Number(url.searchParams.get('limit') ?? 30)));
  const offset = Math.max(0, Number(url.searchParams.get('offset') ?? 0));
  try {
    const result = await db.query(
      `SELECT v.id,v.label,v.generation,v.schema_version,v.created_at,u.id AS creator_id,u.display_name AS creator_name
       FROM item_versions v JOIN users u ON u.id=v.created_by
       WHERE v.item_id=$1 ORDER BY v.created_at DESC LIMIT $2 OFFSET $3`,
      [itemId, limit, offset],
    );
    return Response.json({ versions: result.rows, limit, offset });
  } catch (error) { return jsonError(error); }
}

export async function POST(request: Request, { params }: { params: Promise<{ itemId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { itemId } = await params;
  const access = await resolveItemAccess(itemId, user.id);
  if (!access) return Response.json({ error: 'Not found' }, { status: 404 });
  if (!canEdit(access.role)) return Response.json({ error: 'Only editors and owners can create checkpoints.' }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'A checkpoint label is required.' }, { status: 400 });
  try {
    const state = await requestRoomState(itemId, access.active_generation, 'checkpoint');
    const version = await transaction(async (client) => {
      const locked = await client.query('SELECT active_generation FROM items WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [itemId]);
      if (!locked.rowCount || Number(locked.rows[0].active_generation) !== access.active_generation) throw new Error('GENERATION_CHANGED');
      const result = await client.query(
        'INSERT INTO item_versions(item_id,generation,schema_version,label,y_state,created_by) VALUES($1,$2,1,$3,$4,$5) RETURNING id,label,generation,schema_version,created_at',
        [itemId, access.active_generation, parsed.data.label, state, user.id],
      );
      return result.rows[0];
    });
    return Response.json({ version }, { status: 201 });
  } catch (error) {
    if (error instanceof Error && error.message === 'GENERATION_CHANGED') return Response.json({ error: 'This item changed generations. Reload it and try again.' }, { status: 409 });
    return jsonError(error);
  }
}
