// Starts a PostgreSQL in memory and runs the end-to-end tests against it.
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { startDatabase } from './local-db.mjs';

const uploads = mkdtempSync(join(tmpdir(), 'api-test-'));
const { url, stop } = await startDatabase({ port: 5598 });
const jest = spawn(
  process.execPath,
  ['node_modules/jest/bin/jest.js', '--config', 'test/jest-e2e.json', ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'test',
      DATABASE_URL: url,
      DATABASE_POOL: '1',
      JWT_SECRET: 'only-for-tests-0123456789-0123456789',
      FRONTEND_URL: 'http://localhost:3001',
      STORAGE_PROVIDER: 'local',
      LOCAL_STORAGE_PATH: uploads,
      MAX_FILE_SIZE_MB: '1',
      TRUST_PROXY: '1',
    },
  },
);
jest.on('close', async (code) => {
  await stop();
  rmSync(uploads, { recursive: true, force: true });
  process.exit(code ?? 1);
});
