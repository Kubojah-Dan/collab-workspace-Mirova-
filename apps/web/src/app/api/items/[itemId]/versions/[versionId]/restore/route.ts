import { resolveItemAccess, transaction } from '@mirova/database';
import { currentUser, jsonError } from '@/lib/auth';
import { requestRoomAction, requestRoomState } from '@/lib/sync-admin';

export async function POST(request: Request, { params }: { params: Promise<{ itemId: string; versionId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { itemId, versionId } = await params;
  const access = await resolveItemAccess(itemId, user.id);
  if (!access) return Response.json({ error: 'Not found' }, { status: 404 });
  if (access.role !== 'owner') return Response.json({ error: 'Only the owner can restore a version.' }, { status: 403 });
  const body = await request.json().catch(() => ({})) as { expectedGeneration?: number };
  if (body.expectedGeneration !== access.active_generation) return Response.json({ error: 'The item changed. Reload and retry.' }, { status: 409 });

  let frozen = false;
  try {
    const beforeState = await requestRoomState(itemId, access.active_generation, 'freeze');
    frozen = true;
    const restored = await transaction(async (client) => {
      const item = await client.query('SELECT active_generation FROM items WHERE id=$1 AND deleted_at IS NULL FOR UPDATE', [itemId]);
      if (!item.rowCount || Number(item.rows[0].active_generation) !== access.active_generation) throw new Error('GENERATION_CHANGED');
      const version = await client.query('SELECT schema_version,y_state FROM item_versions WHERE id=$1 AND item_id=$2', [versionId, itemId]);
      if (!version.rowCount) throw new Error('VERSION_NOT_FOUND');
      const nextGeneration = access.active_generation + 1;
      await client.query(
        `INSERT INTO item_versions(item_id,generation,schema_version,label,y_state,created_by)
         VALUES($1,$2,1,$3,$4,$5)`,
        [itemId, access.active_generation, `Before restore ${new Date().toISOString()}`, beforeState, user.id],
      );
      await client.query(
        `INSERT INTO item_states(item_id,generation,schema_version,y_state) VALUES($1,$2,$3,$4)`,
        [itemId, nextGeneration, Number(version.rows[0].schema_version), version.rows[0].y_state],
      );
      await client.query('UPDATE items SET active_generation=$2,updated_at=now() WHERE id=$1', [itemId, nextGeneration]);
      return { generation: nextGeneration };
    });
    await requestRoomAction(itemId, access.active_generation, 'invalidate');
    return Response.json({ restored: true, generation: restored.generation });
  } catch (error) {
    if (frozen) await requestRoomAction(itemId, access.active_generation, 'unfreeze').catch(() => undefined);
    if (error instanceof Error && error.message === 'GENERATION_CHANGED') return Response.json({ error: 'The item changed. Reload and retry.' }, { status: 409 });
    if (error instanceof Error && error.message === 'VERSION_NOT_FOUND') return Response.json({ error: 'Version not found.' }, { status: 404 });
    return jsonError(error);
  }
}
