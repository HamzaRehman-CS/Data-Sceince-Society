'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');

test('webinar registration validation, duplicates, honeypot, admin CSV and public assets', { timeout: 90000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dss-webinar-'));
  let child, base;
  async function start() {
    child = spawn(process.execPath, ['server.js'], {
      cwd: path.join(__dirname, '..'),
      env: { ...process.env, DATABASE_URL: '', WORKOS_API_KEY: '', WORKOS_CLIENT_ID: '', ADMIN_USERNAME: '', ADMIN_PASSWORD_HASH: '', VERCEL: '', NODE_ENV: 'test', DSS_MANUAL_SETUP: '0', DSS_DATA_DIR: dir, PORT: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '' },
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe']
    });
    base = await new Promise((resolve, reject) => {
      let output = '';
      const timer = setTimeout(() => reject(new Error('Server timeout\n' + output)), 15000);
      child.stdout.on('data', chunk => {
        output += chunk;
        const match = /DSS website: (http:\/\/localhost:\d+)/.exec(output);
        if (match) { clearTimeout(timer); resolve(match[1]); }
      });
      child.stderr.on('data', chunk => { output += chunk; });
      child.on('error', reject);
    });
  }
  async function stop() {
    if (child.exitCode === null) {
      const exited = new Promise(r => child.once('exit', r));
      child.kill();
      await exited;
    }
  }
  function client() {
    return {
      cookie: '',
      async request(route, method = 'GET', body) {
        const response = await fetch(base + route, {
          method,
          redirect: 'manual',
          headers: {
            Cookie: this.cookie,
            ...(body === undefined ? {} : { 'Content-Type': 'application/json', Origin: base })
          },
          body: body === undefined ? undefined : JSON.stringify(body)
        });
        const cookie = response.headers.get('set-cookie');
        if (cookie) this.cookie = cookie.split(';')[0];
        const text = await response.text();
        let value;
        try { value = JSON.parse(text); } catch { value = text; }
        return { status: response.status, headers: response.headers, value };
      }
    };
  }
  try {
    await start();
    const guest = client(), admin = client();
    assert.equal((await admin.request('/api/auth/login', 'POST', { username: 'admin', password: 'pass' })).status, 200);

    const page = await guest.request('/webinar.html');
    assert.equal(page.status, 200);
    assert.match(String(page.value), /Webinar registration/);

    const poster = await guest.request('/assets/webinar-poster.jpeg');
    assert.equal(poster.status, 200);
    assert.match(poster.headers.get('content-type') || '', /image\/jpeg/i);

    const popupScript = await guest.request('/website/scripts/webinar-popup.js');
    assert.equal(popupScript.status, 200);

    const payload = {
      name: 'Test Student',
      registrationId: 'REG-1001',
      university: 'Example University',
      program: 'Data Science',
      semester: '3',
      email: 'webinar-test@example.invalid',
      whatsapp: '03001234567',
      linkedin: ''
    };
    const first = await guest.request('/api/webinar-register', 'POST', payload);
    assert.equal(first.status, 201, JSON.stringify(first.value));
    assert.deepEqual(first.value, { success: true, message: 'Thank you for registering! Your spot request has been received. Our team will contact you soon with the webinar details.', emailStatus: 'not_configured' });

    const duplicate = await guest.request('/api/webinar-register', 'POST', { ...payload, email: 'WEBINAR-TEST@example.invalid', registrationId: 'REG-1002' });
    assert.equal(duplicate.status, 409);

    const honeypot = await guest.request('/api/webinar-register', 'POST', { ...payload, email: 'bot@example.invalid', website: 'https://spam.example' });
    assert.equal(honeypot.status, 201);

    assert.equal((await guest.request('/api/webinar-register', 'POST', { ...payload, email: 'bad@example.invalid', semester: '9' })).status, 400);
    assert.equal((await guest.request('/api/admin/webinar-registrations')).status, 401);

    const list = await admin.request('/api/admin/webinar-registrations');
    assert.equal(list.status, 200);
    assert.equal(list.value.registrations.length, 1);
    assert.equal(list.value.registrations[0].email, 'webinar-test@example.invalid');

    const formula = await guest.request('/api/webinar-register', 'POST', {
      ...payload,
      name: '=1+1',
      email: 'csv-formula@example.invalid',
      registrationId: 'REG-CSV'
    });
    assert.equal(formula.status, 201);

    const csv = await admin.request('/api/admin/webinar-registrations.csv');
    assert.equal(csv.status, 200);
    assert.match(csv.headers.get('content-type') || '', /text\/csv/i);
    assert.match(String(csv.value), /'=1\+1/);
    assert.match(String(csv.value), /csv-formula@example\.invalid/);
    assert.match(String(csv.value), /"Email Status"/);
    assert.match(String(csv.value), /"not_configured"/);

    const overview = await admin.request('/api/admin/overview');
    assert.ok(Array.isArray(overview.value.webinarRegistrations));
    assert.ok(overview.value.webinarRegistrations.length >= 2);

    const stored = JSON.parse(fs.readFileSync(path.join(dir, 'database.json'), 'utf8'));
    assert.ok(Array.isArray(stored.webinarRegistrations));
    const storedFirst = stored.webinarRegistrations.find(r => r.email === 'webinar-test@example.invalid');
    assert.equal(storedFirst.emailStatus, 'not_configured');
    assert.equal(storedFirst.emailError, undefined);
  } finally {
    await stop();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
