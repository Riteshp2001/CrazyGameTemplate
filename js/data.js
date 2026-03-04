/**
 * data.js — Game save / load system
 *
 * Uses SDK.setData / SDK.getData (which wraps CrazyGames Data Module
 * with a localStorage fallback for local dev).
 *
 * Shape of saved data:
 * {
 *   highScore : number,
 *   totalGames: number,
 *   waveRecord: number,   // highest wave reached
 *   settings  : { sound: boolean, music: boolean }
 * }
 */

const GameData = (() => {
  const KEY = 'survive10_save';

  const defaults = () => ({
    highScore : 0,
    totalGames: 0,
    waveRecord: 0,
    settings  : { sound: true, music: true },
  });

  let _state = defaults();

  return {
    /** Call once at startup */
    load() {
      const saved = SDK.getData(KEY);
      if (saved) {
        // Merge to handle newly added fields gracefully
        _state = Object.assign(defaults(), saved);
      }
      console.log('[Data] Loaded:', _state);
    },

    save() {
      SDK.setData(KEY, _state);
      console.log('[Data] Saved:', _state);
    },

    // ── Accessors ──────────────────────────────────────────

    get highScore()  { return _state.highScore;  },
    get waveRecord() { return _state.waveRecord; },
    get totalGames() { return _state.totalGames; },
    get settings()   { return _state.settings;   },

    // ── Updaters ───────────────────────────────────────────

    /** Call at end of every game session */
    recordGame(score, wavesReached) {
      let changed = false;

      if (score > _state.highScore) {
        _state = Object.assign({}, _state, { highScore: score });
        changed = true;
      }
      if (wavesReached > _state.waveRecord) {
        _state = Object.assign({}, _state, { waveRecord: wavesReached });
        changed = true;
      }
      _state = Object.assign({}, _state, { totalGames: _state.totalGames + 1 });

      if (changed || true) this.save(); // always persist after a game
    },

    updateSetting(key, value) {
      _state = Object.assign({}, _state, {
        settings: Object.assign({}, _state.settings, { [key]: value }),
      });
      this.save();
    },
  };
})();
