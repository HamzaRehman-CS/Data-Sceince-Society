'use strict';
// Preloaded with `node --require` into test servers so webinar emails never reach the network.
// The recipient address picks the outcome: mail-fail* rejects, mail-timeout* never settles, anything else is captured.
const fs = require('node:fs');
const path = require('node:path');
const nodemailer = require('nodemailer');

const captureFile = path.join(process.env.DSS_DATA_DIR, 'mail-capture.json');
nodemailer.createTransport = () => ({
  sendMail(message) {
    const to = message.to.address;
    if (to.startsWith('mail-fail')) return Promise.reject(Object.assign(new Error('Invalid login: 535 secret-detail-should-not-be-stored'), { code: 'EAUTH' }));
    if (to.startsWith('mail-timeout')) return new Promise(() => {});
    const captured = fs.existsSync(captureFile) ? JSON.parse(fs.readFileSync(captureFile, 'utf8')) : [];
    captured.push({
      from: message.from, to: message.to, subject: message.subject, text: message.text, html: message.html,
      attachments: message.attachments.map(a => ({ filename: a.filename, contentType: a.contentType, base64: Buffer.from(a.content).toString('base64') }))
    });
    fs.writeFileSync(captureFile, JSON.stringify(captured));
    return Promise.resolve({ messageId: 'stub' });
  },
  close() {}
});
require('../lib/webinar-email').settings.timeoutMs = 400;
