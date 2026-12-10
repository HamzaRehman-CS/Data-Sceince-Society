'use strict';
const path = require('node:path');

const WIDTH = 1080, HEIGHT = 1350;
const FONT_DIR = path.join(__dirname, '..', 'assets', 'fonts');
const FAMILY = 'Inter';
const LOGO_PATH = 'M35.8 22C28.5 11 22.5 7 16 7A15 15 0 0 0 16 37c6.5 0 12.5-4 19.8-15ZM36.2 22C43.5 11 49.5 7 56 7a15 15 0 0 1 0 30c-6.5 0-12.5-4-19.8-15Z';
const COLORS = { navy: '#021a44', royal: '#13438a', violet: '#2b2f7d', cyan: '#5cc8ff', ice: '#c8eaff', white: '#ffffff' };
const CONTENT_TOP = 140, CONTENT_BOTTOM = HEIGHT - 84;

let canvasModule, fontsReady = false;
function canvasLib() {
  canvasModule ||= require('@napi-rs/canvas');
  if (!fontsReady) {
    for (const file of ['inter-latin.woff2', 'Inter-Bold.woff2', 'Inter-ExtraBold.woff2']) {
      if (!canvasModule.GlobalFonts.registerFromPath(path.join(FONT_DIR, file), FAMILY)) throw new Error('Poster font could not be registered.');
    }
    fontsReady = true;
  }
  return canvasModule;
}

// Only these fields may ever reach the poster; contact details and IDs are excluded by construction.
function posterInput(registration) {
  return { name: registration.name, program: registration.program, university: registration.university };
}

function tidy(value, max) {
  return Array.from(String(value ?? '').replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\ufe0f]/g, '').replace(/\p{Extended_Pictographic}/gu, '').replace(/\s+/g, ' ').trim()).slice(0, max).join('');
}

function wrapLines(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of text.split(' ')) {
    const candidate = line ? line + ' ' + word : word;
    if (ctx.measureText(candidate).width <= maxWidth) { line = candidate; continue; }
    if (line) lines.push(line);
    if (ctx.measureText(word).width <= maxWidth) { line = word; continue; }
    let piece = '';
    for (const char of Array.from(word)) {
      if (ctx.measureText(piece + char).width > maxWidth && piece) { lines.push(piece); piece = char; }
      else piece += char;
    }
    line = piece;
  }
  if (line) lines.push(line);
  return lines;
}

function fitText(ctx, text, { maxWidth, maxLines, size, minSize, weight, lineHeight }) {
  const result = (lines, current, truncated) => ({ lines, size: current, weight, lineHeight, truncated, height: current * 0.74 + (lines.length - 1) * current * lineHeight });
  for (let current = size; current >= minSize; current -= 2) {
    ctx.font = `${weight} ${current}px ${FAMILY}`;
    const lines = wrapLines(ctx, text, maxWidth);
    if (lines.length <= maxLines) return result(lines, current, false);
  }
  ctx.font = `${weight} ${minSize}px ${FAMILY}`;
  const lines = wrapLines(ctx, text, maxWidth).slice(0, maxLines);
  let last = lines[maxLines - 1] || '';
  while (last && ctx.measureText(last + '…').width > maxWidth) last = Array.from(last).slice(0, -1).join('').trimEnd();
  lines[maxLines - 1] = last + '…';
  return result(lines, minSize, true);
}

// `top` is the cap-height top of the first line; returns the baseline of the last line.
function drawLines(ctx, fitted, top, color) {
  ctx.font = `${fitted.weight} ${fitted.size}px ${FAMILY}`;
  ctx.fillStyle = color;
  const first = top + fitted.size * 0.74;
  fitted.lines.forEach((line, i) => ctx.fillText(line, WIDTH / 2, first + i * fitted.size * fitted.lineHeight));
  return top + fitted.height;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function glassPanel(ctx, x, y, w, h, r, fill = 'rgba(255,255,255,0.08)') {
  roundRect(ctx, x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(200,234,255,0.35)';
  ctx.lineWidth = 2;
  ctx.stroke();
}

function background(ctx) {
  const base = ctx.createLinearGradient(0, 0, WIDTH, HEIGHT);
  base.addColorStop(0, COLORS.navy);
  base.addColorStop(0.55, COLORS.royal);
  base.addColorStop(1, COLORS.violet);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (const [x, y, r, color] of [[WIDTH * 0.85, 120, 520, 'rgba(92,200,255,0.22)'], [80, HEIGHT * 0.8, 560, 'rgba(120,90,255,0.20)']]) {
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, color);
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
  }
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const nodes = Array.from({ length: 46 }, () => [random() * WIDTH, random() * HEIGHT]);
  ctx.strokeStyle = 'rgba(92,200,255,0.12)';
  ctx.lineWidth = 1.2;
  for (let i = 0; i < nodes.length; i++) for (let j = i + 1; j < nodes.length; j++) {
    const [ax, ay] = nodes[i], [bx, by] = nodes[j];
    if (Math.hypot(ax - bx, ay - by) < 170) { ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.stroke(); }
  }
  ctx.fillStyle = 'rgba(92,200,255,0.45)';
  for (const [x, y] of nodes) { ctx.beginPath(); ctx.arc(x, y, 3, 0, Math.PI * 2); ctx.fill(); }
}

function logo(ctx, Path2D) {
  ctx.save();
  ctx.translate(70, 64);
  ctx.scale(1.25, 1.25);
  ctx.translate(3, 0);
  ctx.strokeStyle = COLORS.white;
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke(new Path2D(LOGO_PATH));
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.white;
  ctx.font = `800 34px ${FAMILY}`;
  ctx.fillText('DATA SCIENCE', 180, 98);
  ctx.font = `400 22px ${FAMILY}`;
  ctx.fillStyle = COLORS.ice;
  ctx.fillText('C O M M U N I T Y', 182, 128);
  ctx.textAlign = 'right';
  ctx.font = `400 24px ${FAMILY}`;
  ctx.fillText('Learn • Share • Grow', WIDTH - 70, 100);
}

const HEADING_HEIGHT = 66, EVENT_HEIGHT = 418;

function heading(ctx, top) {
  const gradient = ctx.createLinearGradient(220, 0, 860, 0);
  gradient.addColorStop(0, COLORS.white);
  gradient.addColorStop(1, COLORS.cyan);
  ctx.font = `800 90px ${FAMILY}`;
  ctx.fillStyle = gradient;
  ctx.fillText("I'M ATTENDING", WIDTH / 2, top + HEADING_HEIGHT);
}

function eventBlock(ctx, top) {
  roundRect(ctx, WIDTH / 2 - 135, top, 270, 54, 27);
  ctx.fillStyle = 'rgba(200,234,255,0.16)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(200,234,255,0.45)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = COLORS.white;
  ctx.font = `700 28px ${FAMILY}`;
  ctx.fillText('Live Webinar', WIDTH / 2, top + 37);

  ctx.font = `700 48px ${FAMILY}`;
  ctx.fillText('Unlock the Power of', WIDTH / 2, top + 122);
  ctx.font = `800 74px ${FAMILY}`;
  ctx.fillStyle = COLORS.cyan;
  ctx.fillText('Data Science', WIDTH / 2, top + 200);

  const rowY = top + 236;
  glassPanel(ctx, 70, rowY, WIDTH - 140, 92, 24);
  ctx.font = `700 31px ${FAMILY}`;
  ctx.fillStyle = COLORS.white;
  for (const [label, x] of [['16 Dec 2026', 232], ['8:00 PM PKT', WIDTH / 2], ['Online via Zoom', WIDTH - 232]]) ctx.fillText(label, x, rowY + 57);
  ctx.strokeStyle = 'rgba(200,234,255,0.35)';
  for (const x of [WIDTH / 2 - 168, WIDTH / 2 + 168]) { ctx.beginPath(); ctx.moveTo(x, rowY + 20); ctx.lineTo(x, rowY + 72); ctx.stroke(); }

  ctx.font = `400 31px ${FAMILY}`;
  ctx.fillStyle = COLORS.ice;
  ctx.fillText('Speaker: Danial Amin', WIDTH / 2, top + EVENT_HEIGHT - 8);
}

async function generateWebinarPoster(input) {
  const lib = canvasLib();
  const name = tidy(input.name, 100) || 'Student';
  const program = tidy(input.program, 120), university = tidy(input.university, 200);
  const canvas = lib.createCanvas(WIDTH, HEIGHT);
  const ctx = canvas.getContext('2d');

  background(ctx);
  logo(ctx, lib.Path2D);
  ctx.textAlign = 'center';

  const nameOptions = { maxWidth: 900, maxLines: 2, size: 108, minSize: 60, weight: 800, lineHeight: 1.12 };
  let nameFit = fitText(ctx, name, nameOptions);
  if (nameFit.truncated) nameFit = fitText(ctx, name, { ...nameOptions, maxLines: 3, size: 60, minSize: 48 });
  const detailOptions = { maxWidth: 860, maxLines: 2, size: 38, minSize: 26, weight: 400, lineHeight: 1.3 };
  const details = [program, university].filter(Boolean).map(text => fitText(ctx, text, detailOptions));
  const panelPad = 52, nameGap = 40, detailGap = 18;
  const detailsHeight = details.reduce((sum, fit, i) => sum + fit.height + (i ? detailGap : nameGap), 0);
  const panelHeight = panelPad * 2 + nameFit.height + detailsHeight + 10;
  const used = HEADING_HEIGHT + panelHeight + EVENT_HEIGHT;
  // Spare height is shared out (outer gaps weigh 0.7) so short and long names both fill the poster without holes.
  const gap = Math.max(34, Math.min(110, (CONTENT_BOTTOM - CONTENT_TOP - used) / 3.4));
  let y = CONTENT_TOP + gap * 0.7 + Math.max(0, CONTENT_BOTTOM - CONTENT_TOP - used - gap * 3.4) / 2;

  heading(ctx, y);
  y += HEADING_HEIGHT + gap;

  glassPanel(ctx, 60, y, WIDTH - 120, panelHeight, 36, 'rgba(255,255,255,0.07)');
  let inner = drawLines(ctx, nameFit, y + panelPad, COLORS.white);
  details.forEach((fit, i) => { inner = drawLines(ctx, fit, inner + (i ? detailGap : nameGap), COLORS.ice); });
  y += panelHeight + gap;

  eventBlock(ctx, y);

  ctx.font = `700 28px ${FAMILY}`;
  ctx.fillStyle = COLORS.cyan;
  ctx.fillText('datasciencecommunity.online', WIDTH / 2, HEIGHT - 44);

  return canvas.encode('jpeg', 88);
}

module.exports = { WIDTH, HEIGHT, posterInput, generateWebinarPoster };
