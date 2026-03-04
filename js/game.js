/**
 * game.js — "Survive 10" core game logic
 *
 * Waves 1-10, progressive difficulty.
 * Player: blue square, WASD / Arrow keys / D-Pad.
 * Enemies: red squares spawning from edges.
 * Powerups: health (+1 life), shield (2s immunity), speed boost, score bonus.
 *
 * Public API consumed by main.js:
 *   Game.init()   – one-time setup
 *   Game.start()  – begin / restart a session
 *   Game.pause()  – pause
 *   Game.resume() – resume
 */

const Game = (() => {

  // ── Canvas ────────────────────────────────────────────────
  let canvas, ctx;
  let W, H;

  // ── State ─────────────────────────────────────────────────
  let running   = false;
  let paused    = false;
  let frameId   = null;

  let score     = 0;
  let lives     = 3;
  let wave      = 1;
  const MAX_WAVE = 10;

  let shieldActive = false;
  let shieldTimer  = 0;
  let speedBoost   = false;
  let speedTimer   = 0;

  // ── Player ────────────────────────────────────────────────
  const PLAYER_SIZE = 28;
  let player = { x: 0, y: 0, vx: 0, vy: 0, speed: 4 };

  // ── Entities ──────────────────────────────────────────────
  let enemies  = [];
  let powerups = [];
  let particles = [];

  // ── Input ─────────────────────────────────────────────────
  const keys = {};

  // ── Enemy / Powerup spawn timing ─────────────────────────
  let lastEnemyTime  = 0;
  let lastPowerupTime = 0;
  let waveTimer      = 0;   // ms elapsed in current wave
  const WAVE_DURATION = 15000; // 15 s per wave

  // ── Helpers ───────────────────────────────────────────────
  function resize() {
    W = canvas.width  = window.innerWidth;
    H = canvas.height = window.innerHeight;
  }

  function rand(min, max) { return Math.random() * (max - min) + min; }
  function randInt(min, max) { return Math.floor(rand(min, max + 1)); }

  function lerp(a, b, t) { return a + (b - a) * t; }

  function rectHit(a, as, b, bs) {
    return a.x < b.x + bs && a.x + as > b.x &&
           a.y < b.y + bs && a.y + as > b.y;
  }

  // ── HUD update ────────────────────────────────────────────
  function updateHUD() {
    document.getElementById('score-val').textContent = score;
    document.getElementById('lives-val').textContent = lives;
    document.getElementById('wave-val').textContent  = wave;
  }

  // ── Spawn helpers ─────────────────────────────────────────

  /** Spawn an enemy from a random edge */
  function spawnEnemy() {
    const side  = randInt(0, 3);
    const speed = rand(1.5, 2.5 + wave * 0.35);
    let x, y, angle;

    switch (side) {
      case 0: x = rand(0, W);   y = -30;      angle = rand(70, 110);  break; // top
      case 1: x = W + 30;       y = rand(0,H); angle = rand(160, 200); break; // right
      case 2: x = rand(0, W);   y = H + 30;   angle = rand(250, 290); break; // bottom
      default:x = -30;          y = rand(0,H); angle = rand(340, 380); break; // left
    }

    const rad = (angle * Math.PI) / 180;
    enemies.push({
      x, y,
      vx: Math.cos(rad) * speed,
      vy: Math.sin(rad) * speed,
      size: rand(18, 28),
      hue: randInt(0, 30), // red-ish
    });
  }

  /** Spawn a powerup at random position away from edges */
  function spawnPowerup() {
    const types = ['health', 'shield', 'speed', 'score'];
    powerups.push({
      x: rand(60, W - 60),
      y: rand(60, H - 60),
      type: types[randInt(0, types.length - 1)],
      pulse: 0,
    });
  }

  // ── Particles ─────────────────────────────────────────────
  function spawnParticles(x, y, color, count = 8) {
    for (let i = 0; i < count; i++) {
      const angle = rand(0, Math.PI * 2);
      const spd   = rand(1.5, 5);
      particles.push({
        x, y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        color,
        life: 1,
        size: rand(3, 7),
      });
    }
  }

  // ── Game Over / Win ───────────────────────────────────────
  function triggerGameOver() {
    running = false;
    SDK.gameplayStop();
    GameData.recordGame(score, wave - 1);

    document.getElementById('final-score').textContent = score;
    document.getElementById('best-score').textContent  = GameData.highScore;
    document.getElementById('overlay-gameover').classList.add('active');

    // Show midgame ad at natural break
    setTimeout(() => SDK.showMidgameAd(), 800);
  }

  function triggerWin() {
    running = false;
    SDK.gameplayStop();
    SDK.happyTime();
    GameData.recordGame(score, MAX_WAVE);

    document.getElementById('win-score').textContent = score;
    document.getElementById('overlay-win').classList.add('active');

    setTimeout(() => SDK.showMidgameAd(), 1200);
  }

  // ── Player hit ────────────────────────────────────────────
  function hitPlayer(enemyIdx) {
    if (shieldActive) {
      spawnParticles(player.x + PLAYER_SIZE / 2, player.y + PLAYER_SIZE / 2, '#00d2ff', 12);
      enemies.splice(enemyIdx, 1);
      return;
    }
    spawnParticles(player.x + PLAYER_SIZE / 2, player.y + PLAYER_SIZE / 2, '#ff6b6b', 14);
    enemies.splice(enemyIdx, 1);
    lives--;
    updateHUD();

    if (lives <= 0) triggerGameOver();
  }

  // ── Powerup collection ────────────────────────────────────
  function collectPowerup(pu) {
    spawnParticles(pu.x + 15, pu.y + 15, '#ffd93d', 10);
    switch (pu.type) {
      case 'health':
        lives = Math.min(lives + 1, 5);
        updateHUD();
        break;
      case 'shield':
        shieldActive = true;
        shieldTimer  = 2000;
        break;
      case 'speed':
        speedBoost  = true;
        speedTimer  = 3000;
        break;
      case 'score':
        score += wave * 50;
        updateHUD();
        break;
    }
  }

  // ── Input handling ────────────────────────────────────────
  function setupInput() {
    document.addEventListener('keydown', e => { keys[e.key] = true; });
    document.addEventListener('keyup',   e => { keys[e.key] = false; });

    // D-Pad
    const map = {
      'dpad-up':    'ArrowUp',
      'dpad-down':  'ArrowDown',
      'dpad-left':  'ArrowLeft',
      'dpad-right': 'ArrowRight',
    };
    Object.entries(map).forEach(([id, key]) => {
      const el = document.getElementById(id);
      if (!el) return;
      el.addEventListener('pointerdown', () => { keys[key] = true; });
      el.addEventListener('pointerup',   () => { keys[key] = false; });
      el.addEventListener('pointerleave',() => { keys[key] = false; });
    });
  }

  // ── Main loop ─────────────────────────────────────────────
  let lastTime = 0;

  function tick(now) {
    if (!running || paused) return;
    frameId = requestAnimationFrame(tick);

    const dt = Math.min(now - lastTime, 50); // cap at 50 ms
    lastTime = now;

    update(dt);
    draw();
  }

  // ── Update ────────────────────────────────────────────────
  function update(dt) {
    // Player velocity
    const spd = speedBoost ? player.speed * 1.8 : player.speed;
    player.vx = 0;
    player.vy = 0;

    if (keys['ArrowLeft']  || keys['a']) player.vx = -spd;
    if (keys['ArrowRight'] || keys['d']) player.vx =  spd;
    if (keys['ArrowUp']    || keys['w']) player.vy = -spd;
    if (keys['ArrowDown']  || keys['s']) player.vy =  spd;

    player.x = Math.max(0, Math.min(W - PLAYER_SIZE, player.x + player.vx));
    player.y = Math.max(0, Math.min(H - PLAYER_SIZE, player.y + player.vy));

    // Timers
    if (shieldActive) {
      shieldTimer -= dt;
      if (shieldTimer <= 0) shieldActive = false;
    }
    if (speedBoost) {
      speedTimer -= dt;
      if (speedTimer <= 0) speedBoost = false;
    }

    // Wave timer
    waveTimer += dt;
    if (waveTimer >= WAVE_DURATION) {
      waveTimer = 0;
      wave++;
      score += 100; // wave-clear bonus
      updateHUD();
      if (wave > MAX_WAVE) { triggerWin(); return; }
      SDK.happyTime();
    }

    // Enemy spawn rate scales with wave
    const spawnInterval = Math.max(300, 1500 - wave * 120);
    if (now - lastEnemyTime > spawnInterval) {
      const batch = 1 + Math.floor(wave / 3);
      for (let i = 0; i < batch; i++) spawnEnemy();
      lastEnemyTime = now;
    }

    // Powerup spawn every 12 s
    if (now - lastPowerupTime > 12000) {
      spawnPowerup();
      lastPowerupTime = now;
    }

    // Move & check enemies
    for (let i = enemies.length - 1; i >= 0; i--) {
      const e = enemies[i];
      e.x += e.vx;
      e.y += e.vy;

      // Off-screen removal
      if (e.x < -80 || e.x > W + 80 || e.y < -80 || e.y > H + 80) {
        enemies.splice(i, 1);
        continue;
      }

      if (rectHit(player, PLAYER_SIZE, e, e.size)) {
        hitPlayer(i);
        if (!running) return;
      }
    }

    // Check powerup collection
    for (let i = powerups.length - 1; i >= 0; i--) {
      const pu = powerups[i];
      pu.pulse = (pu.pulse + dt * 0.004) % (Math.PI * 2);
      if (rectHit(player, PLAYER_SIZE, { x: pu.x, y: pu.y }, 30)) {
        collectPowerup(pu);
        powerups.splice(i, 1);
      }
    }

    // Particles
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x    += p.vx;
      p.y    += p.vy;
      p.life -= 0.035;
      p.vx   *= 0.9;
      p.vy   *= 0.9;
      if (p.life <= 0) particles.splice(i, 1);
    }

    // Score tick
    score += Math.floor(wave * 0.15);
    updateHUD();
  }

  // ── Draw ──────────────────────────────────────────────────
  function draw() {
    ctx.clearRect(0, 0, W, H);

    // BG
    ctx.fillStyle = '#0a0a1a';
    ctx.fillRect(0, 0, W, H);

    // Grid lines (subtle)
    ctx.strokeStyle = 'rgba(0,210,255,0.04)';
    ctx.lineWidth = 1;
    for (let x = 0; x < W; x += 60) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, H); ctx.stroke(); }
    for (let y = 0; y < H; y += 60) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }

    // Wave progress bar (bottom)
    const wavePct = Math.min(waveTimer / WAVE_DURATION, 1);
    ctx.fillStyle = 'rgba(255,217,61,0.15)';
    ctx.fillRect(0, H - 4, W, 4);
    ctx.fillStyle = '#ffd93d';
    ctx.fillRect(0, H - 4, W * wavePct, 4);

    // Particles
    particles.forEach(p => {
      ctx.globalAlpha = p.life;
      ctx.fillStyle   = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size * p.life, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // Enemies
    enemies.forEach(e => {
      ctx.save();
      ctx.shadowBlur  = 14;
      ctx.shadowColor = `hsl(${e.hue},100%,55%)`;
      ctx.fillStyle   = `hsl(${e.hue},90%,55%)`;
      ctx.fillRect(e.x, e.y, e.size, e.size);
      ctx.restore();
    });

    // Powerups
    const puColors = { health:'#6bcb77', shield:'#00d2ff', speed:'#ffd93d', score:'#c77dff' };
    const puIcons  = { health:'❤', shield:'🛡', speed:'⚡', score:'⭐' };
    powerups.forEach(pu => {
      const pulse = Math.sin(pu.pulse) * 4;
      ctx.save();
      ctx.shadowBlur  = 16 + pulse;
      ctx.shadowColor = puColors[pu.type];
      ctx.fillStyle   = puColors[pu.type];
      ctx.globalAlpha = 0.85;
      ctx.beginPath();
      ctx.arc(pu.x + 15, pu.y + 15, 15 + pulse * 0.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      ctx.font = '16px serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(puIcons[pu.type], pu.x + 15, pu.y + 15);
    });

    // Player
    ctx.save();
    ctx.shadowBlur  = shieldActive ? 28 : 16;
    ctx.shadowColor = shieldActive ? '#00d2ff' : '#3a7bd5';
    ctx.fillStyle   = shieldActive ? '#00d2ff' : '#3a7bd5';
    if (speedBoost) ctx.fillStyle = '#ffd93d';
    ctx.fillRect(player.x, player.y, PLAYER_SIZE, PLAYER_SIZE);

    // Shield ring
    if (shieldActive) {
      ctx.strokeStyle = 'rgba(0,210,255,0.6)';
      ctx.lineWidth   = 3;
      ctx.beginPath();
      ctx.arc(player.x + PLAYER_SIZE / 2, player.y + PLAYER_SIZE / 2, PLAYER_SIZE, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  // ── Public API ────────────────────────────────────────────
  return {
    init() {
      canvas = document.getElementById('game-canvas');
      ctx    = canvas.getContext('2d');
      resize();
      window.addEventListener('resize', resize);
      setupInput();
    },

    start() {
      // Reset state
      score        = 0;
      lives        = 3;
      wave         = 1;
      enemies      = [];
      powerups     = [];
      particles    = [];
      shieldActive = false;
      speedBoost   = false;
      waveTimer    = 0;
      lastEnemyTime  = 0;
      lastPowerupTime = 0;

      player = { x: W / 2 - PLAYER_SIZE / 2, y: H / 2 - PLAYER_SIZE / 2, vx: 0, vy: 0, speed: 4 };

      // Close overlays
      document.querySelectorAll('.overlay').forEach(el => el.classList.remove('active'));
      updateHUD();

      running = true;
      paused  = false;
      lastTime = performance.now();
      SDK.gameplayStart();

      if (frameId) cancelAnimationFrame(frameId);
      frameId = requestAnimationFrame(tick);
    },

    pause() {
      paused = true;
      SDK.gameplayStop();
    },

    resume() {
      paused   = false;
      lastTime = performance.now();
      SDK.gameplayStart();
      frameId = requestAnimationFrame(tick);
    },

    /** Give player a free revive (from rewarded ad reward) */
    revive() {
      if (!running) return;
      lives = Math.max(lives, 1) + 1;
      shieldActive = true;
      shieldTimer  = 3000;
      updateHUD();
    },

    get isRunning() { return running; },
    get isPaused()  { return paused;  },
  };

})();
