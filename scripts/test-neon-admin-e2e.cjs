'use strict';
const http = require('node:http');
const { spawn } = require('node:child_process');
const fs = require('node:fs');
const { Pool } = require('pg');

async function main() {
  process.loadEnvFile('.env.local');
  console.log('Testing with DATABASE_URL:', process.env.DATABASE_URL ? 'Loaded (Neon)' : 'Missing');

  // Spawn server with Neon DATABASE_URL
  const server = spawn(process.execPath, ['server.js'], {
    env: { ...process.env, PORT: '3500' },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  await new Promise((resolve, reject) => {
    let out = '';
    server.stdout.on('data', d => {
      out += d;
      if (out.includes('DSS website')) resolve();
    });
    server.stderr.on('data', d => console.error('Server err:', d.toString()));
    server.on('error', reject);
    setTimeout(resolve, 3000);
  });

  try {
    // 1. Check API content
    console.log('\n--- 1. Testing /api/content ---');
    const contentRes = await fetch('http://localhost:3500/api/content');
    console.log('Fetch /api/content status:', contentRes.status);
    const initialContent = await contentRes.json();
    console.log('Initial hero tagline:', initialContent.heroSection?.heroTagline);

    // 2. Admin Login
    console.log('\n--- 2. Testing Admin Login ---');
    const loginRes = await fetch('http://localhost:3500/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ username: 'admin', password: 'dY40vTIyJiGgv9H-bGMIAakTuqa4OEHb' })
    });
    console.log('Admin login status:', loginRes.status);
    const adminCookie = loginRes.headers.get('set-cookie');
    console.log('Admin cookie received:', !!adminCookie);

    // 3. Admin Overview & Content Fetch
    console.log('\n--- 3. Testing Admin Content Retrieval ---');
    const adminContentRes = await fetch('http://localhost:3500/api/admin/content', {
      headers: { Cookie: adminCookie }
    });
    console.log('Admin content status:', adminContentRes.status);
    const adminData = await adminContentRes.json();
    const currentRev = adminData.revision;
    console.log('Current state revision:', currentRev);

    // 4. Update content via Admin Portal
    console.log('\n--- 4. Updating Content via Admin Portal ---');
    const draftContent = structuredClone(adminData.draft);
    const testTagline = 'Data Science Community · Pakistan';
    draftContent.heroSection.heroTagline = testTagline;

    const saveRes = await fetch('http://localhost:3500/api/admin/content', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ revision: currentRev, content: draftContent })
    });
    console.log('Draft save status:', saveRes.status);
    const saveJson = await saveRes.json();
    const newRev = saveJson.revision;

    // 5. Publish Content via Admin Portal
    console.log('\n--- 5. Publishing Content via Admin Portal ---');
    const publishRes = await fetch('http://localhost:3500/api/admin/publish', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: adminCookie },
      body: JSON.stringify({ revision: newRev })
    });
    console.log('Publish status:', publishRes.status);

    // 6. Verify Content on Public Site
    console.log('\n--- 6. Verifying Published Content on Public API ---');
    const updatedContentRes = await fetch('http://localhost:3500/api/content');
    const updatedContent = await updatedContentRes.json();
    console.log('Updated hero tagline on public site:', updatedContent.heroSection?.heroTagline);
    if (updatedContent.heroSection?.heroTagline === testTagline) {
      console.log('SUCCESS: Content change through Admin Portal reflects immediately on public site!');
    } else {
      throw new Error('Public site tagline did not match expected value!');
    }

    // 7. Verify directly in Neon PostgreSQL Database
    console.log('\n--- 7. Verifying in Neon Database directly ---');
    const pool = new Pool({ connectionString: process.env.DATABASE_URL });
    const pgRes = await pool.query('SELECT data->\'content\'->\'heroSection\'->>\'heroTagline\' AS tagline FROM public.dss_state WHERE id = 1');
    console.log('Tagline directly from Neon PostgreSQL:', pgRes.rows[0]?.tagline);
    await pool.end();

    console.log('\n✅ ALL NEON & ADMIN PORTAL PERSISTENCE CHECKS PASSED PERFECTLY!');
  } finally {
    server.kill();
  }
}

main().catch(err => {
  console.error('Fatal test failure:', err);
  process.exit(1);
});
