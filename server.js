'use strict';
const fs = require('node:fs'), path = require('node:path');
process.on('uncaughtException', err => {
  if (['ECONNRESET', 'EPIPE', 'ECONNREFUSED'].includes(err.code) || err.message?.includes('ECONNRESET')) {
    console.warn('[SERVER] Recovered from network socket reset:', err.message);
    return;
  }
  console.error('[SERVER] Fatal uncaughtException:', err);
  process.exit(1);
});
for (const name of ['.env', '.env.local']) {
  const envFile = path.join(__dirname, name);
  if (fs.existsSync(envFile)) process.loadEnvFile(envFile);
}
require('./backend');
