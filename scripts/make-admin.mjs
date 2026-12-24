// npm run make-admin -- ann@example.com
import { config } from 'dotenv';
import pg from 'pg';

config({ path: ['.env.local', '.env'], quiet: true });
const email = process.argv[2]?.trim().toLowerCase();
if (!email) {
  console.error('Usage: npm run make-admin -- ann@example.com');
  process.exit(1);
}
const client = new pg.Client({ connectionString: process.env.DATABASE_URL });
await client.connect();
const { rowCount } = await client.query(
  `UPDATE users SET role = 'ADMIN', updated_at = now() WHERE email = $1 AND deleted_at IS NULL`,
  [email],
);
await client.end();
console.info(rowCount ? `${email} is an admin now.` : `No account with the email ${email}.`);
process.exit(rowCount ? 0 : 1);
