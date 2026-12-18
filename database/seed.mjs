import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { loadEnv } from '../lib/env.mjs';
import { SEED_RULES } from '../lib/rules.mjs';
import { generatePassword, hashPassword, randomToken } from '../lib/tokens.mjs';

loadEnv();

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL is not set. Copy .env.example to .env and configure PostgreSQL.');
  process.exit(1);
}

const client = new pg.Client({ connectionString });
await client.connect();

try {
  // 1. Auth signing secret (kept only on the server).
  const secret = process.env.OV_AUTH_SECRET || randomToken(32);
  await client.query(
    `INSERT INTO settings (key, value) VALUES ('auth_secret', $1::jsonb) ON CONFLICT (key) DO NOTHING`,
    [JSON.stringify({ secret })],
  );
  console.log('[seed] auth secret ready');

  // 2. Detection rules: insert new rules, keep admin choices for existing rules.
  for (const rule of SEED_RULES) {
    await client.query(
      `INSERT INTO rules (id, key, op, value, name, category, severity, enabled, description, sort)
       VALUES ($1, $2, $3, $4::jsonb, $5, $6, $7, $8, $9, $10)
       ON CONFLICT (id) DO UPDATE SET
         key = EXCLUDED.key, op = EXCLUDED.op, value = EXCLUDED.value, name = EXCLUDED.name,
         category = EXCLUDED.category, description = EXCLUDED.description, sort = EXCLUDED.sort`,
      [rule.id, rule.key, rule.op, rule.value === null ? null : JSON.stringify(rule.value), rule.name, rule.category, rule.severity, rule.enabled, rule.description, rule.sort],
    );
  }
  console.log(`[seed] ${SEED_RULES.length} detection rules ready`);

  // 3. Bootstrap admin account.
  const admins = await client.query(`SELECT id FROM users WHERE role = 'ADMIN' LIMIT 1`);
  if (admins.rowCount === 0) {
    const username = String(process.env.OV_ADMIN_USER || 'admin').trim().toLowerCase();
    const fromEnv = process.env.OV_ADMIN_PASSWORD;
    const password = fromEnv || generatePassword(16);
    const salt = randomToken(16);
    await client.query(
      `INSERT INTO users (username, display_name, role, password_hash, password_salt, active)
       VALUES ($1, 'System Admin', 'ADMIN', $2, $3, true)`,
      [username, hashPassword(password, salt), salt],
    );
    console.log(`[seed] admin account created: ${username}`);
    if (!fromEnv) {
      const file = path.join(process.cwd(), '.admin-login.txt');
      fs.writeFileSync(file, `OBLIVION VIEW WEB - initial admin login\nusername: ${username}\npassword: ${password}\nChange this password in the dashboard: SETTINGS.\n`);
      console.log(`[seed] initial admin password: ${password}  (saved to .admin-login.txt)`);
    }
  } else {
    console.log('[seed] admin account already exists');
  }
} catch (err) {
  console.error('[seed] failed:', err.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
