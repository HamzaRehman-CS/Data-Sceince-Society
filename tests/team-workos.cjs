'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');

function startServer(dir, extra = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ['backend.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, DATABASE_URL: '', WORKOS_API_KEY: '', WORKOS_CLIENT_ID: '', ADMIN_USERNAME: '', ADMIN_PASSWORD_HASH: '', VERCEL: '', NODE_ENV: 'test', DSS_MANUAL_SETUP: '1', DSS_TEAM_WORKOS_PREVIEW: '', PORT: '0', DSS_DATA_DIR: dir, ...extra }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', data => { const match = /DSS website: (http:\/\/localhost:\d+)/.exec(String(data)); if (match) resolve({ child, base: match[1] }); });
    child.once('error', reject);
    child.once('exit', code => { if (code) reject(new Error('Server exited ' + code)); });
  });
}
async function stopServer(child) { if (child && child.exitCode === null) await new Promise(resolve => { child.once('exit', resolve); child.kill(); }); }
function client(base) {
  return {
    cookie: '',
    async request(url, method = 'GET', data, portal) {
      const response = await fetch(base + url, { method, redirect: 'manual', headers: { Cookie: this.cookie, ...(portal ? { 'X-DSS-Portal': portal } : {}), ...(data === undefined ? {} : { 'Content-Type': 'application/json', Origin: base }) }, body: data === undefined ? undefined : JSON.stringify(data) });
      const cookies = response.headers.getSetCookie?.() || [];
      if (cookies.length) {
        const jar = Object.fromEntries(this.cookie.split('; ').filter(Boolean).map(part => part.split('=')));
        for (const cookie of cookies) { const [pair] = cookie.split(';'); const [name, value] = pair.split('='); if (!value || /Max-Age=0/.test(cookie)) delete jar[name]; else jar[name] = value; }
        this.cookie = Object.entries(jar).map(([name, value]) => name + '=' + value).join('; ');
      }
      const text = await response.text(); let value; try { value = JSON.parse(text); } catch { value = text; }
      return { status: response.status, value, text, location: response.headers.get('location') };
    }
  };
}

test('local team password flow stays available when WorkOS preview is off', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dss-team-local-'));
  let child;
  try {
    const started = await startServer(dir);
    child = started.child;
    const guest = client(started.base);
    assert.equal((await guest.request('/api/auth/me', 'GET', undefined, 'team')).value.teamWorkosPreview, false);
    assert.equal((await guest.request('/api/auth/me', 'GET', undefined, 'team')).value.authProvider, 'local');
    assert.equal((await guest.request('/api/team/request', 'POST', { name: 'Nope', phone: '03001234567', team: 'projects-platform', teamRole: 'member' }, 'team')).status, 400);
    assert.equal((await guest.request('/team/preview-signin')).status, 404);
    assert.equal((await guest.request('/api/team/code', 'POST', { email: 'local-only@example.test' })).status, 200);
  } finally {
    await stopServer(child);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('WorkOS preview request form stores session identity and keeps approval rules', { timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dss-team-workos-'));
  let child, base;
  try {
    ({ child, base } = await startServer(dir, { DSS_TEAM_WORKOS_PREVIEW: '1' }));
    const setup = fs.readFileSync(path.join(dir, 'setup-token'), 'utf8');
    const admin = client(base), person = client(base), director = client(base), other = client(base);
    assert.equal((await admin.request('/api/auth/setup', 'POST', { token: setup, name: 'Site Owner', email: 'owner@example.test', password: 'Owner-password-123' })).status, 200);
    assert.equal((await person.request('/api/auth/me', 'GET', undefined, 'team')).value.teamWorkosPreview, true);
    assert.equal((await person.request('/team/preview-signin')).status, 400);
    assert.equal((await person.request('/team/preview-signin?email=pat@example.com')).status, 403);
    const started = await person.request('/team/preview-signin?email=pat@example.test&name=Pat%20Preview');
    assert.equal(started.status, 302);
    const me = await person.request('/api/auth/me', 'GET', undefined, 'team');
    assert.equal(me.value.user.status, 'incomplete');
    assert.equal(me.value.user.email, 'pat@example.test');
    assert.equal((await admin.request('/api/admin/overview', 'GET', undefined, 'admin')).value.learningAccounts.some(item => item.email === 'pat@example.test'), false);

    assert.equal((await person.request('/api/team/request', 'POST', { name: 'See https://example.com', email: 'spoof@example.test', phone: '03001234567', team: 'projects-platform', teamRole: 'member' }, 'team')).status, 400);
    assert.equal((await person.request('/api/team/request', 'POST', { name: 'Pat Preview', email: 'spoof@example.test', phone: '123', team: 'projects-platform', teamRole: 'member' }, 'team')).status, 400);
    assert.equal((await person.request('/api/team/request', 'POST', { name: 'Pat Preview', email: 'spoof@example.test', phone: '03001234567', team: 'not-a-team', teamRole: 'member' }, 'team')).status, 400);
    assert.equal((await person.request('/api/team/request', 'POST', { name: 'Pat Preview', email: 'spoof@example.test', phone: '03001234567', team: 'projects-platform', teamRole: 'admin' }, 'team')).status, 403);
    assert.equal((await person.request('/api/team/request', 'POST', { name: 'Pat Preview', email: 'spoof@example.test', phone: '03001234567', team: 'projects-platform', teamRole: 'member', role: 'admin', status: 'approved' }, 'team')).status, 403);

    const sent = await person.request('/api/team/request', 'POST', { name: 'Pat Preview', email: 'spoof@example.test', phone: '0300 123-4567', team: 'pr-communication', teamRole: 'member', website: '' }, 'team');
    assert.equal(sent.status, 201, JSON.stringify(sent.value));
    assert.match(sent.value.message, /Thank you. Your request has been sent/);
    const overview = (await admin.request('/api/admin/overview', 'GET', undefined, 'admin')).value.learningAccounts;
    const saved = overview.find(item => item.email === 'pat@example.test');
    assert.equal(saved.name, 'Pat Preview');
    assert.equal(saved.phone, '0300 123-4567');
    assert.equal(saved.team, 'pr-communication');
    assert.equal(saved.requestedTeamRole, 'member');
    assert.equal(saved.status, 'pending');
    assert.equal(overview.some(item => item.email === 'spoof@example.test'), false);
    assert.equal((await person.request('/api/team/request', 'POST', { name: 'Pat Preview', phone: '03001234567', team: 'pr-communication', teamRole: 'member' }, 'team')).status, 409);

    assert.equal((await admin.request('/api/admin/learning-accounts', 'PATCH', { id: saved.id, action: 'reject', reviewNote: 'Please add a clearer reason.' }, 'admin')).status, 200);
    assert.equal((await person.request('/team/preview-signin?email=pat@example.test')).status, 302);
    assert.equal((await person.request('/api/auth/me', 'GET', undefined, 'team')).value.user.reviewNote, 'Please add a clearer reason.');
    assert.equal((await person.request('/api/team/request', 'POST', { name: 'Pat Preview', phone: '03001234567', team: 'pr-communication', teamRole: 'member' }, 'team')).status, 201);

    const pending = (await admin.request('/api/admin/overview', 'GET', undefined, 'admin')).value.learningAccounts.find(item => item.email === 'pat@example.test');
    assert.equal((await admin.request('/api/admin/learning-accounts', 'PATCH', { id: pending.id, action: 'approve' }, 'admin')).status, 200);
    assert.equal((await person.request('/team/preview-signin?email=pat@example.test')).status, 302);
    assert.equal((await person.request('/api/team/portal', 'GET', undefined, 'team')).value.user.role, 'team_member');
    assert.equal((await admin.request('/api/admin/learning-accounts', 'PATCH', { id: pending.id, action: 'suspend', reviewNote: 'Paused.' }, 'admin')).status, 200);
    assert.equal((await person.request('/api/team/portal', 'GET', undefined, 'team')).status, 401);
    assert.equal((await person.request('/team/preview-signin?email=pat@example.test')).status, 302);
    assert.equal((await person.request('/api/auth/me', 'GET', undefined, 'team')).value.user.status, 'suspended');
    assert.equal((await person.request('/api/team/request', 'POST', { name: 'Pat Preview', phone: '03001234567', team: 'pr-communication', teamRole: 'member' }, 'team')).status, 403);

    assert.equal((await director.request('/team/preview-signin?email=dir@example.test&name=Dir%20Person')).status, 302);
    assert.equal((await director.request('/api/team/request', 'POST', { name: 'Dir Person', phone: '03007654321', team: 'pr-communication', teamRole: 'director' }, 'team')).status, 201);
    assert.equal((await other.request('/team/preview-signin?email=other@example.test&name=Other%20Member')).status, 302);
    assert.equal((await other.request('/api/team/request', 'POST', { name: 'Other Member', phone: '03001112222', team: 'event-media', teamRole: 'member' }, 'team')).status, 201);
    const requests = (await admin.request('/api/admin/overview', 'GET', undefined, 'admin')).value.learningAccounts;
    const directorReq = requests.find(item => item.email === 'dir@example.test');
    const otherReq = requests.find(item => item.email === 'other@example.test');
    assert.equal((await admin.request('/api/admin/learning-accounts', 'PATCH', { id: directorReq.id, action: 'approve' }, 'admin')).status, 200);
    assert.equal((await director.request('/team/preview-signin?email=dir@example.test')).status, 302);
    const directorPortal = await director.request('/api/team/portal', 'GET', undefined, 'team');
    assert.equal(directorPortal.value.user.role, 'team_director');
    assert.equal(directorPortal.value.requests.some(item => item.email === 'other@example.test'), false);
    assert.equal(directorPortal.value.requests.some(item => item.phone), false);
    assert.equal((await director.request('/api/admin/learning-accounts', 'PATCH', { id: directorReq.id, action: 'approve' }, 'team')).status, 403);
    assert.equal((await director.request('/api/admin/learning-accounts', 'PATCH', { id: otherReq.id, action: 'approve' }, 'team')).status, 403);

    const dbFile = path.join(dir, 'database.json');
    await stopServer(child); child = null;
    const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
    db.users.push({ id: 'old-workos', email: 'old@example.test', name: 'Old Request', role: 'learning_team', requestedRole: 'learning_team', status: 'pending', profile: {}, createdAt: '2026-01-01T00:00:00.000Z' });
    fs.writeFileSync(dbFile, JSON.stringify(db));
    ({ child, base } = await startServer(dir, { DSS_TEAM_WORKOS_PREVIEW: '1' }));
    const adminAgain = client(base);
    assert.equal((await adminAgain.request('/api/auth/login', 'POST', { email: 'owner@example.test', password: 'Owner-password-123' })).status, 200);
    const old = (await adminAgain.request('/api/admin/overview', 'GET', undefined, 'admin')).value.learningAccounts.find(item => item.email === 'old@example.test');
    assert.equal(old.team, 'projects-platform');
    assert.equal(old.requestedTeamRole, 'member');
    assert.equal(old.phone, '');
  } finally {
    await stopServer(child);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('WorkOS preview cannot be turned on in production', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dss-team-preview-prod-'));
  let child;
  try {
    const started = await startServer(dir, { NODE_ENV: 'production', DSS_TEAM_WORKOS_PREVIEW: '1', DSS_MANUAL_SETUP: '1' });
    child = started.child;
    const guest = client(started.base);
    assert.equal((await guest.request('/team/preview-signin?email=pat@example.test')).status, 404);
    assert.equal((await guest.request('/api/auth/me')).value.teamWorkosPreview, false);
    for (const route of ['/api/team/code', '/api/team/verify', '/api/team/register', '/api/team/login']) {
      const blocked = await guest.request(route, 'POST', { email: 'pat@example.test', password: 'Team-password-123' });
      assert.equal(blocked.status, 403, route);
    }
  } finally {
    await stopServer(child);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('WorkOS preview is refused when WorkOS is enabled', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dss-team-preview-workos-'));
  let child;
  try {
    const started = await startServer(dir, { DSS_TEAM_WORKOS_PREVIEW: '1', WORKOS_API_KEY: 'sk_test_fake', WORKOS_CLIENT_ID: 'client_test', WORKOS_COOKIE_PASSWORD: 'x'.repeat(32), PUBLIC_ORIGIN: 'http://localhost:3000' });
    child = started.child;
    const guest = client(started.base);
    assert.equal((await guest.request('/team/preview-signin?email=pat@example.test')).status, 404);
    assert.equal((await guest.request('/api/auth/me', 'GET', undefined, 'team')).value.teamWorkosPreview, false);
  } finally {
    await stopServer(child);
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
