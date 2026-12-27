'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs'), path = require('node:path'), os = require('node:os');
const { permissionFor, allowedRoles } = require('../lib/permissions');

test('projects and learning team roles, approval workflow and admin isolation', { timeout: 120000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dss-learning-team-'));
  let child, base, setup;
  async function start() {
    child = spawn(process.execPath, ['backend.js'], { cwd: path.join(__dirname, '..'), env: { ...process.env, DATABASE_URL: '', WORKOS_API_KEY: '', WORKOS_CLIENT_ID: '', ADMIN_USERNAME: '', ADMIN_PASSWORD_HASH: '', VERCEL: '', NODE_ENV: 'test', DSS_MANUAL_SETUP: '1', DSS_TEAM_MAIL_CAPTURE: '1', PORT: '0', DSS_DATA_DIR: dir }, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    await new Promise((resolve, reject) => { let out = ''; child.stdout.on('data', data => { out += data; const match = /DSS website: (http:\/\/localhost:\d+)/.exec(out); if (match) { base = match[1]; resolve(); } }); child.once('error', reject); child.once('exit', code => { if (code) reject(new Error('Server exited ' + code)); }); });
    if (fs.existsSync(path.join(dir, 'setup-token'))) setup = fs.readFileSync(path.join(dir, 'setup-token'), 'utf8');
  }
  async function stop() { if (!child || child.exitCode !== null) return; await new Promise(resolve => { child.once('exit', resolve); child.kill(); }); }
  function client() {
    return { cookie: '', async request(url, method = 'GET', data) {
      const response = await fetch(base + url, { method, headers: { Cookie: this.cookie, ...(data === undefined ? {} : { 'Content-Type': 'application/json', Origin: base }) }, body: data === undefined ? undefined : JSON.stringify(data), redirect: 'manual' });
      const cookies = response.headers.getSetCookie?.() || [];
      if (cookies.length) this.cookie = cookies.map(value => value.split(';')[0]).join('; ');
      else if (response.headers.get('set-cookie')) this.cookie = response.headers.get('set-cookie').split(';')[0];
      const text = await response.text(); let value; try { value = JSON.parse(text); } catch { value = text; }
      return { status: response.status, value };
    } };
  }
  const forbidden = [
    ['PUT', '/api/admin/live-settings', { revision: 1, portal: {} }],
    ['POST', '/api/admin/restore', { revision: 1, id: 'x' }],
    ['PATCH', '/api/admin/users', { id: 'x', role: 'student', status: 'approved' }],
    ['POST', '/api/admin/reset-password', { id: 'x' }],
    ['GET', '/api/admin/webinar-registrations'],
    ['GET', '/api/admin/webinar-registrations.csv'],
    ['PATCH', '/api/admin/inquiry', { id: 'x', status: 'resolved' }],
    ['POST', '/api/admin/tasks', { title: 'Nope' }],
    ['PUT', '/api/admin/tasks', { id: 'x' }],
    ['DELETE', '/api/admin/tasks', { id: 'x' }],
    ['POST', '/api/admin/coursework', { userId: 'x', projectId: 'dataset-project' }],
    ['PATCH', '/api/admin/contribution', { id: 'x', status: 'approved' }],
    ['PATCH', '/api/admin/activity', { id: 'x', status: 'approved' }],
    ['POST', '/api/upload-file', { fileName: 'x.txt', fileData: 'aGVsbG8=' }]
  ];
  try {
    await start();
    const admin = client(), member = client(), team = client(), director = client(), guest = client();
    assert.equal((await guest.request('/team')).status, 200);
    assert.equal((await admin.request('/api/auth/setup', 'POST', { token: setup, name: 'Site Owner', email: 'owner@example.test', password: 'Owner-password-123' })).status, 200);
    assert.equal((await member.request('/api/auth/register', 'POST', { name: 'Normal Member', email: 'member@example.test', password: 'Member-password-123' })).status, 201);
    const requestAccess = async (client, person) => {
      assert.equal((await client.request('/api/team/code', 'POST', { email: person.email })).status, 200);
      const code = JSON.parse(fs.readFileSync(path.join(dir, 'team-mail.json'), 'utf8'))[person.email].code;
      const verified = await client.request('/api/team/verify', 'POST', { email: person.email, code });
      assert.equal(verified.status, 200);
      return client.request('/api/team/register', 'POST', { ...person, ticket: verified.value.ticket, confirmPassword: person.password, phone: person.phone || '03001234567', team: person.team || 'projects-platform', teamRole: person.teamRole || 'member' });
    };
    assert.equal((await team.request('/api/team/register', 'POST', { name: 'Team Member', email: 'team@example.test', password: 'Team-password-123', confirmPassword: 'Team-password-123', phone: '03001234567', team: 'projects-platform', teamRole: 'member', role: 'admin', ticket: 'nope' })).status, 403);
    assert.equal((await requestAccess(team, { name: 'Team Member', email: 'team@example.test', password: 'Team-password-123' })).status, 201);
    assert.equal((await team.request('/api/auth/me')).value.user, null);
    assert.equal((await team.request('/api/team/login', 'POST', { email: 'team@example.test', password: 'Team-password-123' })).status, 200);
    assert.equal((await team.request('/api/auth/me')).value.user.role, 'learning_team');
    assert.equal((await team.request('/api/auth/me')).value.user.status, 'pending');
    assert.equal((await team.request('/api/admin/overview')).status, 403);
    assert.equal((await member.request('/api/team/login', 'POST', { email: 'member@example.test', password: 'Member-password-123' })).status, 403);
    assert.equal((await team.request('/api/auth/login', 'POST', { email: 'team@example.test', password: 'Team-password-123' })).status, 403);
    const pendingId = (await team.request('/api/auth/me')).value.user.id;
    assert.equal((await admin.request('/api/admin/learning-accounts', 'PATCH', { id: pendingId, status: 'approved', role: 'learning_team' })).status, 200);
    assert.equal((await team.request('/api/team/login', 'POST', { email: 'team@example.test', password: 'Team-password-123' })).status, 200);
    assert.equal((await requestAccess(director, { name: 'Team Director', email: 'director@example.test', password: 'Director-password-123' })).status, 201);
    assert.equal((await director.request('/api/team/login', 'POST', { email: 'director@example.test', password: 'Director-password-123' })).status, 200);
    const directorId = (await director.request('/api/auth/me')).value.user.id;
    assert.equal((await team.request('/api/admin/learning-accounts', 'PATCH', { id: directorId, status: 'approved', role: 'learning_director' })).status, 403);
    assert.equal((await admin.request('/api/admin/learning-accounts', 'PATCH', { id: directorId, status: 'approved', role: 'learning_director' })).status, 200);
    assert.equal((await director.request('/api/team/login', 'POST', { email: 'director@example.test', password: 'Director-password-123' })).status, 200);
    assert.equal((await director.request('/api/admin/learning-accounts', 'PATCH', { id: directorId, status: 'approved', role: 'learning_director' })).status, 403);

    for (const [method, route, body] of forbidden) {
      assert.equal((await team.request(route, method, body)).status, 403, 'team ' + route);
      assert.equal((await director.request(route, method, body)).status, 403, 'director ' + route);
      assert.equal((await member.request(route, method, body)).status, 403, 'member ' + route);
    }
    assert.equal((await team.request('/api/admin/publish', 'POST', { revision: 1 })).status, 403);
    assert.equal((await member.request('/api/admin/content')).status, 403);
    assert.equal((await member.request('/api/admin/overview')).status, 403);
    assert.equal((await member.request('/api/admin/learning-review', 'POST', { id: 'x', decision: 'approved' })).status, 403);

    const overview = (await team.request('/api/admin/overview')).value;
    assert.deepEqual(overview.users, []);
    assert.deepEqual(overview.inquiries, []);
    assert.deepEqual(overview.webinarRegistrations, []);
    assert.deepEqual(overview.audit, []);
    assert.equal(JSON.stringify(overview).includes('@example.test'), false);
    const adminOverview = (await admin.request('/api/admin/overview')).value;
    assert.ok(adminOverview.users.some(u => u.role === 'admin'));
    assert.ok(Array.isArray(adminOverview.audit));

    let model = (await team.request('/api/admin/content')).value;
    assert.equal(model.draft.heroSection, undefined);
    const crafted = structuredClone((await admin.request('/api/admin/content')).value.draft);
    crafted.heroSection.heroTitle = 'Hacked title';
    crafted.collections.learningProjects = model.draft.collections.learningProjects;
    assert.equal((await team.request('/api/admin/content', 'PUT', { revision: model.revision, content: crafted })).status, 403);

    const created = { id: 'team-course', title: 'Team draft course', summary: 'A new course', level: 'Beginner', duration: '1 hour', guidelines: 'Read the brief and write a short report.', deliverables: 'A short report.', benefits: '', published: true, assessmentPolicy: model.draft.collections.learningProjects[0].assessmentPolicy };
    model.draft.collections.learningProjects.push(created);
    let saved = await team.request('/api/admin/content', 'PUT', { revision: model.revision, content: model.draft });
    assert.equal(saved.status, 200, JSON.stringify(saved.value));
    assert.equal((await team.request('/api/admin/content', 'PUT', { revision: saved.value.revision, content: model.draft, publish: true })).status, 403);
    assert.equal((await team.request('/api/admin/learning-review', 'POST', { id: 'team-course', decision: 'approved' })).status, 403);
    const publicBefore = (await guest.request('/api/content')).value.collections.learningProjects.map(c => c.id);
    assert.equal(publicBefore.includes('team-course'), false);
    const pending = (await director.request('/api/admin/overview')).value.learningPending.find(item => item.id === 'team-course');
    assert.ok(pending);
    assert.equal(pending.submittedByName, 'Team Member');

    assert.equal((await director.request('/api/admin/learning-review', 'POST', { id: 'team-course', decision: 'rejected' })).status, 400);
    assert.equal((await director.request('/api/admin/learning-review', 'POST', { id: 'team-course', decision: 'rejected', remark: 'Please add a clearer deliverable.' })).status, 200);
    model = (await team.request('/api/admin/content')).value;
    const rejected = model.draft.collections.learningProjects.find(c => c.id === 'team-course');
    assert.equal(rejected.reviewStatus, 'rejected');
    assert.equal(rejected.rejectionRemark, 'Please add a clearer deliverable.');
    rejected.deliverables = 'A short report with one chart.';
    saved = await team.request('/api/admin/content', 'PUT', { revision: model.revision, content: model.draft });
    assert.equal(saved.status, 200, JSON.stringify(saved.value));
    assert.equal((await admin.request('/api/admin/learning-review', 'POST', { id: 'team-course', decision: 'approved' })).status, 200);
    const publicAfter = (await guest.request('/api/content')).value.collections.learningProjects.find(c => c.id === 'team-course');
    assert.ok(publicAfter);
    assert.equal(publicAfter.title, 'Team draft course');

    model = (await director.request('/api/admin/content')).value;
    model.draft.collections.learningProjects.push({ ...created, id: 'director-course', title: 'Director course', published: true });
    saved = await director.request('/api/admin/content', 'PUT', { revision: model.revision, content: model.draft, publish: true });
    assert.equal(saved.status, 200, JSON.stringify(saved.value));
    assert.ok((await guest.request('/api/content')).value.collections.learningProjects.some(c => c.id === 'director-course'));

    model = (await team.request('/api/admin/content')).value;
    model.draft.collections.learningProjects = model.draft.collections.learningProjects.filter(c => c.id !== 'team-course');
    saved = await team.request('/api/admin/content', 'PUT', { revision: model.revision, content: model.draft });
    assert.equal(saved.status, 200, JSON.stringify(saved.value));
    assert.ok((await guest.request('/api/content')).value.collections.learningProjects.some(c => c.id === 'team-course'));
    assert.equal((await director.request('/api/admin/learning-review', 'POST', { id: 'team-course', decision: 'approved' })).status, 200);
    assert.equal((await guest.request('/api/content')).value.collections.learningProjects.some(c => c.id === 'team-course'), false);

    model = (await team.request('/api/admin/content')).value;
    model.draft.collections.learningProjects.push({ ...created, id: 'pending-queue-course', title: 'Pending queue course', published: true });
    saved = await team.request('/api/admin/content', 'PUT', { revision: model.revision, content: model.draft });
    assert.equal(saved.status, 200, JSON.stringify(saved.value));
    const pendingSaved = (await team.request('/api/admin/content')).value.draft.collections.learningProjects.find(c => c.id === 'pending-queue-course');
    assert.equal(pendingSaved.reviewStatus, 'pending');
    assert.equal(pendingSaved.published, false);
    assert.equal((await guest.request('/api/content')).value.collections.learningProjects.some(c => c.id === 'pending-queue-course'), false);
    assert.ok((await director.request('/api/admin/overview')).value.learningPending.some(item => item.id === 'pending-queue-course' && item.submittedByName === 'Team Member' && item.submittedAt));
    assert.ok((await admin.request('/api/admin/overview')).value.learningPending.some(item => item.id === 'pending-queue-course'));
    assert.ok((await admin.request('/api/admin/content')).value.draft.collections.learningProjects.some(c => c.id === 'pending-queue-course' && c.reviewStatus === 'pending'));
    const directorDraft = (await director.request('/api/admin/content')).value;
    saved = await director.request('/api/admin/content', 'PUT', { revision: directorDraft.revision, content: directorDraft.draft });
    assert.equal(saved.status, 200, JSON.stringify(saved.value));
    assert.equal((await team.request('/api/admin/content')).value.draft.collections.learningProjects.find(c => c.id === 'pending-queue-course').reviewStatus, 'pending');
    assert.ok((await admin.request('/api/admin/overview')).value.learningPending.some(item => item.id === 'pending-queue-course'));
    assert.equal((await director.request('/api/admin/learning-review', 'POST', { id: 'pending-queue-course', decision: 'approved' })).status, 200);
    const guestContent = (await guest.request('/api/content')).value;
    const pendingPublic = guestContent.collections.learningProjects.find(c => c.id === 'pending-queue-course');
    const existingPublic = guestContent.collections.learningProjects.find(c => c.id === 'dataset-project');
    assert.ok(pendingPublic);
    assert.equal(pendingPublic.title, 'Pending queue course');
    assert.equal(pendingPublic.published, true);
    assert.equal(pendingPublic.locked, existingPublic.locked);
    assert.equal(pendingPublic.access, existingPublic.access);
    assert.equal(pendingPublic.locked, true);
    assert.equal(pendingPublic.access, 'members');
    assert.equal(pendingPublic.guidelines, undefined);
    assert.equal(guestContent.collections.projects.some(c => c.id === 'pending-queue-course' || c.title === 'Pending queue course'), false);
    assert.equal((await guest.request('/api/revision')).value.publishedRevision, guestContent._revision);

    const adminModel = (await admin.request('/api/admin/content')).value;
    adminModel.draft.heroSection.heroTitle = 'Admin still publishes';
    const adminSaved = await admin.request('/api/admin/content', 'PUT', { revision: adminModel.revision, content: adminModel.draft });
    assert.equal(adminSaved.status, 200);
    assert.equal((await admin.request('/api/admin/publish', 'POST', { revision: adminSaved.value.revision })).status, 200);
    assert.equal((await guest.request('/api/content')).value.heroSection.heroTitle, 'Admin still publishes');

    assert.deepEqual(allowedRoles(permissionFor('GET', '/uploads/student-work.pdf')), ['admin', 'learning_director', 'learning_team']);
    assert.equal(permissionFor('POST', '/api/upload-file'), 'admin.upload');
    assert.equal(permissionFor('GET', '/api/admin/not-a-real-route'), 'admin.only');
    const pdf = fs.readFileSync(path.join(__dirname, '..', 'uploads', 'deep_learning_core_handbook.pdf')).toString('base64');
    const upload = await admin.request('/api/upload-file', 'POST', { fileName: 'student-work.pdf', fileData: pdf, public: false });
    assert.equal(upload.status, 201, JSON.stringify(upload.value));
    assert.equal((await admin.request(upload.value.url)).status, 200);
    assert.equal((await director.request(upload.value.url)).status, 200);
    assert.equal((await team.request(upload.value.url)).status, 200);
    assert.equal((await guest.request(upload.value.url)).status, 403);
    assert.equal((await team.request('/api/admin/not-a-real-route')).status, 403);
  } finally {
    await stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
