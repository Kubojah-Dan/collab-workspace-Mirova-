import * as Y from 'yjs';
import { yDocToProsemirrorJSON } from 'y-prosemirror';
import { db, resolveItemAccess } from '@mirova/database';
import { currentUser, jsonError } from '@/lib/auth';

export async function GET(_request: Request, { params }: { params: Promise<{ itemId: string; versionId: string }> }) {
  const user = await currentUser();
  if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });
  const { itemId, versionId } = await params;
  const access = await resolveItemAccess(itemId, user.id);
  if (!access) return Response.json({ error: 'Not found' }, { status: 404 });
  try {
    const result = await db.query(
      `SELECT id,label,generation,schema_version,y_state,created_at FROM item_versions WHERE id=$1 AND item_id=$2`,
      [versionId, itemId],
    );
    if (!result.rowCount) return Response.json({ error: 'Version not found' }, { status: 404 });
    const row = result.rows[0] as { id: string; label: string; generation: number; schema_version: number; y_state: Buffer; created_at: Date };
    const document = new Y.Doc();
    try {
      Y.applyUpdate(document, new Uint8Array(row.y_state));
      const preview = access.kind === 'document'
        ? { type: 'document', content: yDocToProsemirrorJSON(document, 'body') }
        : { type: 'whiteboard', shapes: readBoardPreview(document) };
      return Response.json({ version: { id: row.id, label: row.label, generation: row.generation, schemaVersion: row.schema_version, createdAt: row.created_at }, preview });
    } finally { document.destroy(); }
  } catch (error) { return jsonError(error); }
}

function readBoardPreview(document: Y.Doc) {
  const shapes = document.getMap<Y.Map<unknown>>('shapes');
  const result: Array<Record<string, unknown>> = [];
  shapes.forEach((shape, id) => {
    const text = shape.get('text');
    const points = shape.get('points');
    result.push({
      id,
      kind: shape.get('kind'),
      transform: shape.get('transform'),
      fill: shape.get('fill'),
      stroke: shape.get('stroke'),
      text: text instanceof Y.Text ? text.toString() : undefined,
      points: points instanceof Y.Array ? points.toArray() : [],
      orderKey: shape.get('orderKey'),
    });
  });
  return result.sort((a, b) => String(a.orderKey).localeCompare(String(b.orderKey)));
}
