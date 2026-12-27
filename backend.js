'use strict';
const http = require('node:http'), fs = require('node:fs'), path = require('node:path'), crypto = require('node:crypto');
const fsp = fs.promises, scrypt = require('node:util').promisify(crypto.scrypt), { gzipSync } = require('node:zlib');
const ROOT = __dirname, DATA = process.env.DSS_DATA_DIR || path.join(process.env.VERCEL ? require('node:os').tmpdir() : ROOT, '.private');
const auth = require('./lib/workos-auth').createAuth();
const privateAdmin = require('./lib/admin-auth').createAdminAuth();
const storage = require('./lib/storage').createStorage();
const { committedResponse } = require('./lib/committed-response');
const { normalizeContent, adminLink } = require('./lib/workspace-config');
const { eligible: taskEligible, taskInput } = require('./lib/tasks');
const learningProjects = require('./lib/learning-projects');
const permissions = require('./lib/permissions');
const teamAccess = require('./lib/team-access');
const webinarEmail = require('./lib/webinar-email');
const { containsLink } = require('./lib/link-check');
const { normalizeApplications, validateApplications, applicationAnswers } = require('./lib/application-config');
fs.mkdirSync(DATA, { recursive: true });
const DB = path.join(DATA, 'database.json'), clone = v => structuredClone(v);
const seed = JSON.parse(fs.readFileSync(path.join(ROOT, 'website/content-seed.json'), 'utf8'));
seed.pages ||= {}; seed.blocks ||= {}; seed.announcements ||= [];
const { findCertificate } = require('./lib/certificates');
seed.collections.navigation ||= ['index:Home', 'about:About', 'research:Research', 'projects:Projects', 'events:Events', 'blog:Blog', 'resources:Resources', 'community:Community', 'arcade:Play Mini Game', 'verification:Verification', 'join:Join us', 'contact:Contact', 'member-dashboard:My dashboard'].map(value => { const [page, title] = value.split(':'); return { id: 'nav-' + page, title, link: page + '.html', requiresAuth: false }; });
seed.collections.announcements ||= [];
seed.portal ||= { loginHeading: 'Welcome back.', loginDescription: 'Your people. Your projects. Your next possibility.', studentDescription: 'Your space to learn, build and connect with students across Pakistan.', ambassadorDescription: 'Lead your campus. Share opportunities. Help your community grow.' };
for (const [key, records] of Object.entries(seed.collections || {})) records.forEach((record, i) => { record.id ??= `${key}-${i + 1}`; });
let db = fs.existsSync(DB) ? JSON.parse(fs.readFileSync(DB, 'utf8')) : { users: [], sessions: [], inquiries: [], registrations: [], bookmarks: [], activities: [], audit: [], uploads: [], webinarRegistrations: [], content: clone(seed), draft: clone(seed), revision: 1, publishedRevision: 1, history: [] };
// Upgrade only untouched design defaults; preserve accounts, drafts and custom copy.
const designDefaults = JSON.parse(fs.readFileSync(path.join(ROOT, 'website/design-defaults.json'), 'utf8'));
function upgradeDesign(content) {
  const professionalBios = [
    'Leads the society’s direction and brings teams together around learning, collaboration and meaningful student projects.',
    'Supports team leads and coordinates programmes that help members turn ideas into shared learning experiences.',
    'Keeps society planning, communications and documentation organised so every team can contribute effectively.',
    'Coordinates workshops, meetups and society events, from programme planning to the member experience.',
    'Builds relationships and communicates opportunities that connect the society with its wider community.',
    'Shares society news, learning opportunities and member stories across the society’s digital channels.',
    'Shapes the visual identity of society activities and creates welcoming, consistent experiences for members.',
    'Supports event logistics, venue preparation and on-the-day coordination for society activities.',
    'Builds and maintains the society’s digital experience, helping members find information and stay connected.'
  ];
  for (const member of content.collections?.team || []) { const index = seed.collections.team.findIndex(original => String(original.id) === String(member.id) && original.name === member.name); if (index >= 0 && member.bio === seed.collections.team[index].bio) member.bio = professionalBios[index] || member.bio; }
  if (content._designVersion === 2) return;
  for (const group of ['heroSection', 'pillars']) { content[group] ||= {}; for (const [key, value] of Object.entries(designDefaults.next[group])) if (content[group][key] === undefined || content[group][key] === designDefaults.previous[group][key]) content[group][key] = value; }
  content.pageHeaders ||= {}; content.pageHeaders.about ||= {};
  for (const [key, value] of Object.entries(designDefaults.next.about)) if (content.pageHeaders.about[key] === undefined || content.pageHeaders.about[key] === designDefaults.previous.about[key]) content.pageHeaders.about[key] = value;
  if (!Array.isArray(content.banners)) { const old = content.bannerSettings || {}; const unchanged = old.bannerText === seed.bannerSettings?.bannerText; content.banners = old.bannerText ? [{ id: 'membership-announcement', label: unchanged ? 'Applications open' : old.badgeText || 'Society update', text: unchanged ? 'Your next chapter starts here. DSS membership applications are open.' : old.bannerText, cta: unchanged ? 'Find your place' : old.ctaText || 'Learn more', link: unchanged ? 'join.html' : old.targetPage === 'custom' ? old.customUrl : old.targetPage || 'events.html', active: old.bannerActive !== false, placement: 'top', tone: 'mint', pages: 'all', startsAt: '', endsAt: '' }] : []; }
  content.theme ||= {}; content.theme.canvasEnabled ??= true; content.theme.canvasOpacity ??= '65'; content._designVersion = 2;
}
upgradeDesign(db.content); upgradeDesign(db.draft);
// Migrate only untouched defaults; custom content and page edits take precedence.
const refreshDefaults = JSON.parse(fs.readFileSync(path.join(ROOT, 'website/identity-defaults.json'), 'utf8'));
function refreshIdentity(content) {
  if (content._identityVersion === 3) return;
  const localEvents = [
    { title: 'Python & Data: The First Notebook', type: 'Beginner workshop', loc: 'Online · Pakistan', date: 'Schedule to be announced', desc: 'A practical introduction to Python, notebooks, and exploring your first dataset. Programme details will be announced by the society.' },
    { title: 'Build for Pakistan: A Data Challenge', type: 'Community challenge', loc: 'Pakistan · Format to be announced', date: 'Schedule to be announced', desc: 'Explore how data can help answer questions that matter to communities in Pakistan. The society will share the brief and schedule here.' },
    { title: 'The DSS Community Meetup', type: 'Community meetup', loc: 'Pakistan · Venue to be announced', date: 'Schedule to be announced', desc: 'Meet fellow learners, exchange project ideas, and hear from the community. Watch this space for confirmed details.' },
    { title: 'From Dataset to Dashboard', type: 'Practical workshop', loc: 'Online · Pakistan', date: 'Schedule to be announced', desc: 'Learn to ask useful questions, explore a dataset, and communicate your findings. Session details will be confirmed by the society.' }
  ];
  for (const event of content.collections?.events || []) {
    const index = seed.collections.events.findIndex(e => String(e.id) === String(event.id));
    if (index < 0 || !localEvents[index]) continue;
    for (const [key, value] of Object.entries(localEvents[index])) if (event[key] === seed.collections.events[index][key]) event[key] = value;
  }
  for (const [group, fields] of Object.entries(refreshDefaults)) {
    content[group] ||= {};
    for (const [key, value] of Object.entries(fields)) {
      if (group === 'pageHeaders') {
        content[group][key] ||= {};
        for (const [field, text] of Object.entries(value)) if (!content[group][key][field] || content[group][key][field] === seed[group]?.[key]?.[field] || content[group][key][field] === designDefaults.next[key]?.[field]) content[group][key][field] = text;
      } else if (content[group][key] === undefined || content[group][key] === seed[group]?.[key] || content[group][key] === designDefaults.next[group]?.[key] || content[group][key] === 'One account for students, ambassadors, and administrators.') content[group][key] = value;
    }
  }
  content._identityVersion = 3;
}
refreshIdentity(db.content); refreshIdentity(db.draft);
const visualDefaults = JSON.parse(fs.readFileSync(path.join(ROOT, 'website/visual-defaults.json'), 'utf8'));
function upgradeVisual(content) {
  if (content._visualVersion === 4) return;
  for (const [group, values] of Object.entries(visualDefaults)) {
    content[group] ||= {};
    for (const [key, value] of Object.entries(values)) {
      if (group === 'pageHeaders') {
        content[group][key] ||= {};
        for (const [field, text] of Object.entries(value)) if (!content[group][key][field] || content[group][key][field] === refreshDefaults[group]?.[key]?.[field]) content[group][key][field] = text;
      } else if (group === 'theme' || content[group][key] === undefined || content[group][key] === refreshDefaults[group]?.[key] || content[group][key] === designDefaults.next[group]?.[key] || content[group][key] === seed[group]?.[key]) content[group][key] = value;
    }
  }
  content.collections.opportunities ||= [];
  content._visualVersion = 4;
}
upgradeVisual(db.content); upgradeVisual(db.draft);
normalizeContent(db.content); normalizeContent(db.draft);
if (learningProjects.restoreWipedTeamPending(db.draft.collections.learningProjects, db.content.collections.learningProjects) && !storage && fs.existsSync(DB)) fs.writeFileSync(DB, JSON.stringify(db, null, 2), { mode: 0o600 });
db.contributions ||= [];
db.verificationCodes ||= [];
db.webinarRegistrations ||= [];
for (const user of db.users) if (user.role === 'student' && user.status === 'pending') user.role = 'member';
if (!db.users.some(u => u.role === 'admin') && process.env.DSS_MANUAL_SETUP !== '1' && !auth.enabled && !process.env.VERCEL && process.env.NODE_ENV !== 'production' && !process.env.DATABASE_URL) {
  const salt = crypto.randomBytes(16).toString('hex');
  db.users.push({ id: crypto.randomUUID(), username: 'admin', name: 'Society administrator', email: 'admin@dss.local', password: salt + ':' + crypto.scryptSync('pass', salt, 64).toString('hex'), role: 'admin', status: 'approved', createdAt: new Date().toISOString() });
  fs.writeFileSync(DB, JSON.stringify(db, null, 2), { mode: 0o600 });
}
const tokenFile = path.join(DATA, 'setup-token');
let setupToken = '';
if (!db.users.some(u => u.role === 'admin') && !auth.enabled && !process.env.VERCEL) {
  setupToken = fs.existsSync(tokenFile) ? fs.readFileSync(tokenFile, 'utf8') : crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(tokenFile, setupToken, { mode: 0o600 });
}
let queue = Promise.resolve();
let storageSynced = false, storageCheckedAt = 0, storageTx = '', lastCommitTx = '', storageSyncPromise = null, mutateEpoch = 0;
function prepareLoadedState() {
  db.contributions ||= [];
  db.verificationCodes ||= [];
  db.teamEmailCodes ||= [];
  db.teamVerifyTickets ||= [];
  db.webinarRegistrations ||= [];
  for (const user of db.users) teamAccess.normalizeTeamUser(user);
  normalizeContent(db.content);
  normalizeContent(db.draft);
  learningProjects.restoreWipedTeamPending(db.draft.collections.learningProjects, db.content.collections.learningProjects);
}
async function syncFromStorage(maxAgeMs = 1500) {
  if (!storage || process.env.VERCEL) return;
  if (storageSynced && Date.now() - storageCheckedAt < maxAgeMs) return;
  if (storageSyncPromise) return storageSyncPromise;
  const startEpoch = mutateEpoch;
  storageSyncPromise = (async () => {
    try {
      if (!storageSynced || typeof storage.probe !== 'function') {
        const loaded = typeof storage.load === 'function' ? await storage.load(db) : null;
        if (loaded?.data && mutateEpoch === startEpoch) {
          db = loaded.data;
          prepareLoadedState();
          storageTx = loaded.tx || '';
          storageSynced = true;
          storageCheckedAt = Date.now();
          return;
        }
      }
      const p = await storage.probe(db);
      if (mutateEpoch !== startEpoch) return;
      if (!p || p.tx !== storageTx || p.state !== (db.stateRevision || 0) || p.pub !== db.publishedRevision) {
        const prevPub = db.publishedRevision;
        const loaded = typeof storage.load === 'function' ? await storage.load(db) : null;
        if (loaded?.data && mutateEpoch === startEpoch) {
          db = loaded.data;
          prepareLoadedState();
          storageTx = loaded.tx || '';
          if (db.publishedRevision !== prevPub) broadcast();
        }
      }
      if (mutateEpoch === startEpoch) {
        storageSynced = true;
        storageCheckedAt = Date.now();
      }
    } finally {
      storageSyncPromise = null;
    }
  })();
  return storageSyncPromise;
}
function mutate(fn) {
  const run = queue.then(async () => {
    mutateEpoch++;
    const before = clone(db);
    try { const value = await fn(); db.stateRevision = (db.stateRevision || 0) + 1; if (process.env.VERCEL && !storage) fail(503, 'Persistent database is not configured.'); if (storage) { const tx = await storage.save(db); if (tx) { lastCommitTx = tx; storageTx = tx; } storageSynced = true; storageCheckedAt = Date.now(); } else { await fsp.writeFile(DB + '.tmp', JSON.stringify(db, null, 2), { mode: 0o600 }); await fsp.rename(DB + '.tmp', DB); } mutateEpoch++; return value; }
    catch (error) { db = before; mutateEpoch++; throw error; }
  }); queue = run.catch(() => { }); return run;
}
function fail(code, message) { throw Object.assign(new Error(message), { code }); }
function clean(value, max = 2000) { return String(value ?? '').trim().slice(0, max); }
function email(value) { const result = clean(value, 254).toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) fail(400, 'Enter a valid email address.'); return result; }
function validateAmbassador(profile, consent) {
  for (const key of ['university', 'studentId', 'major', 'phone', 'city', 'province', 'semester', 'cnic', 'pitch', 'availability']) if (!profile[key]) fail(400, 'Complete all required ambassador application fields.');
  if (!/^(?:\+92|0)3\d{9}$/.test(profile.phone.replace(/[\s-]/g, ''))) fail(400, 'Enter a Pakistani mobile number, such as 03001234567.');
  if (!/^\d{5}-?\d{7}-?\d$/.test(profile.cnic)) fail(400, 'Enter your 13-digit CNIC or B-form number.');
  if (profile.pitch.length < 30) fail(400, 'Tell us about your campus plan in at least 30 characters.');
  if (profile.portfolio && !/^https?:\/\//.test(profile.portfolio)) fail(400, 'Use a full website URL for your portfolio.');
  if (consent !== true) fail(400, 'Confirm your consent to application review.');
  profile.consentAt = new Date().toISOString();
}
function safeURL(value) { return !value || /^(https?:\/\/|mailto:|tel:|\/(?!\/)|#|[a-z0-9_-]+\.html(?:[?#]|$))/i.test(value) && !/[\x00-\x20<>"'\\]/.test(value); }
const collections = ['blogs', 'papers', 'events', 'projects', 'resources', 'team', 'stats', 'navigation', 'announcements', 'opportunities', 'roadmap', 'faq', 'showcase', 'learningProjects'];
const pages = ['index', 'about', 'research', 'projects', 'events', 'blog', 'resources', 'community', 'join', 'ambassador', 'opportunities', 'contact', 'webinar', 'verification', 'login', 'student-dashboard', 'member-dashboard', 'ambassador-dashboard', 'start', 'detail', 'learn', '404', '500', 'offline', 'arcade'];
function validateContent(content) {
  if (!content || typeof content !== 'object' || Array.isArray(content)) fail(400, 'Invalid content.');
  for (const key of collections) { const value = content.collections?.[key]; if (value !== undefined && (!Array.isArray(value) || value.length > 500)) fail(400, 'Invalid ' + key + ' collection.'); if (value === undefined && !['roadmap', 'faq', 'showcase', 'learningProjects'].includes(key)) fail(400, 'Invalid ' + key + ' collection.'); }
  normalizeApplications(content);
  require('./lib/student-experience').improveContent(content);
  learningProjects.normalizeProjects(content); learningProjects.validateProjects(content, fail);
  if (!Array.isArray(content.banners) || content.banners.length > 20) fail(400, 'Use a banner list of at most 20 items.');
  const bannerIds = new Set(); for (const banner of content.banners) {
    if (!banner || typeof banner.id !== 'string' || bannerIds.has(banner.id) || !['top', 'floating'].includes(banner.placement) || !['mint', 'sky', 'amber', 'rose'].includes(banner.tone) || typeof banner.active !== 'boolean') fail(400, 'Invalid banner settings.'); bannerIds.add(banner.id);
    if (!clean(banner.text)) fail(400, 'A banner needs announcement text.');
    for (const key of ['startsAt', 'endsAt']) if (banner[key] && !Number.isFinite(Date.parse(banner[key]))) fail(400, 'Invalid banner schedule.');
    if (banner.startsAt && banner.endsAt && Date.parse(banner.endsAt) <= Date.parse(banner.startsAt)) fail(400, 'Banner end must be after its start.');
    if (String(banner.pages || 'all').split(',').some(p => !['all', ...pages].includes(p.trim()))) fail(400, 'Choose valid page names for your banner.');
  }
  for (const key of ['accent', 'sky', 'bg', 'surface', 'ink', 'muted', 'deep', 'line']) if (content.theme?.[key] && !/^#[0-9a-f]{6}$/i.test(content.theme[key])) fail(400, `Use a six-digit hex color for ${key}, such as #176b51.`);
  for (const key of collections) {
    if (!Array.isArray(content.collections?.[key]) || content.collections[key].length > 500) fail(400, `Invalid ${key} collection.`);
    const ids = new Set(); for (const item of content.collections[key]) {
      if (!item || !['string', 'number'].includes(typeof item.id) || ids.has(String(item.id))) fail(400, 'Every record needs a unique ID.'); ids.add(String(item.id));
    }
  }
  if (content.collections.navigation.some(item => adminLink(item.link))) fail(400, 'Administrator access is available only by entering /admin directly.');
  validateApplications(content.applications, fail);
  if (content.portal && Object.entries(content.portal).some(([key, value]) => key.endsWith('Enabled') ? typeof value !== 'boolean' : typeof value !== 'string' || value.length > 2000)) fail(400, 'Use text and on/off values for workspace settings.');
  function visit(value, depth = 0) {
    if (depth > 12) fail(400, 'Content is too deeply nested.'); if (!value || typeof value !== 'object') return;
    for (const [key, child] of Object.entries(value)) {
      if (['__proto__', 'constructor', 'prototype'].includes(key)) fail(400, 'Invalid field.');
      if (typeof child === 'string' && child.length > 50000) fail(400, 'A field is too long.');
      if ((/(?:link|url|image|src|href)$/i.test(key) || key === 'targetPage' && child !== 'custom') && typeof child === 'string' && !safeURL(child)) fail(400, `Use a safe web address for ${key}.`);
      visit(child, depth + 1);
    }
  } visit(content);
  for (const [name, fields] of Object.entries(content.pages || {})) {
    if (!pages.includes(name) || !fields || typeof fields !== 'object') fail(400, 'Invalid page.');
    for (const [id, props] of Object.entries(fields)) {
      if (!/^cms-[a-z0-9-]+$/.test(id) || !props || typeof props !== 'object') fail(400, 'Invalid page element.');
      if (Object.keys(props).some(k => !['text', 'href', 'src', 'alt', 'hidden'].includes(k))) fail(400, 'Invalid page property.');
    }
  }
  normalizeContent(content);
}
function publicUser(u) { const { password, passwordReset, workosId, cabinetApplication, ...safe } = u; return safe; }
async function hash(password) {
  if (typeof password !== 'string' || password.length < 10 || password.length > 128) fail(400, 'Use a password of 10–128 characters.');
  const salt = crypto.randomBytes(16).toString('hex'); return `${salt}:${(await scrypt(password, salt, 64)).toString('hex')}`;
}
async function verify(password, stored) { const [salt, key] = stored.split(':'); return crypto.timingSafeEqual(Buffer.from(key, 'hex'), await scrypt(String(password).slice(0, 128), salt, 64)); }
const digest = value => crypto.createHash('sha256').update(value).digest('hex');
function cookieValue(req, name) { return new RegExp('(?:^|;\\s*)' + name + '=([a-f0-9]+)').exec(req.headers.cookie || '')?.[1]; }
function sessionUser(req, cookieName, scope) {
  const cookie = cookieValue(req, cookieName);
  const session = cookie && db.sessions.find(s => s.token === digest(cookie) && s.expires > Date.now() && (!scope || s.scope === scope || !s.scope && scope === 'member'));
  const user = session && db.users.find(u => u.id === session.userId);
  return user || null;
}
function adminIdentity(req) {
  const administrator = privateAdmin.identity(db, req); if (administrator) return administrator;
  if (auth.enabled || process.env.VERCEL) return null;
  const user = sessionUser(req, 'dss_session', 'member');
  return user?.role === 'admin' ? user : null;
}
function localTeamAuthBlocked() { return !!(auth.enabled || process.env.VERCEL || process.env.NODE_ENV === 'production'); }
function teamPreviewEnabled() { return process.env.DSS_TEAM_WORKOS_PREVIEW === '1' && !auth.enabled && !process.env.VERCEL && process.env.NODE_ENV !== 'production'; }
function teamWorkosFlow() { return auth.enabled || teamPreviewEnabled(); }
function teamPreviewEmail() { const value = String(process.env.DSS_TEAM_PREVIEW_EMAIL || '').trim().toLowerCase(); return teamPreviewEnabled() && value.endsWith('@example.test') ? value : ''; }
function teamIdentity(req) {
  const local = sessionUser(req, 'dss_team', 'team');
  if (local && teamAccess.isTeamAccount(local)) return local;
  if (auth.enabled && req.authUser && teamAccess.isTeamAccount(req.authUser) && !req.authUser.teamSessionRevokedAt) return req.authUser;
  return null;
}
function portalHint(req) {
  const hint = String(req.headers['x-dss-portal'] || '');
  return hint === 'team' || hint === 'admin' ? hint : '';
}
function currentUser(req) {
  const portal = portalHint(req);
  if (portal === 'team') return teamIdentity(req);
  if (portal === 'admin') return adminIdentity(req);
  const administrator = privateAdmin.identity(db, req); if (administrator) return administrator;
  if (auth.enabled) return req.authUser || null;
  return sessionUser(req, 'dss_session', 'member') || teamIdentity(req);
}
function authorize(req, permission) {
  const user = currentUser(req); if (!user) fail(401, 'Please sign in.');
  if (!permission) return user;
  if (permission === 'approved') { if (permissions.isTeamRole(user.role) || teamAccess.isTeamAccount(user)) fail(403, 'Use the team portal at /team.'); if (user.status !== 'approved') fail(403, 'Your application must be approved first.'); return user; }
  const needed = permission === 'admin' ? 'admin.only' : permission;
  if ((permissions.isTeamRole(user.role) || teamAccess.isTeamAccount(user)) && user.status !== 'approved') fail(403, 'Your team account is waiting for approval.');
  if (!permissions.can(user, needed)) fail(403, needed === 'admin.only' || user.role === 'admin' ? 'Administrator access required.' : 'You do not have permission to do that.');
  if (user.role === 'admin' && (auth.enabled || process.env.VERCEL) && !privateAdmin.identity(db, req)) fail(403, 'Use the private administrator sign-in.');
  return user;
}
function requireAdminRoute(req, method, route) {
  const permission = permissions.permissionFor(method, route);
  if (!permission) return currentUser(req);
  return authorize(req, permission);
}
function learningStaff(user) { return permissions.isLearningRole(user?.role); }
function sameJson(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
function assertLearningOnlySave(incoming, draft) {
  if (!incoming || typeof incoming !== 'object' || Array.isArray(incoming)) fail(400, 'Invalid content.');
  const allowed = new Set(['collections']);
  for (const key of Object.keys(incoming)) if (!allowed.has(key) && !sameJson(incoming[key], draft[key])) fail(403, 'Learning team accounts can only change projects and courses.');
  const collectionsIn = incoming.collections;
  if (!collectionsIn || typeof collectionsIn !== 'object' || Array.isArray(collectionsIn)) fail(400, 'Learning projects must be a list.');
  for (const key of Object.keys(collectionsIn)) if (key !== 'learningProjects' && !sameJson(collectionsIn[key], draft.collections?.[key])) fail(403, 'Learning team accounts can only change projects and courses.');
}
function learningDraftView() {
  return { collections: { learningProjects: clone(db.draft.collections.learningProjects || []) }, siteSettings: clone(db.draft.siteSettings || {}), theme: clone(db.draft.theme || {}) };
}
function filterLearningOverview(user) {
  const coursework = (db.coursework || []).map(item => { const { email, ...safe } = item; return safe; });
  const learningAccounts = db.users.filter(u => teamAccess.submittedTeamRequest(u) && (u.team || 'projects-platform') === (user.team || 'projects-platform')).map(u => teamAccess.publicTeamAccount(u));
  return { users: [], inquiries: [], activities: [], contributions: [], registrations: [], webinarRegistrations: [], audit: [], uploads: [], tasks: [], coursework, learningAccounts: user.role === 'learning_director' || user.role === 'admin' ? learningAccounts : [], learningPending: learningProjects.pendingLearningProjects(db.draft.collections.learningProjects), learningRole: user.role };
}
function appendCookie(res, cookie) {
  const old = res.getHeader('Set-Cookie') || [];
  res.setHeader('Set-Cookie', [...(Array.isArray(old) ? old : [old]), cookie]);
}
function sessionCookie(res, value, clear = false) { appendCookie(res, `dss_session=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${clear ? 0 : 604800}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`); }
function teamCookie(res, value, clear = false) { appendCookie(res, `dss_team=${value}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${clear ? 0 : 604800}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`); }
function newSession(user, res) { const value = crypto.randomBytes(32).toString('hex'); db.sessions = db.sessions.filter(s => s.expires > Date.now()); db.sessions.push({ token: digest(value), scope: 'member', userId: user.id, expires: Date.now() + 604800000 }); sessionCookie(res, value); }
function newTeamSession(user, res) { const value = crypto.randomBytes(32).toString('hex'); db.sessions = db.sessions.filter(s => s.expires > Date.now()); db.sessions.push({ token: digest(value), scope: 'team', userId: user.id, expires: Date.now() + 604800000 }); teamCookie(res, value); }
function clearUserSessions(userId) { db.sessions = db.sessions.filter(s => s.userId !== userId); }
function audit(user, action) { db.audit.unshift({ id: crypto.randomUUID(), actor: user.name || user.email, actorName: user.name || '', actorRole: user.role || '', action, date: new Date().toISOString() }); db.audit = db.audit.slice(0, 500); }
const limits = new Map();
function rateLimit(req, scope, maximum = 12) {
  const key = scope + (process.env.VERCEL ? req.headers['x-vercel-forwarded-for'] || req.socket.remoteAddress : req.socket.remoteAddress), now = Date.now();
  if (limits.size > 5000) for (const [k, v] of limits) if (v.until < now) limits.delete(k);
  let entry = limits.get(key); if (!entry || entry.until < now) { entry = { count: 0, until: now + 900000 }; limits.set(key, entry); }
  if (++entry.count > maximum) fail(429, 'Too many attempts. Please try again in ' + Math.max(1, Math.ceil((entry.until - now) / 60000)) + ' minutes.');
}
async function body(req) {
  const maximum = req.url.split('?')[0] === '/api/upload-file' ? 15 * 1024 * 1024 : 256 * 1024;
  let size = 0; const chunks = []; for await (const chunk of req) { size += chunk.length; if (size > maximum) fail(413, 'This request is too large.'); chunks.push(chunk); }
  try { const data = JSON.parse(Buffer.concat(chunks).toString()); if (!data || typeof data !== 'object' || Array.isArray(data)) fail(400, 'Use a JSON object.'); return data; } catch { fail(400, 'Invalid JSON request.'); }
}
function json(res, data, code = 200) { res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); }
function visibleContent(user) {
  const content = clone(db.content);
  const workspaceRole = user?.role;
  content.collections.learningProjects = content.collections.learningProjects.filter(c => c.published === true).map(c => { const open = learningProjects.canOpen(db, user, c); const { guidelines, deliverables, privateNotes, ...summary } = c; return { ...summary, locked: !open, access: c.id === learningProjects.STARTER ? 'starter' : 'members', certificateEligible: c.id !== learningProjects.STARTER, ...(open ? { guidelines, deliverables } : {}) }; });
  content.collections.showcase = (content.collections.showcase || []).filter(item => item.published === true);
  content.collections.announcements = content.collections.announcements.filter(item => !item.audience || item.audience === 'all' ? item.requiresAuth === false || user?.status === 'approved' : user?.status === 'approved' && [user.role, workspaceRole].includes(item.audience));
  if (!['admin', 'member', 'ambassador'].includes(user?.role) || user?.status !== 'approved') content.collections.opportunities = [];
  if (user?.status !== 'approved') for (const key of collections) content.collections[key] = content.collections[key].map(record => {
    if (record.requiresAuth === false || ['team', 'stats'].includes(key)) return record;
    const { link, fileUrl, fileName, body, content, privateNotes, ...safe } = record; return safe;
  }); return { ...content, _revision: db.publishedRevision };
}
const streams = new Set();
function broadcast() { for (const res of streams) res.write(`data: ${db.publishedRevision}\n\n`); }
function requireRevision(value) { if (value !== db.revision) fail(409, 'Someone else changed the draft. Reload before saving.'); }
function recordExists(collection, id) { return db.content.collections[collection]?.find(x => String(x.id) === String(id)); }
async function api(req, res, url) {
  const route = url.pathname, method = req.method;
  if (!['GET', 'HEAD'].includes(method)) {
    const origin = req.headers.origin, expected = process.env.PUBLIC_ORIGIN || `http://${req.headers.host}`;
    const allowed = new Set([expected]);
    if (process.env.PUBLIC_ORIGIN) {
      try {
        const u = new URL(expected);
        const altHost = u.hostname.startsWith('www.') ? u.hostname.slice(4) : 'www.' + u.hostname;
        allowed.add(`${u.protocol}//${altHost}${u.port ? ':' + u.port : ''}`);
      } catch { }
    }
    if ((origin && !allowed.has(origin)) || req.headers['sec-fetch-site'] === 'cross-site') fail(403, 'Request origin is not allowed.');
    if (!req.headers['content-type']?.startsWith('application/json')) fail(415, 'Use application/json.');
  }
  if (route.startsWith('/api/member/') && !['GET', 'HEAD'].includes(method) && currentUser(req)) {
    const user = currentUser(req); rateLimit(req, 'member:' + user.id, 60);
    const permitted = await mutate(() => { const now = Date.now(); db.memberLimits = (db.memberLimits || []).filter(x => x.until > now); let entry = db.memberLimits.find(x => x.userId === user.id); if (!entry) { entry = { userId: user.id, count: 0, until: now + 900000 }; db.memberLimits.push(entry); } if (entry.count >= 60) return false; entry.count++; return true; });
    if (!permitted) return json(res, { error: 'Too many updates. Please try again in 15 minutes.' }, 429);
  }
  if (route === '/api/auth/me' && method === 'GET') { const user = currentUser(req); if (user) teamAccess.normalizeTeamUser(user); return json(res, { user: user ? publicUser(user) : null, stateRevision: user ? (db.stateRevision || 0) : undefined, privateAdmin: !!privateAdmin.identity(db, req), privateAdminConfigured: privateAdmin.enabled, setupRequired: !auth.enabled && !process.env.VERCEL && !db.users.some(u => u.role === 'admin'), authProvider: auth.enabled ? 'workos' : process.env.VERCEL ? 'unconfigured' : 'local', teamWorkosPreview: teamPreviewEnabled(), teamPreviewEmail: teamPreviewEmail() }); }
  if (route === '/api/verify-certificate' && method === 'GET') {
    const q = url.searchParams.get('q');
    if (!String(q || '').trim()) return json(res, { error: 'Enter a Verification ID or Gmail address.' }, 400);
    const certificate = findCertificate(q, db.webinarCertificates);
    if (!certificate) return json(res, { error: 'No matching certificate found. Check your Verification ID or Gmail address.' }, 404);
    return json(res, { certificate });
  }
  if (route === '/api/revision' && (method === 'GET' || method === 'HEAD')) return json(res, { publishedRevision: db.publishedRevision, stateRevision: currentUser(req) ? db.stateRevision || 0 : undefined });
  if (route === '/api/admin/login' && method === 'POST') {
    const input = await body(req), result = await mutate(() => privateAdmin.signIn(db, req, res, input));
    return json(res, result.user ? { user: publicUser(result.user) } : { error: result.error }, result.status);
  }
  if (route === '/api/admin/logout' && method === 'POST') {
    await mutate(() => privateAdmin.signOut(db, req, res)); return json(res, { success: true, logoutUrl: '/admin' });
  }
  if (localTeamAuthBlocked() && ['/api/team/code', '/api/team/verify', '/api/team/register', '/api/team/login'].includes(route)) fail(403, 'Local team sign-in is not available.');
  if ((auth.enabled || process.env.VERCEL) && (route.startsWith('/api/auth/') || route.startsWith('/api/team/')) && !['/api/auth/me', '/api/auth/logout', '/api/team/logout', '/api/team/portal', '/api/team/request'].includes(route)) fail(400, 'Use the secure sign-in page to manage your account.');
  if (route === '/api/team/request' && method === 'POST') {
    if (!teamWorkosFlow()) fail(400, 'Use the local team request form.');
    rateLimit(req, 'team-workos-request', 30); const input = await body(req);
    if (clean(input.website)) return json(res, { success: true, status: 'pending', message: 'Thank you. Your request has been sent. You will be able to sign in once it is approved.' }, 201);
    const actor = teamIdentity(req); if (!actor) fail(401, 'Please sign in.');
    await mutate(() => {
      const user = db.users.find(u => u.id === actor.id); if (!user) fail(401, 'Please sign in.');
      teamAccess.applyWorkosRequest(user, input, fail);
      audit(user, 'Requested ' + teamAccess.teamName(user.team) + ' access as ' + user.requestedTeamRole);
    });
    return json(res, { success: true, status: 'pending', message: 'Thank you. Your request has been sent. You will be able to sign in once it is approved.' }, 201);
  }
  if (route === '/api/team/code' && method === 'POST') {
    rateLimit(req, 'team-code', 30); const input = await body(req);
    if (clean(input.website)) return json(res, { success: true, message: 'If this email can receive a code, we sent one.' });
    const address = email(input.email);
    const sent = await mutate(async () => {
      const gate = teamAccess.canSendCode(db, address);
      if (!gate.ok) fail(429, gate.error + ' Try again after ' + new Date(gate.retryAt).toLocaleTimeString('en-PK', { timeZone: 'Asia/Karachi' }) + ' PKT.');
      const code = teamAccess.newCode();
      teamAccess.storeCode(db, address, code);
      if (!db.users.some(u => u.email === address)) await teamAccess.deliverCode(address, code, { dataDir: DATA });
      return true;
    });
    return json(res, { success: !!sent, message: 'If this email can receive a code, we sent one.' });
  }
  if (route === '/api/team/verify' && method === 'POST') {
    rateLimit(req, 'team-verify', 40); const input = await body(req), address = email(input.email);
    const result = await mutate(() => teamAccess.checkCode(db, address, input.code));
    if (!result.ok) fail(400, result.error);
    return json(res, { success: true, ticket: result.ticket });
  }
  if (route === '/api/team/register' && method === 'POST') {
    rateLimit(req, 'team-register', 20); const input = await body(req);
    if (clean(input.website)) return json(res, { success: true, status: 'pending', message: 'Thank you. Your request has been sent. You will be able to sign in once it is approved.' }, 201);
    if (input.role === 'admin' || input.requestedRole === 'admin' || input.teamRole === 'admin') fail(403, 'Team signup cannot choose an administrator role.');
    const address = email(input.email), name = teamAccess.readName(input.name, fail), phone = teamAccess.readPhone(input.phone, fail);
    const team = teamAccess.readTeam(input.team, fail), teamRole = teamAccess.readTeamRole(input.teamRole || input.roleRequested, fail);
    teamAccess.readPassword(input.password, input.confirmPassword ?? input.retypePassword, fail);
    const password = await hash(input.password);
    await mutate(() => {
      if (!teamAccess.consumeTicket(db, address, input.ticket)) fail(400, 'Verify your email before sending the request.');
      const existing = db.users.find(u => u.email === address);
      if (existing) fail(409, 'A request for this email is already on file. Please sign in or wait for a decision.');
      const projects = team === 'projects-platform';
      const user = { id: crypto.randomUUID(), email: address, name, phone, password, team, teamRole: 'member', requestedTeamRole: teamRole, role: projects ? 'learning_team' : 'team_member', requestedRole: projects ? 'learning_team' : 'team_member', status: 'pending', profile: { phone }, reviewNote: '', createdAt: new Date().toISOString() };
      db.users.push(user); audit(user, 'Requested ' + teamAccess.teamName(team) + ' access as ' + teamRole);
    });
    return json(res, { success: true, status: 'pending', message: 'Thank you. Your request has been sent. You will be able to sign in once it is approved.' }, 201);
  }
  if (route === '/api/team/login' && method === 'POST') {
    rateLimit(req, 'team-login', 30); const input = await body(req), identifier = clean(input.email || input.username).toLowerCase(), user = db.users.find(u => u.email === identifier || u.username === identifier);
    if (!user || !user.password || !await verify(input.password, user.password)) fail(401, 'Your sign-in details are incorrect.');
    teamAccess.normalizeTeamUser(user);
    if (!teamAccess.isTeamAccount(user)) fail(403, 'This account cannot use the team sign-in.');
    await mutate(() => newTeamSession(user, res)); return json(res, { user: publicUser(user) });
  }
  if (route === '/api/team/logout' && method === 'POST') {
    const cookie = cookieValue(req, 'dss_team');
    await mutate(() => { db.sessions = db.sessions.filter(s => !(s.scope === 'team' && s.token === digest(cookie || ''))); });
    teamCookie(res, '', true);
    if (auth.enabled && portalHint(req) === 'team') { const logoutUrl = await mutate(() => auth.logout(req, res, db)); return json(res, { success: true, logoutUrl }); }
    return json(res, { success: true, logoutUrl: '/team' });
  }
  if (route === '/api/team/portal' && method === 'GET') {
    const user = teamIdentity(req); if (!user) fail(401, 'Please sign in.');
    teamAccess.normalizeTeamUser(user);
    if (user.status !== 'approved') return json(res, { user: publicUser(user), requests: [] });
    const director = teamAccess.isTeamDirector(user);
    const requests = director ? db.users.filter(u => teamAccess.submittedTeamRequest(u) && (u.team || '') === user.team && u.id !== user.id).map(u => teamAccess.publicTeamAccount(u)) : [];
    return json(res, { user: publicUser(user), teamName: teamAccess.teamName(user.team), requests });
  }
  if (route === '/api/auth/setup' && method === 'POST') {
    rateLimit(req, 'setup'); const input = await body(req), password = await hash(input.password);
    await mutate(() => {
      if (!setupToken || db.users.some(u => u.role === 'admin') || input.token !== setupToken) fail(403, 'Use the one-time setup link printed by the server.');
      const user = { id: crypto.randomUUID(), name: clean(input.name, 100) || 'Administrator', email: email(input.email), password, role: 'admin', status: 'approved', createdAt: new Date().toISOString() };
      if (db.users.some(u => u.email === user.email)) fail(409, 'This email already has an account.'); db.users.push(user); newSession(user, res); audit(user, 'Created administrator account');
    }); setupToken = ''; await fsp.rm(tokenFile, { force: true }); return json(res, { success: true });
  }
  if (route === '/api/auth/register' && method === 'POST') {
    rateLimit(req, 'register', 20); const input = await body(req), address = email(input.email), name = clean(input.name, 100);
    if (!name) fail(400, 'Enter your full name.'); const password = await hash(input.password), profile = {};
    for (const key of ['university', 'studentId', 'major', 'phone', 'interest', 'motivation', 'campusSize', 'focus', 'certifications', 'pitch', 'city', 'province', 'semester', 'cnic', 'experience', 'availability', 'portfolio']) profile[key] = clean(input[key]);
    const applicationType = input.role === 'ambassador' ? 'ambassador' : input.membershipApplication === true ? 'membership' : null;
    const submitted = applicationType ? applicationAnswers(db.content.applications[applicationType], input, fail) : null;
    await mutate(() => {
      if (db.users.some(u => u.email === address)) fail(409, 'This email already has an account. Please sign in.');
      const user = { id: crypto.randomUUID(), email: address, name, password, role: 'student', status: 'approved', profile, reviewNote: '', createdAt: new Date().toISOString() }; if (applicationType) user[applicationType === 'membership' ? 'membershipApplication' : 'ambassadorApplication'] = { ...applicationAnswers(db.content.applications[applicationType], input, fail), status: 'pending', submittedAt: new Date().toISOString() }; db.users.push(user); newSession(user, res);
    }); return json(res, { success: true }, 201);
  }
  if (route === '/api/auth/login' && method === 'POST') {
    rateLimit(req, 'login', 30); const input = await body(req), identifier = clean(input.email || input.username).toLowerCase(), user = db.users.find(u => u.email === identifier || u.username === identifier);
    if (!user || !await verify(input.password, user.password)) fail(401, 'Your sign-in details are incorrect.');
    if (permissions.isTeamRole(user.role) || teamAccess.isTeamAccount(user)) fail(403, 'Use the team sign-in at /team.');
    await mutate(() => newSession(user, res)); return json(res, { user: publicUser(user) });
  }
  if (route === '/api/auth/logout' && method === 'POST') {
    if (portalHint(req) === 'team') {
      const cookie = cookieValue(req, 'dss_team');
      await mutate(() => { db.sessions = db.sessions.filter(s => !(s.scope === 'team' && s.token === digest(cookie || ''))); });
      teamCookie(res, '', true);
      if (auth.enabled) { const logoutUrl = await mutate(() => auth.logout(req, res, db)); return json(res, { success: true, logoutUrl }); }
      return json(res, { success: true, logoutUrl: '/team' });
    }
    if (portalHint(req) === 'admin' || privateAdmin.identity(db, req) && portalHint(req) !== 'team') {
      if (privateAdmin.identity(db, req)) { await mutate(() => privateAdmin.signOut(db, req, res)); return json(res, { success: true, logoutUrl: '/admin' }); }
    }
    if (auth.enabled) { const logoutUrl = await mutate(() => auth.logout(req, res, db)); return json(res, { success: true, logoutUrl }); }
    const cookie = cookieValue(req, 'dss_session');
    await mutate(() => { db.sessions = db.sessions.filter(s => s.token !== digest(cookie || '')); }); sessionCookie(res, '', true); return json(res, { success: true });
  }
  if (route === '/api/auth/password' && method === 'POST') {
    if (privateAdmin.identity(db, req)) fail(400, 'Administrator credentials are managed by the website owner.');
    rateLimit(req, 'password'); const user = authorize(req), input = await body(req);
    if (!await verify(input.currentPassword, user.password)) fail(400, 'Current password is incorrect.'); const password = await hash(input.password);
    await mutate(() => { user.password = password; db.sessions = db.sessions.filter(s => s.userId !== user.id); newSession(user, res); }); return json(res, { success: true });
  }
  if (route === '/api/content' && method === 'GET') return json(res, visibleContent(currentUser(req)));
  if (route === '/api/changes' && method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', 'Connection': 'keep-alive', 'X-Accel-Buffering': 'no' });
    res.write(`data: ${db.publishedRevision}\n\n`); streams.add(res); req.on('close', () => streams.delete(res)); return;
  }
  if (route === '/api/admin/content' && method === 'GET') { const user = requireAdminRoute(req, method, route); if (learningStaff(user)) return json(res, { draft: learningDraftView(), revision: db.revision, publishedRevision: db.publishedRevision, stateRevision: db.stateRevision || 0, history: [] }); return json(res, { draft: db.draft, revision: db.revision, publishedRevision: db.publishedRevision, stateRevision: db.stateRevision || 0, history: db.history.map(({ content, ...h }) => h) }); }
  if (route === '/api/admin/live-settings' && method === 'PUT') {
    const user = requireAdminRoute(req, method, route), input = await body(req);
    await mutate(() => {
      requireRevision(input.revision);
      const content = clone(db.content), draft = clone(db.draft);
      for (const key of ['portal', 'applications']) if (input[key] !== undefined) { content[key] = clone(input[key]); draft[key] = clone(input[key]); }
      validateContent(content); validateContent(draft);
      db.history.unshift({ id: crypto.randomUUID(), date: new Date().toISOString(), actor: user.email, content: clone(db.content) });
      db.history = db.history.slice(0, 20); db.content = content; db.draft = draft; db.revision++; db.publishedRevision++;
      audit(user, 'Updated live portal and application settings');
    }); broadcast(); return json(res, { revision: db.revision, publishedRevision: db.publishedRevision, stateRevision: db.stateRevision });
  }
  if (route === '/api/admin/content' && method === 'PUT') {
    const user = requireAdminRoute(req, method, route), input = await body(req);
    if (user.role === 'learning_team' && input.publish) fail(403, 'Learning team members cannot publish. Ask the director or an administrator to approve the change.');
    await mutate(() => {
      requireRevision(input.revision);
      if (learningStaff(user)) {
        assertLearningOnlySave(input.content, db.draft);
        const next = clone(db.draft);
        next.collections.learningProjects = learningProjects.applyLearningSave(user.role, user, db.draft.collections.learningProjects, db.content.collections.learningProjects, input.content.collections.learningProjects, fail);
        validateContent(next); db.draft = next; db.revision++;
        audit(user, (user.role === 'learning_team' ? 'Submitted learning project changes for approval' : 'Updated learning projects and courses'));
        if (user.role === 'learning_director' && input.publish) {
          db.history.unshift({ id: crypto.randomUUID(), date: new Date().toISOString(), actor: user.name, content: clone(db.content) });
          db.history = db.history.slice(0, 20);
          db.content = { ...clone(db.content), collections: { ...clone(db.content.collections), learningProjects: learningProjects.publishableLearningProjects(db.draft.collections.learningProjects, db.content.collections.learningProjects) } };
          db.publishedRevision++; audit(user, 'Published approved learning projects and courses');
        }
        return;
      }
      validateContent(input.content);
      db.draft = input.content;
      db.revision++;
      if (input.publish) {
        db.history.unshift({ id: crypto.randomUUID(), date: new Date().toISOString(), actor: user.name || user.email, content: clone(db.content) });
        db.history = db.history.slice(0, 20);
        const published = clone(db.draft);
        published.collections.learningProjects = learningProjects.publishableLearningProjects(db.draft.collections.learningProjects, db.content.collections.learningProjects);
        db.content = published;
        db.publishedRevision++;
        audit(user, 'Published website');
      } else {
        audit(user, 'Saved website draft');
      }
    });
    if (input.publish && user.role !== 'learning_team') broadcast();
    return json(res, { revision: db.revision, publishedRevision: db.publishedRevision, stateRevision: db.stateRevision });
  }
  if (route === '/api/admin/publish' && method === 'POST') {
    const user = requireAdminRoute(req, method, route), input = await body(req);
    if (user.role === 'learning_team') fail(403, 'Learning team members cannot publish.');
    await mutate(() => {
      requireRevision(input.revision); validateContent(db.draft); db.history.unshift({ id: crypto.randomUUID(), date: new Date().toISOString(), actor: user.name || user.email, content: clone(db.content) }); db.history = db.history.slice(0, 20);
      if (user.role === 'learning_director') {
        db.content = { ...clone(db.content), collections: { ...clone(db.content.collections), learningProjects: learningProjects.publishableLearningProjects(db.draft.collections.learningProjects, db.content.collections.learningProjects) } };
        audit(user, 'Published approved learning projects and courses');
      } else {
        const published = clone(db.draft);
        published.collections.learningProjects = learningProjects.publishableLearningProjects(db.draft.collections.learningProjects, db.content.collections.learningProjects);
        db.content = published; audit(user, 'Published website');
      }
      db.publishedRevision++;
    }); broadcast(); return json(res, { success: true, stateRevision: db.stateRevision });
  }
  if (route === '/api/admin/restore' && method === 'POST') {
    const user = requireAdminRoute(req, method, route), input = await body(req);
    await mutate(() => { requireRevision(input.revision); const version = db.history.find(h => h.id === input.id); if (!version) fail(404, 'Version not found.'); db.draft = clone(version.content); upgradeDesign(db.draft); upgradeVisual(db.draft); normalizeContent(db.draft); db.revision++; audit(user, 'Restored earlier version to draft'); }); return json(res, { success: true });
  }
  if (route === '/api/admin/overview' && method === 'GET') { const user = requireAdminRoute(req, method, route); if (learningStaff(user)) return json(res, filterLearningOverview(user)); return json(res, { users: db.users.map(publicUser), inquiries: db.inquiries, activities: db.activities, contributions: db.contributions, registrations: db.registrations, webinarRegistrations: db.webinarRegistrations || [], audit: db.audit, uploads: db.uploads, tasks: db.tasks || [], coursework: db.coursework || [], learningAccounts: db.users.filter(u => teamAccess.submittedTeamRequest(u)).map(u => teamAccess.publicTeamAccount(u, { phone: true })), learningPending: learningProjects.pendingLearningProjects(db.draft.collections.learningProjects) }); }
  if (route === '/api/admin/learning-review' && method === 'POST') {
    const user = requireAdminRoute(req, method, route), input = await body(req);
    if (!['approved', 'rejected'].includes(input.decision)) fail(400, 'Choose approve or reject.');
    if (input.decision === 'rejected' && !clean(input.remark)) fail(400, 'Add a remark before rejecting this change.');
    await mutate(() => {
      const draftItem = (db.draft.collections.learningProjects || []).find(item => String(item.id) === String(input.id));
      if (!draftItem || draftItem.reviewStatus !== 'pending' && draftItem.pendingAction !== 'delete') fail(404, 'That project is not waiting for approval.');
      if (user.role === 'learning_team') fail(403, 'Learning team members cannot approve or reject projects.');
      if (draftItem.submittedBy === user.id && user.role !== 'admin' && user.role !== 'learning_director') fail(403, 'You cannot approve your own request.');
      if (input.decision === 'rejected') {
        draftItem.reviewStatus = 'rejected'; draftItem.pendingAction = draftItem.pendingAction || 'edit'; draftItem.published = db.content.collections.learningProjects.find(item => String(item.id) === String(draftItem.id))?.published === true; draftItem.rejectionRemark = clean(input.remark, 2000);
        db.revision++; audit(user, 'Rejected learning project change: ' + draftItem.title); return;
      }
      if (draftItem.pendingAction === 'delete') {
        db.draft.collections.learningProjects = db.draft.collections.learningProjects.filter(item => String(item.id) !== String(draftItem.id));
        db.content.collections.learningProjects = db.content.collections.learningProjects.filter(item => String(item.id) !== String(draftItem.id));
      } else {
        learningProjects.stampApproval(draftItem, user); draftItem.published = true;
        const liveIndex = db.content.collections.learningProjects.findIndex(item => String(item.id) === String(draftItem.id));
        if (liveIndex < 0) db.content.collections.learningProjects.push(clone(draftItem)); else db.content.collections.learningProjects[liveIndex] = clone(draftItem);
      }
      db.revision++; db.publishedRevision++; audit(user, 'Approved learning project change: ' + (draftItem.title || input.id));
    }); broadcast(); return json(res, { success: true, revision: db.revision, publishedRevision: db.publishedRevision });
  }
  if (route === '/api/admin/learning-accounts' && method === 'PATCH') {
    const actor = requireAdminRoute(req, method, route), input = await body(req);
    await mutate(() => {
      const user = db.users.find(u => u.id === input.id); if (!user || !teamAccess.isTeamAccount(user)) fail(404, 'Team account not found.');
      teamAccess.normalizeTeamUser(user); teamAccess.normalizeTeamUser(actor);
      const decision = teamAccess.applyTeamDecision(user, actor, input, fail);
      if (user.status === 'suspended' || user.status === 'rejected') { clearUserSessions(user.id); user.teamSessionRevokedAt = new Date().toISOString(); }
      audit(actor, `${actor.name || actor.email} (${actor.role}) ${decision} team request for ${user.name}: ${user.team || ''} ${user.teamRole || ''}, ${user.status}`);
    }); broadcast(); return json(res, { success: true });
  }
  if (route === '/api/admin/reset-password' && method === 'POST') {
    const admin = requireAdminRoute(req, method, route), input = await body(req), token = crypto.randomBytes(32).toString('hex');
    await mutate(() => { const user = db.users.find(u => u.id === input.id); if (!user || user.role === 'admin') fail(400, 'Choose a member account.'); user.passwordReset = { token: digest(token), expires: Date.now() + 3600000 }; audit(admin, 'Created password reset link for ' + user.email); });
    return json(res, { url: '/login.html?reset=' + token });
  }
  if (route === '/api/auth/reset-password' && method === 'POST') {
    rateLimit(req, 'reset'); const input = await body(req), password = await hash(input.password);
    await mutate(() => { const user = db.users.find(u => u.passwordReset?.token === digest(String(input.token || '')) && u.passwordReset.expires > Date.now()); if (!user) fail(400, 'This reset link is invalid or expired. Ask the team for a new one.'); user.password = password; delete user.passwordReset; db.sessions = db.sessions.filter(s => s.userId !== user.id); });
    return json(res, { success: true });
  }
  if (route === '/api/admin/users' && method === 'PATCH') {
    const admin = requireAdminRoute(req, method, route), input = await body(req);
    await mutate(() => {
      const user = db.users.find(u => u.id === input.id); if (!user) fail(404, 'Account not found.'); if (user.role === 'admin') fail(400, 'Administrator accounts cannot be changed here.');
      if (permissions.isLearningRole(user.role) || user.requestedRole === 'learning_team') fail(400, 'Review learning team accounts from the Projects & Learning approvals.');
      if (!['pending', 'approved', 'rejected', 'suspended'].includes(input.status) || !['student', 'member', 'ambassador'].includes(input.role)) fail(400, 'Invalid role or status.');
      Object.assign(user, { status: input.status, role: input.role, reviewNote: clean(input.reviewNote), reviewedAt: new Date().toISOString() }); audit(admin, `Updated account ${user.email}: ${user.role}, ${user.status}`);
      if (user.ambassadorApplication?.status === 'pending' && input.applicationDecision) {
        if (!['approved', 'rejected'].includes(input.applicationDecision)) fail(400, 'Choose a valid application decision.');
        user.ambassadorApplication.status = input.applicationDecision; user.ambassadorApplication.reviewNote = clean(input.reviewNote);
        if (input.applicationDecision === 'approved') { user.role = 'ambassador'; user.profile = { ...user.profile, ...user.ambassadorApplication.profile }; }
      }
      if (user.membershipApplication?.status === 'pending' && input.membershipDecision) {
        if (!['approved', 'rejected'].includes(input.membershipDecision)) fail(400, 'Choose a valid membership decision.');
        user.membershipApplication.status = input.membershipDecision;
        user.membershipApplication.reviewNote = clean(input.reviewNote);
        if (input.membershipDecision === 'approved') { user.role = 'member'; user.profile = { ...user.profile, ...user.membershipApplication.profile }; }
      }
      if (Object.hasOwn(input, 'cabinetPosition')) user.cabinetPosition = clean(input.cabinetPosition, 100);
      if (user.role !== 'member') user.cabinetPosition = '';
    }); broadcast(); return json(res, { success: true });
  }

  if (route === '/api/webinar-register' && method === 'POST') {
    rateLimit(req, 'webinar');
    const input = await body(req);
    if (input.website) return json(res, { success: true }, 201);
    const registration = {
      id: crypto.randomUUID(),
      name: clean(input.name, 100),
      registrationId: clean(input.registrationId, 100),
      university: clean(input.university, 200),
      program: clean(input.program, 120),
      semester: clean(input.semester, 2),
      email: email(input.email),
      whatsapp: clean(input.whatsapp, 20).replace(/[\s-]/g, ''),
      linkedin: clean(input.linkedin, 300),
      date: new Date().toISOString(),
      emailStatus: 'pending'
    };
    if (!registration.name || !registration.registrationId || !registration.university || !registration.program || !registration.semester || !registration.whatsapp) fail(400, 'Please complete all required fields.');
    if ([registration.name, registration.program, registration.university].some(containsLink)) fail(400, 'Please remove links, website addresses and email addresses from your name, program and university.');
    if (!/^[1-8]$/.test(registration.semester)) fail(400, 'Choose a semester from 1 to 8.');
    if (!/^(?:\+92|0)3\d{9}$/.test(registration.whatsapp)) fail(400, 'Enter a Pakistani WhatsApp number, such as 03001234567.');
    if (registration.linkedin) {
      if (!/^https?:\/\//i.test(registration.linkedin) || !safeURL(registration.linkedin)) fail(400, 'Enter a full LinkedIn URL starting with https://');
    }
    const accepted = await mutate(() => {
      db.webinarRegistrations ||= [];
      const now = Date.now(), ip = process.env.VERCEL ? req.headers['x-vercel-forwarded-for'] || req.socket.remoteAddress : req.socket.remoteAddress, key = digest('webinar:' + ip);
      db.webinarLimits = (db.webinarLimits || []).filter(x => x.until > now).slice(-4096);
      let limit = db.webinarLimits.find(x => x.key === key);
      if (!limit) { limit = { key, count: 0, until: now + 900000 }; db.webinarLimits.push(limit); }
      if (limit.count >= 12) return 'rate';
      if (db.webinarRegistrations.some(r => r.email === registration.email)) return 'duplicate';
      limit.count++;
      db.webinarRegistrations.unshift(registration);
      return 'ok';
    });
    if (accepted === 'rate') fail(429, 'Too many attempts. Please try again in 15 minutes.');
    if (accepted === 'duplicate') fail(409, 'This email is already registered for the webinar.');
    // Runs after the save commits so a slow mail server never holds the storage lock; awaited because Vercel stops work after the response.
    const delivery = await webinarEmail.sendWebinarConfirmation(registration);
    try {
      await mutate(() => {
        const record = (db.webinarRegistrations || []).find(r => r.id === registration.id);
        if (!record) return;
        record.emailStatus = delivery.status;
        record.emailAttemptedAt = delivery.attemptedAt;
        if (delivery.code) record.emailError = delivery.code; else delete record.emailError;
      });
    } catch (error) { console.warn('[Webinar email] Status not saved:', error?.name || 'Error'); }
    const sent = delivery.status === 'sent';
    const message = 'Thank you for registering! Your spot request has been received. ' + (sent
      ? 'We have emailed your confirmation and personal poster, so please check your inbox and spam folder. Our team will share the Zoom link by email before the webinar starts.'
      : 'Our team will contact you soon with the webinar details.');
    return json(res, { success: true, message, emailStatus: delivery.status }, 201);
  }
  if (route === '/api/admin/webinar-registrations' && method === 'GET') {
    requireAdminRoute(req, method, route);
    return json(res, { registrations: db.webinarRegistrations || [] });
  }
  if (route === '/api/admin/webinar-registrations.csv' && method === 'GET') {
    requireAdminRoute(req, method, route);
    const rows = db.webinarRegistrations || [];
    const escapeCell = value => {
      let text = String(value ?? '');
      if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
      return '"' + text.replace(/"/g, '""') + '"';
    };
    const header = ['Name', 'Registration ID', 'University', 'Program', 'Semester', 'Email', 'WhatsApp', 'LinkedIn', 'Submitted At', 'Email Status', 'Email Attempted At', 'Email Error'];
    const lines = [header.map(escapeCell).join(',')].concat(rows.map(r => [r.name, r.registrationId, r.university, r.program, r.semester, r.email, r.whatsapp, r.linkedin, r.date, r.emailStatus, r.emailAttemptedAt, r.emailError].map(escapeCell).join(',')));
    res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="webinar-registrations.csv"', 'Cache-Control': 'no-store' });
    return res.end(lines.join('\r\n'));
  }
  if (route === '/api/contact' && method === 'POST') {
    rateLimit(req, 'contact'); const input = await body(req), inquiry = { id: crypto.randomUUID(), name: clean(input.name, 100), email: email(input.email), message: clean(input.message, 10000), status: 'new', date: new Date().toISOString() };
    if (!inquiry.name || !inquiry.message) fail(400, 'Please complete all fields.');
    if (input.website) return json(res, { success: true }, 201);
    const accepted = await mutate(() => {
      const now = Date.now(), ip = process.env.VERCEL ? req.headers['x-vercel-forwarded-for'] || req.socket.remoteAddress : req.socket.remoteAddress, key = digest('contact:' + ip);
      db.contactLimits = (db.contactLimits || []).filter(x => x.until > now).slice(-4096);
      let limit = db.contactLimits.find(x => x.key === key); if (!limit) { limit = { key, count: 0, until: now + 900000 }; db.contactLimits.push(limit); } if (limit.count >= 12) return false;
      limit.count++; if (db.inquiries.some(i => i.email === inquiry.email && i.message === inquiry.message && Date.parse(i.date) > now - 600000)) return false;
      db.inquiries.unshift(inquiry); return true;
    }); return json(res, accepted ? { success: true } : { error: 'Please wait before sending another message.' }, accepted ? 201 : 429);
  }
  if (route === '/api/admin/inquiry' && method === 'PATCH') {
    const user = requireAdminRoute(req, method, route), input = await body(req);
    await mutate(() => { const inquiry = db.inquiries.find(i => i.id === input.id); if (!inquiry) fail(404, 'Inquiry not found.'); inquiry.status = input.status === 'resolved' ? 'resolved' : 'new'; audit(user, 'Updated inquiry status'); }); return json(res, { success: true });
  }
  if (route === '/api/member' && method === 'GET') { const user = authorize(req); if (permissions.isTeamRole(user.role) || teamAccess.isTeamAccount(user)) fail(403, 'Use the team portal at /team.'); return json(res, { user: publicUser(user), stateRevision: db.stateRevision || 0, registrations: db.registrations.filter(r => r.userId === user.id), bookmarks: db.bookmarks.filter(r => r.userId === user.id), activities: db.activities.filter(a => a.userId === user.id), contributions: db.contributions.filter(c => c.userId === user.id), tasks: taskEligible(user) ? (db.tasks || []).filter(t => t.assigneeId === user.id) : [], coursework: (db.coursework || []).filter(a => a.userId === user.id).map(learningProjects.publicAssignment), learning: (db.learning || []).filter(p => p.userId === user.id), applicationDrafts: (db.applicationDrafts || []).filter(p => p.userId === user.id), content: user.status === 'approved' ? visibleContent(user) : null }); }
  if (route === '/api/admin/tasks' && ['POST', 'PUT', 'DELETE'].includes(method)) {
    const admin = requireAdminRoute(req, method, route), input = await body(req);
    await mutate(() => {
      db.tasks ||= []; const existing = db.tasks.find(t => t.id === input.id);
      if (method !== 'POST' && !existing) fail(404, 'Task not found.');
      if (method === 'DELETE') { db.tasks = db.tasks.filter(t => t.id !== input.id); audit(admin, 'Removed task: ' + existing.title); return; }
      const task = taskInput(input, db, admin, fail, existing);
      if (existing) Object.assign(existing, task); else db.tasks.unshift({ ...task, id: crypto.randomUUID(), createdAt: new Date().toISOString(), createdBy: admin.id, submission: '', evidenceLink: '' });
      audit(admin, (existing ? 'Updated' : 'Assigned') + ' task: ' + task.title);
    }); broadcast(); return json(res, { success: true }, method === 'POST' ? 201 : 200);
  }
  if (route === '/api/member/task' && method === 'PATCH') {
    const user = authorize(req, 'approved'), input = await body(req);
    if (!taskEligible(user)) fail(403, 'Assigned work is available to cabinet members and ambassadors.');
    if (!['todo', 'in-progress', 'submitted'].includes(input.status) || !safeURL(input.evidenceLink || '')) fail(400, 'Choose a valid status and optional evidence URL.');
    await mutate(() => { const task = (db.tasks || []).find(t => t.id === input.id && t.assigneeId === user.id); if (!task) fail(404, 'Task not found.'); if (task.status === 'completed') fail(409, 'This task has been completed by the administrator.'); if (input.status === 'submitted' && !clean(input.submission)) fail(400, 'Describe the work you completed before submitting.'); const reportLink = input.reportLink ? learningProjects.link(input.reportLink, 'report', fail) : ''; if (input.status === 'submitted' && !reportLink) fail(400, 'Submit a Google Drive PDF report explaining what you did and learned.'); Object.assign(task, { ...(input.status === 'submitted' ? { reviewNote: '' } : {}), reportLink, aiWrittenReport: false, marks: null, status: input.status, submission: clean(input.submission, 5000), evidenceLink: clean(input.evidenceLink), updatedAt: new Date().toISOString() }); });
    broadcast(); return json(res, { success: true });
  }
  if (route === '/api/member/learning' && method === 'PUT') {
    const user = authorize(req, 'approved'), input = await body(req);
    if (!db.content.collections.roadmap.some(r => String(r.id) === String(input.id)) || typeof input.completed !== 'boolean') fail(400, 'Choose a learning step.');
    await mutate(() => { db.learning ||= []; db.learning = db.learning.filter(p => !(p.userId === user.id && p.stepId === String(input.id))); if (input.completed) db.learning.push({ userId: user.id, stepId: String(input.id), completedAt: new Date().toISOString() }); }); return json(res, { success: true });
  }
  if (route === '/api/admin/coursework' && ['POST', 'PATCH'].includes(method)) {
    const admin = requireAdminRoute(req, method, route), input = await body(req);
    await mutate(() => {
      db.coursework ||= [];
      if (method === 'POST') {
        const student = db.users.find(u => u.id === input.userId), course = recordExists('learningProjects', input.projectId);
        if (!course || course.published !== true || course.id === learningProjects.STARTER) fail(400, 'Choose a published member project.');
        if (!learningProjects.memberEligible(student)) fail(400, 'Assign member projects to approved society members.');
        if (input.dueDate && (!/^\d{4}-\d{2}-\d{2}$/.test(input.dueDate) || !Number.isFinite(Date.parse(input.dueDate)))) fail(400, 'Choose a valid deadline.');
        const existing = db.coursework.find(a => a.userId === student.id && a.projectId === course.id);
        const fields = { access: 'assigned', instructions: clean(input.instructions, 5000), dueDate: clean(input.dueDate, 10), assignedAt: new Date().toISOString(), assignedBy: admin.id };
        if (existing) Object.assign(existing, fields); else db.coursework.unshift({ id: crypto.randomUUID(), projectId: course.id, title: course.title, userId: student.id, name: student.name, email: student.email, status: 'assigned', reviewNote: '', certificate: null, ...fields });
        audit(admin, 'Assigned learning project ' + course.title + ' to ' + student.email); return;
      }
      const assignment = db.coursework.find(a => a.id === input.id); if (!assignment) fail(404, 'Project assignment not found.');
      if (input.action === 'remark' || (!input.status && !input.action && Object.hasOwn(input, 'reviewNote'))) {
        assignment.reviewNote = clean(input.reviewNote, 5000); assignment.remarkedAt = new Date().toISOString(); assignment.remarkedBy = admin.id; assignment.remarkedByName = admin.name;
        audit(admin, 'Wrote a remark on student submission: ' + assignment.title); return;
      }
      if (admin.role === 'learning_team' && (input.action || ['approved', 'rejected', 'changes-requested'].includes(input.status))) fail(403, 'Learning team members cannot approve or reject student submissions.');
      if (['approved', 'rejected', 'changes-requested'].includes(input.status) && !permissions.can(admin, 'coursework.decide')) fail(403, 'You do not have permission to approve or reject student submissions.');
      if (input.action && !permissions.can(admin, 'coursework.manage')) fail(403, 'Administrator access required.');
      if (input.action === 'revoke') { assignment.access = 'revoked'; audit(admin, 'Revoked project access: ' + assignment.title); return; }
      if (input.action === 'certificate') {
        const student = db.users.find(u => u.id === assignment.userId);
        if (assignment.projectId === learningProjects.STARTER || assignment.access !== 'assigned' || assignment.status !== 'approved' || !learningProjects.memberEligible(student)) fail(400, 'Certificates require an approved member-project submission and active access.');
        const sourceUrl = clean(input.certificateUrl, 2000); let uploaded;
        if (sourceUrl.startsWith('/uploads/')) { uploaded = db.uploads.find(u => u.url === sourceUrl); if (!uploaded || uploaded.public !== false || !uploaded.fileName.toLowerCase().endsWith('.pdf')) fail(400, 'Choose a private certificate PDF from Media library.'); }
        else learningProjects.link(sourceUrl, 'report', fail);
        if (uploaded) { if (uploaded.certificateRecipientId && uploaded.certificateRecipientId !== assignment.userId) fail(400, 'Upload a separate certificate PDF for this recipient.'); uploaded.certificateRecipientId = assignment.userId; }
        assignment.certificate = { id: assignment.certificate?.id || 'DSS-' + crypto.randomBytes(6).toString('hex').toUpperCase(), sourceUrl, issuedAt: new Date().toISOString(), issuedBy: admin.name, recipient: assignment.name, projectTitle: assignment.title };
        audit(admin, 'Issued certificate for ' + assignment.title + ' to ' + assignment.email); return;
      }
      if (input.action === 'revoke-certificate') { assignment.certificate = null; audit(admin, 'Revoked certificate: ' + assignment.title); return; }
      const reviewStatus = input.aiWrittenReport === true ? 'rejected' : input.status;
      if (!['approved', 'changes-requested', 'rejected'].includes(reviewStatus) || !assignment.submission || assignment.access !== 'assigned') fail(400, 'Review an active project submission.');
      if (['changes-requested', 'rejected'].includes(reviewStatus) && input.aiWrittenReport !== true && !clean(input.reviewNote)) fail(400, 'Explain the changes the student should make.');
      assignment.status = reviewStatus; assignment.aiWrittenReport = input.aiWrittenReport === true; assignment.marks = assignment.aiWrittenReport ? 0 : null; assignment.reviewNote = clean(input.reviewNote, 5000) || (assignment.aiWrittenReport ? 'Report rejected: AI-written reports receive zero marks and no certificate or award.' : ''); assignment.reviewedAt = new Date().toISOString(); assignment.reviewedBy = admin.id;
      if (reviewStatus !== 'approved') assignment.certificate = null;
      audit(admin, (['approved', 'rejected'].includes(reviewStatus) ? 'Reviewed' : 'Updated') + ' learning project: ' + assignment.title);
    }); broadcast(); return json(res, { success: true }, method === 'POST' ? 201 : 200);
  }
  if (route === '/api/member/coursework' && method === 'POST') {
    const user = authorize(req, 'approved'), input = await body(req);
    const projectLink = learningProjects.link(input.projectLink, 'project', fail), reportLink = learningProjects.link(input.reportLink, 'report', fail);
    if (projectLink === reportLink) fail(400, 'Provide separate links for your work and report.');
    await mutate(() => {
      const course = recordExists('learningProjects', input.projectId);
      if (!course || course.published !== true) fail(404, 'Project not available.');
      if (course.id !== learningProjects.STARTER && !learningProjects.memberEligible(user) || !learningProjects.canOpen(db, user, course)) fail(403, 'This member project needs an administrator assignment.');
      db.coursework ||= []; let assignment = db.coursework.find(a => a.userId === user.id && a.projectId === course.id);
      if (assignment?.status === 'approved') fail(409, 'This project has already been approved.');
      if (assignment?.status === 'submitted') fail(409, 'Your project is already awaiting review.');
      if (!assignment) { assignment = { id: crypto.randomUUID(), userId: user.id, name: user.name, email: user.email, projectId: course.id, title: course.title, access: 'assigned', instructions: '', dueDate: '', certificate: null, reviewNote: '' }; db.coursework.unshift(assignment); }
      assignment.previousSubmissions ||= []; if (assignment.submission) assignment.previousSubmissions.push(assignment.submission); assignment.previousSubmissions = assignment.previousSubmissions.slice(-10);
      assignment.submission = { projectLink, reportLink, note: clean(input.note, 3000), submittedAt: new Date().toISOString() }; assignment.status = 'submitted'; assignment.aiWrittenReport = false; assignment.marks = null; assignment.reviewNote = '';
    }); broadcast(); return json(res, { success: true }, 201);
  }
  if (route === '/api/member/certificate' && method === 'GET') {
    const user = authorize(req, 'approved'), assignment = (db.coursework || []).find(a => a.id === url.searchParams.get('id') && a.userId === user.id);
    if (!assignment || !assignment.certificate || assignment.status !== 'approved' || assignment.access !== 'assigned' || assignment.projectId === learningProjects.STARTER || !learningProjects.memberEligible(user)) fail(404, 'Certificate not available.');
    const link = assignment.certificate.sourceUrl; res.setHeader('Cache-Control', 'private, no-store');
    if (link.startsWith('/uploads/')) return serve(req, res, new URL(link, 'http://localhost'));
    res.writeHead(302, { Location: link }); return res.end();
  }
  if (route === '/api/member/application-draft' && method === 'PUT') {
    const user = authorize(req, 'approved'), input = await body(req);
    if (!['membership', 'ambassador'].includes(input.type)) fail(400, 'Choose an application type.');
    if (!db.content.applications[input.type].enabled) fail(403, 'This application window is closed.');
    if (input.type === 'membership' && user.role !== 'student' || input.type === 'ambassador' && !['student', 'member'].includes(user.role)) fail(403, 'This application is not available for your account.');
    if (!input.answers || typeof input.answers !== 'object' || Array.isArray(input.answers)) fail(400, 'Use application answers.');
    const answers = {}; for (const q of db.content.applications[input.type].questions) { const v = input.answers[q.id]; if (v !== undefined && v !== null) answers[q.id] = q.type === 'yesno' ? (typeof v === 'boolean' ? v : null) : clean(v, 10000); }
    await mutate(() => { db.applicationDrafts ||= []; db.applicationDrafts = db.applicationDrafts.filter(d => !(d.userId === user.id && d.type === input.type)); db.applicationDrafts.push({ userId: user.id, type: input.type, answers, savedAt: new Date().toISOString() }); }); return json(res, { success: true });
  }
  if (route === '/api/member/membership-application' && method === 'POST') {
    const user = authorize(req, 'approved'), input = await body(req);
    if (user.role !== 'student') fail(403, 'This application is for student accounts.');
    if (user.membershipApplication?.status === 'pending') fail(409, 'Your membership application is already under review.');
    const submitted = applicationAnswers(db.content.applications.membership, input, fail);
    await mutate(() => { user.membershipApplication = { status: 'pending', ...applicationAnswers(db.content.applications.membership, input, fail), submittedAt: new Date().toISOString() }; }); return json(res, { success: true }, 201);
  }
  if (route === '/api/member/contribution' && method === 'POST') {
    const user = authorize(req, 'approved'), input = await body(req);
    if (!['member', 'ambassador'].includes(user.role)) fail(403, 'Society membership is required.');
    const title = clean(input.title, 150), description = clean(input.description, 5000), projectLink = learningProjects.link(input.projectLink, 'project', fail), reportLink = learningProjects.link(input.reportLink, 'report', fail), link = projectLink;
    if (projectLink === reportLink) fail(400, 'Provide separate project and report links.');
    if (!title || description.length < 20 || !safeURL(link)) fail(400, 'Add a title, at least 20 characters describing your contribution, and a valid optional link.');
    await mutate(() => db.contributions.unshift({ id: crypto.randomUUID(), userId: user.id, name: user.name, title, description, link, projectLink, reportLink, status: 'pending', reviewNote: '', date: new Date().toISOString() })); return json(res, { success: true }, 201);
  }
  if (route === '/api/admin/contribution' && method === 'PATCH') {
    const admin = requireAdminRoute(req, method, route), input = await body(req);
    if (!['pending', 'approved', 'rejected'].includes(input.status)) fail(400, 'Invalid review status.');
    await mutate(() => { const c = db.contributions.find(c => c.id === input.id); if (!c) fail(404, 'Contribution not found.'); c.aiWrittenReport = input.aiWrittenReport === true; c.marks = c.aiWrittenReport ? 0 : null; c.status = c.aiWrittenReport ? 'rejected' : input.status; c.reviewNote = clean(input.reviewNote) || (c.aiWrittenReport ? 'Report rejected: AI-written reports receive zero marks and no award.' : ''); audit(admin, 'Reviewed contribution: ' + c.title); }); broadcast(); return json(res, { success: true });
  }
  if (route === '/api/member/profile' && method === 'PUT') {
    const user = authorize(req), input = await body(req), name = clean(input.name, 100); if (!name) fail(400, 'Name is required.');
    await mutate(() => { user.name = name; user.profile ||= {}; for (const key of ['university', 'studentId', 'major', 'interest']) user.profile[key] = clean(input[key]); }); broadcast(); return json(res, { success: true });
  }
  if (route === '/api/member/ambassador-application' && method === 'POST') {
    const user = authorize(req, 'approved'), input = await body(req);
    if (!['student', 'member'].includes(user.role)) fail(400, 'Only students and members can apply here.');
    if (user.ambassadorApplication?.status === 'pending') fail(409, 'Your application is already under review.');
    const submitted = applicationAnswers(db.content.applications.ambassador, input, fail);
    await mutate(() => { user.ambassadorApplication = { ...applicationAnswers(db.content.applications.ambassador, input, fail), status: 'pending', submittedAt: new Date().toISOString() }; });
    return json(res, { success: true }, 201);
  }
  if (route === '/api/member/register-event' && method === 'POST') {
    const user = authorize(req, 'approved'), input = await body(req), event = recordExists('events', input.id); if (!event) fail(404, 'Event no longer available.');
    if (!input.cancel && ['planned', 'past'].includes(event.status)) fail(400, 'Registration opens when the society confirms the event.');
    if (!input.cancel && event.startDate && new Date(event.startDate + 'T23:59:59+05:00').getTime() < Date.now()) fail(400, 'Registration for this event has closed.');
    await mutate(() => { db.registrations = db.registrations.filter(r => !(r.userId === user.id && String(r.eventId) === String(input.id))); if (!input.cancel) db.registrations.push({ id: crypto.randomUUID(), userId: user.id, eventId: event.id, title: event.title, date: new Date().toISOString() }); }); return json(res, { success: true });
  }
  if (route === '/api/member/bookmark' && method === 'POST') {
    const user = authorize(req, 'approved'), input = await body(req); if (!['papers', 'resources', 'projects', 'blogs'].includes(input.collection) || !recordExists(input.collection, input.id)) fail(404, 'Resource not found.');
    await mutate(() => { db.bookmarks = db.bookmarks.filter(b => !(b.userId === user.id && b.collection === input.collection && String(b.recordId) === String(input.id))); if (!input.remove) db.bookmarks.push({ userId: user.id, collection: input.collection, recordId: input.id }); }); return json(res, { success: true });
  }
  if (route === '/api/member/activity' && method === 'POST') {
    const user = authorize(req, 'approved'); if (user.role !== 'ambassador') fail(403, 'Ambassador access required.'); const input = await body(req), title = clean(input.title, 150), description = clean(input.description, 5000);
    if (!title || !description || !/^\d{4}-\d{2}-\d{2}$/.test(input.date || '') || !Number.isFinite(Date.parse(input.date)) || !safeURL(input.link || '')) fail(400, 'Enter a title, description, date, and valid evidence link.');
    await mutate(() => db.activities.unshift({ id: crypto.randomUUID(), userId: user.id, name: user.name, university: user.profile?.university || '', title, description, date: input.date, attendees: Math.max(0, Math.min(100000, Number(input.attendees) || 0)), link: clean(input.link), status: 'pending', reviewNote: '' })); return json(res, { success: true }, 201);
  }
  if (route === '/api/admin/activity' && method === 'PATCH') {
    const user = requireAdminRoute(req, method, route), input = await body(req); if (!['approved', 'rejected', 'pending'].includes(input.status)) fail(400, 'Invalid review status.');
    await mutate(() => { const activity = db.activities.find(a => a.id === input.id); if (!activity) fail(404, 'Activity not found.'); activity.status = input.status; activity.reviewNote = clean(input.reviewNote); audit(user, `Reviewed activity: ${activity.title}`); }); broadcast(); return json(res, { success: true });
  }
  if (route === '/api/upload-file' && method === 'POST') {
    const user = requireAdminRoute(req, method, route), input = await body(req), ext = path.extname(clean(input.fileName, 150)).toLowerCase();
    if (!['.png', '.jpg', '.jpeg', '.webp', '.gif', '.pdf', '.zip', '.docx', '.pptx', '.csv', '.ipynb', '.txt'].includes(ext)) fail(400, 'Unsupported file type.');
    const file = Buffer.from(String(input.fileData || '').split(',').pop(), 'base64'); if (!file.length || file.length > 10 * 1024 * 1024) fail(400, 'Choose a file up to 10 MB.');
    const signatures = { '.png': '89504e470d0a1a0a', '.jpg': 'ffd8ff', '.jpeg': 'ffd8ff', '.gif': '47494638', '.pdf': '25504446', '.zip': '504b', '.docx': '504b', '.pptx': '504b', '.webp': '52494646' };
    if (signatures[ext] && !file.toString('hex').startsWith(signatures[ext])) fail(400, 'File content does not match its extension.');
    const name = crypto.randomUUID() + ext, dir = path.join(DATA, 'uploads'); if (storage) await storage.writeFile(name, file); else { await fsp.mkdir(dir, { recursive: true }); await fsp.writeFile(path.join(dir, name), file); }
    const upload = { url: '/uploads/' + name, fileName: clean(input.fileName, 150), fileSize: `${(file.length / 1024).toFixed(1)} KB`, public: input.public === true, date: new Date().toISOString() };
    await mutate(() => { db.uploads.unshift(upload); audit(user, 'Uploaded ' + upload.fileName); }); return json(res, { success: true, ...upload }, 201);
  }
  if (route.startsWith('/api/admin/') && !['/api/admin/login', '/api/admin/logout'].includes(route)) { requireAdminRoute(req, method, route); fail(404, 'Endpoint not found.'); }
  fail(404, 'Endpoint not found.');
}
const MIME = { '.woff2': 'font/woff2', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.gif': 'image/gif', '.pdf': 'application/pdf', '.zip': 'application/zip', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8' }, fileCache = new Map();
async function serve(req, res, url) {
  let route; try { route = decodeURIComponent(url.pathname); } catch { fail(400, 'Invalid URL.'); }
  if (route === '/' || route === '') route = '/index.html';
  if (['/admin.html', '/admin/', '/admin-login.html', '/build', '/build.html', '/admin/index.html'].includes(route)) fail(404, 'Page not found.');
  if (route === '/admin') { route = '/private-admin.html'; res.setHeader('Cache-Control', 'no-store'); }
  if (route === '/team' || route === '/team/') { route = '/team.html'; res.setHeader('Cache-Control', 'no-store'); }
  if (!path.extname(route)) route += '.html'; let file;
  if (route === '/membership.html') route = '/opportunities.html';
  const preview = url.searchParams.has('edit') && currentUser(req)?.role === 'admin';
  if (!preview && (route === '/ambassador.html' && !db.content.applications.ambassador.enabled || route === '/opportunities.html' && !db.content.applications.membership.enabled || route === '/join.html' && url.searchParams.get('track') === 'membership' && !db.content.applications.membership.enabled)) fail(404, 'Page not found.');

  if (route.startsWith('/uploads/')) {
    const name = path.basename(route); if (route !== '/uploads/' + name) fail(403, 'Forbidden.');
    const user = currentUser(req), refs = collections.flatMap(k => db.content.collections[k]).filter(r => r.fileUrl === route), uploaded = db.uploads.find(u => u.url === route);
    const certificates = (db.coursework || []).filter(a => a.certificate?.sourceUrl === route);
    if ((certificates.length || uploaded?.certificateRecipientId) && user?.role !== 'admin' && !certificates.some(a => a.userId === user?.id && a.status === 'approved' && a.access === 'assigned' && learningProjects.memberEligible(user))) fail(403, 'This certificate belongs to its recipient.');
    const publicFile = uploaded?.public === true || (refs.length ? refs.every(r => r.requiresAuth === false) : false);
    const learningViewer = permissions.isLearningRole(user?.role);
    const allowed = publicFile || user?.status === 'approved' || (learningViewer && permissions.can(user, 'uploads.download'));
    if (!allowed) fail(403, 'Approved membership is required to download this file.');
    file = uploaded ? path.join(DATA, 'uploads', name) : path.join(ROOT, 'uploads', name); res.setHeader('Cache-Control', 'private, no-store');
    if (uploaded && storage) {
      const data = await storage.readFile(name); if (!data) fail(404, 'File not found.');
      res.setHeader('Content-Type', MIME[path.extname(name)] || 'application/octet-stream');
      if (!/\.(png|jpe?g|gif|webp)$/i.test(name)) res.setHeader('Content-Disposition', 'attachment');
      return res.end(req.method === 'HEAD' ? undefined : data);
    }
    if (!/\.(png|jpe?g|gif|webp)$/i.test(name)) res.setHeader('Content-Disposition', 'attachment');
  } else {
    const routes = Object.fromEntries(pages.map(p => ['/' + p + '.html', (['login', 'student-dashboard', 'member-dashboard', 'ambassador-dashboard'].includes(p) ? 'accounts/' : 'website/pages/') + (['student-dashboard', 'ambassador-dashboard'].includes(p) ? 'member-dashboard' : p) + '.html']));
    Object.assign(routes, { '/private-admin.html': 'admin/index.html', '/team.html': 'accounts/team.html', '/app.js': 'website/scripts/app.js', '/content.js': 'website/scripts/content.js', '/style.css': 'website/styles/base.css', '/portal.js': 'admin/portal.js', '/portal.css': 'admin/portal.css' });
    if (url.pathname !== '/admin') delete routes['/private-admin.html'];
    for (const asset of ['robots.txt', 'sitemap.xml', 'assets/manifest.webmanifest', 'assets/dss-og.svg', 'assets/dss-mark.svg', 'assets/webinar-poster.jpeg', 'assets/fonts/inter-latin.woff2', 'accounts/workspace.css', 'website/styles/blueprint.css', 'website/styles/page-motion.css', 'website/scripts/page-motion.js', 'website/scripts/student-experience.js', 'website/scripts/learning-studio.js', 'website/scripts/model-arcade.js', 'website/scripts/arcade.js', 'website/scripts/arcade-404.js', 'website/scripts/verification.js', 'website/styles/model-arcade.css', 'website/styles/learning-studio.css', 'website/styles/student-experience.css', 'website/styles/webinar.css', 'website/scripts/webinar.js', 'website/scripts/webinar-popup.js', 'website/scripts/catalog.js', 'website/scripts/data-surface.js', 'assets/tailwind.css', 'assets/lucide.js', 'website/styles/society.css', 'website/styles/identity.css', 'website/scripts/identity.js', 'website/scripts/background.js', 'website/scripts/banners.js', 'website/scripts/society.js', 'website/scripts/editor-bridge.js', 'admin/editor.js', 'admin/banners.js']) routes['/' + asset] = asset;
    if (/^\/assets\/certificates\/[a-zA-Z0-9_-]+\.(png|pdf)$/.test(route)) routes[route] = route.slice(1);
    if (/^\/assets\/team\/[a-zA-Z0-9_-]+\.(jpg|jpeg|png|webp)$/.test(route)) routes[route] = route.slice(1);
    routes['/manifest.webmanifest'] = 'assets/manifest.webmanifest';
    routes['/assets/dss-og.png'] = 'assets/dss-og.svg';
    routes['/sw.js'] = 'sw.js';
    routes['/404.html'] = 'website/pages/404.html';
    routes['/500.html'] = 'website/pages/500.html';
    routes['/offline.html'] = 'website/pages/offline.html';
    routes['/verification'] = 'website/pages/verification.html';
    if (!routes[route]) {
      if ((req.headers.accept || '').includes('text/html')) {
        try {
          const data = await fsp.readFile(path.join(ROOT, 'website/pages/404.html'));
          res.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' });
          return res.end(data);
        } catch { }
      }
      fail(404, 'Page not found.');
    }
    file = path.join(ROOT, routes[route]);
  }
  let stat; try { stat = await fsp.stat(file); } catch { fail(404, 'File not found.'); }
  const ext = path.extname(file), compress = ['.html', '.js', '.css'].includes(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || ''), etag = `"${stat.size}-${stat.mtimeMs}-${compress ? 'gz' : 'raw'}"`;
  res.setHeader('ETag', etag); res.setHeader('Vary', 'Accept-Encoding'); if (!res.hasHeader('Cache-Control')) res.setHeader('Cache-Control', 'public, max-age=0, must-revalidate');
  if (req.headers['if-none-match'] === etag) { res.writeHead(304); return res.end(); }
  let cached = fileCache.get(file); if (!cached || cached.mtime !== stat.mtimeMs) { const data = await fsp.readFile(file); cached = { mtime: stat.mtimeMs, data, gzip: ['.html', '.js', '.css'].includes(ext) ? gzipSync(data) : null }; fileCache.set(file, cached); }
  res.setHeader('Content-Type', MIME[ext] || 'application/octet-stream'); if (compress) res.setHeader('Content-Encoding', 'gzip'); res.end(req.method === 'HEAD' ? undefined : compress ? cached.gzip : cached.data);
}
const server = http.createServer(async (req, res) => {
  res.setHeader('X-Content-Type-Options', 'nosniff'); res.setHeader('X-Frame-Options', 'SAMEORIGIN'); res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' https: data:; font-src 'self'; connect-src 'self'; frame-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'self'; form-action 'self'");
  if (process.env.VERCEL) res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  try {
    const url = new URL(req.url, 'http://localhost');
    const handle = async () => {
      if (auth.enabled && ['/auth/login', '/auth/signup', '/auth/google', '/callback'].includes(url.pathname)) {
        if (await auth.route(req, res, url, async (identity, isAdmin, returnTo) => {
          let user;
          await mutate(() => {
            const address = email(identity.email);
            user = db.users.find(u => u.workosId === identity.id) || db.users.find(u => u.email === address && !u.workosId);
            if (user?.role === 'admin' && !isAdmin) fail(403, 'This account is not an authorized administrator.');
            if (returnTo === '/team') {
              if (user && !teamAccess.isTeamAccount(user)) fail(403, 'This account cannot use the team sign-in.');
              if (!user) { user = { id: crypto.randomUUID(), email: address, name: clean([identity.firstName, identity.lastName].filter(Boolean).join(' '), 100) || address.split('@')[0], role: 'team_member', status: 'incomplete', teamRequestOpen: true, profile: {}, createdAt: new Date().toISOString() }; db.users.push(user); }
              else delete user.teamSessionRevokedAt;
            } else {
              if (user && teamAccess.isTeamAccount(user)) fail(403, 'Use the team sign-in at /team.');
              if (!user) { user = { id: crypto.randomUUID(), email: address, name: clean([identity.firstName, identity.lastName].filter(Boolean).join(' '), 100) || address.split('@')[0], role: 'student', status: 'approved', profile: {}, createdAt: new Date().toISOString() }; db.users.push(user); }
            }
            user.workosId = identity.id;
            if (isAdmin && returnTo !== '/team') { user.role = 'admin'; user.status = 'approved'; }
          });
          return user;
        })) return;
      }
      if (auth.enabled && (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/')) && !['/api/auth/logout', '/api/admin/login', '/api/admin/logout', '/api/team/logout'].includes(url.pathname) && (portalHint(req) === 'team' || !privateAdmin.identity(db, req))) {
        const identity = await auth.identity(req, res, db);
        req.authUser = identity ? db.users.find(u => u.workosId === identity.id) : null;
        if (req.authUser?.role === 'admin' && !auth.admins.has(identity.email.toLowerCase())) req.authUser = null;
        if (req.authUser?.teamSessionRevokedAt) { appendCookie(res, 'dss_workos=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0' + (process.env.NODE_ENV === 'production' || process.env.VERCEL ? '; Secure' : '')); req.authUser = null; }
      }
      if (url.pathname === '/team/preview-signin' && ['GET', 'HEAD'].includes(req.method)) {
        if (!teamPreviewEnabled()) fail(404, 'Not found.');
        if (!url.searchParams.get('email')) fail(400, 'Add an email ending in @example.test to the preview sign-in URL.');
        const address = email(url.searchParams.get('email'));
        if (!address.endsWith('@example.test')) fail(403, 'Preview sign-in only accepts addresses ending in @example.test.');
        await mutate(() => {
          let user = db.users.find(u => u.email === address);
          if (user && !teamAccess.isTeamAccount(user)) fail(403, 'This account cannot use the team sign-in.');
          if (!user) { user = { id: crypto.randomUUID(), email: address, name: clean(url.searchParams.get('name'), 100) || 'Preview Team User', role: 'team_member', status: 'incomplete', teamRequestOpen: true, profile: {}, createdAt: new Date().toISOString() }; db.users.push(user); }
          delete user.teamSessionRevokedAt;
          newTeamSession(user, res);
        });
        res.writeHead(302, { Location: '/team', 'Cache-Control': 'no-store' }); return res.end();
      }
      if (url.pathname.startsWith('/api/')) await api(req, res, url);
      else if (['GET', 'HEAD'].includes(req.method)) await serve(req, res, url);
      else fail(405, 'Method not allowed.');
    };
    const isAuthStart = ['/auth/login', '/auth/signup', '/auth/google'].includes(url.pathname);
    const needsStorage = storage && !isAuthStart && (url.pathname.startsWith('/api/') || url.pathname.startsWith('/uploads/') || url.pathname === '/callback' || ['/ambassador', '/ambassador.html', '/opportunities', '/opportunities.html', '/membership', '/membership.html', '/join', '/join.html'].includes(url.pathname));
    if (needsStorage) {
      const readOnly = ['GET', 'HEAD'].includes(req.method) && url.pathname !== '/callback';
      if (!process.env.VERCEL && readOnly && typeof storage.probe === 'function') {
        if (url.pathname === '/api/revision') {
          if (!storageSynced) await syncFromStorage(0);
          else if (Date.now() - storageCheckedAt > 1500) void syncFromStorage(1500).catch(() => { });
          await handle();
        } else {
          const maxAge = (url.pathname.startsWith('/api/admin/') || url.pathname.startsWith('/api/member') || url.pathname.startsWith('/uploads/')) ? 800 : 2000;
          await syncFromStorage(maxAge);
          await committedResponse(res, async () => {
            if (url.pathname.startsWith('/uploads/')) {
              await storage.run(db, async state => { db = state; prepareLoadedState(); await handle(); }, { readOnly: true });
            } else {
              await handle();
            }
          });
        }
      } else {
        await committedResponse(res, async () => {
          let before;
          lastCommitTx = '';
          try {
            await storage.run(db, async state => { before = clone(state); db = state; prepareLoadedState(); await handle(); }, { readOnly });
            storageSynced = true;
            storageCheckedAt = Date.now();
            if (lastCommitTx) storageTx = lastCommitTx;
          } catch (error) { if (before) db = before; throw error; }
        });
      }
    }
    else await handle();
  }
  catch (error) {
    if (res.headersSent) return res.end();
    const code = typeof error.code === 'number' ? error.code : 500;
    if (typeof error.code !== 'number') console.error('Request failed:', error.stack || error);
    if ((req.headers.accept || '').includes('text/html') && !req.url.startsWith('/api/')) {
      const pageFile = path.join(ROOT, code === 404 ? 'website/pages/404.html' : 'website/pages/500.html');
      try {
        const data = await fsp.readFile(pageFile);
        res.writeHead(code, { 'Content-Type': 'text/html; charset=utf-8' });
        return res.end(data);
      } catch { }
    }
    json(res, { error: typeof error.code === 'number' ? error.message : 'Server error. Please try again.' }, code);
  }
});
const heartbeat = setInterval(() => { for (const res of streams) res.write(': keepalive\n\n'); }, 25000); heartbeat.unref();
const port = process.env.PORT !== undefined ? Number(process.env.PORT) : 3000;
module.exports = server.listeners('request')[0];
if (!process.env.VERCEL) server.listen(port, process.env.HOST || '127.0.0.1', () => {
  console.log(`DSS website: http://localhost:${server.address().port}`);
  if (setupToken) console.log(`Create your administrator account: http://localhost:${server.address().port}/login.html?setup=${setupToken}`);
  if (storage) syncFromStorage(0).catch(err => console.warn('[DB Warmup]', err.message));
});
