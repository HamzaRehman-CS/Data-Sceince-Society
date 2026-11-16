'use strict';
const { Pool } = require('pg');
const fs = require('fs');
const path = require('path');

for (const name of ['.env.local', '.env']) {
  const envPath = path.join(__dirname, '..', name);
  if (fs.existsSync(envPath)) {
    try { process.loadEnvFile(envPath); } catch (e) {}
  }
}

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  console.error('DATABASE_URL environment variable is required.');
  process.exit(1);
}

async function init() {
  const pool = new Pool({ connectionString });
  const client = await pool.connect();
  try {
    // Create anon and authenticated roles if they don't exist
    await client.query(`
      DO $roles$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
          CREATE ROLE anon NOLOGIN;
        END IF;
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
          CREATE ROLE authenticated NOLOGIN;
        END IF;
      END
      $roles$;
    `);
    console.log('Roles created or verified.');

    // Run schema
    const schema = fs.readFileSync('lib/schema.sql', 'utf8');
    await client.query(schema);
    console.log('Schema applied.');

    // Seed state from .private/database.json if dss_state is empty
    const dbFile = fs.existsSync('.private/database.json') ? '.private/database.json' : 'website/content-seed.json';
    const stateData = fs.readFileSync(dbFile, 'utf8');
    await client.query(
      'INSERT INTO public.dss_state (id, data) VALUES (1, $1) ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data',
      [stateData]
    );
    console.log('State data seeded into dss_state.');

    // Test query
    const res = await client.query('SELECT jsonb_pretty(data::jsonb) AS d FROM public.dss_state WHERE id = 1');
    console.log('Verification: dss_state initialized successfully, length:', res.rows[0].d.length);
  } finally {
    client.release();
    await pool.end();
  }
}

init().catch(err => {
  console.error('Initialization error:', err);
  process.exit(1);
});
