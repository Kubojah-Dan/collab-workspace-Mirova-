'use client';

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { HocuspocusProvider } from '@hocuspocus/provider';
import * as Y from 'yjs';
import { openOfflineRoom } from '@/lib/offline-room';

const WhiteboardCanvas = dynamic(() => import('./canvas'), {
  ssr: false,
  loading: () => <div className="board-loading">Opening your canvas…</div>,
});

type ConnectionState = 'connecting' | 'connected' | 'offline' | 'error';

export default function Whiteboard({
  itemId,
  title,
  displayName,
  accountId,
  generation,
  role,
}: {
  itemId: string;
  title: string;
  displayName: string;
  accountId: string;
  generation: number;
  role: string;
}) {
  const [doc] = useState(() => new Y.Doc());
  const [provider, setProvider] = useState<HocuspocusProvider | null>(null);
  const [status, setStatus] = useState<ConnectionState>('connecting');
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    let offlineRoom: Awaited<ReturnType<typeof openOfflineRoom>> | undefined;

    void (async () => {
      try {
        offlineRoom = await openOfflineRoom({
          accountId, itemId, generation, doc,
          onError: (message) => { setError(message); setStatus('offline'); },
          onProvider: (roomProvider) => {
            if (!active) { roomProvider.destroy(); return; }
            roomProvider.awareness?.setLocalStateField('user', { name: displayName, color: '#66896e' });
            roomProvider.on('status', ({ status: next }: { status: string }) => setStatus(next === 'connected' ? 'connected' : 'offline'));
            roomProvider.on('synced', ({ state }: { state: boolean }) => { if (state) setStatus('connected'); });
            setProvider(roomProvider);
          },
        });
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Unable to connect.');
        setStatus('error');
      }
    })();

    return () => {
      active = false;
      offlineRoom?.destroy();
      doc.destroy();
    };
  }, [accountId, displayName, doc, generation, itemId]);

  return (
    <main className="whiteboard-shell">
      <div className="whiteboard-status">
        <span className={`status-dot ${status}`} />
        <span>
          {status === 'connected'
            ? 'Connected'
            : status === 'connecting'
              ? 'Connecting…'
              : status === 'offline'
                ? 'Reconnecting…'
                : 'Connection error'}
        </span>
        <span className="muted">
          · {generation} · {role}
        </span>
        <span className="sr-only">{title}</span>
        {error && <span className="whiteboard-error">{error}</span>}
      </div>
      {provider ? (
        <WhiteboardCanvas
          itemId={itemId}
          doc={doc}
          provider={provider}
          canEdit={role === 'owner' || role === 'editor'}
          displayName={displayName}
        />
      ) : (
        <div className="board-loading">Preparing your canvas…</div>
      )}
    </main>
  );
}
