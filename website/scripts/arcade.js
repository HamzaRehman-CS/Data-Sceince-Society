/**
 * Data Pulse - Community Mini Game
 * Smooth 60 FPS pillar runner with Web Audio synth and responsive controls.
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
  const jumpBtn = document.getElementById('arcade-jump-btn');

  const VW = 560;
  const VH = 340;
  const GROUND_Y = 295;

  // Web Audio Synthesizer
  let audioCtx = null;
  let soundEnabled = true;

  function initAudio() {
    if (!audioCtx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) audioCtx = new AudioCtx();
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume();
    }
  }

  function playTone(freq, type, duration, slide = null) {
    if (!soundEnabled || !audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      if (slide) {
        osc.frequency.exponentialRampToValueAtTime(slide, audioCtx.currentTime + duration);
      }
      gain.gain.setValueAtTime(0.12, audioCtx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start();
      osc.stop(audioCtx.currentTime + duration);
    } catch (e) {}
  }

  const sfx = {
    jump() { playTone(280, 'sine', 0.08, 540); },
    collect() { playTone(880, 'sine', 0.12, 1320); },
    feature() { playTone(660, 'triangle', 0.22, 1760); },
    crash() { playTone(160, 'sawtooth', 0.25, 45); }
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
  let frame = 0;
  let speed = 3.4;
  let shake = 0;

  // Player
  const player = {
    x: 75,
    y: GROUND_Y - 14,
    radius: 12,
    vy: 0,
    gravity: 0.44,
    jumpPower: -7.8,
    grounded: true,
    trail: []
  };

  let pillars = [];
  let collectibles = [];
  let particles = [];
  let bgNodes = [];

  for (let i = 0; i < 20; i++) {
    bgNodes.push({
      x: Math.random() * VW,
      y: 20 + Math.random() * (GROUND_Y - 40),
      radius: 1.5 + Math.random() * 2,
      speed: 0.3 + Math.random() * 0.5,
      alpha: 0.12 + Math.random() * 0.25
    });
  }

  function reset() {
    player.y = GROUND_Y - 14;
    player.vy = 0;
    player.grounded = true;
    player.trail = [];
    pillars = [];
    collectibles = [];
    particles = [];
    score = 0;
    frame = 0;
    speed = 3.4;
    shake = 0;
    if (scoreEl) scoreEl.textContent = 'Score: 0';
  }

  function spawnPillar() {
    // Current speed scales as score increases
    const h = 32 + Math.floor(Math.random() * 38);
    const w = 22 + Math.floor(Math.random() * 8);

    pillars.push({
      x: VW + 20,
      y: GROUND_Y - h,
      width: w,
      height: h,
      passed: false
    });

    // Spawn bonus collectible above or near pillar
    if (Math.random() < 0.6) {
      const isFeature = Math.random() < 0.25;
      collectibles.push({
        x: VW + 20 + w / 2,
        y: GROUND_Y - h - 30 - Math.random() * 20,
        radius: isFeature ? 8 : 6,
        isFeature,
        pulse: 0
      });
    }
  }

  function addExplosion(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * 3.5;
      particles.push({
        x, y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        radius: 1.5 + Math.random() * 2.5,
        color,
        alpha: 1,
        life: 25 + Math.random() * 15
      });
    }
  }

  function handleAction() {
    initAudio();

    if (state === 'WAITING' || state === 'GAMEOVER') {
      reset();
      state = 'PLAYING';
      player.vy = player.jumpPower;
      player.grounded = false;
      sfx.jump();
      return;
    }

    if (state === 'PLAYING') {
      // In-flight or grounded jump
      if (player.grounded || player.vy > -2) {
        player.vy = player.jumpPower;
        player.grounded = false;
        sfx.jump();
        addExplosion(player.x - 4, player.y + 6, '#38bdf8', 4);
      }
    }
  }

  // Keyboard & Touch Listeners
  window.addEventListener('keydown', (e) => {
    if (e.code === 'Space' || e.code === 'ArrowUp') {
      e.preventDefault();
      handleAction();
    }
  });

  canvas.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    handleAction();
  });

  if (jumpBtn) {
    jumpBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handleAction();
    });
  }

  function resize() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = rect.width * dpr;
    canvas.height = (rect.width * (VH / VW)) * dpr;
    ctx.scale(canvas.width / VW, canvas.height / VH);
  }
  window.addEventListener('resize', resize);
  setTimeout(resize, 40);

  function update() {
    frame++;

    // Background floating data nodes
    for (const node of bgNodes) {
      node.x -= node.speed * (speed / 3.4);
      if (node.x < -10) {
        node.x = VW + 10;
        node.y = 20 + Math.random() * (GROUND_Y - 40);
      }
    }

    if (state === 'PLAYING') {
      speed = 3.4 + Math.min(score * 0.005, 5.5);

      // Player physics
      player.vy += player.gravity;
      player.y += player.vy;

      if (player.y >= GROUND_Y - player.radius) {
        player.y = GROUND_Y - player.radius;
        player.vy = 0;
        player.grounded = true;
      }

      // Trail recording
      if (frame % 2 === 0) {
        player.trail.unshift({ x: player.x, y: player.y, alpha: 0.7 });
        if (player.trail.length > 8) player.trail.pop();
      }
      for (const t of player.trail) t.alpha *= 0.86;

      // Distance score
      if (frame % 6 === 0) {
        score++;
        if (scoreEl) scoreEl.textContent = 'Score: ' + score;
      }

      // Spawn pillars procedurally
      const interval = Math.max(55, Math.floor(105 - Math.min(score * 0.08, 45)));
      if (frame % interval === 0) {
        spawnPillar();
      }

      // Update pillars
      for (let i = pillars.length - 1; i >= 0; i--) {
        const p = pillars[i];
        p.x -= speed;

        if (!p.passed && p.x + p.width < player.x) {
          p.passed = true;
          score += 5;
          if (scoreEl) scoreEl.textContent = 'Score: ' + score;
        }

        // Hitbox collision (circle vs rect)
        const closestX = Math.max(p.x, Math.min(player.x, p.x + p.width));
        const closestY = Math.max(p.y, Math.min(player.y, p.y + p.height));
        const dx = player.x - closestX;
        const dy = player.y - closestY;

        if ((dx * dx + dy * dy) < (player.radius - 2) * (player.radius - 2)) {
          state = 'GAMEOVER';
          shake = 10;
          sfx.crash();
          addExplosion(player.x, player.y, '#ef4444', 24);

          if (score > highScore) {
            highScore = score;
            try { localStorage.setItem(HIGH_KEY, String(highScore)); } catch(e){}
            if (highEl) highEl.textContent = 'Best: ' + highScore;
          }
          return;
        }

        if (p.x < -50) pillars.splice(i, 1);
      }

      // Update collectibles
      for (let i = collectibles.length - 1; i >= 0; i--) {
        const c = collectibles[i];
        c.x -= speed;
        c.pulse = (c.pulse + 0.12) % (Math.PI * 2);

        const dx = player.x - c.x;
        const dy = player.y - c.y;
        const dist = Math.hypot(dx, dy);

        if (dist < player.radius + c.radius + 4) {
          const pts = c.isFeature ? 50 : 15;
          score += pts;
          if (scoreEl) scoreEl.textContent = 'Score: ' + score;

          if (c.isFeature) {
            sfx.feature();
            addExplosion(c.x, c.y, '#f59e0b', 14);
          } else {
            sfx.collect();
            addExplosion(c.x, c.y, '#10b981', 8);
          }
          collectibles.splice(i, 1);
          continue;
        }

        if (c.x < -30) collectibles.splice(i, 1);
      }
    }

    // Update particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.alpha -= 1 / p.life;
      if (p.alpha <= 0) particles.splice(i, 1);
    }

    if (shake > 0) shake--;
  }

  function render() {
    ctx.save();

    if (shake > 0) {
      ctx.translate((Math.random() - 0.5) * 6, (Math.random() - 0.5) * 6);
    }

    // Clean canvas background
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, VW, VH);

    // Subtle coordinate grid
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#e2e8f0';
    for (let x = 0; x < VW; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, GROUND_Y);
      ctx.stroke();
    }
    for (let y = 0; y < GROUND_Y; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(VW, y);
      ctx.stroke();
    }

    // Floating background observations
    for (const node of bgNodes) {
      ctx.fillStyle = `rgba(148, 163, 184, ${node.alpha})`;
      ctx.beginPath();
      ctx.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ground baseline
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(VW, GROUND_Y);
    ctx.stroke();

    // Baseline tick animation
    const offset = (frame * speed) % 24;
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1;
    for (let x = -offset; x < VW; x += 24) {
      ctx.beginPath();
      ctx.moveTo(x, GROUND_Y + 3);
      ctx.lineTo(x + 4, GROUND_Y + 3);
      ctx.stroke();
    }

    // Draw Pillars (Clean red hazard pillars with caps)
    for (const p of pillars) {
      const grad = ctx.createLinearGradient(p.x, 0, p.x + p.width, 0);
      grad.addColorStop(0, '#f87171');
      grad.addColorStop(1, '#ef4444');

      ctx.fillStyle = grad;
      ctx.fillRect(p.x, p.y, p.width, p.height);

      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(p.x - 2, p.y, p.width + 4, 3);
    }

    // Draw Collectibles
    for (const c of collectibles) {
      ctx.save();
      ctx.translate(c.x, c.y);
      const pulse = 1 + Math.sin(c.pulse) * 0.15;

      if (c.isFeature) {
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 1.5;
        const r = c.radius * pulse;
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.25);
        ctx.lineTo(r, 0);
        ctx.lineTo(0, r * 1.25);
        ctx.lineTo(-r, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else {
        ctx.fillStyle = '#10b981';
        ctx.strokeStyle = '#059669';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, c.radius * pulse, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }

    // Draw Particles
    for (const p of particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw Player Trail
    for (let i = 0; i < player.trail.length; i++) {
      const t = player.trail[i];
      ctx.save();
      ctx.globalAlpha = t.alpha * 0.45;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(t.x - i * 3, t.y, Math.max(2, player.radius - i * 1.3), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw Player Node
    if (state !== 'GAMEOVER') {
      ctx.save();
      ctx.translate(player.x, player.y);

      // Outer ring
      ctx.strokeStyle = 'rgba(22, 93, 255, 0.35)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, player.radius + 3, 0, Math.PI * 2);
      ctx.stroke();

      // Core
      const core = ctx.createRadialGradient(-2, -2, 2, 0, 0, player.radius);
      core.addColorStop(0, '#60a5fa');
      core.addColorStop(1, '#165dff');
      ctx.fillStyle = core;
      ctx.beginPath();
      ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
      ctx.fill();

      // Spark
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-2, -2, 2.5, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    // WAITING OVERLAY
    if (state === 'WAITING') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fillRect(0, 0, VW, VH);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 24px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Data Pulse', VW / 2, 110);

      ctx.fillStyle = '#64748b';
      ctx.font = '14px Inter, sans-serif';
      ctx.fillText('Tap or press Space to jump over pillars', VW / 2, 138);

      // Clean Play Button
      const btnY = 175;
      ctx.fillStyle = '#165dff';
      ctx.roundRect(VW / 2 - 80, btnY, 160, 44, [8]);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '600 15px Inter, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('PLAY', VW / 2, btnY + 22);
    }

    // GAMEOVER OVERLAY
    if (state === 'GAMEOVER') {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.fillRect(0, 0, VW, VH);

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 22px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Game Over', VW / 2, 95);

      // Score box
      ctx.fillStyle = '#f1f5f9';
      ctx.roundRect(VW / 2 - 100, 115, 200, 56, [8]);
      ctx.fill();

      ctx.fillStyle = '#64748b';
      ctx.font = '11px Inter, sans-serif';
      ctx.fillText('SCORE', VW / 2 - 45, 134);
      ctx.fillText('BEST', VW / 2 + 45, 134);

      ctx.fillStyle = '#165dff';
      ctx.font = '700 18px ui-monospace, monospace';
      ctx.fillText(score, VW / 2 - 45, 156);

      ctx.fillStyle = '#0f172a';
      ctx.fillText(highScore, VW / 2 + 45, 156);

      // Play Again Button
      const btnY = 195;
      ctx.fillStyle = '#165dff';
      ctx.roundRect(VW / 2 - 80, btnY, 160, 44, [8]);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = '600 14px Inter, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('PLAY AGAIN', VW / 2, btnY + 22);
    }

    ctx.restore();
  }

  function loop() {
    update();
    render();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
})();
