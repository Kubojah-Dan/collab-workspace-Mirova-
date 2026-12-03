'use client';

import { IndexeddbPersistence } from 'y-indexeddb';
import { HocuspocusProvider } from '@hocuspocus/provider';
import * as Y from 'yjs';

export type OfflineRoom = { persistence: IndexeddbPersistence; provider?: HocuspocusProvider };

export async function openOfflineRoom(options: {
  accountId: string;
  itemId: string;
  generation: number;
  doc: Y.Doc;
  onProvider: (provider: HocuspocusProvider) => void;
  onError: (message: string) => void;
}) {
  const { accountId, itemId, generation, doc, onProvider, onError } = options;
  const cacheName = `mirova:${accountId}:${itemId}:g:${generation}`;
  const caches = new Set(JSON.parse(localStorage.getItem('mirova:cache-names') ?? '[]') as string[]);
  caches.add(cacheName);
  localStorage.setItem('mirova:cache-names', JSON.stringify([...caches]));
  const persistence = new IndexeddbPersistence(cacheName, doc);
  await persistence.whenSynced;
  let provider: HocuspocusProvider | undefined;
  let connecting = false;
  let staleGeneration = false;
  const connect = async () => {
    if (connecting || !navigator.onLine || staleGeneration) return;
    connecting = true;
    try {
      const response = await fetch(`/api/items/${itemId}`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ expectedGeneration: generation }),
      });
      if (response.status === 409) {
        staleGeneration = true;
        const recovery = await fetch(`/api/items/${itemId}/recoveries`, {
          method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ generation, state: Array.from(Y.encodeStateAsUpdate(doc)) }),
        });
        onError(recovery.ok ? 'This page was restored while you were offline. Your local edits were saved as a recovery copy.' : 'This page was restored while you were offline. Keep this tab open; your local edits could not be uploaded as a recovery copy.');
        return;
      }
      if (!response.ok) throw new Error('Could not authorize this page.');
      const { ticket, room } = await response.json() as { ticket: string; room: string };
      if (provider) {
        provider.setConfiguration({ token: ticket });
        await provider.sendToken();
      } else {
        provider = new HocuspocusProvider({
          url: process.env.NEXT_PUBLIC_SYNC_URL ?? 'ws://localhost:1234',
          name: room, document: doc, token: ticket,
        });
        provider.on('stateless', ({ payload }: { payload: string }) => {
          try {
            if ((JSON.parse(payload) as { type?: string }).type === 'access-changed')
              onError('Access to this page changed. Reconnection will require current permission.');
          } catch { /* Ignore unrelated stateless messages. */ }
        });
        onProvider(provider);
      }
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Unable to connect. Your local changes are saved.');
    } finally { connecting = false; }
  };
  const online = () => { void connect(); };
  window.addEventListener('online', online);
  const refresh = window.setInterval(() => { void connect(); }, 90_000);
  if (navigator.onLine) void connect();
  return {
    persistence,
    destroy: () => { window.clearInterval(refresh); window.removeEventListener('online', online); provider?.destroy(); void persistence.destroy(); },
  } satisfies OfflineRoom & { destroy: () => void };
}
