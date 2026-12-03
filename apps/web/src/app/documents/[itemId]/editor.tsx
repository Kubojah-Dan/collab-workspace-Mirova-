'use client';
import { useEffect, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Underline from '@tiptap/extension-underline';
import Placeholder from '@tiptap/extension-placeholder';
import Collaboration from '@tiptap/extension-collaboration';
import CollaborationCaret from '@tiptap/extension-collaboration-caret';
import { HocuspocusProvider } from '@hocuspocus/provider';
import * as Y from 'yjs';
import { absolutePositionToRelativePosition, ySyncPluginKey } from 'y-prosemirror';
import CommentsPanel, { type CommentAnchor } from '@/components/comments-panel';
import { openOfflineRoom } from '@/lib/offline-room';

type State = 'connecting' | 'connected' | 'offline' | 'error';
type Collaborator = { id: number; name: string; color: string };
export default function DocumentEditor({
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
  role: 'owner' | 'editor' | 'commenter' | 'viewer';
}) {
  const canEdit = role === 'owner' || role === 'editor';
  const [ydoc] = useState(() => new Y.Doc());
  const [provider, setProvider] = useState<HocuspocusProvider | null>(null);
  const [status, setStatus] = useState<State>('connecting');
  const [error, setError] = useState('');
  const [collaborators, setCollaborators] = useState<Collaborator[]>([]);
  useEffect(() => {
    let active = true;
    let offlineRoom: Awaited<ReturnType<typeof openOfflineRoom>> | undefined;
    void (async () => {
      try {
        offlineRoom = await openOfflineRoom({
          accountId, itemId, generation, doc: ydoc,
          onError: (message) => { setError(message); setStatus('offline'); },
          onProvider: (current) => {
            if (!active) { current.destroy(); return; }
            current.on('awarenessChange', refreshPresence);
            current.on('status', ({ status: s }: { status: string }) => setStatus(s === 'connected' ? 'connected' : 'offline'));
            current.on('synced', ({ state }: { state: boolean }) => { if (state) setStatus('connected'); });
            setProvider(current);
          },
        });
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Unable to connect');
        setStatus('error');
      }
    })();
    const refreshPresence = ({ states }: { states: { clientId: number; user?: { name?: string; color?: string } }[] }) =>
      setCollaborators(states.map((s) => ({ id: s.clientId, name: s.user?.name ?? 'Collaborator', color: s.user?.color ?? '#66896e' })));
    return () => {
      active = false;
      offlineRoom?.destroy();
      ydoc.destroy();
    };
  }, [accountId, generation, itemId, ydoc]);
  const editor = useEditor(
    {
      immediatelyRender: false,
      editable: canEdit,
      extensions: [
        StarterKit.configure({ undoRedo: false }),
        Underline,
        Placeholder.configure({
          placeholder: 'A good idea has to start somewhere…',
        }),
        Collaboration.configure({ document: ydoc, field: 'body' }),
        ...(provider
          ? [
              CollaborationCaret.configure({
                provider,
                user: { name: displayName, color: '#66896e' },
              }),
            ]
          : []),
      ],
      editorProps: { attributes: { class: 'editor', spellcheck: 'false' } },
      onUpdate: ({ editor: e }) => {
        if (e.isEditable) {
        }
      },
    },
    [provider, ydoc, displayName, canEdit],
  );
  const getCommentAnchor = (): CommentAnchor => {
    if (!editor) return { anchorType: 'unanchored', anchorData: {} };
    const selection = editor.state.selection;
    if (selection.empty) return { anchorType: 'unanchored', anchorData: {} };
    const syncState = ySyncPluginKey.getState(editor.state) as { binding?: { mapping: Map<Y.AbstractType<unknown>, unknown> } } | undefined;
    const fragment = ydoc.getXmlFragment('body');
    const start = syncState?.binding ? absolutePositionToRelativePosition(selection.from, fragment, syncState.binding.mapping as never) : null;
    const end = syncState?.binding ? absolutePositionToRelativePosition(selection.to, fragment, syncState.binding.mapping as never) : null;
    const quote = editor.state.doc.textBetween(selection.from, selection.to, ' ').slice(0, 10000);
    return {
      anchorType: 'document',
      anchorData: {
        generation,
        start: start ? toBase64(Y.encodeRelativePosition(start)) : null,
        end: end ? toBase64(Y.encodeRelativePosition(end)) : null,
      },
      quotedText: quote,
    };
  };
  return (
    <main>
      <div className="toolbar">
        <button disabled={!canEdit} onClick={() => editor?.chain().focus().toggleBold().run()}>
          <b>B</b>
        </button>
        <button disabled={!canEdit} onClick={() => editor?.chain().focus().toggleItalic().run()}>
          <i>I</i>
        </button>
        <button disabled={!canEdit} onClick={() => editor?.chain().focus().toggleUnderline().run()}>
          <u>U</u>
        </button>
        <button disabled={!canEdit} onClick={() => editor?.chain().focus().toggleStrike().run()}>
          <s>S</s>
        </button>
        <button
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 1 }).run()
          }
        >
          H1
        </button>
        <button
          onClick={() =>
            editor?.chain().focus().toggleHeading({ level: 2 }).run()
          }
        >
          H2
        </button>
        <button
          onClick={() => editor?.chain().focus().toggleBulletList().run()}
        >
          • List
        </button>
        <button
          onClick={() => editor?.chain().focus().toggleOrderedList().run()}
        >
          1. List
        </button>
        <button
          onClick={() => editor?.chain().focus().toggleBlockquote().run()}
        >
          Quote
        </button>
        <button onClick={() => editor?.chain().focus().undo().run()}>↶</button>
        <button onClick={() => editor?.chain().focus().redo().run()}>↷</button>
      </div>
      <div
        style={{
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          gap: 8,
          padding: 12,
          fontSize: 13,
        }}
      >
        <span
          style={{
            width: 8,
            height: 8,
            borderRadius: 9,
            background:
              status === 'connected'
                ? '#5a976a'
                : status === 'error'
                  ? '#be6258'
                  : '#d1aa55',
          }}
        />
        <span className="muted">
          {status === 'connected'
            ? 'Connected'
            : status === 'connecting'
              ? 'Connecting to your team…'
              : status === 'offline'
                ? 'Reconnecting…'
                : 'Connection error'}
        </span>
        <span className="muted">· Generation {generation}</span>
        <div style={{ display: 'flex', marginLeft: 8 }}>
          {collaborators.slice(0, 5).map((person) => (
            <span
              key={person.id}
              title={person.name}
              style={{
                width: 25,
                height: 25,
                borderRadius: 20,
                marginLeft: -5,
                border: '2px solid white',
                background: person.color,
                color: 'white',
                display: 'grid',
                placeItems: 'center',
                fontSize: 10,
                fontWeight: 700,
              }}
            >
              {person.name.slice(0, 1).toUpperCase()}
            </span>
          ))}
        </div>
        {error && <span style={{ color: '#a33' }}>{error}</span>}
      </div>
      <EditorContent editor={editor} />
      <CommentsPanel itemId={itemId} getAnchor={getCommentAnchor} />
    </main>
  );
}

function toBase64(bytes: Uint8Array) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
