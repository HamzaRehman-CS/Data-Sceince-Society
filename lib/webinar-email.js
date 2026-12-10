'use strict';
const nodemailer = require('nodemailer');
const webinarPoster = require('./webinar-poster');

const SUBJECT = "You're registered: Unlock the Power of Data Science";
const ATTACHMENT_NAME = 'data-science-webinar-attending.jpg';
const settings = { timeoutMs: 12000 };

function mailConfig(env = process.env) {
  const user = String(env.GMAIL_USER || '').trim(), pass = String(env.GMAIL_APP_PASSWORD || '').replace(/\s+/g, '');
  return user && pass ? { user, pass } : null;
}

const headerSafe = value => String(value ?? '').replace(/[\r\n\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim();
const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const validRecipient = address => /^[^\s@<>()[\]\\,;:"]+@[^\s@<>()[\]\\,;:"]+\.[^\s@<>()[\]\\,;:"]+$/.test(address);

const PARAGRAPHS = [
  'Thank you for registering for our live webinar, Unlock the Power of Data Science, with Danial Amin on 16 December 2026 at 8:00 PM PKT, online via Zoom.',
  "Your personal 'I'm Attending' poster is attached. Download it and post it on your LinkedIn profile to let your network know you're joining, and invite them to register at datasciencecommunity.online.",
  'The Zoom link will be shared with you by email when the webinar is about to start. Please keep your slot free for this exciting and valuable session.',
  'We look forward to seeing you!'
];

function emailText(name) {
  return [`Dear ${headerSafe(name)},`, ...PARAGRAPHS, 'Warm regards,\nData Science Community'].join('\n\n') + '\n';
}

function emailHtml(name) {
  const paragraph = text => `<p style="margin:0 0 16px">${escapeHtml(text).replace('datasciencecommunity.online', '<a href="https://datasciencecommunity.online" style="color:#13438a">datasciencecommunity.online</a>')}</p>`;
  return `<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(SUBJECT)}</title></head>`
    + '<body style="margin:0;padding:24px;background:#f4f7fb;font-family:Arial,Helvetica,sans-serif;color:#0f172a;font-size:16px;line-height:1.6">'
    + '<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:12px;padding:32px;border:1px solid #dbe4f0">'
    + `<p style="margin:0 0 16px">Dear ${escapeHtml(headerSafe(name))},</p>`
    + PARAGRAPHS.map(paragraph).join('')
    + '<p style="margin:0">Warm regards,<br>Data Science Community</p>'
    + '</div></body></html>';
}

function buildMessage(registration, poster, from) {
  return {
    from: { name: 'Data Science Community', address: from },
    to: { name: headerSafe(registration.name), address: registration.email },
    subject: SUBJECT,
    text: emailText(registration.name),
    html: emailHtml(registration.name),
    attachments: [{ filename: ATTACHMENT_NAME, content: Buffer.from(poster), contentType: 'image/jpeg' }],
    disableFileAccess: true,
    disableUrlAccess: true
  };
}

function gmailTransport(config) {
  return nodemailer.createTransport({
    host: 'smtp.gmail.com', port: 465, secure: true,
    auth: { user: config.user, pass: config.pass },
    connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 12000,
    disableFileAccess: true, disableUrlAccess: true
  });
}

function withTimeout(promise, ms) {
  let timer;
  const timeout = new Promise((_, reject) => { timer = setTimeout(() => reject(Object.assign(new Error('Email timed out.'), { code: 'TIMEOUT' })), ms); });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Only short, known-shaped codes are kept: provider messages can echo addresses or credentials.
const safeCode = error => (typeof error?.code === 'string' && /^[A-Z][A-Z_]{1,23}$/.test(error.code) ? error.code : 'SEND_FAILED');

async function sendWebinarConfirmation(registration, { env = process.env, createTransport = gmailTransport, generatePoster = webinarPoster.generateWebinarPoster, timeoutMs = settings.timeoutMs } = {}) {
  const attemptedAt = new Date().toISOString();
  const config = mailConfig(env);
  if (!config) return { status: 'not_configured', attemptedAt };
  const address = String(registration.email || '');
  if (!validRecipient(address)) return { status: 'failed', code: 'INVALID_RECIPIENT', attemptedAt };
  let poster;
  try {
    poster = await generatePoster(webinarPoster.posterInput(registration));
  } catch (error) {
    console.warn('[Webinar email] Not sent: POSTER_FAILED', error?.name || 'Error');
    return { status: 'failed', code: 'POSTER_FAILED', attemptedAt };
  }
  let transport;
  try {
    transport = createTransport(config);
    await withTimeout(Promise.resolve(transport.sendMail(buildMessage({ ...registration, email: address }, poster, config.user))), timeoutMs);
    return { status: 'sent', attemptedAt };
  } catch (error) {
    const code = safeCode(error);
    console.warn('[Webinar email] Not sent:', code);
    return { status: 'failed', code, attemptedAt };
  } finally {
    try { transport?.close?.(); } catch {}
  }
}

module.exports = { SUBJECT, ATTACHMENT_NAME, settings, mailConfig, escapeHtml, emailText, emailHtml, buildMessage, sendWebinarConfirmation };
