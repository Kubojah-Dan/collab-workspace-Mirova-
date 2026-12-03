import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { db, transaction } from './index.js';

try {
  await db.query(
    'CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())',
  );
  const migrationDir = resolve(process.cwd(), 'migrations');
  const files = (await readdir(migrationDir))
    .filter((file) => /^\d+_.+\.sql$/.test(file))
    .sort();
  let appliedCount = 0;
  for (const file of files) {
    const version = file.replace(/\.sql$/, '');
    const applied = await db.query(
      'SELECT 1 FROM schema_migrations WHERE version=$1',
      [version],
    );
    if (applied.rowCount) continue;
    const sql = await readFile(resolve(migrationDir, file), 'utf8');
    await transaction(async (client) => {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations(version) VALUES($1)', [version]);
    });
    appliedCount += 1;
  }
  console.log(JSON.stringify({ level: 'info', message: appliedCount ? `Applied ${appliedCount} migration(s)` : 'Database is up to date' }));
} catch (error) {
  console.error(
    JSON.stringify({
      level: 'error',
      message: 'Database migration failed',
      error,
    }),
  );
  process.exitCode = 1;
} finally {
  await db.end();
}
