import { createHash, randomBytes } from 'node:crypto';
import { z } from 'zod';
import { db, resolveItemAccess } from '@mirova/database';
import { currentUser, jsonError } from '@/lib/auth';

const schema = z.object({ role: z.enum(['editor', 'commenter', 'viewer']), expiresInHours: z.number().int().min(1).max(720).default(168) });

export async function POST(request: Request, { params }: { params: Promise<{ itemId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { itemId } = await params;
  const access = await resolveItemAccess(itemId, user.id);
  if (!access) return Response.json({ error: 'Not found' }, { status: 404 });
  if (access.role !== 'owner') return Response.json({ error: 'Only owners can create invitation links.' }, { status: 403 });
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Invalid invitation options.' }, { status: 400 });
  const token = randomBytes(32).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + parsed.data.expiresInHours * 3_600_000);
  try {
    await db.query('INSERT INTO invites(item_id,token_hash,role,expires_at,created_by) VALUES($1,$2,$3,$4,$5)', [itemId, tokenHash, parsed.data.role, expiresAt, user.id]);
    const origin = process.env.WEB_URL ?? new URL(request.url).origin;
    return Response.json({ inviteUrl: `${origin}/invites/${token}`, role: parsed.data.role, expiresAt }, { status: 201 });
  } catch (error) { return jsonError(error); }
}
