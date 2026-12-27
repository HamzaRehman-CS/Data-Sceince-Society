'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');

test('team sessions, verified signup, and scoped approvals', { timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dss-team-access-'));
  let child, base, setup;
  const start = () => new Promise((resolve, reject) => {
    child = spawn(process.execPath, ['backend.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, DATABASE_URL: '', WORKOS_API_KEY: '', WORKOS_CLIENT_ID: '', ADMIN_USERNAME: '', ADMIN_PASSWORD_HASH: '', VERCEL: '', NODE_ENV: 'test', DSS_MANUAL_SETUP: '1', DSS_TEAM_MAIL_CAPTURE: '1', DSS_TEAM_CODE_TTL_MS: '400', DSS_TEAM_CODE_COOLDOWN_MS: '50', PORT: '0', DSS_DATA_DIR: dir }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout.on('data', data => { const match = /DSS website: (http:\/\/localhost:\d+)/.exec(String(data)); if (match) { base = match[1]; resolve(); } });
    child.once('error', reject);
    child.once('exit', code => { if (code) reject(new Error('Server exited ' + code)); });
  });
  const stop = async () => { if (child && child.exitCode === null) await new Promise(resolve => { child.once('exit', resolve); child.kill(); }); };
  const client = () => ({
    cookie: '',
    async request(url, method = 'GET', data, portal) {
      const response = await fetch(base + url, { method, headers: { Cookie: this.cookie, ...(portal ? { 'X-DSS-Portal': portal } : {}), ...(data === undefined ? {} : { 'Content-Type': 'application/json', Origin: base }) }, body: data === undefined ? undefined : JSON.stringify(data) });
      const cookies = response.headers.getSetCookie?.() || [];
      if (cookies.length) {
        const jar = Object.fromEntries(this.cookie.split('; ').filter(Boolean).map(part => part.split('=')));
        for (const cookie of cookies) { const [pair] = cookie.split(';'); const [name, value] = pair.split('='); if (!value || /Max-Age=0/.test(cookie)) delete jar[name]; else jar[name] = value; }
        this.cookie = Object.entries(jar).map(([name, value]) => name + '=' + value).join('; ');
      }
      const text = await response.text(); let value; try { value = JSON.parse(text); } catch { value = text; }
      return { status: response.status, value, text };
    }
  });
  const mail = email => JSON.parse(fs.readFileSync(path.join(dir, 'team-mail.json'), 'utf8'))[email];
  const requestAccess = async (person) => {
    const guest = client();
    const sent = await guest.request('/api/team/code', 'POST', { email: person.email });
    assert.equal(sent.status, 200, JSON.stringify(sent.value));
    assert.equal(JSON.stringify(sent.value).includes(mail(person.email).code), false);
    const verified = await guest.request('/api/team/verify', 'POST', { email: person.email, code: mail(person.email).code });
    assert.equal(verified.status, 200, JSON.stringify(verified.value));
    return guest.request('/api/team/register', 'POST', { phone: '0300 123-4567', team: 'projects-platform', teamRole: 'member', confirmPassword: person.password, ...person, ticket: verified.value.ticket });
  };
  try {
    await start();
    setup = fs.readFileSync(path.join(dir, 'setup-token'), 'utf8');
    const admin = client(), team = client(), browser = client();
    assert.equal((await admin.request('/api/auth/setup', 'POST', { token: setup, name: 'Site Owner', email: 'owner@example.test', password: 'Owner-password-123' })).status, 200);
    const pendingSignup = await requestAccess({ name: 'Pat Member', email: 'pat@example.test', password: 'Team-password-123' });
    assert.equal(pendingSignup.status, 201);
    assert.equal(team.cookie, '');
    assert.match(pendingSignup.value.message, /Thank you. Your request has been sent/);
    assert.equal((await team.request('/api/team/login', 'POST', { email: 'pat@example.test', password: 'Team-password-123' })).status, 200);

    browser.cookie = admin.cookie;
    const teamLogin = await browser.request('/api/team/login', 'POST', { email: 'pat@example.test', password: 'Team-password-123' }, 'team');
    assert.equal(teamLogin.status, 200);
    assert.match(browser.cookie, /dss_session=/);
    assert.match(browser.cookie, /dss_team=/);
    assert.equal((await browser.request('/api/auth/me', 'GET', undefined, 'admin')).value.user.role, 'admin');
    assert.equal((await browser.request('/api/auth/me', 'GET', undefined, 'team')).value.user.role, 'learning_team');
    assert.equal((await browser.request('/api/admin/overview', 'GET', undefined, 'team')).status, 403);
    assert.equal((await browser.request('/api/admin/users', 'PATCH', { id: 'x', role: 'student', status: 'approved' }, 'team')).status, 403);
    assert.equal((await browser.request('/api/admin/overview', 'GET', undefined, 'admin')).status, 200);
    assert.equal((await browser.request('/api/team/logout', 'POST', {}, 'team')).status, 200);
    assert.equal((await browser.request('/api/auth/me', 'GET', undefined, 'admin')).value.user.role, 'admin');
    assert.equal((await browser.request('/api/auth/me', 'GET', undefined, 'team')).value.user, null);
    await browser.request('/api/team/login', 'POST', { email: 'pat@example.test', password: 'Team-password-123' }, 'team');
    assert.equal((await browser.request('/api/auth/logout', 'POST', {}, 'admin')).status, 200);
    assert.equal((await browser.request('/api/auth/me', 'GET', undefined, 'team')).value.user.email, 'pat@example.test');
    assert.equal((await admin.request('/api/auth/login', 'POST', { email: 'owner@example.test', password: 'Owner-password-123' })).status, 200);

    const page = await client().request('/team');
    assert.equal(page.status, 200);
    assert.match(String(page.value), /team/);

    assert.equal((await client().request('/api/team/register', 'POST', { name: 'A', email: 'bad', phone: '123', password: 'short', confirmPassword: 'nope', team: 'nope', teamRole: 'member', ticket: 'x' })).status, 400);
    assert.equal((await client().request('/api/team/register', 'POST', { name: 'Valid Name', email: 'admintry@example.test', phone: '03001234567', password: 'Team-password-123', confirmPassword: 'Team-password-123', team: 'projects-platform', teamRole: 'member', role: 'admin', ticket: 'x' })).status, 403);
    assert.equal((await client().request('/api/team/code', 'POST', { email: 'links@example.test' })).status, 200);
    const firstCode = mail('links@example.test').code;
    assert.equal((await client().request('/api/team/code', 'POST', { email: 'links@example.test' })).status, 429);
    await new Promise(resolve => setTimeout(resolve, 450));
    assert.equal((await client().request('/api/team/verify', 'POST', { email: 'links@example.test', code: firstCode })).status, 400);
    assert.equal((await client().request('/api/team/code', 'POST', { email: 'hourly@example.test' })).status, 200);
    await new Promise(resolve => setTimeout(resolve, 60));
    assert.equal((await client().request('/api/team/code', 'POST', { email: 'hourly@example.test' })).status, 200);
    await new Promise(resolve => setTimeout(resolve, 60));
    assert.equal((await client().request('/api/team/code', 'POST', { email: 'hourly@example.test' })).status, 200);
    await new Promise(resolve => setTimeout(resolve, 60));
    const limited = await client().request('/api/team/code', 'POST', { email: 'hourly@example.test' });
    assert.equal(limited.status, 429);
    assert.match(limited.value.error, /try again/i);
    assert.equal((await client().request('/api/team/code', 'POST', { email: 'wrong@example.test' })).status, 200);
    for (let i = 0; i < 5; i++) assert.equal((await client().request('/api/team/verify', 'POST', { email: 'wrong@example.test', code: '000000' })).status, 400);
    assert.match((await client().request('/api/team/verify', 'POST', { email: 'wrong@example.test', code: mail('wrong@example.test').code })).value.error, /incorrect|Too many|invalid|expired/i);
    assert.equal((await requestAccess({ name: 'See https://example.com', email: 'linkname@example.test', password: 'Team-password-123' })).status, 400);

    const teams = ['platform-development', 'pr-communication', 'event-media', 'projects-platform'];
    const created = [];
    for (const teamId of teams) for (const teamRole of ['member', 'director']) {
      const email = teamId + '-' + teamRole + '@example.test';
      assert.equal((await requestAccess({ name: 'Person ' + teamRole, email, password: 'Team-password-123', team: teamId, teamRole })).status, 201);
      created.push({ email, teamId, teamRole });
    }
    const overview = (await admin.request('/api/admin/overview', 'GET', undefined, 'admin')).value.learningAccounts;
    for (const row of created) {
      const account = overview.find(item => item.email === row.email);
      assert.equal(account.team, row.teamId);
      assert.equal(account.requestedTeamRole, row.teamRole);
      assert.equal(account.status, 'pending');
      assert.ok(account.phone);
      if (row.teamRole === 'director') assert.notEqual(account.role, 'admin');
    }

    const memberReq = overview.find(item => item.email === 'platform-development-member@example.test');
    const directorReq = overview.find(item => item.email === 'platform-development-director@example.test');
    const otherMember = overview.find(item => item.email === 'pr-communication-member@example.test');
    assert.equal((await admin.request('/api/admin/learning-accounts', 'PATCH', { id: directorReq.id, action: 'approve' }, 'admin')).status, 200);
    const director = client();
    assert.equal((await director.request('/api/team/login', 'POST', { email: 'platform-development-director@example.test', password: 'Team-password-123' })).status, 200);
    const directorPortal = await director.request('/api/team/portal', 'GET', undefined, 'team');
    assert.equal(directorPortal.status, 200);
    assert.equal(directorPortal.value.user.role, 'team_director');
    assert.equal(directorPortal.value.requests.some(item => item.email === otherMember.email), false);
    assert.equal(directorPortal.value.requests.some(item => item.phone), false);
    assert.equal((await director.request('/api/admin/learning-accounts', 'PATCH', { id: directorReq.id, action: 'approve' }, 'team')).status, 403);
    assert.equal((await director.request('/api/admin/learning-accounts', 'PATCH', { id: otherMember.id, action: 'approve' }, 'team')).status, 403);
    assert.equal((await director.request('/api/admin/overview', 'GET', undefined, 'team')).status, 403);
    assert.equal((await director.request('/api/admin/learning-accounts', 'PATCH', { id: memberReq.id, action: 'reject', reviewNote: 'Please add a clearer reason.' }, 'team')).status, 200);
    const rejected = client();
    assert.equal((await rejected.request('/api/team/login', 'POST', { email: 'platform-development-member@example.test', password: 'Team-password-123' })).status, 200);
    assert.equal((await rejected.request('/api/auth/me', 'GET', undefined, 'team')).value.user.reviewNote, 'Please add a clearer reason.');
    assert.equal((await rejected.request('/api/team/portal', 'GET', undefined, 'team')).value.user.status, 'rejected');

    const prMember = overview.find(item => item.email === 'pr-communication-member@example.test');
    assert.equal((await admin.request('/api/admin/learning-accounts', 'PATCH', { id: prMember.id, action: 'approve' }, 'admin')).status, 200);
    const pr = client();
    assert.equal((await pr.request('/api/team/login', 'POST', { email: prMember.email, password: 'Team-password-123' })).status, 200);
    assert.equal((await pr.request('/api/team/portal', 'GET', undefined, 'team')).value.user.role, 'team_member');
    assert.equal((await pr.request('/api/admin/content', 'GET', undefined, 'team')).status, 403);
    assert.equal((await pr.request('/api/admin/learning-accounts', 'PATCH', { id: memberReq.id, action: 'approve' }, 'team')).status, 403);
    assert.equal((await pr.request('/api/auth/login', 'POST', { email: prMember.email, password: 'Team-password-123' })).status, 403);
    assert.equal((await admin.request('/api/admin/learning-accounts', 'PATCH', { id: prMember.id, action: 'suspend', reviewNote: 'Paused for now.' }, 'admin')).status, 200);
    assert.equal((await pr.request('/api/team/portal', 'GET', undefined, 'team')).status, 401);
    assert.equal((await admin.request('/api/admin/learning-accounts', 'PATCH', { id: prMember.id, action: 'reactivate' }, 'admin')).status, 200);
    assert.equal((await admin.request('/api/admin/overview', 'GET', undefined, 'admin')).value.audit.some(item => /suspend|approve|reject/i.test(item.action) && item.actorRole), true);

    const projectsDirector = overview.find(item => item.email === 'projects-platform-director@example.test');
    assert.equal((await admin.request('/api/admin/learning-accounts', 'PATCH', { id: projectsDirector.id, action: 'approve', role: 'learning_director' }, 'admin')).status, 200);
    const learningDirector = client();
    assert.equal((await learningDirector.request('/api/team/login', 'POST', { email: projectsDirector.email, password: 'Team-password-123' })).status, 200);
    assert.equal((await learningDirector.request('/api/auth/me', 'GET', undefined, 'team')).value.user.role, 'learning_director');
    const projectsMember = overview.find(item => item.email === 'projects-platform-member@example.test');
    assert.equal((await learningDirector.request('/api/admin/learning-accounts', 'PATCH', { id: projectsMember.id, action: 'approve' }, 'team')).status, 200);
    assert.equal((await learningDirector.request('/api/admin/learning-accounts', 'PATCH', { id: projectsMember.id, action: 'suspend' }, 'team')).status, 403);
    assert.equal((await learningDirector.request('/api/admin/learning-accounts', 'PATCH', { id: projectsDirector.id, action: 'suspend' }, 'team')).status, 403);
  } finally {
    await stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
