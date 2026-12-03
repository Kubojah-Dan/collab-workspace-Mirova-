type RoomAction = 'checkpoint' | 'freeze' | 'unfreeze' | 'invalidate' | 'revoke';

function internalBaseUrl() {
  return process.env.SYNC_INTERNAL_URL ?? `http://localhost:${process.env.SYNC_PORT ?? '1234'}`;
}

export async function requestRoomState(itemId: string, generation: number, action: 'checkpoint' | 'freeze') {
  const result = await requestRoomAction(itemId, generation, action);
  if (typeof result.state !== 'string') throw new Error('Sync service returned no room snapshot');
  return Buffer.from(result.state, 'base64');
}

export async function requestRoomAction(itemId: string, generation: number, action: RoomAction) {
  const secret = process.env.SYNC_SECRET;
  if (!secret) throw new Error('Sync service authentication is not configured');
  const response = await fetch(
    `${internalBaseUrl()}/internal/items/${itemId}/generations/${generation}/${action}`,
    { method: 'POST', headers: { authorization: `Bearer ${secret}` }, cache: 'no-store' },
  );
  const body = (await response.json().catch(() => ({}))) as { state?: string; error?: string };
  if (!response.ok) throw new Error(body.error ?? `Sync service request failed (${response.status})`);
  return body;
}
