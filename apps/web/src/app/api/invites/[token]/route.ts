import { createHash } from 'node:crypto';
import { db, transaction } from '@mirova/database';
import { currentUser } from '@/lib/auth';
import { requestRoomAction } from '@/lib/sync-admin';

function hashToken(token: string) { return createHash('sha256').update(token).digest('hex'); }

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const result = await db.query(
    `SELECT i.role,i.expires_at,w.id AS item_id,w.title,w.kind
     FROM invites i JOIN items w ON w.id=i.item_id
     WHERE i.token_hash=$1 AND i.redeemed_at IS NULL AND i.expires_at>now() AND w.deleted_at IS NULL`,
    [hashToken(token)],
  );
  if (!result.rowCount) return Response.json({ error: 'This invitation is expired, invalid, or already used.' }, { status: 404 });
  return Response.json({ invite: result.rows[0] });
}

export async function POST(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Sign in before accepting an invitation.' }, { status: 401 });
  const { token } = await params;
  try {
    const item = await transaction(async (client) => {
      const redeemed = await client.query(
        `UPDATE invites SET redeemed_at=now()
         WHERE token_hash=$1 AND redeemed_at IS NULL AND expires_at>now()
         RETURNING item_id,role`,
        [hashToken(token)],
      );
      if (!redeemed.rowCount) throw new Error('INVITE_UNAVAILABLE');
      const invite = redeemed.rows[0] as { item_id: string; role: string };
      const target = await client.query('SELECT active_generation FROM items WHERE id=$1 AND deleted_at IS NULL', [invite.item_id]);
      if (!target.rowCount) throw new Error('ITEM_UNAVAILABLE');
      await client.query(
        `INSERT INTO item_acl(item_id,user_id,role) VALUES($1,$2,$3)
         ON CONFLICT(item_id,user_id) DO UPDATE SET role=EXCLUDED.role`,
        [invite.item_id, user.id, invite.role],
      );
      return { itemId: invite.item_id, generation: Number(target.rows[0].active_generation) };
    });
    await requestRoomAction(item.itemId, item.generation, 'revoke');
    return Response.json({ redeemed: true, itemId: item.itemId });
  } catch (error) {
    if (error instanceof Error && error.message === 'INVITE_UNAVAILABLE') return Response.json({ error: 'This invitation is expired or has already been used.' }, { status: 409 });
    if (error instanceof Error && error.message === 'ITEM_UNAVAILABLE') return Response.json({ error: 'The item is no longer available.' }, { status: 404 });
    return Response.json({ error: 'Could not redeem this invitation.' }, { status: 500 });
  }
}
