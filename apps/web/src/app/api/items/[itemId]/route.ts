import { currentUser } from '@/lib/auth';
import { resolveItemAccess, type AccessRole } from '@mirova/database';
import { SignJWT } from 'jose';
import { canEdit, roomName } from '@mirova/shared';
const secret = () => {
  const s = process.env.SYNC_SECRET;
  if (!s || s.length < 32)
    throw new Error('SYNC_SECRET must contain at least 32 characters');
  return new TextEncoder().encode(s);
};
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ itemId: string }> },
) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { itemId } = await params;
  const item = await resolveItemAccess(itemId, user.id);
  if (!item)
    return Response.json({ error: 'Not found' }, { status: 404 });
  return Response.json({ item });
}
export async function POST(
  request: Request,
  { params }: { params: Promise<{ itemId: string }> },
) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { itemId } = await params;
  const item = await resolveItemAccess(itemId, user.id);
  if (!item)
    return Response.json({ error: 'Not found' }, { status: 404 });
  const body = await request.json().catch(() => ({})) as { expectedGeneration?: unknown };
  if (body.expectedGeneration !== undefined && Number(body.expectedGeneration) !== item.active_generation) {
    return Response.json({ error: 'This item was restored while you were offline.', generation: item.active_generation }, { status: 409 });
  }
  const ticket = await new SignJWT({
    itemId: item.id,
    generation: item.active_generation,
    role: item.role as AccessRole,
    name: user.displayName,
    email: user.email,
    kind: item.kind,
    title: item.title,
  })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(user.id)
    .setAudience('mirova-sync')
    .setIssuedAt()
    .setExpirationTime('2m')
    .sign(secret());
  return Response.json({
    ticket,
    room: roomName(item.id, item.active_generation),
    role: item.role,
    expiresIn: 120,
  });
}
