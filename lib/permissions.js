'use strict';
const ADMIN = ['admin'];
const DIRECTOR = ['admin', 'learning_director'];
const LEARNING = ['admin', 'learning_director', 'learning_team'];
const LEARNING_ROLES = ['learning_director', 'learning_team'];
const TEAM_ROLES = ['learning_director', 'learning_team', 'team_director', 'team_member'];
const TEAM_DIRECTORS = ['admin', 'learning_director', 'team_director'];
const COMMUNITY_ROLES = ['student', 'member', 'ambassador'];

const permissions = {
  'content.read': LEARNING,
  'content.save': LEARNING,
  'content.publish': DIRECTOR,
  'overview.read': LEARNING,
  'coursework.remark': LEARNING,
  'coursework.decide': DIRECTOR,
  'coursework.manage': ADMIN,
  'uploads.download': LEARNING,
  'learning.approve': DIRECTOR,
  'learning.accounts.review': TEAM_DIRECTORS,
  'learning.accounts.director': ADMIN,
  'team.portal': TEAM_ROLES,
  'team.requests': TEAM_DIRECTORS,
  'admin.live-settings': ADMIN,
  'admin.restore': ADMIN,
  'admin.users': ADMIN,
  'admin.reset-password': ADMIN,
  'admin.webinar': ADMIN,
  'admin.inquiry': ADMIN,
  'admin.tasks': ADMIN,
  'admin.contribution': ADMIN,
  'admin.activity': ADMIN,
  'admin.upload': ADMIN
};

const adminRoutes = {
  'GET /api/admin/content': 'content.read',
  'PUT /api/admin/content': 'content.save',
  'POST /api/admin/publish': 'content.publish',
  'GET /api/admin/overview': 'overview.read',
  'PUT /api/admin/live-settings': 'admin.live-settings',
  'POST /api/admin/restore': 'admin.restore',
  'PATCH /api/admin/users': 'admin.users',
  'POST /api/admin/reset-password': 'admin.reset-password',
  'GET /api/admin/webinar-registrations': 'admin.webinar',
  'GET /api/admin/webinar-registrations.csv': 'admin.webinar',
  'PATCH /api/admin/inquiry': 'admin.inquiry',
  'POST /api/admin/tasks': 'admin.tasks',
  'PUT /api/admin/tasks': 'admin.tasks',
  'DELETE /api/admin/tasks': 'admin.tasks',
  'POST /api/admin/coursework': 'coursework.manage',
  'PATCH /api/admin/coursework': 'coursework.remark',
  'PATCH /api/admin/contribution': 'admin.contribution',
  'PATCH /api/admin/activity': 'admin.activity',
  'POST /api/admin/learning-review': 'learning.approve',
  'PATCH /api/admin/learning-accounts': 'learning.accounts.review',
  'POST /api/upload-file': 'admin.upload'
};

function isLearningRole(role) { return LEARNING_ROLES.includes(role); }
function isTeamRole(role) { return TEAM_ROLES.includes(role); }
function isStaffRole(role) { return role === 'admin' || isTeamRole(role); }
function permissionFor(method, route) {
  if (route === '/api/upload-file' && method === 'POST') return 'admin.upload';
  if ((method === 'GET' || method === 'HEAD') && route.startsWith('/uploads/')) return 'uploads.download';
  if (!route.startsWith('/api/admin/')) return null;
  if (route === '/api/admin/login' || route === '/api/admin/logout') return null;
  return adminRoutes[method + ' ' + route] || 'admin.only';
}
function allowedRoles(permission) {
  if (!permission || permission === 'admin.only') return ADMIN;
  return permissions[permission] || ADMIN;
}
function can(user, permission) {
  if (!user || user.status !== 'approved') return false;
  if (user.role === 'admin') return true;
  return allowedRoles(permission).includes(user.role);
}

module.exports = { permissions, adminRoutes, LEARNING_ROLES, TEAM_ROLES, COMMUNITY_ROLES, isLearningRole, isTeamRole, isStaffRole, permissionFor, allowedRoles, can };
