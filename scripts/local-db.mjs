// A local PostgreSQL without Docker. The data stays in .data/, unless LOCAL_DB_PATH says otherwise.
import { mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';

const folder = 'prisma/migrations';

/** Starts the database with every migration applied. No path = in memory. */
export async function startDatabase({ port, path }) {
  const db = await PGlite.create(path);
  await db.exec('CREATE TABLE IF NOT EXISTS _local_migrations (name text PRIMARY KEY)');
  const { rows } = await db.query('SELECT name FROM _local_migrations');
  const done = new Set(rows.map((row) => row.name));
  const names = readdirSync(folder, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).sort();
  for (const name of names) {
    if (done.has(name)) continue;
    await db.transaction(async (tx) => {
      await tx.exec(readFileSync(`${folder}/${name}/migration.sql`, 'utf8'));
      await tx.query('INSERT INTO _local_migrations VALUES ($1)', [name]);
    });
  }
  const server = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections: 20 });
  await server.start();
  return {
    url: `postgresql://postgres:postgres@127.0.0.1:${port}/postgres`,
    stop: async () => {
      await server.stop();
      await db.close();
    },
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  mkdirSync('.data', { recursive: true });
  const { url, stop } = await startDatabase({
    port: Number(process.env.LOCAL_DB_PORT ?? 5434),
    path: process.env.LOCAL_DB_PATH ?? '.data/api',
  });
  console.info(`Ready: DATABASE_URL=${url} and DATABASE_POOL=1`);
  process.on('SIGINT', async () => {
    await stop();
    process.exit(0);
  });
}
