'use strict';
const crypto = require('node:crypto');
const { containsLink } = require('./link-check');
const { mailConfig } = require('./webinar-email');

const TEAMS = {
  'platform-development': 'Platform & Development Team',
  'pr-communication': 'PR & Communication Team',
  'event-media': 'Event Management & Media Team',
  'projects-platform': 'Projects & Platform Team'
};
const TEAM_IDS = Object.keys(TEAMS);
const TEAM_ROLES = ['director', 'member'];
const digest = value => crypto.createHash('sha256').update(String(value)).digest('hex');
const productionLike = (env = process.env) => !!(env.VERCEL || env.NODE_ENV === 'production');

function teamName(id) { return TEAMS[id] || ''; }
function isTeamAccount(user) {
  return !!(user && (user.status === 'incomplete' || TEAM_IDS.includes(user.team) || ['learning_team', 'learning_director', 'team_member', 'team_director'].includes(user.role) || user.requestedRole === 'learning_team' || user.requestedTeamRole));
}
function needsTeamRequest(user) {
  return !!(user && (user.status === 'incomplete' || user.status === 'rejected'));
}
function submittedTeamRequest(user) {
  return !!(user && isTeamAccount(user) && user.status !== 'incomplete');
}
function isTeamDirector(user) {
  return !!(user && user.status === 'approved' && (user.role === 'learning_director' || user.role === 'team_director' || user.teamRole === 'director' && isTeamAccount(user)));
}
function normalizeTeamUser(user) {
  if (!user || !isTeamAccount(user) && user.role !== 'learning_team' && user.role !== 'learning_director') return user;
  if (user.role === 'learning_team' || user.role === 'learning_director' || user.requestedRole === 'learning_team') user.team ||= 'projects-platform';
  if (!TEAM_ROLES.includes(user.teamRole)) user.teamRole = user.role === 'learning_director' || user.role === 'team_director' || user.requestedTeamRole === 'director' ? 'director' : 'member';
  if (!TEAM_ROLES.includes(user.requestedTeamRole)) user.requestedTeamRole = user.teamRole;
  return user;
}
function publicTeamAccount(user, { phone = false } = {}) {
  normalizeTeamUser(user);
  const row = {
    id: user.id, name: user.name, email: user.email, team: user.team || '', teamName: teamName(user.team),
    teamRole: user.teamRole || 'member', requestedTeamRole: user.requestedTeamRole || user.teamRole || 'member',
    role: user.role, status: user.status, createdAt: user.createdAt, reviewNote: user.reviewNote || ''
  };
  if (phone) row.phone = user.phone || user.profile?.phone || '';
  if (!row.team) { row.team = 'projects-platform'; row.teamName = teamName(row.team); }
  return row;
}
function applyWorkosRequest(user, input, fail) {
  if (!user) fail(401, 'Please sign in.');
  if (user.status === 'suspended') fail(403, 'This account is suspended and cannot send a new request.');
  if (user.status === 'approved') fail(409, 'This account already has team access.');
  if (user.status === 'pending') fail(409, 'A request for this account is already waiting for a decision.');
  if (user.status !== 'incomplete' && user.status !== 'rejected') fail(403, 'This account cannot send a team request.');
  if (input.role === 'admin' || input.requestedRole === 'admin' || input.teamRole === 'admin' || input.status === 'approved') fail(403, 'Team requests cannot create an administrator or approve access.');
  const name = readName(input.name, fail), phone = readPhone(input.phone, fail);
  const team = readTeam(input.team, fail), teamRole = readTeamRole(input.teamRole || input.roleRequested, fail);
  const projects = team === 'projects-platform';
  user.name = name;
  user.phone = phone;
  user.profile = { ...(user.profile || {}), phone };
  user.team = team;
  user.teamRole = 'member';
  user.requestedTeamRole = teamRole;
  user.role = projects ? 'learning_team' : 'team_member';
  user.requestedRole = projects ? 'learning_team' : 'team_member';
  user.status = 'pending';
  user.reviewNote = '';
  user.createdAt = new Date().toISOString();
  delete user.teamRequestOpen;
  return user;
}
function readPhone(value, fail) {
  const raw = String(value ?? '').trim();
  if (!/^[+\d\s-]{10,24}$/.test(raw)) fail(400, 'Enter a phone number with 10 to 15 digits.');
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15) fail(400, 'Enter a phone number with 10 to 15 digits.');
  return raw.slice(0, 24);
}
function readName(value, fail) {
  const name = String(value ?? '').trim();
  if (name.length < 2 || name.length > 100) fail(400, 'Enter a name of 2 to 100 characters.');
  if (containsLink(name)) fail(400, 'Please remove links from your name.');
  return name;
}
function readPassword(password, confirm, fail) {
  if (typeof password !== 'string' || password.length < 10 || password.length > 128 || !/[A-Za-z]/.test(password) || !/\d/.test(password)) fail(400, 'Use a password of at least 10 characters with a letter and a number.');
  if (password !== confirm) fail(400, 'The passwords do not match.');
  return password;
}
function readTeam(value, fail) {
  if (!TEAM_IDS.includes(value)) fail(400, 'Choose one of the listed teams.');
  return value;
}
function readTeamRole(value, fail) {
  if (!TEAM_ROLES.includes(value)) fail(400, 'Choose Director or Member.');
  return value;
}
function clientIp(req, env = process.env) {
  return env.VERCEL ? (req.headers['x-vercel-forwarded-for'] || req.headers['x-forwarded-for'] || req.socket.remoteAddress) : req.socket.remoteAddress;
}
function pruneCodes(db, now = Date.now()) {
  db.teamEmailCodes = (db.teamEmailCodes || []).filter(item => item.expires > now - 3600000);
  db.teamVerifyTickets = (db.teamVerifyTickets || []).filter(item => item.expires > now);
}
const codeTtl = () => process.env.NODE_ENV === 'test' && process.env.DSS_TEAM_CODE_TTL_MS ? Number(process.env.DSS_TEAM_CODE_TTL_MS) : 600000;
const codeCooldown = () => process.env.NODE_ENV === 'test' && process.env.DSS_TEAM_CODE_COOLDOWN_MS ? Number(process.env.DSS_TEAM_CODE_COOLDOWN_MS) : 60000;
function canSendCode(db, address, now = Date.now()) {
  pruneCodes(db, now);
  const recent = db.teamEmailCodes.filter(item => item.email === address && item.sentAt > now - 3600000);
  if (recent.some(item => item.sentAt > now - codeCooldown())) return { ok: false, error: 'Please wait 60 seconds before requesting another code.', retryAt: Math.max(...recent.map(item => item.sentAt)) + codeCooldown() };
  if (recent.length >= 3) return { ok: false, error: 'Too many codes were sent to this email. Please try again later.', retryAt: Math.min(...recent.map(item => item.sentAt)) + 3600000 };
  return { ok: true };
}
function storeCode(db, address, code, now = Date.now()) {
  pruneCodes(db, now);
  for (const item of db.teamEmailCodes) if (item.email === address && !item.used) item.used = true;
  db.teamEmailCodes.push({ email: address, hash: digest(code), expires: now + codeTtl(), attempts: 0, sentAt: now, used: false });
}
function checkCode(db, address, code, now = Date.now()) {
  pruneCodes(db, now);
  const row = [...db.teamEmailCodes].reverse().find(item => item.email === address && !item.used);
  if (!row || row.expires <= now) return { ok: false, error: 'That code is invalid or has expired. Request a new code.' };
  if (row.attempts >= 5) return { ok: false, error: 'Too many incorrect codes. Request a new code.' };
  const actual = Buffer.from(row.hash, 'hex'), expected = Buffer.from(digest(String(code || '').trim()), 'hex');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) {
    row.attempts++;
    return { ok: false, error: row.attempts >= 5 ? 'Too many incorrect codes. Request a new code.' : 'That code is incorrect.' };
  }
  row.used = true;
  const ticket = crypto.randomBytes(24).toString('hex');
  db.teamVerifyTickets.push({ email: address, hash: digest(ticket), expires: now + 900000 });
  return { ok: true, ticket };
}
function consumeTicket(db, address, ticket, now = Date.now()) {
  pruneCodes(db, now);
  const row = db.teamVerifyTickets.find(item => item.email === address && item.hash === digest(String(ticket || '')) && item.expires > now);
  if (!row) return false;
  db.teamVerifyTickets = db.teamVerifyTickets.filter(item => item !== row);
  return true;
}
function newCode() { return String(crypto.randomInt(0, 1000000)).padStart(6, '0'); }
async function deliverCode(address, code, { env = process.env, dataDir, sendMail } = {}) {
  const config = mailConfig(env);
  if (env.NODE_ENV === 'test' && env.DSS_TEAM_MAIL_CAPTURE === '1' && dataDir) {
    const fs = require('node:fs'), path = require('node:path');
    const file = path.join(dataDir, 'team-mail.json');
    const current = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : {};
    current[address] = { code, at: new Date().toISOString() };
    fs.writeFileSync(file, JSON.stringify(current));
    return { status: 'captured' };
  }
  if (!config) {
    if (!productionLike(env)) console.log('[Team verification] Local test code for ' + address + ': ' + code);
    return { status: productionLike(env) ? 'not_configured' : 'logged' };
  }
  const nodemailer = require('nodemailer');
  const transport = sendMail ? null : nodemailer.createTransport({ host: 'smtp.gmail.com', port: 465, secure: true, auth: { user: config.user, pass: config.pass }, connectionTimeout: 10000, greetingTimeout: 10000, socketTimeout: 12000, disableFileAccess: true, disableUrlAccess: true });
  const message = {
    from: { name: 'Data Science Community', address: config.user },
    to: address,
    subject: 'Your Data Science Community verification code',
    text: 'Your Data Science Community verification code is ' + code + '.\n\nThis code expires in 10 minutes. If you did not request it, you can ignore this email.\n',
    html: '<p>Your Data Science Community verification code is <strong>' + code + '</strong>.</p><p>This code expires in 10 minutes. If you did not request it, you can ignore this email.</p>'
  };
  try {
    if (sendMail) await sendMail(message);
    else await transport.sendMail(message);
    return { status: 'sent' };
  } finally {
    try { transport?.close?.(); } catch {}
  }
}
function applyTeamDecision(user, actor, input, fail) {
  normalizeTeamUser(user);
  const action = input.action || (input.status === 'approved' ? 'approve' : input.status === 'rejected' ? 'reject' : input.status === 'suspended' ? 'suspend' : input.status === 'approved' && input.reactivate ? 'reactivate' : '');
  const note = String(input.reviewNote || input.note || '').trim().slice(0, 2000);
  if (input.role === 'admin' || input.requestedRole === 'admin' || input.teamRole === 'admin') fail(403, 'Team requests cannot create an administrator.');
  if (actor.id === user.id) fail(403, 'You cannot approve or change your own team request.');
  const actorIsAdmin = actor.role === 'admin';
  if (!actorIsAdmin) {
    if (!isTeamDirector(actor)) fail(403, 'You do not have permission to review team requests.');
    if ((user.team || 'projects-platform') !== (actor.team || 'projects-platform')) fail(403, 'You can only review requests for your own team.');
    if ((user.requestedTeamRole || 'member') === 'director' || user.role === 'learning_director' || user.role === 'team_director') fail(403, 'Only an administrator can approve or change a director.');
  }
  if (action === 'approve' || input.status === 'approved') {
    const wantsDirector = input.role === 'learning_director' || input.teamRole === 'director' || user.requestedTeamRole === 'director';
    if (wantsDirector && !actorIsAdmin) fail(403, 'Only an administrator can appoint a director.');
    user.status = 'approved';
    user.teamRole = wantsDirector ? 'director' : 'member';
    user.requestedTeamRole = user.teamRole;
    if ((user.team || 'projects-platform') === 'projects-platform') {
      user.team = 'projects-platform';
      user.role = user.teamRole === 'director' ? 'learning_director' : 'learning_team';
      user.requestedRole = 'learning_team';
    } else {
      user.role = user.teamRole === 'director' ? 'team_director' : 'team_member';
      user.requestedRole = user.role;
    }
    user.reviewNote = note;
  } else if (action === 'reject' || input.status === 'rejected') {
    if (!note) fail(400, 'Add a note before rejecting this request.');
    user.status = 'rejected';
    user.reviewNote = note;
  } else if (action === 'suspend' || input.status === 'suspended') {
    if (!actorIsAdmin) fail(403, 'Only an administrator can suspend or reactivate a team account.');
    user.status = 'suspended';
    if (note) user.reviewNote = note;
  } else if (action === 'reactivate') {
    if (!actorIsAdmin) fail(403, 'Only an administrator can suspend or reactivate a team account.');
    if (user.status !== 'suspended') fail(400, 'Only a suspended account can be reactivated.');
    user.status = 'approved';
    if (note) user.reviewNote = note;
  } else fail(400, 'Choose accept, reject, suspend or reactivate.');
  user.reviewedAt = new Date().toISOString();
  return action || input.status;
}

module.exports = { TEAMS, TEAM_IDS, TEAM_ROLES, teamName, isTeamAccount, isTeamDirector, needsTeamRequest, submittedTeamRequest, normalizeTeamUser, publicTeamAccount, readPhone, readName, readPassword, readTeam, readTeamRole, applyWorkosRequest, clientIp, canSendCode, storeCode, checkCode, consumeTicket, newCode, deliverCode, applyTeamDecision, productionLike };
