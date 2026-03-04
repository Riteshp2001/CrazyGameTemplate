/**
 * sdk.js — CrazyGames SDK v3 wrapper
 *
 * Wraps every SDK feature with graceful fallbacks so the game
 * works identically on localhost (for dev) and on crazygames.com.
 *
 * Usage:
 *   await SDK.init();
 *   SDK.gameplayStart();
 *   await SDK.showRewardedAd(onFinish);
 *   const user = await SDK.getUser();
 */

const SDK = (() => {
  let _sdk = null;
  let _ready = false;

  // ── helpers ────────────────────────────────────────────────
  function setProgress(pct, txt) {
    const bar  = document.getElementById('loading-bar');
    const text = document.getElementById('loading-text');
    if (bar)  bar.style.width = pct + '%';
    if (text) text.textContent = txt || '';
  }

  // ── public API ─────────────────────────────────────────────
  return {

    /** Initialize SDK. Must be called before anything else. */
    async init() {
      setProgress(10, 'Loading CrazyGames SDK…');
      try {
        if (typeof window.CrazyGames === 'undefined') {
          console.warn('[SDK] CrazyGames not found — running in local mode.');
          setProgress(40, 'Running in local mode…');
          return;
        }
        _sdk = window.CrazyGames.SDK;
        await _sdk.init();
        _ready = true;
        console.log('[SDK] Ready ✓');
        setProgress(40, 'SDK ready!');
      } catch (e) {
        console.error('[SDK] init failed:', e);
        setProgress(40, 'SDK error — local fallback');
      }
    },

    get isReady() { return _ready; },
    get raw()     { return _sdk;   },

    // ── Game-state signals ──────────────────────────────────

    loadingStart() {
      if (_ready) _sdk.game.loadingStart();
    },

    loadingStop() {
      if (_ready) _sdk.game.loadingStop();
    },

    gameplayStart() {
      if (_ready) _sdk.game.gameplayStart();
    },

    gameplayStop() {
      if (_ready) _sdk.game.gameplayStop();
    },

    /** Call on level-up, win, or exciting moments */
    happyTime() {
      if (_ready) _sdk.game.happytime();
    },

    // ── Ads ─────────────────────────────────────────────────

    /**
     * Show a rewarded ad.
     * @param {Function} onReward  – called when ad finishes and reward should be given
     * @param {Function} [onError] – called on ad error (optional)
     */
    async showRewardedAd(onReward, onError) {
      if (!_ready) {
        // local dev: skip ad, just give reward
        console.log('[SDK] Ad skipped (local) — reward granted');
        if (onReward) onReward();
        return;
      }
      this.gameplayStop();
      try {
        await _sdk.ad.requestAd('rewarded', {
          adStarted:  () => console.log('[SDK] Rewarded ad started'),
          adFinished: () => {
            console.log('[SDK] Rewarded ad finished');
            this.gameplayStart();
            if (onReward) onReward();
          },
          adError: (err) => {
            console.error('[SDK] Ad error:', err);
            this.gameplayStart();
            if (onError) onError(err);
          },
        });
      } catch (e) {
        console.error('[SDK] showRewardedAd failed:', e);
        this.gameplayStart();
      }
    },

    /**
     * Show a midgame (interstitial) ad.
     * Use at natural breaks: game over, between waves, etc.
     */
    async showMidgameAd() {
      if (!_ready) return;
      this.gameplayStop();
      try {
        await _sdk.ad.requestAd('midgame', {
          adFinished: () => this.gameplayStart(),
          adError:    () => this.gameplayStart(),
        });
      } catch (e) {
        this.gameplayStart();
      }
    },

    // ── User Auth ────────────────────────────────────────────

    /** Returns current user object or null */
    async getUser() {
      if (!_ready) return null;
      try {
        const available = _sdk.user.isUserAccountAvailable;
        if (!available) return null;
        return await _sdk.user.getUser();
      } catch { return null; }
    },

    /** Show CrazyGames login popup */
    async showLoginPrompt() {
      if (!_ready) { alert('Login not available in local mode.'); return; }
      try { await _sdk.user.showAuthPrompt(); } catch (e) { console.error('[SDK] login failed:', e); }
    },

    /**
     * Listen for login / logout events.
     * @param {Function} callback – receives user object or null
     */
    onAuthChange(callback) {
      if (!_ready) return;
      _sdk.user.addAuthListener(callback);
    },

    // ── Data (Cloud Save) ────────────────────────────────────

    /**
     * Save a JSON-serialisable value under a key.
     * Limit: total stored data ≤ 1 MB.
     */
    setData(key, value) {
      const serialized = JSON.stringify(value);
      if (_ready) {
        try {
          _sdk.data.setItem(key, serialized);
        } catch (e) {
          if (e.code === 'dataLimitExcedeed') console.error('[SDK] Data limit exceeded!');
          else throw e;
        }
      } else {
        localStorage.setItem(key, serialized);
      }
    },

    /**
     * Load a previously saved value.
     * @returns {any} parsed value, or null if not found
     */
    getData(key) {
      try {
        const raw = _ready ? _sdk.data.getItem(key) : localStorage.getItem(key);
        return raw ? JSON.parse(raw) : null;
      } catch { return null; }
    },

    removeData(key) {
      if (_ready) _sdk.data.removeItem(key);
      else localStorage.removeItem(key);
    },

    // ── Misc ─────────────────────────────────────────────────

    /** Returns true when running inside CrazyGames iframe */
    get isCrazyGames() {
      return _ready;
    },
  };
})();
