/**
 * Data Pulse - Community Flappy Mini Game
 * Smooth 60 FPS delta-timed flying runner with top & bottom pipes,
 * progressive speed, dynamic color shifts, floating hazards, and clean Restart UI.
 */
(function() {
  'use strict';

  const canvas = document.getElementById('arcade-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const scoreEl = document.getElementById('arcade-score');
  const highEl = document.getElementById('arcade-high');
  const soundBtn = document.getElementById('arcade-sound-btn');
  const actionBtn = document.getElementById('arcade-jump-btn');

  const VW = 560;
  const VH = 340;
  const GROUND_H = 26;
  const GROUND_Y = VH - GROUND_H;
  const PIPE_WIDTH = 48;

  // Dynamic color stages (smoothly transitioned as score increases)
  const STAGES = [
    {
      name: 'Stage 1: Signal Stream',
      minScore: 0,
      bgTop: [248, 250, 252],
      bgBot: [239, 246, 255],
      grid: 'rgba(22, 93, 255, 0.06)',
      pipe: [22, 93, 255],
      pipeDark: [29, 78, 216],
      pipeCap: [59, 130, 246],
      accent: '#165dff',
      accentSoft: 'rgba(22, 93, 255, 0.14)',
      hazard: '#f43f5e'
    },
    {
      name: 'Stage 2: Neural Drift',
      minScore: 6,
      bgTop: [250, 245, 255],
      bgBot: [243, 232, 255],
      grid: 'rgba(124, 58, 237, 0.065)',
      pipe: [124, 58, 237],
      pipeDark: [91, 33, 182],
      pipeCap: [139, 92, 246],
      accent: '#7c3aed',
      accentSoft: 'rgba(124, 58, 237, 0.14)',
      hazard: '#f97316'
    },
    {
      name: 'Stage 3: Emerald Boost',
      minScore: 14,
      bgTop: [240, 253, 244],
      bgBot: [220, 252, 231],
      grid: 'rgba(5, 150, 105, 0.065)',
      pipe: [5, 150, 105],
      pipeDark: [4, 120, 87],
      pipeCap: [16, 185, 129],
      accent: '#059669',
      accentSoft: 'rgba(5, 150, 105, 0.14)',
      hazard: '#e11d48'
    },
    {
      name: 'Stage 4: Solar Surge',
      minScore: 24,
      bgTop: [255, 251, 235],
      bgBot: [254, 243, 199],
      grid: 'rgba(217, 119, 6, 0.07)',
      pipe: [217, 119, 6],
      pipeDark: [180, 83, 9],
      pipeCap: [245, 158, 11],
      accent: '#d97706',
      accentSoft: 'rgba(217, 119, 6, 0.15)',
      hazard: '#dc2626'
    },
    {
      name: 'Stage 5: Overclock',
      minScore: 36,
      bgTop: [255, 241, 242],
      bgBot: [255, 228, 230],
      grid: 'rgba(225, 29, 72, 0.07)',
      pipe: [225, 29, 72],
      pipeDark: [190, 18, 60],
      pipeCap: [251, 113, 133],
      accent: '#e11d48',
      accentSoft: 'rgba(225, 29, 72, 0.15)',
      hazard: '#0f172a'
    }
  ];

  function lerp(a, b, t) {
    return a + (b - a) * t;
  }

  function lerpRgb(c1, c2, t) {
    const r = Math.round(lerp(c1[0], c2[0], t));
    const g = Math.round(lerp(c1[1], c2[1], t));
    const b = Math.round(lerp(c1[2], c2[2], t));
    return `rgb(${r}, ${g}, ${b})`;
  }

  // Web Audio Synthesizer
  let audioCtx = null;
  let soundEnabled = true;

  function initAudio() {
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) audioCtx = new AudioCtx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }

  function playTone(freq, type, duration, slide, gainVal) {
    if (!soundEnabled || !audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      if (slide) {
        osc.frequency.exponentialRampToValueAtTime(slide, audioCtx.currentTime + duration);
      }
      gain.gain.setValueAtTime(gainVal || 0.09, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (e) {}
  }

  const sfx = {
    flap() { playTone(320, 'sine', 0.085, 580, 0.08); },
    pass() { playTone(620, 'sine', 0.10, 920, 0.08); },
    collect() { playTone(880, 'triangle', 0.14, 1380, 0.09); },
    stageUp() {
      playTone(523.25, 'triangle', 0.14, 783.99, 0.1);
      setTimeout(() => playTone(783.99, 'triangle', 0.2, 1046.5, 0.09), 90);
    },
    crash() { playTone(190, 'sawtooth', 0.24, 52, 0.11); }
  };

  if (soundBtn) {
    soundBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      initAudio();
      soundEnabled = !soundEnabled;
      soundBtn.textContent = soundEnabled ? 'Sound: On' : 'Sound: Off';
    });
  }

  // Score persistence
  const HIGH_KEY = 'dss_arcade_highscore';
  let highScore = 0;
  try { highScore = parseInt(localStorage.getItem(HIGH_KEY) || '0', 10) || 0; } catch (e) {}
  if (highEl) highEl.textContent = 'Best: ' + highScore;

  // Game state
  let state = 'WAITING'; // WAITING, PLAYING, GAMEOVER
  let score = 0;
  let elapsedFrames = 0;
  let speed = 2.65;
  let shake = 0;
  let gameOverAt = 0;
  let currentStageIdx = 0;
  let prevStageIdx = 0;
  let stageBlend = 1;
  let stageBannerText = '';
  let stageBannerTimer = 0;
  let nextPipeDistance = 0;

  // Player (floating signal node)
  const player = {
    x: 132,
    y: 158,
    radius: 12,
    vy: 0,
    gravity: 0.33,
    flapPower: -5.85,
    maxFall: 8.0,
    trail: []
  };

  let pipes = [];
  let floaters = [];
  let tokens = [];
  let particles = [];
  let bgNodes = [];

  for (let i = 0; i < 16; i++) {
    bgNodes.push({
      x: Math.random() * VW,
      y: 24 + Math.random() * (GROUND_Y - 48),
      r: 1.5 + Math.random() * 2.2,
      speed: 0.25 + Math.random() * 0.45
    });
  }

  function syncActionButton() {
    if (!actionBtn) return;
    if (state === 'WAITING') actionBtn.textContent = 'START';
    else if (state === 'PLAYING') actionBtn.textContent = 'FLY';
    else actionBtn.textContent = 'RESTART';
  }

  function updateScoreHud() {
    if (scoreEl) scoreEl.textContent = 'Score: ' + score;
    if (score > highScore) {
      highScore = score;
      try { localStorage.setItem(HIGH_KEY, String(highScore)); } catch (e) {}
    }
    if (highEl) highEl.textContent = 'Best: ' + highScore;
  }

  function spawnParticles(x, y, color, count, spread) {
    for (let i = 0; i < count; i++) {
      particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * (spread || 4.5),
        vy: (Math.random() - 0.5) * (spread || 4.5),
        r: 2 + Math.random() * 2.6,
        alpha: 1,
        color
      });
    }
  }

  function resetGame() {
    state = 'PLAYING';
    score = 0;
    elapsedFrames = 0;
    speed = 2.65;
    shake = 0;
    currentStageIdx = 0;
    prevStageIdx = 0;
    stageBlend = 1;
    stageBannerText = '';
    stageBannerTimer = 0;

    player.y = 158;
    player.vy = player.flapPower;
    player.trail = [];

    pipes = [];
    floaters = [];
    tokens = [];
    particles = [];

    // First pipe comfortably ahead + starter collectible gem in safe opening lane
    spawnPipePair(VW - 50, true);
    nextPipeDistance = 205;

    updateScoreHud();
    syncActionButton();
    sfx.flap();
  }

  function flap() {
    initAudio();
    if (state === 'WAITING') {
      resetGame();
      return;
    }
    if (state === 'GAMEOVER') {
      if (Date.now() - gameOverAt > 300) {
        resetGame();
      }
      return;
    }
    if (state === 'PLAYING') {
      player.vy = player.flapPower;
      const st = STAGES[currentStageIdx];
      spawnParticles(player.x - 8, player.y + 4, st.accent, 5, 3.2);
      sfx.flap();
    }
  }

  function triggerGameOver() {
    if (state === 'GAMEOVER') return;
    state = 'GAMEOVER';
    gameOverAt = Date.now();
    shake = 10;
    sfx.crash();
    spawnParticles(player.x, player.y, '#ef4444', 18, 6.5);
    updateScoreHud();
    syncActionButton();
  }

  function spawnPipePair(xPos, isFirst) {
    const gapHeight = Math.max(88, 128 - Math.min(40, score * 1.05));
    const minCenter = 48 + gapHeight / 2;
    const maxCenter = GROUND_Y - 48 - gapHeight / 2;
    const gapY = isFirst
      ? 158
      : minCenter + Math.random() * Math.max(20, maxCenter - minCenter);

    // Later stages introduce gently oscillating top/bottom pipes
    const moves = !isFirst && currentStageIdx >= 2 && Math.random() < (0.28 + currentStageIdx * 0.08);
    pipes.push({
      x: xPos,
      w: PIPE_WIDTH,
      baseGapY: gapY,
      gapY,
      gapHeight,
      scored: false,
      moves,
      moveAmp: moves ? (14 + currentStageIdx * 4) : 0,
      moveSpeed: 0.032 + currentStageIdx * 0.005,
      phase: Math.random() * Math.PI * 2
    });

    // Collectible data token centered inside or slightly offset in safe gap
    if (isFirst || Math.random() < 0.72) {
      tokens.push({
        x: isFirst ? xPos - 135 : xPos + PIPE_WIDTH / 2,
        y: isFirst ? 148 : gapY + (Math.random() - 0.5) * 28,
        r: 7,
        points: !isFirst && Math.random() < 0.2 ? 3 : 1,
        golden: !isFirst && score >= 5 && Math.random() < 0.22,
        collected: false,
        phase: Math.random() * Math.PI * 2
      });
    }

    // Floating hazard obstacles appear between pipes in Stage 2+ (score >= 4 or elapsed > 8s)
    if (!isFirst && (currentStageIdx >= 1 || score >= 4) && Math.random() < (0.35 + currentStageIdx * 0.1)) {
      const floatX = xPos + PIPE_WIDTH + 86 + Math.random() * 24;
      const baseY = 64 + Math.random() * (GROUND_Y - 128);
      floaters.push({
        x: floatX,
        y: baseY,
        baseY,
        size: 13 + Math.min(5, currentStageIdx),
        amp: 20 + currentStageIdx * 6,
        freq: 0.04 + currentStageIdx * 0.006,
        phase: Math.random() * Math.PI * 2,
        rot: 0
      });
    }
  }

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(x, y, w, h, r);
    } else {
      const rad = Math.min(r, w / 2, h / 2);
      ctx.moveTo(x + rad, y);
      ctx.lineTo(x + w - rad, y);
      ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
      ctx.lineTo(x + w, y + h - rad);
      ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
      ctx.lineTo(x + rad, y + h);
      ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
      ctx.lineTo(x, y + rad);
      ctx.quadraticCurveTo(x, y, x + rad, y);
      ctx.closePath();
    }
  }

  function circleIntersectsRect(cx, cy, cr, rx, ry, rw, rh) {
    const closestX = Math.max(rx, Math.min(cx, rx + rw));
    const closestY = Math.max(ry, Math.min(cy, ry + rh));
    const dx = cx - closestX;
    const dy = cy - closestY;
    return (dx * dx + dy * dy) < (cr * cr);
  }

  function resize() {
    const rect = canvas.parentElement.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(240, Math.round(rect.width * dpr));
    const h = Math.max(145, Math.round(rect.height * dpr));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    ctx.setTransform(canvas.width / VW, 0, 0, canvas.height / VH, 0, 0);
  }

  resize();
  window.addEventListener('resize', resize);

  // Input handlers
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      if (document.activeElement === soundBtn) return;
      e.preventDefault();
      if (!e.repeat) flap();
    } else if (e.code === 'Enter' && state !== 'PLAYING') {
      e.preventDefault();
      flap();
    }
  });

  function getCanvasCoords(clientX, clientY) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((clientX - rect.left) / rect.width) * VW,
      y: ((clientY - rect.top) / rect.height) * VH
    };
  }

  // Restart button bounds on Game Over overlay
  const RESTART_BTN = { x: VW / 2 - 84, y: 192, w: 168, h: 44 };

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    initAudio();
    const pt = getCanvasCoords(e.clientX, e.clientY);
    if (state === 'GAMEOVER') {
      if (Date.now() - gameOverAt > 300) {
        const hitRestart =
          pt.x >= RESTART_BTN.x - 16 &&
          pt.x <= RESTART_BTN.x + RESTART_BTN.w + 16 &&
          pt.y >= RESTART_BTN.y - 16 &&
          pt.y <= RESTART_BTN.y + RESTART_BTN.h + 16;
        if (hitRestart) resetGame();
      }
      return;
    }
    flap();
  });

  if (actionBtn) {
    actionBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      flap();
    });
    actionBtn.addEventListener('keydown', (e) => {
      if (e.code === 'Space' || e.code === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        flap();
      }
    });
  }

  function updateStageProgression() {
    let targetIdx = 0;
    const effectiveScore = score + Math.floor(elapsedFrames / 420);
    for (let i = STAGES.length - 1; i >= 0; i--) {
      if (effectiveScore >= STAGES[i].minScore) {
        targetIdx = i;
        break;
      }
    }
    if (targetIdx !== currentStageIdx) {
      prevStageIdx = currentStageIdx;
      currentStageIdx = targetIdx;
      stageBlend = 0;
      stageBannerText = STAGES[currentStageIdx].name;
      stageBannerTimer = 110;
      sfx.stageUp();
    }
    if (stageBlend < 1) {
      stageBlend = Math.min(1, stageBlend + 0.025);
    }
    if (stageBannerTimer > 0) {
      stageBannerTimer -= 1;
    }
  }

  function update(dt) {
    for (let i = 0; i < bgNodes.length; i++) {
      const n = bgNodes[i];
      n.x -= n.speed * (state === 'PLAYING' ? speed * 0.35 : 0.6) * dt;
      if (n.x < -10) {
        n.x = VW + 10;
        n.y = 24 + Math.random() * (GROUND_Y - 48);
      }
    }

    // Update particles even on Game Over
    for (let i = particles.length - 1; i >= 0; i--) {
      const pt = particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.alpha -= 0.032 * dt;
      if (pt.alpha <= 0) particles.splice(i, 1);
    }

    if (shake > 0) shake = Math.max(0, shake - 0.65 * dt);

    if (state === 'WAITING') {
      elapsedFrames += dt;
      player.y = 158 + Math.sin(elapsedFrames * 0.065) * 8;
      return;
    }

    if (state !== 'PLAYING') return;

    elapsedFrames += dt;
    updateStageProgression();

    // Progressive speed curve: gentle start, steady speed ramp
    const elapsedSec = elapsedFrames / 60;
    speed = Math.min(5.35, 2.65 + score * 0.042 + elapsedSec * 0.016);

    // Player flying physics
    player.vy = Math.min(player.maxFall, player.vy + player.gravity * dt);
    player.y += player.vy * dt;

    player.trail.push({ x: player.x, y: player.y });
    if (player.trail.length > 10) player.trail.shift();

    // Ceiling & floor boundary check
    if (player.y - player.radius < 2) {
      player.y = player.radius + 2;
      player.vy = 0;
    }
    if (player.y + player.radius >= GROUND_Y) {
      player.y = GROUND_Y - player.radius;
      triggerGameOver();
      return;
    }

    // Spawn dual pipes from top & bottom
    nextPipeDistance -= speed * dt;
    if (nextPipeDistance <= 0) {
      spawnPipePair(VW + 20, false);
      nextPipeDistance = Math.max(152, 212 - Math.min(60, score * 1.15));
    }

    const hitR = player.radius - 2.2;

    // Update pipes & check collisions
    for (let i = pipes.length - 1; i >= 0; i--) {
      const p = pipes[i];
      p.x -= speed * dt;
      if (p.moves) {
        p.phase += p.moveSpeed * dt;
        const offset = Math.sin(p.phase) * p.moveAmp;
        const minC = 42 + p.gapHeight / 2;
        const maxC = GROUND_Y - 42 - p.gapHeight / 2;
        p.gapY = Math.max(minC, Math.min(maxC, p.baseGapY + offset));
      }

      const topH = Math.max(12, p.gapY - p.gapHeight / 2);
      const botY = Math.min(GROUND_Y - 12, p.gapY + p.gapHeight / 2);
      const botH = GROUND_Y - botY;

      // Top pipe body + lip, Bottom pipe body + lip
      if (
        circleIntersectsRect(player.x, player.y, hitR, p.x, 0, p.w, topH) ||
        circleIntersectsRect(player.x, player.y, hitR, p.x - 4, topH - 12, p.w + 8, 12) ||
        circleIntersectsRect(player.x, player.y, hitR, p.x, botY, p.w, botH) ||
        circleIntersectsRect(player.x, player.y, hitR, p.x - 4, botY, p.w + 8, 12)
      ) {
        triggerGameOver();
        return;
      }

      if (!p.scored && p.x + p.w < player.x) {
        p.scored = true;
        score += 1;
        updateScoreHud();
        sfx.pass();
      }

      if (p.x + p.w < -40) pipes.splice(i, 1);
    }

    // Update floating hazard objects
    for (let i = floaters.length - 1; i >= 0; i--) {
      const f = floaters[i];
      f.x -= speed * 1.08 * dt;
      f.phase += f.freq * dt;
      f.rot += 0.055 * dt;
      f.y = Math.max(36, Math.min(GROUND_Y - 36, f.baseY + Math.sin(f.phase) * f.amp));

      const dx = player.x - f.x;
      const dy = player.y - f.y;
      const limit = hitR + f.size * 0.72;
      if (dx * dx + dy * dy < limit * limit) {
        triggerGameOver();
        return;
      }

      if (f.x < -40) floaters.splice(i, 1);
    }

    // Update collectible tokens
    for (let i = tokens.length - 1; i >= 0; i--) {
      const t = tokens[i];
      t.x -= speed * dt;
      t.phase += 0.09 * dt;
      const bobY = t.y + Math.sin(t.phase) * 4;

      if (!t.collected) {
        const dx = player.x - t.x;
        const dy = player.y - bobY;
        if (dx * dx + dy * dy < (player.radius + t.r + 3) ** 2) {
          t.collected = true;
          score += t.points;
          updateScoreHud();
          spawnParticles(t.x, bobY, t.golden ? '#f59e0b' : '#10b981', 9, 4.0);
          sfx.collect();
        }
      }

      if (t.collected || t.x < -30) tokens.splice(i, 1);
    }
  }

  function render() {
    ctx.save();
    resize();

    if (shake > 0) {
      ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    }

    const fromStage = STAGES[prevStageIdx];
    const toStage = STAGES[currentStageIdx];

    // Background sky gradient with smooth color shift
    const bgGrad = ctx.createLinearGradient(0, 0, 0, GROUND_Y);
    bgGrad.addColorStop(0, lerpRgb(fromStage.bgTop, toStage.bgTop, stageBlend));
    bgGrad.addColorStop(1, lerpRgb(fromStage.bgBot, toStage.bgBot, stageBlend));
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, VW, VH);

    // Subtle animated grid
    ctx.strokeStyle = toStage.grid;
    ctx.lineWidth = 1;
    const gridOffset = (elapsedFrames * speed * 0.35) % 40;
    for (let x = -gridOffset; x < VW; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, GROUND_Y);
      ctx.stroke();
    }
    for (let y = 40; y < GROUND_Y; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(VW, y);
      ctx.stroke();
    }

    // Ambient nodes
    ctx.fillStyle = toStage.accentSoft;
    for (let i = 0; i < bgNodes.length; i++) {
      const n = bgNodes[i];
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fill();
    }

    const pipeColor = lerpRgb(fromStage.pipe, toStage.pipe, stageBlend);
    const pipeDark = lerpRgb(fromStage.pipeDark, toStage.pipeDark, stageBlend);
    const pipeCap = lerpRgb(fromStage.pipeCap, toStage.pipeCap, stageBlend);

    // Draw dual pipes (from both Top & Bottom)
    for (let i = 0; i < pipes.length; i++) {
      const p = pipes[i];
      const topH = Math.max(12, p.gapY - p.gapHeight / 2);
      const botY = Math.min(GROUND_Y - 12, p.gapY + p.gapHeight / 2);
      const botH = GROUND_Y - botY;

      // Top Pipe Shaft
      const topGrad = ctx.createLinearGradient(p.x, 0, p.x + p.w, 0);
      topGrad.addColorStop(0, pipeDark);
      topGrad.addColorStop(0.35, pipeCap);
      topGrad.addColorStop(1, pipeColor);
      ctx.fillStyle = topGrad;
      drawRoundedRect(p.x, -4, p.w, topH + 4, 4);
      ctx.fill();

      // Top Pipe Lip Cap
      ctx.fillStyle = pipeDark;
      drawRoundedRect(p.x - 4, topH - 12, p.w + 8, 12, 4);
      ctx.fill();

      // Bottom Pipe Shaft
      ctx.fillStyle = topGrad;
      drawRoundedRect(p.x, botY, p.w, botH + 4, 4);
      ctx.fill();

      // Bottom Pipe Lip Cap
      ctx.fillStyle = pipeDark;
      drawRoundedRect(p.x - 4, botY, p.w + 8, 12, 4);
      ctx.fill();

      // Specular vertical highlight strip
      ctx.fillStyle = 'rgba(255, 255, 255, 0.22)';
      ctx.fillRect(p.x + 8, 0, 5, Math.max(0, topH - 12));
      ctx.fillRect(p.x + 8, botY + 12, 5, Math.max(0, botH - 12));
    }

    // Draw floating hazard objects
    for (let i = 0; i < floaters.length; i++) {
      const f = floaters[i];
      ctx.save();
      ctx.translate(f.x, f.y);
      ctx.rotate(f.rot);

      // Outer danger ring
      ctx.fillStyle = 'rgba(244, 63, 94, 0.18)';
      ctx.beginPath();
      ctx.arc(0, 0, f.size + 4, 0, Math.PI * 2);
      ctx.fill();

      // Diamond hazard core
      ctx.fillStyle = toStage.hazard;
      ctx.beginPath();
      ctx.moveTo(0, -f.size);
      ctx.lineTo(f.size, 0);
      ctx.lineTo(0, f.size);
      ctx.lineTo(-f.size, 0);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw collectible tokens
    for (let i = 0; i < tokens.length; i++) {
      const t = tokens[i];
      const by = t.y + Math.sin(t.phase) * 4;
      ctx.fillStyle = t.golden ? '#f59e0b' : '#10b981';
      ctx.beginPath();
      ctx.arc(t.x, by, t.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = t.golden ? 'rgba(245, 158, 11, 0.4)' : 'rgba(16, 185, 129, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(t.x, by, t.r + 3.5, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(t.x - 1.5, by - 1.5, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ground strip
    ctx.fillStyle = '#f1f5f9';
    ctx.fillRect(0, GROUND_Y, VW, GROUND_H);
    ctx.strokeStyle = pipeColor;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(VW, GROUND_Y);
    ctx.stroke();

    // Player trail
    for (let i = 0; i < player.trail.length; i++) {
      const tr = player.trail[i];
      const alpha = ((i + 1) / player.trail.length) * 0.28;
      const r = player.radius * (0.45 + 0.45 * (i / player.trail.length));
      ctx.fillStyle = `rgba(22, 93, 255, ${alpha})`;
      ctx.beginPath();
      ctx.arc(tr.x - (player.trail.length - i) * 2.2, tr.y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Draw floating Player Ball / Signal Node
    ctx.save();
    ctx.translate(player.x, player.y);
    const tilt = state === 'PLAYING' ? Math.max(-0.45, Math.min(0.6, player.vy * 0.065)) : 0;
    ctx.rotate(tilt);

    // Outer glow aura
    ctx.fillStyle = toStage.accentSoft;
    ctx.beginPath();
    ctx.arc(0, 0, player.radius + 5, 0, Math.PI * 2);
    ctx.fill();

    // Main floating node ball
    ctx.fillStyle = state === 'GAMEOVER' ? '#ef4444' : toStage.accent;
    ctx.beginPath();
    ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
    ctx.fill();

    // Crisp inner core + directional highlight
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(3.5, -2.5, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Particles
    for (let i = 0; i < particles.length; i++) {
      const pt = particles[i];
      ctx.save();
      ctx.globalAlpha = Math.max(0, pt.alpha);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Stage progression toast banner
    if (state === 'PLAYING' && stageBannerTimer > 0 && stageBannerText) {
      const bannerAlpha = Math.min(1, stageBannerTimer / 25);
      ctx.save();
      ctx.globalAlpha = bannerAlpha;
      ctx.fillStyle = toStage.accent;
      ctx.font = '700 12px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(stageBannerText.toUpperCase(), VW / 2, 24);
      ctx.restore();
    }

    // WAITING OVERLAY (clean start prompt around floating ball)
    if (state === 'WAITING') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.78)';
      ctx.fillRect(0, 0, VW, VH);

      // Re-draw floating node clearly above overlay backdrop
      ctx.fillStyle = toStage.accentSoft;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius + 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = toStage.accent;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(player.x + 3.5, player.y - 2.5, 3.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 22px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('Data Pulse', VW / 2 + 24, 118);

      ctx.fillStyle = '#475569';
      ctx.font = '500 13px Inter, system-ui, sans-serif';
      ctx.fillText('Press Space or tap to fly between pipes', VW / 2 + 24, 146);

      ctx.fillStyle = '#165dff';
      drawRoundedRect(VW / 2 - 48, 173, 144, 44, 10);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '600 14px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('START', VW / 2 + 24, 195);
    }

    // GAME OVER OVERLAY (clean text + ONLY the Restart button — zero empty blue box)
    if (state === 'GAMEOVER') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.90)';
      ctx.fillRect(0, 0, VW, VH);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 25px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'alphabetic';
      ctx.fillText('Game Over', VW / 2, 118);

      ctx.fillStyle = '#475569';
      ctx.font = '600 14px Inter, system-ui, sans-serif';
      ctx.fillText('Score: ' + score + '   ·   Best: ' + highScore, VW / 2, 152);

      // Single Restart Button (properly begins a fresh path!)
      ctx.fillStyle = toStage.accent;
      drawRoundedRect(RESTART_BTN.x, RESTART_BTN.y, RESTART_BTN.w, RESTART_BTN.h, 10);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '600 14px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('RESTART', VW / 2, RESTART_BTN.y + RESTART_BTN.h / 2);
    }

    ctx.restore();
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min((now - lastTime) / 16.6667, 2.2);
    lastTime = now;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  syncActionButton();
  requestAnimationFrame(loop);
})();
