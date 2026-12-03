'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Circle, Group, Layer, Line, Rect, Stage, Text } from 'react-konva';
import type Konva from 'konva';
import type { HocuspocusProvider } from '@hocuspocus/provider';
import * as Y from 'yjs';
import CommentsPanel from '@/components/comments-panel';

type Tool = 'select' | 'pan' | 'rect' | 'sticky' | 'pen';
type Transform = {
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
};
type ShapeKind = 'rect' | 'sticky' | 'pen';
type BoardShape = {
  id: string;
  kind: ShapeKind;
  transform: Transform;
  fill: string;
  stroke: string;
  strokeWidth: number;
  text?: Y.Text | undefined;
  points: number[];
};
type Cursor = { id: number; x: number; y: number; name: string; color: string };

const LOCAL_ORIGIN = { local: true };
const COLORS = {
  ink: '#313831',
  paper: '#fff5c9',
  board: '#f7f8f4',
  accent: '#56745d',
};
const initialTransform = (
  x: number,
  y: number,
  width: number,
  height: number,
): Transform => ({ x, y, width, height, rotation: 0 });

function getShapes(root: Y.Map<Y.Map<unknown>>): BoardShape[] {
  const result: BoardShape[] = [];
  root.forEach((value, id) => {
    const transform = value.get('transform') as Transform | undefined;
    const kind = value.get('kind') as ShapeKind | undefined;
    if (!transform || !kind) return;
    const pointsType = value.get('points');
    result.push({
      id,
      kind,
      transform,
      fill: String(value.get('fill') ?? COLORS.paper),
      stroke: String(value.get('stroke') ?? COLORS.ink),
      strokeWidth: Number(value.get('strokeWidth') ?? 2),
      text:
        value.get('text') instanceof Y.Text
          ? (value.get('text') as Y.Text)
          : undefined,
      points:
        pointsType instanceof Y.Array
          ? (pointsType as Y.Array<number>).toArray()
          : [],
    });
  });
  return result.sort((left, right) =>
    String(root.get(left.id)?.get('orderKey') ?? left.id).localeCompare(
      String(root.get(right.id)?.get('orderKey') ?? right.id),
    ),
  );
}

function putShape(root: Y.Map<Y.Map<unknown>>, shape: Omit<BoardShape, 'id'>) {
  const ydoc = root.doc;
  const id = crypto.randomUUID();
  const entry = new Y.Map<unknown>();
  entry.set('kind', shape.kind);
  entry.set('transform', shape.transform);
  entry.set('fill', shape.fill);
  entry.set('stroke', shape.stroke);
  entry.set('strokeWidth', shape.strokeWidth);
  entry.set('orderKey', `${Date.now()}-${id}`);
  if (shape.text) entry.set('text', shape.text);
  if (shape.points.length) {
    const points = new Y.Array<number>();
    points.insert(0, shape.points);
    entry.set('points', points);
  }
  ydoc?.transact(() => root.set(id, entry), LOCAL_ORIGIN);
  return id;
}

export default function WhiteboardCanvas({
  itemId,
  doc,
  provider,
  canEdit,
  displayName,
}: {
  itemId: string;
  doc: Y.Doc;
  provider: HocuspocusProvider;
  canEdit: boolean;
  displayName: string;
}) {
  const root = useMemo(
    () => doc.getMap<Y.Map<unknown>>('shapes') as Y.Map<Y.Map<unknown>>,
    [doc],
  );
  const undo = useMemo(
    () =>
      new Y.UndoManager(root, {
        trackedOrigins: new Set([LOCAL_ORIGIN]),
        captureTimeout: 0,
      }),
    [root],
  );
  const stageRef = useRef<Konva.Stage>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const strokeStart = useRef<{ x: number; y: number } | null>(null);
  const strokePoints = useRef<number[]>([]);
  const [shapes, setShapes] = useState<BoardShape[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [tool, setTool] = useState<Tool>('select');
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [size, setSize] = useState({ width: 900, height: 650 });
  const [draft, setDraft] = useState<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const [penPreview, setPenPreview] = useState<number[]>([]);
  const [cursors, setCursors] = useState<Cursor[]>([]);
  const [lastPointer, setLastPointer] = useState({ x: 0, y: 0 });

  useEffect(() => {
    const refresh = () => {
      const next = getShapes(root);
      setShapes(next);
      setSelectedId((current) =>
        current && !root.has(current) ? null : current,
      );
      setEditingId((current) =>
        current && !root.has(current) ? null : current,
      );
    };
    refresh();
    root.observeDeep(refresh);
    return () => root.unobserveDeep(refresh);
  }, [root]);

  useEffect(() => {
    const element = hostRef.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry)
        setSize({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const refreshCursors = useCallback(() => {
    const awareness = provider.awareness;
    if (!awareness) return;
    const next: Cursor[] = [];
    awareness.getStates().forEach((state, id) => {
      if (id === awareness.clientID || !state.cursor) return;
      next.push({
        id,
        x: Number(state.cursor.x),
        y: Number(state.cursor.y),
        name: String(state.user?.name ?? 'Collaborator'),
        color: String(state.user?.color ?? COLORS.accent),
      });
    });
    setCursors(next);
  }, [provider]);

  useEffect(() => {
    const awareness = provider.awareness;
    if (!awareness) return;
    awareness.on('change', refreshCursors);
    refreshCursors();
    return () => awareness.off('change', refreshCursors);
  }, [provider, refreshCursors]);

  const worldPoint = useCallback(() => {
    const position = stageRef.current?.getPointerPosition();
    return position
      ? { x: (position.x - pan.x) / zoom, y: (position.y - pan.y) / zoom }
      : null;
  }, [pan, zoom]);

  const onPointerMove = useCallback(() => {
    const point = worldPoint();
    if (!point) return;
    setLastPointer(point);
    provider.awareness?.setLocalStateField('cursor', point);
    if (tool === 'pen' && strokeStart.current) {
      strokePoints.current.push(
        point.x - strokeStart.current.x,
        point.y - strokeStart.current.y,
      );
      setPenPreview([...strokePoints.current]);
    } else if (tool === 'rect' && strokeStart.current) {
      const start = strokeStart.current;
      setDraft({
        x: Math.min(start.x, point.x),
        y: Math.min(start.y, point.y),
        width: Math.abs(point.x - start.x),
        height: Math.abs(point.y - start.y),
      });
    }
  }, [provider, tool, worldPoint]);

  const onPointerDown = useCallback(() => {
    if (!canEdit) return;
    const point = worldPoint();
    if (!point) return;
    if (tool === 'rect' || tool === 'pen') {
      strokeStart.current = point;
      if (tool === 'pen') {
        strokePoints.current = [0, 0];
        setPenPreview([0, 0]);
      }
      if (tool === 'rect')
        setDraft({ x: point.x, y: point.y, width: 0, height: 0 });
    } else if (tool === 'sticky') {
      const text = new Y.Text();
      const id = putShape(root, {
        kind: 'sticky',
        transform: initialTransform(point.x, point.y, 210, 145),
        fill: COLORS.paper,
        stroke: '#e2d79f',
        strokeWidth: 1,
        text,
        points: [],
      });
      setSelectedId(id);
      setEditingId(id);
      setTool('select');
    } else if (tool === 'select') {
      setSelectedId(null);
      setEditingId(null);
    }
  }, [canEdit, root, tool, worldPoint]);

  const onPointerUp = useCallback(() => {
    const start = strokeStart.current;
    const point = worldPoint();
    if (!start || !point || !canEdit) {
      strokeStart.current = null;
      return;
    }
    if (tool === 'rect') {
      const x = Math.min(start.x, point.x);
      const y = Math.min(start.y, point.y);
      const width = Math.max(12, Math.abs(point.x - start.x));
      const height = Math.max(12, Math.abs(point.y - start.y));
      const id = putShape(root, {
        kind: 'rect',
        transform: initialTransform(x, y, width, height),
        fill: '#e8efe8',
        stroke: COLORS.ink,
        strokeWidth: 2,
        points: [],
      });
      setSelectedId(id);
      setDraft(null);
    }
    if (tool === 'pen' && strokePoints.current.length >= 4) {
      const id = putShape(root, {
        kind: 'pen',
        transform: initialTransform(start.x, start.y, 0, 0),
        fill: 'transparent',
        stroke: COLORS.ink,
        strokeWidth: 3,
        points: strokePoints.current,
      });
      setSelectedId(id);
      strokePoints.current = [];
      setPenPreview([]);
    }
    strokeStart.current = null;
  }, [canEdit, root, tool, worldPoint]);

  const changeTransform = useCallback(
    (id: string, transform: Transform) => {
      const shape = root.get(id);
      if (!shape || !canEdit) return;
      doc.transact(() => shape.set('transform', transform), LOCAL_ORIGIN);
    },
    [canEdit, doc, root],
  );

  const removeSelected = useCallback(() => {
    if (!canEdit || !selectedId || !root.has(selectedId)) return;
    doc.transact(() => root.delete(selectedId), LOCAL_ORIGIN);
    setSelectedId(null);
    setEditingId(null);
  }, [canEdit, doc, root, selectedId]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (
        target.isContentEditable ||
        ['INPUT', 'TEXTAREA'].includes(target.tagName)
      )
        return;
      if ((event.key === 'Delete' || event.key === 'Backspace') && selectedId)
        removeSelected();
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) undo.redo();
        else undo.undo();
      }
      if (event.key === 'Escape') {
        setEditingId(null);
        setTool('select');
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [removeSelected, selectedId, undo]);

  const editing = editingId
    ? shapes.find((shape) => shape.id === editingId)
    : undefined;
  const editingText = editing?.text;

  return (
    <div className="whiteboard-workspace">
      <div
        className="board-toolbar"
        role="toolbar"
        aria-label="Whiteboard tools"
      >
        <button
          className={tool === 'select' ? 'active' : ''}
          onClick={() => setTool('select')}
          title="Select (V)"
        >
          ↖ Select
        </button>
        <button
          className={tool === 'pan' ? 'active' : ''}
          onClick={() => setTool('pan')}
          title="Pan (H)"
        >
          ✋ Pan
        </button>
        <span className="toolbar-divider" />
        <button
          className={tool === 'rect' ? 'active' : ''}
          disabled={!canEdit}
          onClick={() => setTool('rect')}
          title="Rectangle"
        >
          ▭ Rectangle
        </button>
        <button
          className={tool === 'sticky' ? 'active' : ''}
          disabled={!canEdit}
          onClick={() => setTool('sticky')}
          title="Sticky note"
        >
          ▤ Sticky
        </button>
        <button
          className={tool === 'pen' ? 'active' : ''}
          disabled={!canEdit}
          onClick={() => setTool('pen')}
          title="Pen"
        >
          ／ Pen
        </button>
        <span className="toolbar-divider" />
        <button
          onClick={() =>
            setZoom((value) => Math.max(0.25, Math.min(2.5, value / 1.2)))
          }
          aria-label="Zoom out"
        >
          −
        </button>
        <span className="zoom-label">{Math.round(zoom * 100)}%</span>
        <button
          onClick={() =>
            setZoom((value) => Math.max(0.25, Math.min(2.5, value * 1.2)))
          }
          aria-label="Zoom in"
        >
          +
        </button>
        <button
          disabled={!canEdit || !selectedId}
          onClick={removeSelected}
          title="Delete selected"
        >
          ⌫
        </button>
        <span className="toolbar-spacer" />
        <button disabled={!canEdit} onClick={() => undo.undo()} title="Undo">
          ↶
        </button>
        <button disabled={!canEdit} onClick={() => undo.redo()} title="Redo">
          ↷
        </button>
        <span className="muted board-tool-hint">
          {canEdit ? 'Edits sync live' : 'Read only'}
        </span>
      </div>

      <div className="board-canvas-wrap" ref={hostRef}>
        <Stage
          ref={stageRef}
          width={size.width}
          height={size.height}
          x={pan.x}
          y={pan.y}
          scaleX={zoom}
          scaleY={zoom}
          draggable={tool === 'pan'}
          onDragMove={(event) =>
            setPan({ x: event.target.x(), y: event.target.y() })
          }
          onDragEnd={(event) =>
            setPan({ x: event.target.x(), y: event.target.y() })
          }
          onMouseDown={(event) => {
            if (event.target === event.target.getStage()) onPointerDown();
          }}
          onMouseMove={onPointerMove}
          onMouseUp={onPointerUp}
          onTouchStart={(event) => {
            if (event.target === event.target.getStage()) onPointerDown();
          }}
          onTouchMove={onPointerMove}
          onTouchEnd={onPointerUp}
          onWheel={(event) => {
            event.evt.preventDefault();
            const stage = stageRef.current;
            const pointer = stage?.getPointerPosition();
            if (!pointer) return;
            const nextZoom = Math.max(
              0.25,
              Math.min(2.5, zoom * (event.evt.deltaY > 0 ? 0.9 : 1.1)),
            );
            const world = {
              x: (pointer.x - pan.x) / zoom,
              y: (pointer.y - pan.y) / zoom,
            };
            setZoom(nextZoom);
            setPan({
              x: pointer.x - world.x * nextZoom,
              y: pointer.y - world.y * nextZoom,
            });
          }}
          style={{
            background: COLORS.board,
            cursor:
              tool === 'pan'
                ? 'grab'
                : tool === 'pen'
                  ? 'crosshair'
                  : 'default',
          }}
        >
          <Layer>
            <Rect
              x={-50000}
              y={-50000}
              width={100000}
              height={100000}
              fill={COLORS.board}
              listening={false}
            />
            {shapes.map((shape) => {
              const selected = selectedId === shape.id;
              const transform = shape.transform;
              const dragProps = {
                draggable: canEdit && tool === 'select',
                onClick: (event: Konva.KonvaEventObject<MouseEvent>) => {
                  event.cancelBubble = true;
                  setSelectedId(shape.id);
                },
                onTap: () => setSelectedId(shape.id),
                onDragEnd: (event: Konva.KonvaEventObject<DragEvent>) => {
                  if (!root.has(shape.id)) return;
                  const node = event.target;
                  changeTransform(shape.id, {
                    ...transform,
                    x: node.x(),
                    y: node.y(),
                  });
                },
              };
              return (
                <Group
                  key={shape.id}
                  x={transform.x}
                  y={transform.y}
                  rotation={transform.rotation}
                  {...dragProps}
                  onDblClick={() =>
                    shape.kind === 'sticky' && setEditingId(shape.id)
                  }
                >
                  {shape.kind === 'rect' && (
                    <Rect
                      width={transform.width}
                      height={transform.height}
                      fill={shape.fill}
                      stroke={selected ? COLORS.accent : shape.stroke}
                      strokeWidth={selected ? 3 : shape.strokeWidth}
                      cornerRadius={3}
                    />
                  )}
                  {shape.kind === 'sticky' && (
                    <>
                      <Rect
                        width={transform.width}
                        height={transform.height}
                        fill={shape.fill}
                        stroke={selected ? COLORS.accent : shape.stroke}
                        strokeWidth={selected ? 3 : shape.strokeWidth}
                        shadowColor="#333"
                        shadowBlur={9}
                        shadowOpacity={0.12}
                        shadowOffset={{ x: 0, y: 3 }}
                      />
                      <Text
                        text={shape.text?.toString() || 'Double-click to write'}
                        x={14}
                        y={12}
                        width={transform.width - 28}
                        height={transform.height - 24}
                        fontSize={16}
                        lineHeight={1.4}
                        fill="#3a3e35"
                        listening={false}
                      />
                    </>
                  )}
                  {shape.kind === 'pen' && (
                    <Line
                      points={shape.points}
                      stroke={selected ? COLORS.accent : shape.stroke}
                      strokeWidth={shape.strokeWidth}
                      lineCap="round"
                      lineJoin="round"
                      hitStrokeWidth={18}
                    />
                  )}
                </Group>
              );
            })}
            {draft && (
              <Rect
                {...draft}
                fill="#dce8dd"
                opacity={0.55}
                stroke={COLORS.accent}
                dash={[6, 4]}
                listening={false}
              />
            )}
            {penPreview.length > 3 && (
              <Group
                x={strokeStart.current?.x ?? 0}
                y={strokeStart.current?.y ?? 0}
              >
                <Line
                  points={penPreview}
                  stroke={COLORS.ink}
                  strokeWidth={3}
                  lineCap="round"
                  lineJoin="round"
                  listening={false}
                />
              </Group>
            )}
            {cursors.map((cursor) => (
              <Group
                key={cursor.id}
                x={cursor.x}
                y={cursor.y}
                listening={false}
              >
                <Circle
                  radius={5}
                  fill={cursor.color}
                  stroke="white"
                  strokeWidth={1.5}
                />
                <Text
                  x={9}
                  y={-8}
                  text={cursor.name}
                  fontSize={12}
                  fill={cursor.color}
                  padding={4}
                />
              </Group>
            ))}
          </Layer>
        </Stage>

        {editing && editingText && (
          <textarea
            className="sticky-editor"
            aria-label="Sticky note text"
            autoFocus
            value={editingText.toString()}
            style={{
              left: pan.x + editing.transform.x * zoom + 12 * zoom,
              top: pan.y + editing.transform.y * zoom + 10 * zoom,
              width: Math.max(100, (editing.transform.width - 24) * zoom),
              height: Math.max(60, (editing.transform.height - 20) * zoom),
              fontSize: 16 * zoom,
            }}
            onChange={(event) => {
              const next = event.target.value;
              doc.transact(() => {
                editingText.delete(0, editingText.length);
                if (next) editingText.insert(0, next);
              }, LOCAL_ORIGIN);
            }}
            onBlur={() => setEditingId(null)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                event.currentTarget.blur();
                setEditingId(null);
              }
              event.stopPropagation();
            }}
          />
        )}
        <div className="board-comments"><CommentsPanel itemId={itemId} getAnchor={() => selectedId ? { anchorType: 'shape', anchorData: { shapeId: selectedId } } : { anchorType: 'canvas', anchorData: { x: lastPointer.x, y: lastPointer.y } }} /></div>
      </div>
    </div>
  );
}
