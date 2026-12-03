<div align="center">
  <img src="apps/web/public/mirova-logo.svg" alt="Mirova" width="220" />
  <h1>Mirova</h1>
  <p><strong>A collaborative workspace for documents, whiteboards, and shared ideas.</strong></p>
  <p>Write together, sketch in real time, and keep your team’s work in one place.</p>
</div>

## What is Mirova?

Mirova brings collaborative documents and infinite whiteboards into a shared workspace. Teams can work together live, manage access by role, discuss work with comments, and recover earlier versions. Local browser storage helps keep editing available during network interruptions, with changes synchronizing when the connection returns.

### Features

- Real-time collaborative documents and whiteboards
- Shared workspaces, invitations, and role-based access
- Whiteboard shapes, sticky notes, freehand drawing, pan and zoom, and live cursors
- Comments, replies, resolution, and anchored discussions
- Version checkpoints, restore, and recovery copies
- Offline editing support backed by browser IndexedDB
- Durable Yjs document state stored in PostgreSQL

## Architecture

```mermaid
flowchart LR
    B[Browser<br/>Mirova UI and editors]
    L[(Browser IndexedDB<br/>offline cache)]
    W[Next.js web app<br/>UI and REST API]
    S[Hocuspocus sync service<br/>WebSocket and Yjs]
    D[(PostgreSQL<br/>accounts, workspaces,<br/>permissions, content state)]

    B -->|HTTP and REST| W
    B <-->|WebSocket collaboration| S
    B <-->|offline changes| L
    W -->|sessions, permissions,<br/>tickets, app data| D
    S -->|authorize rooms and<br/>load/save Yjs state| D
    W -->|signed internal operations| S
```

The web application handles pages, authentication, and the REST API. It issues short-lived room tickets for collaboration sessions. The separate sync service validates those tickets and current access before allowing a client into a document room. Yjs state is loaded from and saved to PostgreSQL; IndexedDB stores the browser’s offline copy.

## Technology

| Area | Technology |
| --- | --- |
| Web application | Next.js App Router, React, TypeScript |
| Collaborative documents | Tiptap and Yjs |
| Collaborative whiteboards | Konva and Yjs |
| Real-time transport | Hocuspocus WebSocket server |
| Database | PostgreSQL |
| Offline browser storage | IndexedDB via `y-indexeddb` |
| Monorepo and package manager | pnpm workspaces |

## Run locally

### Requirements

- Node.js 20 or newer
- pnpm 10 (the repository pins `pnpm@10.30.3`)
- Docker with Docker Compose

### Setup

1. Install dependencies:

   ```bash
   corepack enable
   pnpm install
   ```

2. Create a local environment file:

   ```bash
   # macOS / Linux
   cp .env.example .env

   # Windows PowerShell
   Copy-Item .env.example .env
   ```

3. Set `SESSION_SECRET` and `SYNC_SECRET` in `.env` to two different random values, each at least 32 characters long. For example, run this command twice and use each result for a different secret:

   ```bash
   node -e "console.log(require('node:crypto').randomBytes(32).toString('base64url'))"
   ```

4. Start PostgreSQL and apply the database migrations:

   ```bash
   docker compose up -d postgres
   pnpm db:migrate
   ```

5. Start Mirova in development mode:

   ```bash
   pnpm dev
   ```

   Open [http://localhost:3000](http://localhost:3000). The web application runs on port `3000`, the collaboration service on port `1234`, and Docker publishes PostgreSQL on host port `5433`.

New users can register from the app’s sign-up page. The local Compose database credentials are for development only; use managed credentials and fresh secrets for any shared or deployed environment.

### Production-like local run

Build the web application and sync service, then run their compiled outputs:

```bash
pnpm build
pnpm start
```

Run `pnpm build` again after changing source code. `pnpm dev` is intended for active development and compiles pages on demand.

## Environment variables

Copy `.env.example` to `.env` and replace the example secrets. `.env` is local configuration and must not be committed.

| Variable | Required | Visibility | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URL` | Yes | Server only | PostgreSQL connection string. The Compose default uses `localhost:5433`. |
| `SESSION_SECRET` | Yes | Server only | Signs Mirova login sessions. Use a unique secret of at least 32 characters. |
| `SYNC_SECRET` | Yes | Server only | Signs collaboration room tickets and protects internal sync operations. Use a different unique secret of at least 32 characters. |
| `NEXT_PUBLIC_SYNC_URL` | No | Browser | WebSocket URL for the sync service; defaults to `ws://localhost:1234`. |
| `SYNC_PORT` | No | Server only | Sync service listen port; defaults to `1234`. |
| `WEB_URL` | No | Server configuration | Public base URL used when generating invitation links; defaults to the request origin. |
| `SYNC_INTERNAL_URL` | No | Server only | Internal HTTP URL for the sync service; defaults to `http://localhost:<SYNC_PORT>`. |

`NODE_ENV` is set by Next.js for development and production. Do not use `NEXT_PUBLIC_` for secrets: variables with that prefix are included in browser code.

## Useful commands

| Command | Description |
| --- | --- |
| `pnpm dev` | Start the web and sync services in development mode. |
| `pnpm build` | Build all workspace packages and applications. |
| `pnpm start` | Start the compiled web and sync services. |
| `pnpm db:migrate` | Apply pending PostgreSQL migrations. |
| `pnpm lint` | Run TypeScript checks across workspace packages. |

## Repository layout

```text
apps/
  web/                 Next.js application, UI, and REST API
  sync/                Hocuspocus WebSocket collaboration service
packages/
  database/            PostgreSQL connection, schema, and migrations
  shared/              Shared permissions and room identity helpers
scripts/               Local development and environment scripts
docker-compose.yml     Local PostgreSQL service
.env.example           Local environment template
```

## Troubleshooting

- **PostgreSQL connection fails:** confirm `docker compose up -d postgres` completed and `DATABASE_URL` points to host port `5433`.
- **Database is missing tables:** run `pnpm db:migrate` after PostgreSQL is ready.
- **A port is already in use:** stop the process using `3000`, `1234`, or `5433`, or update the corresponding local configuration.
- **The first page load is slow in development:** `pnpm dev` compiles routes as they are first requested. Use `pnpm build` followed by `pnpm start` to run the compiled app.

## Contributing

Keep changes focused, follow the existing TypeScript and workspace conventions, and run the relevant checks before opening a pull request. Never include `.env`, credentials, or generated secrets in a commit.
