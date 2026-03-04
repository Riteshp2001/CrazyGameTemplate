/**
 * main.js — Entry point
 *
 * Boot order:
 *  1. SDK.init()      — connect to CrazyGames (or local fallback)
 *  2. GameData.load() — restore cloud / localStorage save
 *  3. Game.init()     — set up canvas & input
 *  4. Hide loading screen, show game
 */

(async function boot() {

  // ── 1. SDK ─────────────────────────────────────────────────
  SDK.loadingStart();
  await SDK.init();           // sets progress to 40%

  setProgress(55, 'Loading save data…');

  // ── 2. Data ────────────────────────────────────────────────
  GameData.load();

  setProgress(75, 'Setting up game…');

  // ── 3. Game ────────────────────────────────────────────────
  Game.init();

  setProgress(100, 'Ready!');
  SDK.loadingStop();

  // ── 4. Show game ───────────────────────────────────────────
  await sleep(350); // brief pause so "100%" reads

  const loadScreen = document.getElementById('loading-screen');
  loadScreen.style.opacity = '0';
  await sleep(500);
  loadScreen.style.display = 'none';

  // Wire up UI buttons
  wireButtons();

  // Handle auth changes (sync cloud save on login)
  SDK.onAuthChange(user => {
    if (user) {
      console.log('[Main] User logged in:', user.username);
      GameData.load(); // re-load after login in case cloud has newer data
    }
  });

  // Start game
  Game.start();

})();

// ── Helpers ──────────────────────────────────────────────────

function setProgress(pct, txt) {
  const bar  = document.getElementById('loading-bar');
  const text = document.getElementById('loading-text');
  if (bar)  bar.style.width = pct + '%';
  if (text) text.textContent = txt;
}

function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

function wireButtons() {

  // Restart button (game over overlay)
  document.getElementById('btn-restart').addEventListener('click', () => {
    Game.start();
  });

  // Play again (win overlay)
  document.getElementById('btn-play-again').addEventListener('click', () => {
    Game.start();
  });

  // Pause button
  document.getElementById('btn-pause').addEventListener('click', () => {
    if (Game.isPaused) {
      document.getElementById('overlay-pause').classList.remove('active');
      Game.resume();
    } else {
      document.getElementById('overlay-pause').classList.add('active');
      Game.pause();
    }
  });

  // Resume (from overlay)
  document.getElementById('btn-resume').addEventListener('click', () => {
    document.getElementById('overlay-pause').classList.remove('active');
    Game.resume();
  });

  // Rewarded ad — free revive
  document.getElementById('btn-ad').addEventListener('click', () => {
    if (!Game.isRunning) return;
    SDK.showRewardedAd(() => {
      Game.revive();
      console.log('[Main] Revive granted via ad');
    });
  });

  // Manual save
  document.getElementById('btn-save').addEventListener('click', () => {
    GameData.save();
    const btn = document.getElementById('btn-save');
    btn.textContent = '✅ Saved!';
    setTimeout(() => { btn.textContent = '💾 Save'; }, 1500);
  });
}
