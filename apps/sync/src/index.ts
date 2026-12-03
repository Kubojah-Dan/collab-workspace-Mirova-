import { Server } from '@hocuspocus/server';
import { db, resolveItemAccess } from '@mirova/database';
import { canEdit, roomName, type Role } from '@mirova/shared';
import { jwtVerify } from 'jose';
import * as Y from 'yjs';
import { timingSafeEqual } from 'node:crypto';

const syncSecretValue = process.env.SYNC_SECRET;
if (!syncSecretValue || syncSecretValue.length < 32) {
  throw new Error('SYNC_SECRET must contain at least 32 characters');
}
const syncSecret = new TextEncoder().encode(syncSecretValue);
const port = Number(process.env.SYNC_PORT ?? 1234);
const frozenRooms = new Set<string>();
const writes = new Map<string, Promise<void>>();
const roomPattern = /^item:([0-9a-f-]{36}):g:(\d+)$/i;

function parseRoom(documentName: string) {
  const match = roomPattern.exec(documentName);
  if (!match) throw new Error('Invalid collaboration room name');
  return { itemId: match[1]!, generation: Number(match[2]!) };
}

async function authorizeTicket(
  token: string,
  documentName: string,
  connectionConfig: { readOnly: boolean },
) {
  if (!token) throw new Error('Room ticket required');
  const { payload } = await jwtVerify(token, syncSecret, { audience: 'mirova-sync' });
  const room = parseRoom(documentName);
  const role = payload.role as Role;
  if (
    !payload.sub ||
    payload.itemId !== room.itemId ||
    Number(payload.generation) !== room.generation ||
    !['owner', 'editor', 'commenter', 'viewer'].includes(role)
  ) {
    throw new Error('Room ticket does not match this room');
  }
  if (frozenRooms.has(documentName)) throw new Error('This room is temporarily frozen');
  const access = await resolveItemAccess(room.itemId, payload.sub);
  if (!access || access.active_generation !== room.generation) {
    throw new Error('Item access was removed or this room generation is no longer active');
  }
  connectionConfig.readOnly = !canEdit(access.role);
  return {
    id: payload.sub,
    name: String(payload.name ?? 'Collaborator'),
    email: String(payload.email ?? ''),
    role: access.role,
    itemId: room.itemId,
    generation: room.generation,
  };
}

async function persistState(documentName: string, state: Uint8Array) {
  const { itemId, generation } = parseRoom(documentName);
  const previous = writes.get(documentName) ?? Promise.resolve();
  const next = previous.catch(() => undefined).then(async () => {
    const result = await db.query(
      `UPDATE item_states s SET y_state=$3,saved_at=now()
       FROM items i
       WHERE s.item_id=$1 AND s.generation=$2
         AND i.id=s.item_id AND i.active_generation=s.generation AND i.deleted_at IS NULL`,
      [itemId, generation, Buffer.from(state)],
    );
    if (result.rowCount !== 1) {
      throw new Error(`Refusing to persist stale or missing room state: ${documentName}`);
    }
  });
  writes.set(documentName, next);
  try {
    await next;
  } finally {
    if (writes.get(documentName) === next) writes.delete(documentName);
  }
}

async function liveOrStoredState(instance: Server['hocuspocus'], documentName: string) {
  const { itemId, generation } = parseRoom(documentName);
  await instance.debouncer.executeNow(documentName);
  await writes.get(documentName);
  const document = instance.documents.get(documentName);
  if (document) return Y.encodeStateAsUpdate(document);
  const result = await db.query(
    `SELECT s.y_state FROM item_states s JOIN items i ON i.id=s.item_id
     WHERE s.item_id=$1 AND s.generation=$2 AND i.active_generation=$2 AND i.deleted_at IS NULL`,
    [itemId, generation],
  );
  if (!result.rowCount) throw new Error('Current room state was not found');
  return new Uint8Array(result.rows[0].y_state as Buffer);
}

function authorizedInternalRequest(request: import('node:http').IncomingMessage) {
  const header = request.headers.authorization ?? '';
  const expected = Buffer.from(`Bearer ${syncSecretValue}`);
  const actual = Buffer.from(header);
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

function respond(response: import('node:http').ServerResponse, status: number, body: unknown) {
  response.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
  response.end(JSON.stringify(body));
}

const server = new Server({
  port,
  timeout: 30_000,
  debounce: 700,
  extensions: [
    {
      async onAuthenticate(data) {
        const user = await authorizeTicket(data.token, data.documentName, data.connectionConfig);
        return { user };
      },
      async onTokenSync(data) {
        await authorizeTicket(data.token, data.documentName, data.connectionConfig);
      },
      async beforeHandleMessage(data) {
        if (frozenRooms.has(data.documentName)) {
          throw new Error('Room writes are paused for a generation change');
        }
      },
      async onLoadDocument(data) {
        const { itemId, generation } = parseRoom(data.documentName);
        const result = await db.query(
          `SELECT s.schema_version,s.y_state
           FROM item_states s JOIN items i ON i.id=s.item_id
           WHERE s.item_id=$1 AND s.generation=$2 AND i.active_generation=$2 AND i.deleted_at IS NULL`,
          [itemId, generation],
        );
        if (!result.rowCount) {
          throw new Error(`Durable state is missing for room ${data.documentName}`);
        }
        if (Number(result.rows[0].schema_version) !== 1) {
          throw new Error(`Unsupported Yjs schema version for room ${data.documentName}`);
        }
        Y.applyUpdate(data.document, new Uint8Array(result.rows[0].y_state as Buffer));
      },
      async onStoreDocument(data) {
        const state = Y.encodeStateAsUpdate(data.document);
        await persistState(data.documentName, state);
        console.log(JSON.stringify({ level: 'info', event: 'state_persisted', room: data.documentName, bytes: state.byteLength }));
      },
      async onRequest({ request, response, instance }) {
        const url = new URL(request.url ?? '/', `http://${request.headers.host ?? 'localhost'}`);
        if (!url.pathname.startsWith('/internal/')) return;
        if (!authorizedInternalRequest(request)) {
          respond(response, 401, { error: 'Unauthorized' });
          return;
        }
        const match = /^\/internal\/items\/([0-9a-f-]{36})\/generations\/(\d+)\/(checkpoint|freeze|unfreeze|invalidate|revoke)$/.exec(url.pathname);
        if (!match) {
          respond(response, 404, { error: 'Not found' });
          return;
        }
        const documentName = roomName(match[1]!, Number(match[2]!));
        try {
          if (match[3] === 'freeze' || match[3] === 'invalidate') {
            frozenRooms.add(documentName);
            instance.closeConnections(documentName);
            await new Promise((resolve) => setTimeout(resolve, 75));
          } else if (match[3] === 'unfreeze') {
            frozenRooms.delete(documentName);
            respond(response, 200, { ok: true });
            return;
          }
          if (match[3] === 'revoke') {
            const document = instance.documents.get(documentName);
            document?.broadcastStateless(JSON.stringify({ type: 'access-changed' }));
            instance.closeConnections(documentName);
            respond(response, 200, { ok: true });
            return;
          }
          if (match[3] === 'invalidate') {
            respond(response, 200, { ok: true });
            return;
          }
          const state = await liveOrStoredState(instance, documentName);
          respond(response, 200, { state: Buffer.from(state).toString('base64') });
        } catch (error) {
          if (match[3] === 'freeze') frozenRooms.delete(documentName);
          console.error(JSON.stringify({ level: 'error', event: 'internal_room_operation_failed', room: documentName, error: error instanceof Error ? error.message : 'unknown' }));
          respond(response, 500, { error: 'Room operation failed' });
        }
      },
      async onConnect(data) {
        console.log(JSON.stringify({ level: 'info', event: 'connect', room: data.documentName, client: data.socketId }));
      },
      async onDisconnect(data) {
        console.log(JSON.stringify({ level: 'info', event: 'disconnect', room: data.documentName, client: data.socketId }));
      },
      async onDestroy(data) {
        console.log(JSON.stringify({ level: 'info', event: 'room_destroy', activeRooms: data.instance.getDocumentsCount() }));
      },
    },
  ],
});

server.listen().then(() => {
  console.log(JSON.stringify({ level: 'info', message: `Mirova sync listening on ${port}` }));
}).catch((error: unknown) => {
  console.error(JSON.stringify({ level: 'error', message: 'Sync server failed to start', error }));
  process.exit(1);
});

let shuttingDown = false;
for (const signal of ['SIGTERM', 'SIGINT'] as const) {
  process.on(signal, () => {
    if (shuttingDown) return;
    shuttingDown = true;
    console.log(JSON.stringify({ level: 'info', message: `Received ${signal}; flushing and stopping sync server` }));
    void server.destroy().then(async () => {
      await Promise.allSettled([...writes.values()]);
      await db.end();
      process.exit(0);
    }).catch((error: unknown) => {
      console.error(JSON.stringify({ level: 'error', message: 'Graceful sync shutdown failed', error }));
      process.exit(1);
    });
  });
}
