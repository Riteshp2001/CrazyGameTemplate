# CrazyGames — Complete Developer Reference
> For the "Survive 10" template and any future CrazyGames project.
> Every SDK feature, requirement, and gotcha in one place.

---

## Table of Contents

1. [Project Architecture](#1-project-architecture)
2. [CrazyGames SDK v3 — Full API](#2-crazygames-sdk-v3--full-api)
3. [Cloud Save / Data Module](#3-cloud-save--data-module)
4. [User Authentication](#4-user-authentication)
5. [Ads Integration](#5-ads-integration)
6. [Analytics & Game Events](#6-analytics--game-events)
7. [Publishing Requirements](#7-publishing-requirements)
8. [Hosting & Deployment](#8-hosting--deployment)
9. [Extending the Template](#9-extending-the-template)
10. [Troubleshooting](#10-troubleshooting)

---

## 1. Project Architecture

```
crazygameTemplate/
├── index.html        ← Single HTML entry point
├── js/
│   ├── sdk.js        ← CrazyGames SDK wrapper (all SDK calls go here)
│   ├── data.js       ← Save/load system (uses sdk.js under the hood)
│   ├── game.js       ← Core game logic (canvas, entities, physics)
│   └── main.js       ← Boot sequence + button wiring
└── CLAUDE.md         ← This file
```

### Boot Order (main.js)
```
SDK.init()        → connects to CrazyGames OR enables local fallback
GameData.load()   → restores progress from cloud/localStorage
Game.init()       → sets up canvas, input listeners
Game.start()      → begins first session
```

### Adding New Files
- Keep each concern in its own file
- New feature = new file in `js/` (e.g. `js/audio.js`, `js/ui.js`)
- Load order matters: `sdk.js` → `data.js` → `game.js` → `main.js`
- Add `<script src="js/yourfile.js"></script>` in `index.html` BEFORE `main.js`

---

## 2. CrazyGames SDK v3 — Full API

### Loading the SDK
```html
<!-- Always load from CrazyGames CDN — do NOT self-host -->
<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>
```

### Initialization
```javascript
// Must be first SDK call — await it before doing anything else
const sdk = window.CrazyGames.SDK;
await sdk.init();
```

The SDK is available after `init()` resolves. On localhost it still works
but uses demo/mock responses for ads and user data.

### Environment Detection
```javascript
// Are we running inside CrazyGames iframe?
const isCG = typeof window.CrazyGames !== 'undefined';

// Which environment?
// sdk.environment === 'local'   → localhost dev
// sdk.environment === 'preview' → CG preview tool
// sdk.environment === 'crazygames' → live site
```

---

## 3. Cloud Save / Data Module

CrazyGames provides a **Data Module** that works exactly like `localStorage`
but syncs to the cloud when the user is logged in.

### Key Facts
- API identical to `localStorage` (`getItem`, `setItem`, `removeItem`, `clear`)
- **Limit: 1 MB total** per user per game
- Falls back to localStorage automatically for guests
- Persists across devices when user is logged in

### Full API
```javascript
// WRITE
sdk.data.setItem('key', 'string-value');

// READ — returns string or null
const value = sdk.data.getItem('key');

// DELETE
sdk.data.removeItem('key');

// CLEAR ALL saved data for this game
sdk.data.clear();

// GET ALL keys
const keys = sdk.data.getAllKeys(); // returns string[]
```

### Saving Objects (JSON pattern — use this always)
```javascript
// Save
const state = { score: 1000, level: 5, inventory: ['sword', 'shield'] };
sdk.data.setItem('gameState', JSON.stringify(state));

// Load
const raw = sdk.data.getItem('gameState');
const state = raw ? JSON.parse(raw) : defaultState();
```

### Error Handling
```javascript
try {
  sdk.data.setItem('key', bigValue);
} catch (e) {
  if (e.code === 'dataLimitExcedeed') {
    // Note: CrazyGames spells it "Excedeed" (their typo — keep as is)
    console.error('1 MB save limit hit!');
    pruneOldData();
  }
}
```

### Compression (use when storing large data)
```javascript
// Using LZString library (include from CDN)
// <script src="https://cdn.jsdelivr.net/npm/lz-string@1.5.0/libs/lz-string.min.js"></script>

function saveCompressed(key, obj) {
  const json       = JSON.stringify(obj);
  const compressed = LZString.compressToUTF16(json);
  sdk.data.setItem(key, compressed);
}

function loadCompressed(key) {
  const compressed = sdk.data.getItem(key);
  if (!compressed) return null;
  const json = LZString.decompressFromUTF16(compressed);
  return JSON.parse(json);
}
```

### Migration: localStorage → Cloud (for returning players)
```javascript
async function migrateData() {
  const cloudData = sdk.data.getItem('gameState');
  if (!cloudData) {
    const localData = localStorage.getItem('gameState');
    if (localData) {
      sdk.data.setItem('gameState', localData);
      localStorage.removeItem('gameState'); // clean up
      console.log('Migrated localStorage → cloud');
    }
  }
}
// Call this after user logs in:
sdk.user.addAuthListener(user => { if (user) migrateData(); });
```

---

## 4. User Authentication

### Check if Login is Available
```javascript
// Not all platforms support user accounts
const available = sdk.user.isUserAccountAvailable; // boolean
```

### Get Current User
```javascript
// Returns null if not logged in
const user = await sdk.user.getUser();

if (user) {
  console.log(user.username);          // "CoolGamer42"
  console.log(user.profilePictureUrl); // avatar URL string or null
  console.log(user.userId);           // unique ID string
}
```

### Show Login Prompt
```javascript
// Opens CrazyGames login popup
await sdk.user.showAuthPrompt();
// No return value — use the auth listener to react to login
```

### Auth Listener (react to login/logout)
```javascript
sdk.user.addAuthListener((user) => {
  if (user) {
    // User just logged in
    displayUserUI(user);
    loadCloudSave();
  } else {
    // User logged out
    hideUserUI();
  }
});
```

### User Object Shape
```typescript
interface CrazyGamesUser {
  username          : string;
  profilePictureUrl : string | null;
  userId            : string;  // use for server-side identification
}
```

### Server-Side Verification (if you have a backend)
```javascript
// Get a signed token to send to your server
const token = await sdk.user.getUserToken();

// On your server, verify with CrazyGames API:
// POST https://sdk.crazygames.com/verifyToken
// Body: { token }
// Returns: { userId, username } or 401
```

---

## 5. Ads Integration

### The Two Ad Types

| Type | When to Use | User Experience |
|------|-------------|-----------------|
| `midgame` | Game over, between levels, natural breaks | Forced — user cannot skip |
| `rewarded` | Optional bonus (extra life, coins, hints) | User chooses to watch for reward |

### Rewarded Ad (full implementation)
```javascript
async function showRewardedAd() {
  sdk.game.gameplayStop(); // REQUIRED — pause your game loop

  try {
    await sdk.ad.requestAd('rewarded', {
      adStarted: () => {
        // Ad is now visible — hide your UI if needed
        console.log('Ad started');
      },
      adFinished: () => {
        // ✅ Give the reward HERE
        sdk.game.gameplayStart();
        givePlayerReward();
      },
      adError: (error) => {
        // Ad failed to load — do NOT punish player
        console.error('Ad error:', error);
        sdk.game.gameplayStart();
        // Optionally: tell user "ad unavailable, try later"
      },
    });
  } catch (e) {
    sdk.game.gameplayStart();
  }
}
```

### Midgame Ad (full implementation)
```javascript
async function showMidgameAd() {
  sdk.game.gameplayStop();

  try {
    await sdk.ad.requestAd('midgame', {
      adFinished: () => sdk.game.gameplayStart(),
      adError:    () => sdk.game.gameplayStart(),
    });
  } catch (e) {
    sdk.game.gameplayStart();
  }
}
```

### Ad Cooldown (respect ad frequency)
```javascript
// CrazyGames enforces cooldowns server-side, but you should also track locally
// Recommended: midgame ads no more than once every 3 minutes
let lastAdTime = 0;

function canShowMidgameAd() {
  return Date.now() - lastAdTime > 3 * 60 * 1000;
}

async function tryShowMidgameAd() {
  if (!canShowMidgameAd()) return;
  lastAdTime = Date.now();
  await showMidgameAd();
}
```

### Ad Best Practices
- **NEVER** show ads during active gameplay (mid-combat, platforming, etc.)
- **ALWAYS** call `gameplayStop()` before and `gameplayStart()` after
- Rewarded ads: show a clear "Watch ad for reward" button — never auto-play
- Midgame ads: natural breaks only (game over, level transition)
- If ad fails, still let player continue — no punishing ad errors

### Banner Ads (optional)
```javascript
// Create a container div in your HTML:
// <div id="banner-ad"></div>

// Request banner ad
await sdk.ad.requestBannerAd('banner-ad', {
  // Optional: specify size
  // Available: '300x250', '320x50', '728x90', '300x600'
});

// Destroy banner when leaving the screen
sdk.ad.destroyBannerAd('banner-ad');
```

---

## 6. Analytics & Game Events

These signals help CrazyGames' algorithm understand your game.
**They directly impact how much traffic CrazyGames sends you.**

### Required Events

```javascript
// ✅ REQUIRED: Tell SDK when loading starts
sdk.game.loadingStart();

// ✅ REQUIRED: Tell SDK when loading is complete
sdk.game.loadingStop();

// ✅ REQUIRED: When player starts/resumes actual gameplay
sdk.game.gameplayStart();

// ✅ REQUIRED: When gameplay stops (menu, game over, ad, pause)
sdk.game.gameplayStop();
```

### Happy Time (engagement signal)
```javascript
// Call on exciting moments: level complete, high score, boss defeat, win
// This signals engagement to CrazyGames — improves your game ranking
sdk.game.happytime();
```

### Invite Link (social / multiplayer)
```javascript
// Generate a shareable link with custom data
const link = await sdk.game.inviteLink({ roomCode: 'ABC123', mode: 'coop' });
// Returns: "https://crazygames.com/game/your-game?invite=..."

// On game start, check if player followed an invite link:
const inviteData = sdk.game.getInviteLinkParams();
if (inviteData) {
  joinRoom(inviteData.roomCode);
}
```

### System Info (adapt to device capabilities)
```javascript
const info = sdk.device;

// Device type
console.log(info.type); // 'desktop' | 'tablet' | 'phone'

// Screen size
console.log(info.screen.width, info.screen.height);

// User's country
const country = sdk.environment.country; // 'US', 'DE', etc.

// Adjust quality based on device
if (info.type === 'phone') {
  setLowQuality();
}
```

---

## 7. Publishing Requirements

### Technical Checklist

| Requirement | Value | Notes |
|-------------|-------|-------|
| Max total size | 250 MB | Compressed (Gzip/Brotli) |
| Initial download | ≤ 50 MB | What loads before first interaction |
| Mobile initial | ≤ 20 MB | On mobile devices |
| Max files | 1,500 | Count all assets |
| Browsers | Chrome, Edge | Must work flawlessly |
| Mobile | Required | Portrait and/or landscape |
| Context menu | Disabled | Right-click must not show browser menu |

### Disable Context Menu
```javascript
// Add to your main JS or inline script in HTML
document.addEventListener('contextmenu', e => e.preventDefault());
```

### Disable Text Selection
```css
body {
  user-select: none;
  -webkit-user-select: none;
}
```

### Sitelock (auto-handled by SDK)
The SDK automatically restricts the game to CrazyGames domains.
You do NOT need manual sitelock if you use the SDK.

If you want manual sitelock for non-SDK reasons:
```javascript
const ALLOWED = ['crazygames.com', 'localhost', '127.0.0.1'];
const host = window.location.hostname;
if (!ALLOWED.some(d => host.includes(d))) {
  document.body.innerHTML = '<h1>Unauthorized</h1>';
}
```

### File Compression
```bash
# Gzip (widely supported)
gzip -9 index.html js/*.js

# Brotli (better compression, preferred)
brotli -9 index.html js/*.js

# For servers: set Content-Encoding header to match
```

### Submission Steps
1. Zip your game folder (all files, no subdirectory wrapping)
2. Go to https://developer.crazygames.com
3. Click **Submit a game**
4. Upload zip (drag & drop supported)
5. Fill out the form:
   - **Cloud save?** → Yes, using Data Module
   - **In-app purchases?** → No (or Yes + Xsolla if applicable)
   - **Multiplayer?** → No (or Yes + describe)
6. Test in the Preview Environment
7. Submit for review (~1–2 weeks)

### Two-Phase Launch
- **Phase 1 (2 weeks):** Limited traffic, no ads, CrazyGames collects metrics
- **Phase 2:** Full launch with ads if metrics are good
  - Key metrics: avg playtime, conversion to gameplay, retention rate

---

## 8. Hosting & Deployment

### Option A: CrazyGames (primary)
1. Submit via developer portal (see above)
2. CrazyGames hosts the files on their CDN
3. Your game gets a URL: `https://www.crazygames.com/game/your-game-name`

### Option B: Self-Host + CrazyGames Embed
Host on your own server (Netlify, Vercel, GitHub Pages) and submit the URL.
**Requirements:**
- Must be HTTPS
- CORS headers must allow `crazygames.com`
- Files must be publicly accessible

```nginx
# Nginx: add CrazyGames to CORS
add_header 'Access-Control-Allow-Origin' 'https://www.crazygames.com';
```

### Local Development Server
```bash
# Python 3
python -m http.server 8000

# Node.js (npx, no install)
npx serve .

# VS Code: use Live Server extension
# Then open http://localhost:8000
```

> The SDK works on `localhost` — ads show demos, user auth is mocked.

---

## 9. Extending the Template

### Add Audio
```javascript
// js/audio.js
const Audio = (() => {
  const sounds = {};

  return {
    load(name, url) {
      sounds[name] = new Howl({ src: [url] }); // Howler.js recommended
    },
    play(name) {
      if (GameData.settings.sound) sounds[name]?.play();
    },
    playMusic(name) {
      if (GameData.settings.music) sounds[name]?.play();
    },
  };
})();
```

### Add a Leaderboard
CrazyGames does not provide a leaderboard API. Options:

**Option A: Supabase (free tier)**
```javascript
import { createClient } from '@supabase/supabase-js';
const supabase = createClient('YOUR_URL', 'YOUR_ANON_KEY');

async function submitScore(score) {
  const user = await SDK.getUser();
  await supabase.from('scores').insert({
    username : user?.username ?? 'Guest',
    score    : score,
    game     : 'survive10',
  });
}

async function getTopScores() {
  const { data } = await supabase
    .from('scores')
    .select('username, score')
    .order('score', { ascending: false })
    .limit(10);
  return data;
}
```

**Option B: LootLocker (game backend)**
```javascript
// Free leaderboard service with CrazyGames SDK support
// Docs: https://docs.lootlocker.com/
```

### Add In-App Purchases (Xsolla)
CrazyGames uses Xsolla for payments. Enable in developer portal first.

```javascript
// sdk.xsolla is available after SDK.init()

// Get available products
const products = await sdk.xsolla.getProducts();
// Returns: [{ id, name, description, price: { amount, currency } }]

// Trigger purchase
try {
  const result = await sdk.xsolla.purchaseProduct(productId);
  // result.orderId — use to verify on your server
  grantItem(productId);
} catch (e) {
  if (e.code === 'userCancelled') {
    console.log('User cancelled purchase');
  }
}
```

### Add Multiplayer
For real-time multiplayer, use WebSockets + a backend:

```javascript
// Recommended: Colyseus (Node.js game server)
// https://colyseus.io

// Share invite link via CrazyGames SDK
async function createRoom(roomId) {
  const link = await sdk.game.inviteLink({ roomId });
  navigator.clipboard.writeText(link);
}

// Join via invite
const params = sdk.game.getInviteLinkParams();
if (params?.roomId) joinRoom(params.roomId);
```

### Add Mobile Virtual Joystick
```javascript
// js/joystick.js — replace D-Pad with analog joystick
// Library: nipplejs (https://github.com/yoannmoinet/nipplejs)
// <script src="https://cdn.jsdelivr.net/npm/nipplejs@0.10.1/dist/nipplejs.min.js"></script>

const joystick = nipplejs.create({
  zone     : document.getElementById('joystick-zone'),
  mode     : 'static',
  position : { left: '80px', bottom: '80px' },
  color    : 'rgba(0,210,255,0.5)',
});

joystick.on('move', (e, data) => {
  const angle = data.angle.radian;
  const force = Math.min(data.force, 1);
  player.vx = Math.cos(angle) * force * player.speed;
  player.vy = -Math.sin(angle) * force * player.speed;
});
joystick.on('end', () => { player.vx = 0; player.vy = 0; });
```

### Add Achievements
No built-in CrazyGames achievement API — store in Data Module:

```javascript
// In data.js — extend gameData shape:
const defaults = () => ({
  ...
  achievements: [],
});

// In game logic:
function unlockAchievement(id) {
  if (GameData.achievements.includes(id)) return;
  GameData._state.achievements = [...GameData._state.achievements, id];
  GameData.save();
  showAchievementPopup(id);
  SDK.happyTime(); // signal engagement
}
```

### Phaser 3 Integration
If you want to swap the raw canvas game for Phaser:
```html
<script src="https://cdn.jsdelivr.net/npm/phaser@3.80.1/dist/phaser.min.js"></script>
```
```javascript
// Load SDK first, then create Phaser game
await SDK.init();
GameData.load();

const config = {
  type   : Phaser.AUTO,
  width  : window.innerWidth,
  height : window.innerHeight,
  scene  : [BootScene, GameScene, UIScene],
};
const phaserGame = new Phaser.Game(config);

// In your BootScene preload():
SDK.loadingStart();
// load assets...
SDK.loadingStop();
```

---

## 10. Troubleshooting

### SDK does not initialize
- Make sure you're using `http://localhost` NOT `file://`
- SDK script must load before your game scripts
- Check browser console for network errors

### Ads not working
- Ads only work on `localhost` and `crazygames.com`
- Always `await sdk.init()` before calling ad methods
- Always call `gameplayStop()` before an ad
- Never call ads on a button click during active gameplay

### Data not saving
- Check total data size < 1 MB
- `setItem` only accepts strings — always `JSON.stringify`
- Cloud save requires user to be logged in; guests use localStorage

### Game works locally but not on CrazyGames
- Check browser console on preview tool for errors
- Verify all asset paths are relative (not absolute)
- No `localhost` references in code
- CORS must allow CrazyGames domains if self-hosted

### Canvas is wrong size on mobile
```javascript
// Add to resize handler:
function resize() {
  canvas.width  = window.innerWidth;
  canvas.height = window.innerHeight;
  // Re-draw if paused
}
window.addEventListener('resize', resize);
// Also fire on orientation change:
window.addEventListener('orientationchange', () => setTimeout(resize, 150));
```

### Performance on low-end devices
- Target 60 FPS desktop, 30 FPS mobile acceptable
- Cap delta time: `const dt = Math.min(rawDt, 50)` (prevents spiral of death)
- Use `ctx.clearRect` not `canvas.width = canvas.width` (forces layout)
- Object pool for particles/bullets instead of creating/destroying
- Test on a 4 GB RAM Chromebook — CrazyGames baseline device

### SDK Method Quick Reference

```
sdk.init()                        → must be first
sdk.game.loadingStart()           → begin loading
sdk.game.loadingStop()            → loading done
sdk.game.gameplayStart()          → gameplay active
sdk.game.gameplayStop()           → gameplay paused/over
sdk.game.happytime()              → exciting moment
sdk.game.inviteLink(params)       → returns invite URL
sdk.game.getInviteLinkParams()    → returns params or null

sdk.ad.requestAd(type, callbacks) → type: 'rewarded' | 'midgame'
sdk.ad.requestBannerAd(id, opts)  → banner ad
sdk.ad.destroyBannerAd(id)        → remove banner

sdk.user.isUserAccountAvailable   → boolean
sdk.user.getUser()                → Promise<User|null>
sdk.user.showAuthPrompt()         → show login popup
sdk.user.addAuthListener(fn)      → listen for auth changes
sdk.user.getUserToken()           → Promise<string> (for server verify)

sdk.data.getItem(key)             → string | null
sdk.data.setItem(key, value)      → void (throws on limit)
sdk.data.removeItem(key)          → void
sdk.data.clear()                  → void
sdk.data.getAllKeys()             → string[]

sdk.xsolla.getProducts()          → Promise<Product[]>
sdk.xsolla.purchaseProduct(id)    → Promise<{orderId}>

sdk.device.type                   → 'desktop' | 'tablet' | 'phone'
sdk.environment.country           → 'US' | 'DE' | ...
```

---

*Docs based on CrazyGames SDK v3. For latest info: https://docs.crazygames.com*
