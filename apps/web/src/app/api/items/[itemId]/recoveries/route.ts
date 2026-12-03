import { z } from 'zod';
import { db, resolveItemAccess } from '@mirova/database';
import { currentUser } from '@/lib/auth';

const schema = z.object({
  generation: z.number().int().positive(),
  state: z.array(z.number().int().min(0).max(255)).min(1).max(20_000_000),
});

export async function GET(_request: Request, { params }: { params: Promise<{ itemId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { itemId } = await params;
  const access = await resolveItemAccess(itemId, user.id);
  if (!access) return Response.json({ error: 'Not found' }, { status: 404 });
  const result = await db.query(
    `SELECT id,generation,label,created_at FROM recovery_copies
     WHERE item_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT 20`,
    [itemId, user.id],
  );
  return Response.json({ recoveries: result.rows });
}

export async function POST(request: Request, { params }: { params: Promise<{ itemId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { itemId } = await params;
  const access = await resolveItemAccess(itemId, user.id);
  if (!access) return Response.json({ error: 'Not found' }, { status: 404 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Invalid recovery state.' }, { status: 400 });
  if (parsed.data.generation >= access.active_generation)
    return Response.json({ error: 'Recovery copies are only accepted from an older generation.' }, { status: 409 });
  const result = await db.query(
    `INSERT INTO recovery_copies(item_id,user_id,generation,y_state)
     VALUES($1,$2,$3,$4) RETURNING id,generation,label,created_at`,
    [itemId, user.id, parsed.data.generation, Buffer.from(parsed.data.state)],
  );
  return Response.json({ recovery: result.rows[0] }, { status: 201 });
}
