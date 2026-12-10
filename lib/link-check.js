'use strict';
// Keep in sync with LINK_PATTERNS in website/scripts/webinar.js.
// Domain checks need a 2+ character label and a known TLD so degrees like "B.Com" or "M.Sc." and "Dr. Ali" stay valid.
const LINK_PATTERNS = [
  /[a-z][a-z0-9+.-]*:\/\//i,
  /\bwww\./i,
  /@/,
  /\]\s*\(/,
  /<\s*a\b/i,
  /\b(?:mailto|javascript|data):/i,
  /\b[a-z0-9-]{2,}\.(?:com|net|org|info|biz|io|co|pk|edu|gov|me|ly|xyz|app|dev|ai|online|site|link|top|club|live|store|shop|us|uk|in|ru|cn|tk|gg|to|cc|ws)\b/i
];

const containsLink = value => LINK_PATTERNS.some(pattern => pattern.test(String(value ?? '')));

module.exports = { containsLink };
