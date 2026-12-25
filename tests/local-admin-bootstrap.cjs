'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');

function localEnv(dir, extra = {}) {
  return { ...process.env, DATABASE_URL: '', WORKOS_API_KEY: '', WORKOS_CLIENT_ID: '', ADMIN_USERNAME: '', ADMIN_PASSWORD_HASH: '', VERCEL: '', NODE_ENV: 'test', DSS_MANUAL_SETUP: '0', DSS_DATA_DIR: dir, PORT: '0', ...extra };
}

async function start(dir, extra) {
  const child = spawn(process.execPath, ['backend.js'], { cwd: path.join(__dirname, '..'), env: localEnv(dir, extra), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  const base = await new Promise((resolve, reject) => {
    let out = '';
    const timer = setTimeout(() => reject(new Error('Server timeout')), 15000);
    child.stdout.on('data', chunk => { out += chunk; const match = /DSS website: (http:\/\/localhost:\d+)/.exec(out); if (match) { clearTimeout(timer); resolve(match[1]); } });
    child.once('error', reject);
    child.once('exit', code => { if (code) { clearTimeout(timer); reject(new Error('Server exited ' + code)); } });
  });
  return { child, base };
}

async function stop(child) {
  if (!child || child.exitCode !== null) return;
  await new Promise(resolve => { child.once('exit', resolve); child.kill(); });
}

function adminUsers(dir) {
  const file = path.join(dir, 'database.json');
  if (!fs.existsSync(file)) return [];
  return (JSON.parse(fs.readFileSync(file, 'utf8')).users || []).filter(user => user.role === 'admin');
}

test('local admin bootstrap skips DATABASE_URL and still runs in local development', { timeout: 40000 }, async () => {
  const localDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dss-admin-local-'));
  const dbDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dss-admin-dburl-'));
  let local, remote;
  try {
    local = await start(localDir);
    const created = adminUsers(localDir);
    assert.equal(created.length, 1);
    assert.equal(created[0].username, 'admin');
    const login = await fetch(local.base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: local.base }, body: JSON.stringify({ username: 'admin', password: 'pass' }) });
    assert.equal(login.status, 200);

    remote = await start(dbDir, { DATABASE_URL: 'postgresql://127.0.0.1:1/dss-bootstrap-test' });
    assert.equal(adminUsers(dbDir).length, 0);
    const blocked = await fetch(remote.base + '/api/auth/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: remote.base }, body: JSON.stringify({ username: 'admin', password: 'pass' }) });
    assert.notEqual(blocked.status, 200);
  } finally {
    await stop(local?.child);
    await stop(remote?.child);
    fs.rmSync(localDir, { recursive: true, force: true });
    fs.rmSync(dbDir, { recursive: true, force: true });
  }
});
