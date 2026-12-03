import { Pool } from 'pg';
export { resolveItemAccess, type AccessRole, type ItemAccess } from './permissions.js';

export const db = new Pool({
  connectionString:
    process.env.DATABASE_URL ??
    'postgres://mirova:mirova@localhost:5433/mirova',
  max: 10,
  idleTimeoutMillis: 30_000,
});
db.on('error', (error) =>
  console.error(
    JSON.stringify({
      level: 'error',
      message: 'Unexpected PostgreSQL pool error',
      error: error.message,
    }),
  ),
);

export async function transaction<T>(
  fn: (client: import('pg').PoolClient) => Promise<T>,
): Promise<T> {
  const client = await db.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
