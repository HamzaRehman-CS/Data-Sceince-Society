'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const nodemailer = require('nodemailer');
const webinarEmail = require('../lib/webinar-email');
const { containsLink } = require('../lib/link-check');

const SUBJECT = "You're registered: Unlock the Power of Data Science";
const configured = { GMAIL_USER: 'sender@example.invalid', GMAIL_APP_PASSWORD: 'fake app password' };
const registration = { id: 'r1', name: 'Ayesha & Omar <Khan> "Test" \'Q\'', registrationId: 'SECRET-ID-9', university: 'Example University', program: 'Data Science', semester: '3', email: 'student@example.invalid', whatsapp: '03001234567', linkedin: '' };
const fakePoster = async () => Buffer.from([0xff, 0xd8, 0xff, 0xd9]);

function recorder(behaviour = async () => ({ messageId: 'x' })) {
  const sent = [];
  return { sent, createTransport: () => ({ sendMail: message => { sent.push(message); return behaviour(message); }, close() {} }) };
}

function jpegSize(buffer) {
  assert.equal(buffer[0], 0xff);
  assert.equal(buffer[1], 0xd8);
  for (let i = 2; i < buffer.length - 9;) {
    if (buffer[i] !== 0xff) { i++; continue; }
    const marker = buffer[i + 1];
    if (marker >= 0xc0 && marker <= 0xc3) return { height: buffer.readUInt16BE(i + 5), width: buffer.readUInt16BE(i + 7) };
    i += 2 + buffer.readUInt16BE(i + 2);
  }
  throw new Error('No JPEG frame header found.');
}

test('link check rejects links and emails but keeps names and degrees with dots', () => {
  for (const value of ['https://spam.example', 'http://x', 'ftp://files', 'visit www.example', 'example.com', 'Ali spam.pk', 'uet.edu.pk', 'bit.ly/abc', 'me@example.com', 'name@', '[click](https://x)', '[click] (x)', '<a href=x>', 'mailto:me', 'javascript:alert(1)']) assert.equal(containsLink(value), true, value);
  for (const value of ['Dr. Ali Raza', "St. Joseph's College", 'B.Com (Hons.)', 'M.Sc. Data Science', 'B.Sc. Computer Science', 'M.Phil. Statistics', 'Ph.D. Data Science', 'Muhammad A. Rehman', 'PAF-IAST', 'Pak-Austria Fachhochschule Institute of Applied Sciences and Technology', 'NUST (SEECS), Islamabad']) assert.equal(containsLink(value), false, value);
});

test('email is "not configured" unless both Gmail variables are set', async () => {
  assert.equal(webinarEmail.mailConfig({}), null);
  assert.equal(webinarEmail.mailConfig({ GMAIL_USER: 'a@example.invalid' }), null);
  assert.equal(webinarEmail.mailConfig({ GMAIL_APP_PASSWORD: 'x' }), null);
  const { sent, createTransport } = recorder();
  const result = await webinarEmail.sendWebinarConfirmation(registration, { env: {}, createTransport, generatePoster: fakePoster });
  assert.equal(result.status, 'not_configured');
  assert.equal(sent.length, 0);
});

test('sent email has the exact subject, a JPEG poster and escaped text and HTML bodies', async () => {
  const { sent, createTransport } = recorder();
  const result = await webinarEmail.sendWebinarConfirmation(registration, { env: configured, createTransport, generatePoster: fakePoster });
  assert.equal(result.status, 'sent');
  assert.match(result.attemptedAt, /^\d{4}-\d\d-\d\dT/);
  const [message] = sent;
  assert.equal(message.subject, SUBJECT);
  assert.deepEqual(message.to, { name: registration.name, address: 'student@example.invalid' });
  assert.deepEqual(message.from, { name: 'Data Science Community', address: 'sender@example.invalid' });
  assert.equal(message.attachments.length, 1);
  assert.equal(message.attachments[0].filename, 'data-science-webinar-attending.jpg');
  assert.equal(message.attachments[0].contentType, 'image/jpeg');
  assert.ok(message.text.startsWith('Dear Ayesha & Omar <Khan> "Test" \'Q\',\n\nThank you for registering for our live webinar, Unlock the Power of Data Science, with Danial Amin on 16 December 2026 at 8:00 PM PKT, online via Zoom.'));
  assert.ok(message.text.includes("Your personal 'I'm Attending' poster is attached."));
  assert.ok(message.text.trimEnd().endsWith('We look forward to seeing you!\n\nWarm regards,\nData Science Community'));
  assert.ok(message.html.includes('Dear Ayesha &amp; Omar &lt;Khan&gt; &quot;Test&quot; &#39;Q&#39;,'));
  assert.ok(!message.html.includes('<Khan>'));
  assert.ok(message.html.includes('<a href="https://datasciencecommunity.online"'));
  for (const body of [message.text, message.html]) for (const secret of ['SECRET-ID-9', '03001234567', 'fake app password']) assert.ok(!body.includes(secret), secret);
});

test('CR/LF in the name never becomes an extra header and bad recipients are refused', async () => {
  const { sent, createTransport } = recorder();
  await webinarEmail.sendWebinarConfirmation({ ...registration, name: 'Sara\r\nX-Injected: yes' }, { env: configured, createTransport, generatePoster: fakePoster });
  assert.equal(sent[0].to.name, 'Sara X-Injected: yes');
  assert.ok(sent[0].text.startsWith('Dear Sara X-Injected: yes,'));

  const raw = await nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'unix' }).sendMail(webinarEmail.buildMessage({ ...registration, name: 'Sara\r\nX-Injected: yes' }, Buffer.from([0xff, 0xd8, 0xff, 0xd9]), 'sender@example.invalid'));
  const headers = raw.message.toString().split('\n\n')[0];
  assert.match(headers, /^Subject: You're registered: Unlock the Power of Data Science$/m);
  assert.doesNotMatch(headers, /^X-Injected:/m);
  assert.match(raw.message.toString(), /filename=data-science-webinar-attending\.jpg/);

  const refused = await webinarEmail.sendWebinarConfirmation({ ...registration, email: 'a@example.invalid\r\nBcc: b@example.invalid' }, { env: configured, createTransport, generatePoster: fakePoster });
  assert.deepEqual([refused.status, refused.code], ['failed', 'INVALID_RECIPIENT']);
  assert.equal(sent.length, 1);
});

test('failing sender, timeout and poster failure return failed with a short safe code', async () => {
  const failing = recorder(async () => { throw Object.assign(new Error('535 credentials secret-detail'), { code: 'EAUTH' }); });
  assert.deepEqual(await pick(webinarEmail.sendWebinarConfirmation(registration, { env: configured, createTransport: failing.createTransport, generatePoster: fakePoster })), { status: 'failed', code: 'EAUTH' });

  const odd = recorder(async () => { throw Object.assign(new Error('x'), { code: 'weird code with user@example.invalid' }); });
  assert.deepEqual(await pick(webinarEmail.sendWebinarConfirmation(registration, { env: configured, createTransport: odd.createTransport, generatePoster: fakePoster })), { status: 'failed', code: 'SEND_FAILED' });

  const hanging = recorder(() => new Promise(() => {}));
  const started = Date.now();
  assert.deepEqual(await pick(webinarEmail.sendWebinarConfirmation(registration, { env: configured, createTransport: hanging.createTransport, generatePoster: fakePoster, timeoutMs: 50 })), { status: 'failed', code: 'TIMEOUT' });
  assert.ok(Date.now() - started < 2000);

  const unused = recorder();
  assert.deepEqual(await pick(webinarEmail.sendWebinarConfirmation(registration, { env: configured, createTransport: unused.createTransport, generatePoster: async () => { throw new Error('canvas broke'); } })), { status: 'failed', code: 'POSTER_FAILED' });
  assert.equal(unused.sent.length, 0);
});

async function pick(promise) {
  const { status, code } = await promise;
  return { status, code };
}

async function startServer(env, args = []) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dss-webinar-email-'));
  const child = spawn(process.execPath, [...args, 'server.js'], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DATABASE_URL: '', WORKOS_API_KEY: '', WORKOS_CLIENT_ID: '', ADMIN_USERNAME: '', ADMIN_PASSWORD_HASH: '', VERCEL: '', NODE_ENV: 'test', DSS_MANUAL_SETUP: '0', DSS_DATA_DIR: dir, PORT: '0', GMAIL_USER: '', GMAIL_APP_PASSWORD: '', ...env },
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe']
  });
  let output = '';
  child.stderr.on('data', chunk => { output += chunk; });
  const base = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Server timeout\n' + output)), 15000);
    child.stdout.on('data', chunk => { output += chunk; const match = /DSS website: (http:\/\/localhost:\d+)/.exec(output); if (match) { clearTimeout(timer); resolve(match[1]); } });
    child.on('error', reject);
  });
  let cookie = '';
  async function request(route, method = 'GET', body) {
    const response = await fetch(base + route, { method, headers: { Cookie: cookie, ...(body === undefined ? {} : { 'Content-Type': 'application/json', Origin: base }) }, body: body === undefined ? undefined : JSON.stringify(body) });
    const setCookie = response.headers.get('set-cookie');
    if (setCookie) cookie = setCookie.split(';')[0];
    const text = await response.text();
    let value;
    try { value = JSON.parse(text); } catch { value = text; }
    return { status: response.status, text, value };
  }
  async function stop() {
    if (child.exitCode === null) { const exited = new Promise(r => child.once('exit', r)); child.kill(); await exited; }
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return { dir, request, stop, output: () => output };
}

const form = { registrationId: 'REG-77', university: 'Example University', program: 'Data Science', semester: '3', whatsapp: '03001234567', linkedin: '' };

test('registration returns 201 for sent, failed and timed-out email, saves the status and never returns the poster', { timeout: 90000 }, async () => {
  const server = await startServer(configured, ['--require', path.join(__dirname, 'mail-stub.cjs')]);
  try {
    const sent = await server.request('/api/webinar-register', 'POST', { ...form, name: registration.name, email: 'mail-sent@example.invalid' });
    assert.equal(sent.status, 201, sent.text);
    assert.deepEqual(Object.keys(sent.value).sort(), ['emailStatus', 'message', 'success']);
    assert.equal(sent.value.emailStatus, 'sent');
    assert.equal(sent.value.message, 'Thank you for registering! Your spot request has been received. We have emailed your confirmation and personal poster, so please check your inbox and spam folder. Our team will share the Zoom link by email before the webinar starts.');
    assert.ok(sent.text.length < 1000 && !/data:image|base64|\/9j\//.test(sent.text));

    const [mail] = JSON.parse(fs.readFileSync(path.join(server.dir, 'mail-capture.json'), 'utf8'));
    assert.equal(mail.subject, SUBJECT);
    assert.equal(mail.to.address, 'mail-sent@example.invalid');
    assert.equal(mail.attachments[0].filename, 'data-science-webinar-attending.jpg');
    assert.equal(mail.attachments[0].contentType, 'image/jpeg');
    assert.deepEqual(jpegSize(Buffer.from(mail.attachments[0].base64, 'base64')), { width: 1080, height: 1350 });
    assert.ok(mail.text.startsWith(`Dear ${registration.name},`));
    assert.ok(mail.html.includes('Dear Ayesha &amp; Omar &lt;Khan&gt; &quot;Test&quot; &#39;Q&#39;,'));

    const failed = await server.request('/api/webinar-register', 'POST', { ...form, name: 'Fail Path', email: 'mail-fail@example.invalid' });
    assert.equal(failed.status, 201, failed.text);
    assert.deepEqual(failed.value, { success: true, message: 'Thank you for registering! Your spot request has been received. Our team will contact you soon with the webinar details.', emailStatus: 'failed' });

    const slow = await server.request('/api/webinar-register', 'POST', { ...form, name: 'Timeout Path', email: 'mail-timeout@example.invalid' });
    assert.equal(slow.status, 201, slow.text);
    assert.equal(slow.value.emailStatus, 'failed');

    const stored = JSON.parse(fs.readFileSync(path.join(server.dir, 'database.json'), 'utf8')).webinarRegistrations;
    const byEmail = Object.fromEntries(stored.map(r => [r.email, r]));
    assert.equal(byEmail['mail-sent@example.invalid'].emailStatus, 'sent');
    assert.equal(byEmail['mail-sent@example.invalid'].emailError, undefined);
    assert.deepEqual([byEmail['mail-fail@example.invalid'].emailStatus, byEmail['mail-fail@example.invalid'].emailError], ['failed', 'EAUTH']);
    assert.deepEqual([byEmail['mail-timeout@example.invalid'].emailStatus, byEmail['mail-timeout@example.invalid'].emailError], ['failed', 'TIMEOUT']);
    for (const record of stored) { assert.match(record.emailAttemptedAt, /^\d{4}-\d\d-\d\dT/); assert.equal(record.poster, undefined); }
    const database = fs.readFileSync(path.join(server.dir, 'database.json'), 'utf8');
    for (const secret of ['secret-detail-should-not-be-stored', 'fake app password', '/9j/']) assert.ok(!database.includes(secret), secret);
    assert.ok(!server.output().includes('fake app password'));

    assert.equal((await server.request('/api/auth/login', 'POST', { username: 'admin', password: 'pass' })).status, 200);
    const csv = await server.request('/api/admin/webinar-registrations.csv');
    assert.equal(csv.status, 200);
    assert.match(csv.text, /"Email Status","Email Attempted At","Email Error"/);
    assert.match(csv.text, /"mail-sent@example\.invalid".*"sent"/);
    assert.match(csv.text, /"mail-fail@example\.invalid".*"failed","[^"]+","EAUTH"/);
  } finally {
    await server.stop();
  }
});

test('links in name, program or university are rejected with 400; names with dots are accepted', { timeout: 90000 }, async () => {
  const server = await startServer({});
  try {
    const message = 'Please remove links, website addresses and email addresses from your name, program and university.';
    for (const [field, value] of [['name', 'https://spam.example'], ['program', 'www.spam-offers'], ['university', 'me@example.com'], ['name', '[win](https://x.example)'], ['university', 'uet.edu.pk']]) {
      const response = await server.request('/api/webinar-register', 'POST', { ...form, name: 'Valid Name', email: `link-${field}-${value.length}@example.invalid`, [field]: value });
      assert.equal(response.status, 400, `${field}=${value}`);
      assert.equal(response.value.error, message);
    }
    const ok = await server.request('/api/webinar-register', 'POST', { ...form, name: 'Dr. Ali Raza', university: "St. Joseph's College", program: 'B.Com (Hons.)', email: 'dots@example.invalid' });
    assert.equal(ok.status, 201, ok.text);
    assert.equal(ok.value.emailStatus, 'not_configured');
    assert.equal(JSON.parse(fs.readFileSync(path.join(server.dir, 'database.json'), 'utf8')).webinarRegistrations.length, 1);
  } finally {
    await server.stop();
  }
});
