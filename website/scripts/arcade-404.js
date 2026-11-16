/**
 * Data Pulse: Signal vs Noise
 * Endless 404 Arcade Game for Data Science Community
 * Accessible via Single-tap (Phone), Spacebar, or Click.
 */
(function() {
  'use strict';

  const canvas = document.getElementById('dss-game-canvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const scoreEl = document.getElementById('dss-game-score');
  const highEl = document.getElementById('dss-game-high');
  const epochEl = document.getElementById('dss-game-epoch');
  const soundBtn = document.getElementById('dss-sound-btn');
  const tapBtn = document.getElementById('dss-mobile-tap-btn');

  // Virtual Canvas Dimension
  const V_WIDTH = 540;
  const V_HEIGHT = 340;

  // Audio Context (Synthesizer)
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

  function playTone(freq, type, duration, slideFreq = null) {
    if (!soundEnabled || !audioCtx) return;
    try {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
      if (slideFreq) {
        osc.frequency.exponentialRampToValueAtTime(slideFreq, audioCtx.currentTime + duration);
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
    epoch() {
      playTone(440, 'sine', 0.15);
      setTimeout(() => playTone(554, 'sine', 0.15), 100);
      setTimeout(() => playTone(659, 'sine', 0.15), 200);
      setTimeout(() => playTone(880, 'sine', 0.3), 300);
    },
    crash() { playTone(160, 'sawtooth', 0.25, 45); }
  };

  // Sound toggle button
  if (soundBtn) {
    soundBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      initAudio();
      soundEnabled = !soundEnabled;
      soundBtn.textContent = soundEnabled ? '🔊 Sound: ON' : '🔇 Sound: OFF';
      soundBtn.setAttribute('aria-label', soundEnabled ? 'Sound is on, click to mute' : 'Sound is off, click to enable');
    });
  }

  // High score tracking
  const HIGH_SCORE_KEY = 'dss_404_pulse_highscore';
  let highScore = 0;
  try {
    highScore = parseInt(localStorage.getItem(HIGH_SCORE_KEY) || '0', 10) || 0;
  } catch (e) {}
  if (highEl) highEl.textContent = 'Best: ' + highScore;

  // Game state
  let state = 'WAITING'; // 'WAITING', 'PLAYING', 'GAMEOVER'
  let score = 0;
  let epoch = 1;
  let toastMsg = null;
  let toastTimer = 0;
  let shakeFrames = 0;
  let frameCount = 0;

  // Player: Data Signal Node
  const player = {
    x: 75,
    y: 170,
    radius: 11,
    vy: 0,
    gravity: 0.38,
    jumpPower: -6.4,
    halo: 0,
    trail: []
  };

  // Entities
  let obstacles = [];
  let collectibles = [];
  let particles = [];
  let bgPoints = [];

  // Initialize background data points
  for (let i = 0; i < 28; i++) {
    bgPoints.push({
      x: Math.random() * V_WIDTH,
      y: 20 + Math.random() * (V_HEIGHT - 40),
      radius: 1.5 + Math.random() * 2.5,
      speed: 0.3 + Math.random() * 0.7,
      alpha: 0.15 + Math.random() * 0.3
    });
  }

  function getEpochInfo(currScore) {
    if (currScore >= 1000) return { epoch: 5, name: 'Epoch 5: Infinite SOTA' };
    if (currScore >= 500) return { epoch: 4, name: 'Epoch 4: Deep Neural Net' };
    if (currScore >= 250) return { epoch: 3, name: 'Epoch 3: Feature Engineering' };
    if (currScore >= 100) return { epoch: 2, name: 'Epoch 2: Gradient Descent' };
    return { epoch: 1, name: 'Epoch 1: Raw Signal Stream' };
  }

  function resetGame() {
    player.y = 170;
    player.vy = 0;
    player.trail = [];
    obstacles = [];
    collectibles = [];
    particles = [];
    score = 0;
    epoch = 1;
    frameCount = 0;
    toastMsg = null;
    toastTimer = 0;
    if (scoreEl) scoreEl.textContent = 'Score: 0';
    if (epochEl) epochEl.textContent = 'Epoch 1';
  }

  function spawnObstacle() {
    // Current speed scales with score (endless challenge)
    const currentSpeed = 2.6 + Math.min(score * 0.007, 6.2);
    // Gap height shrinks as score increases
    const gapHeight = Math.max(96, 142 - Math.min(score * 0.07, 46));
    const minCenter = 40 + gapHeight / 2;
    const maxCenter = V_HEIGHT - 40 - gapHeight / 2;
    const gapCenter = minCenter + Math.random() * (maxCenter - minCenter);

    const isOscillating = epoch >= 3 && Math.random() > 0.45;

    obstacles.push({
      x: V_WIDTH + 20,
      width: 32,
      gapCenter,
      baseCenter: gapCenter,
      gapHeight,
      speed: currentSpeed,
      isOscillating,
      oscOffset: Math.random() * Math.PI * 2,
      passed: false
    });

    // Spawn collectible inside the gap
    const isFeature = Math.random() < 0.22;
    collectibles.push({
      x: V_WIDTH + 20 + 16,
      y: gapCenter,
      baseY: gapCenter,
      radius: isFeature ? 8 : 6,
      isFeature,
      collected: false,
      pulse: 0,
      speed: currentSpeed
    });
  }

  function addExplosion(x, y, color, count = 12) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const spd = 1.5 + Math.random() * 3.5;
      particles.push({
        x,
        y,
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

    if (state === 'WAITING') {
      resetGame();
      state = 'PLAYING';
      player.vy = player.jumpPower;
      sfx.jump();
      return;
    }

    if (state === 'PLAYING') {
      player.vy = player.jumpPower;
      sfx.jump();
      addExplosion(player.x - 6, player.y + 6, '#38bdf8', 4);
      return;
    }

    if (state === 'GAMEOVER') {
      resetGame();
      state = 'PLAYING';
      player.vy = player.jumpPower;
      sfx.jump();
    }
  }

  // Input Listeners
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

  if (tapBtn) {
    tapBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      handleAction();
    });
  }

  // Sharp DPI Scaling
  function resizeCanvas() {
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = rect.width * dpr;
    canvas.height = (rect.width * (V_HEIGHT / V_WIDTH)) * dpr;
    ctx.scale((canvas.width / V_WIDTH), (canvas.height / V_HEIGHT));
  }
  window.addEventListener('resize', resizeCanvas);
  setTimeout(resizeCanvas, 50);

  // Main Game Loop (60 FPS)
  function update() {
    frameCount++;

    // Background floating data points
    const currentSpeed = state === 'PLAYING' ? (2.6 + Math.min(score * 0.007, 6.2)) : 1.2;
    for (const pt of bgPoints) {
      pt.x -= pt.speed * (currentSpeed / 2.6);
      if (pt.x < -10) {
        pt.x = V_WIDTH + 10;
        pt.y = 20 + Math.random() * (V_HEIGHT - 40);
      }
    }

    if (state === 'PLAYING') {
      // Player Physics
      player.vy += player.gravity;
      player.y += player.vy;
      player.halo = (player.halo + 0.1) % (Math.PI * 2);

      // Trail recording
      if (frameCount % 2 === 0) {
        player.trail.unshift({ x: player.x, y: player.y, alpha: 0.8 });
        if (player.trail.length > 10) player.trail.pop();
      }
      for (const t of player.trail) t.alpha *= 0.88;

      // Floor & Ceiling Collision
      if (player.y - player.radius <= 6 || player.y + player.radius >= V_HEIGHT - 6) {
        triggerGameOver('Boundary Overflow (Out of Space)');
        return;
      }

      // Procedural Obstacle Spawning
      const spawnRate = Math.max(68, Math.floor(130 - Math.min(score * 0.12, 58)));
      if (frameCount % spawnRate === 0) {
        spawnObstacle();
      }

      // Distance Score Accumulation
      if (frameCount % 8 === 0) {
        score += 1;
        if (scoreEl) scoreEl.textContent = 'Score: ' + score;

        // Check Epoch
        const epochInfo = getEpochInfo(score);
        if (epochInfo.epoch !== epoch) {
          epoch = epochInfo.epoch;
          if (epochEl) epochEl.textContent = 'Epoch ' + epoch;
          toastMsg = '🚀 ' + epochInfo.name.toUpperCase() + '! SPEED UP!';
          toastTimer = 110;
          sfx.epoch();
          addExplosion(V_WIDTH / 2, 70, '#f59e0b', 24);
        }
      }

      // Update Obstacles
      for (let i = obstacles.length - 1; i >= 0; i--) {
        const obs = obstacles[i];
        obs.x -= obs.speed;

        if (obs.isOscillating) {
          obs.gapCenter = obs.baseCenter + Math.sin(frameCount * 0.05 + obs.oscOffset) * 26;
        }

        // Passed scoring
        if (!obs.passed && obs.x + obs.width < player.x) {
          obs.passed = true;
          score += 5;
          if (scoreEl) scoreEl.textContent = 'Score: ' + score;
        }

        // Collision Check (Circle vs Top & Bottom Rectangles with forgiving 4px margin)
        const topHeight = obs.gapCenter - obs.gapHeight / 2;
        const bottomTop = obs.gapCenter + obs.gapHeight / 2;

        const inXRange = (player.x + player.radius - 3 > obs.x) && (player.x - player.radius + 3 < obs.x + obs.width);
        const hitTop = player.y - player.radius + 3 < topHeight;
        const hitBottom = player.y + player.radius - 3 > bottomTop;

        if (inXRange && (hitTop || hitBottom)) {
          triggerGameOver('Outlier Spike Collision (Model Overfit)');
          return;
        }

        if (obs.x < -60) {
          obstacles.splice(i, 1);
        }
      }

      // Update Collectibles
      for (let i = collectibles.length - 1; i >= 0; i--) {
        const c = collectibles[i];
        c.x -= c.speed;
        c.pulse = (c.pulse + 0.12) % (Math.PI * 2);

        // Distance check
        const dx = player.x - c.x;
        const dy = player.y - c.y;
        const dist = Math.hypot(dx, dy);

        if (dist < player.radius + c.radius + 5) {
          // Collected!
          const pts = c.isFeature ? 50 : 15;
          score += pts;
          if (scoreEl) scoreEl.textContent = 'Score: ' + score;
          if (c.isFeature) {
            sfx.feature();
            addExplosion(c.x, c.y, '#f59e0b', 16);
          } else {
            sfx.collect();
            addExplosion(c.x, c.y, '#10b981', 10);
          }
          collectibles.splice(i, 1);
          continue;
        }

        if (c.x < -30) {
          collectibles.splice(i, 1);
        }
      }
    }

    // Update Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.alpha -= 1 / p.life;
      if (p.alpha <= 0) {
        particles.splice(i, 1);
      }
    }

    if (toastTimer > 0) toastTimer--;
    if (shakeFrames > 0) shakeFrames--;
  }

  function triggerGameOver(reason) {
    state = 'GAMEOVER';
    shakeFrames = 12;
    sfx.crash();
    addExplosion(player.x, player.y, '#ef4444', 28);

    if (score > highScore) {
      highScore = score;
      try {
        localStorage.setItem(HIGH_SCORE_KEY, String(highScore));
      } catch (e) {}
      if (highEl) highEl.textContent = 'Best: ' + highScore;
      toastMsg = '🏆 NEW HIGH SCORE: ' + highScore + '!';
      toastTimer = 160;
    }
  }

  // Draw Routine
  function render() {
    ctx.save();

    // Camera screen shake on crash
    if (shakeFrames > 0) {
      const sx = (Math.random() - 0.5) * 6;
      const sy = (Math.random() - 0.5) * 6;
      ctx.translate(sx, sy);
    }

    // Clean Workspace Background
    ctx.fillStyle = '#f8fafc';
    ctx.fillRect(0, 0, V_WIDTH, V_HEIGHT);

    // Subtle Grid Lines
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#e2e8f0';
    for (let x = 0; x < V_WIDTH; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, V_HEIGHT);
      ctx.stroke();
    }
    for (let y = 0; y < V_HEIGHT; y += 40) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(V_WIDTH, y);
      ctx.stroke();
    }

    // Background Observations
    for (const pt of bgPoints) {
      ctx.fillStyle = `rgba(148, 163, 184, ${pt.alpha})`;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Boundaries
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, V_WIDTH, 4);
    ctx.fillRect(0, V_HEIGHT - 4, V_WIDTH, 4);

    // Draw Obstacles (Outlier Bands & Spikes)
    for (const obs of obstacles) {
      const topH = obs.gapCenter - obs.gapHeight / 2;
      const botY = obs.gapCenter + obs.gapHeight / 2;
      const botH = V_HEIGHT - botY;

      // Top Hazard Barrier (Red Outlier Column)
      const gradTop = ctx.createLinearGradient(obs.x, 0, obs.x + obs.width, 0);
      gradTop.addColorStop(0, '#fee2e2');
      gradTop.addColorStop(0.5, '#fecaca');
      gradTop.addColorStop(1, '#fca5a5');

      ctx.fillStyle = gradTop;
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2;

      // Top rectangle
      ctx.fillRect(obs.x, 0, obs.width, topH);
      ctx.strokeRect(obs.x, 0, obs.width, topH);

      // Bottom rectangle
      const gradBot = ctx.createLinearGradient(obs.x, 0, obs.x + obs.width, 0);
      gradBot.addColorStop(0, '#fee2e2');
      gradBot.addColorStop(0.5, '#fecaca');
      gradBot.addColorStop(1, '#fca5a5');

      ctx.fillStyle = gradBot;
      ctx.fillRect(obs.x, botY, obs.width, botH);
      ctx.strokeRect(obs.x, botY, obs.width, botH);

      // Warning marker in obstacle
      ctx.fillStyle = '#b91c1c';
      ctx.font = 'bold 10px monospace';
      ctx.textAlign = 'center';
      if (topH > 24) ctx.fillText('! NOISE', obs.x + obs.width / 2, topH - 8);
      if (botH > 24) ctx.fillText('OUTLIER', obs.x + obs.width / 2, botY + 16);
    }

    // Draw Collectibles
    for (const c of collectibles) {
      ctx.save();
      ctx.translate(c.x, c.y);
      const pulseScale = 1 + Math.sin(c.pulse) * 0.18;

      if (c.isFeature) {
        // Gold Feature Vector (Diamond / Star)
        ctx.fillStyle = '#f59e0b';
        ctx.strokeStyle = '#d97706';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        const r = c.radius * pulseScale;
        ctx.moveTo(0, -r * 1.3);
        ctx.lineTo(r, 0);
        ctx.lineTo(0, r * 1.3);
        ctx.lineTo(-r, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+50', 0, 0);
      } else {
        // Emerald Clean Data Point
        ctx.fillStyle = '#10b981';
        ctx.strokeStyle = '#059669';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(0, 0, c.radius * pulseScale, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+', 0, 0);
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

    // Draw Player Signal Trail
    for (let i = 0; i < player.trail.length; i++) {
      const t = player.trail[i];
      ctx.save();
      ctx.globalAlpha = t.alpha * 0.5;
      ctx.fillStyle = '#38bdf8';
      ctx.beginPath();
      ctx.arc(t.x - i * 3, t.y, Math.max(2, player.radius - i * 1.2), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Draw Player Signal Pulse
    if (state !== 'GAMEOVER') {
      ctx.save();
      ctx.translate(player.x, player.y);

      // Pulsing outer glow ring
      const haloR = player.radius + 4 + Math.sin(player.halo) * 3;
      ctx.strokeStyle = 'rgba(22, 93, 255, 0.4)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.stroke();

      // Inner Core
      const coreGrad = ctx.createRadialGradient(-2, -2, 2, 0, 0, player.radius);
      coreGrad.addColorStop(0, '#60a5fa');
      coreGrad.addColorStop(0.7, '#165dff');
      coreGrad.addColorStop(1, '#1d4ed8');

      ctx.fillStyle = coreGrad;
      ctx.beginPath();
      ctx.arc(0, 0, player.radius, 0, Math.PI * 2);
      ctx.fill();

      // White center spark
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(-2, -2, 3, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    // Toast Notification Banner (Epoch milestone / High score)
    if (toastTimer > 0 && toastMsg) {
      ctx.save();
      ctx.fillStyle = 'rgba(15, 23, 42, 0.88)';
      ctx.roundRect(V_WIDTH / 2 - 140, 20, 280, 34, [8]);
      ctx.fill();

      ctx.fillStyle = '#38bdf8';
      ctx.font = 'bold 12px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(toastMsg, V_WIDTH / 2, 37);
      ctx.restore();
    }

    // OVERLAY: WAITING / START SCREEN
    if (state === 'WAITING') {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fillRect(0, 0, V_WIDTH, V_HEIGHT);

      // Badge
      ctx.fillStyle = '#165dff';
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('DATA SCIENCE 404 ARCADE', V_WIDTH / 2, 75);

      // Title
      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 28px Inter, sans-serif';
      ctx.fillText('Data Pulse: Signal vs Noise', V_WIDTH / 2, 110);

      // Subtitle
      ctx.fillStyle = '#475569';
      ctx.font = '14px Inter, sans-serif';
      ctx.fillText('Keep the signal clean as the feature stream accelerates.', V_WIDTH / 2, 138);

      // Rules legend
      ctx.fillStyle = '#0f172a';
      ctx.font = '500 13px Inter, sans-serif';
      ctx.fillText('🟢 +15 Valid Data   ·   ⭐ +50 Golden Feature   ·   🔴 Avoid Noise & Outliers', V_WIDTH / 2, 175);

      // Big Start Button
      const btnY = 220;
      ctx.fillStyle = '#165dff';
      ctx.roundRect(V_WIDTH / 2 - 110, btnY, 220, 46, [10]);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 16px Inter, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('⚡ TAP TO START', V_WIDTH / 2, btnY + 23);

      ctx.fillStyle = '#64748b';
      ctx.font = '12px Inter, sans-serif';
      ctx.fillText('Desktop: Press Space or Click  •  Phone: Tap Screen', V_WIDTH / 2, 290);
      ctx.restore();
    }

    // OVERLAY: GAME OVER SCREEN
    if (state === 'GAMEOVER') {
      ctx.save();
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.fillRect(0, 0, V_WIDTH, V_HEIGHT);

      ctx.fillStyle = '#dc2626';
      ctx.font = 'bold 12px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('MODEL COLLAPSED · OVERFITTED', V_WIDTH / 2, 65);

      ctx.fillStyle = '#0f172a';
      ctx.font = 'bold 28px Inter, sans-serif';
      ctx.fillText('Signal Lost to Noise', V_WIDTH / 2, 100);

      // Score comparison box
      ctx.fillStyle = '#f1f5f9';
      ctx.roundRect(V_WIDTH / 2 - 120, 120, 240, 68, [10]);
      ctx.fill();

      ctx.fillStyle = '#475569';
      ctx.font = '12px Inter, sans-serif';
      ctx.fillText('YOUR SCORE', V_WIDTH / 2 - 55, 142);
      ctx.fillText('BEST RECORD', V_WIDTH / 2 + 55, 142);

      ctx.fillStyle = '#165dff';
      ctx.font = 'bold 24px monospace';
      ctx.fillText(score, V_WIDTH / 2 - 55, 172);

      ctx.fillStyle = '#0f172a';
      ctx.fillText(highScore, V_WIDTH / 2 + 55, 172);

      // Retrain / Restart Button
      const rBtnY = 210;
      ctx.fillStyle = '#165dff';
      ctx.roundRect(V_WIDTH / 2 - 110, rBtnY, 220, 46, [10]);
      ctx.fill();

      ctx.fillStyle = '#ffffff';
      ctx.font = 'bold 15px Inter, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('🔄 TAP TO RETRAIN', V_WIDTH / 2, rBtnY + 23);

      ctx.fillStyle = '#64748b';
      ctx.font = '12px Inter, sans-serif';
      ctx.fillText('Press Space, Click, or Tap anywhere to run another trial', V_WIDTH / 2, 280);

      ctx.restore();
    }

    ctx.restore();
  }

  function loop() {
    update();
    render();
    requestAnimationFrame(loop);
  }

  // Start animation loop
  requestAnimationFrame(loop);
})();
