# WPM LAB — Developer Guide

WPM LAB is a full typing-speed web application with a landing page, timed solo practice, animated AI bot races, real-time WebSocket multiplayer races, progress history/charts, a Contact Us page, and Login/Register accounts backed by **SQLite** (plus a **15-day browser-only Guest mode**).

---

## Tech Stack (Strict)

- **Frontend:** HTML5, CSS3, **Bootstrap 5.3.3** (navbar collapse, responsive grid, FAQ accordion), Vanilla **JavaScript ES Modules**
- **Backend:** **Python 3.11+**, **FastAPI**, **Uvicorn**, **WebSockets**, built-in **`sqlite3`**
- **Browser APIs:** `localStorage`, Web Audio API, `ResizeObserver`, `requestAnimationFrame`, `Fetch API`, `WebSocket API`
- **Tests:** `pytest` + FastAPI `TestClient`
- **Images:** 6 custom editorial 3D images in `static/images/`

---

## Project Folder Structure

```text
WPM-LAB-main/
├── main.py                  # FastAPI entry point, CORS, no-store cache middleware, routers
├── config.py                # Central tuning constants & DB_PATH
├── db.py                    # SQLite connection helper & table schema init
├── wpm_lab.db               # Local SQLite database (auto-created, gitignored)
├── race_manager.py          # Multiplayer Room/Player state & WebSocket (/ws) handler
├── words.py                 # Server-side word pools & shared passage generator
├── build_static.py          # Builds ./dist for static hosting with injected WS URL
├── render.yaml              # Render Blueprint (static frontend + Python API backend)
├── requirements.txt         # FastAPI & Uvicorn dependencies
├── routes/
│   ├── api.py               # REST API: auth, user stats & contact messages (SQLite)
│   └── pages.py             # Serves index.html (with tp-server="on") & /health
├── static/
│   ├── index.html           # All 8 SPA views, navbar, footer, Bootstrap 5 bundle
│   ├── css/styles.css       # Theme tokens, components, cliff animations, mobile rules
│   ├── images/              # 6 bespoke JPGs (hero, 3 modes, contact banner, login art)
│   └── js/
│       ├── main.js          # App bootstrap, view router, theme/sound toggles, hotkeys
│       ├── api.js           # Resolves API base URL & wraps fetch()
│       ├── home.js          # Live user stats strip on Home page
│       ├── contact.js       # Contact form validation, API POST & offline outbox
│       ├── auth.js          # Login/Register, session check, navbar profile sync
│       ├── practice.js      # Timed typing tests, daily goals, results view
│       ├── typer.js         # Core typing engine (highlighting, caret, strict mode)
│       ├── botRace.js       # Solo race vs 4 adaptive AI climbers
│       ├── onlineRace.js    # Live WebSocket race client (lobby, arena, results)
│       ├── cliff.js         # Animated SVG cartoon climbers, ropes, countdowns, standings
│       ├── words.js         # Client-side word pools & paragraph generator
│       ├── storage.js       # localStorage wrapper (settings, streaks, PB, history)
│       ├── charts.js        # Hand-drawn SVG line chart with gradient fill
│       ├── historyView.js   # History stats, chart, and table rendering
│       ├── sound.js         # Synthesized Web Audio sound effects
│       └── utils.js         # DOM helpers, escaping, ordinal, toast, safe localStorage
└── tests/
    └── test_server.py       # Smoke & integration tests (REST API, WS, static build)
```

---

## Part 1 — Architecture & Render Static/API Split

### Concept
Hosting a Python app on a free Web Service puts it to sleep when idle, which shows a slow wake-up screen on first visit. To load the website **instantly**, WPM LAB splits into two services in `render.yaml`:
1. **`wpm-lab`** (Static Site): Built by `python build_static.py` into `dist/`. Always instant.
2. **`wpm-lab-api`** (Python FastAPI Web Service): Serves `/ws`, `/api/*`, and `/health`.

When run locally (`python main.py`), one FastAPI process serves everything together and sets `<meta name="tp-server" content="on">`.

### Key Code

**`main.py` — Middleware & Routers:**
```python
app.add_middleware(
    CORSMiddleware,
    allow_origins=list(ALLOWED_ORIGINS) if ALLOWED_ORIGINS else ["*"],
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

@app.middleware("http")
async def disable_static_cache(request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/static/"):
        response.headers["Cache-Control"] = "no-store"
    return response

app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")
app.include_router(pages_router)
app.include_router(api_router)
app.include_router(race_router)
```

**Why `disable_static_cache`?**
Browsers aggressively cache ES module files (e.g., `typer.js`, `cliff.js`). Sending `Cache-Control: no-store` on `/static/` plus version query strings (`?v=6` on JS, `?v=7` on `styles.css`) guarantees users always get fresh updates.

**`config.py` — Central Constants:**
```python
BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"
DB_PATH = Path(os.environ.get("DB_PATH", str(BASE_DIR / "wpm_lab.db")))

MAX_PLAYERS = 5
COUNTDOWN = 1.8
PASSAGE_WORDS = 25
MAX_CPS = 28.0        # anti-cheat cap (~340 WPM)
RATE_PER_SEC = 40     # WebSocket rate limit per connection
```

**`build_static.py` — Injecting the WebSocket URL:**
`normalize_ws_url()` handles raw hostnames (`wpm-lab-api` → `wss://wpm-lab-api.onrender.com/ws`), `https://`, `http://`, and `localhost`, then replaces `<meta name="tp-ws-url" content="">` inside `dist/index.html`.

**`render.yaml`:**
Uses `envVarKey: RENDER_EXTERNAL_URL` (not `property: host`, which returns an internal non-routable service name) so the frontend receives the real public HTTPS URL.

---

## Part 2 — Single-Page View Routing, Themes & Bootstrap 5 Shell

### Concept
All 8 pages live as `<section id="view-..." class="view hidden">` blocks in `static/index.html`:
- `view-home`, `view-test`, `view-results`, `view-race`, `view-online`, `view-history`, `view-contact`, `view-login`

Any link or button with `data-nav-view="<name>"` switches views instantly without a full page reload, cleans up any active timer/WebSocket from the old view, collapses the mobile navbar, and triggers the fade-up CSS transition.

### Key Code (`static/js/main.js`)
```javascript
function showView(name) {
  currentView = name;
  Object.keys(views).forEach((key) => {
    const viewEl = views[key];
    if (!viewEl) return;
    if (key === name) {
      viewEl.classList.remove('hidden', 'view-visible');
      void viewEl.offsetWidth; // restart CSS transition cleanly
      viewEl.classList.add('view-visible');
    } else {
      viewEl.classList.add('hidden');
      viewEl.classList.remove('view-visible');
    }
  });
  // update active pill & aria-current="page"
}

function goTo(viewName) {
  if (!views[viewName]) return;
  if (currentView === 'test' || currentView === 'results') practice.leave();
  if (currentView === 'race') botRace.leave();
  if (currentView === 'online') onlineRace.leave();
  // call enter()/render() for destination view
  closeMobileNav();
  showView(viewName);
}
```

### Theme Switching
CSS custom properties (`--bg`, `--surface`, `--ink`, `--accent`, `--good`, `--bad`) are defined on `:root` (light) and `:root[data-theme="dark"]` (dark). `applyTheme()` sets both `data-theme` (custom CSS) and `data-bs-theme` (Bootstrap 5 components) and saves the choice in `localStorage` under `tp_theme`.

### Spacebar Focus Guard (`static/js/main.js`)
When a user presses any printable key outside an `<input>`/`<textarea>`, `main.js` auto-focuses the active typing input—except when pressing `Space` on a focused `<button>` outside an active race, so buttons still work normally with the keyboard.

---

## Part 3 — Mobile-First Responsive Design & Image Framing

### Concepts Used
1. **`overflow-x: clip` instead of `overflow-x: hidden`** on `html, body` so `sticky-top` header pinning works reliably on mobile browsers without allowing horizontal scroll.
2. **Matching image aspect ratios instead of blind cropping:**
   - `hero-typing.jpg` (`1344×756`, `16:9`) & `contact-banner.jpg` (`1344×756`, `16:9`): On desktop (`>= 768px`) they sit as full-bleed backgrounds behind left-aligned text; on mobile (`< 768px`) `.hero-card` and `.page-banner` stack vertically so the full `16:9` artwork displays clearly at the top with a smooth bottom fade into `#0A0E16`, and the text sits cleanly underneath.
   - `login-art.jpg` (`864×1152`, `3:4` portrait): Uses `object-position: center 28%` and `aspect-ratio: 4 / 3` on mobile/tablet so the summit beacon and aurora stay visible instead of getting cropped off.
   - `mode-*.jpg` (`1152×864`, `4:3`): Exact `aspect-ratio: 4 / 3` match inside `.mode-card-media` at every screen size.
3. **Orphan-free responsive mobile navbar grid (`.nav-dock`):**
   - Desktop (`>= 992px`): horizontal single-row flex pill dock.
   - Tablet (`576px–991px`): `3-column` CSS grid (`6` visible items → 2 clean rows of 3).
   - Phone (`< 576px`): `2-column` CSS grid (`6` items + `.nav-pill-account` spanning `grid-column: 1 / -1`).
4. **Compact mobile controls & touch ergonomics:**
   - `font-size: 16px` on `.field` below `768px` prevents iOS Safari auto-zoom on input focus.
   - `@media (hover: hover)` wraps card lift/zoom transitions so touch taps don't leave cards stuck hovered.
   - `#race-length-pills` turns into a 3-column grid stacking title + word count vertically on `< 576px`.
   - `#duration-pills`, `#difficulty-pills`, `.auth-tabs-group`, and `.hero-actions` expand evenly to full width on small phones.
   - `.cliff` tightens padding, altitude ruler width, climber token size (`--tok: 30px` at `< 576px`, `26px` at `< 375px`), and font sizes so all 5 climbing lanes fit cleanly on a 360px screen.
   - `.standing` drops the redundant percentage column on `< 576px` so player names and WPM stay readable.
   - `.typing-card` drops padding from `p-4` to `p-3` on xs phones, and `.typing-viewport` uses `clamp(0.95rem, 0.95vw + 0.72rem, 1.48rem)` for comfortable line length.

### Example CSS (`static/css/styles.css`)
```css
@media (max-width: 767.98px) {
  .hero-card {
    flex-direction: column;
    align-items: stretch;
    min-height: 0;
  }
  .hero-bg-img {
    position: relative;
    height: auto;
    aspect-ratio: 16 / 9;
    object-position: 60% center;
    opacity: 1;
  }
  .hero-scrim {
    inset: 0 0 auto 0;
    height: auto;
    aspect-ratio: 16 / 9;
    background: linear-gradient(
      to bottom,
      rgba(10, 14, 22, 0.04) 0%,
      rgba(10, 14, 22, 0.18) 60%,
      #0A0E16 100%
    );
  }
  .hero-content { background: #0A0E16; }
}
```
> **Important CSS Cascade Rule:** All `@media (max-width: ...)` responsive overrides live at the **end** of `styles.css` (right before `prefers-reduced-motion`) so they override base rules of equal specificity.

---

## Part 4 — Automatic Word & Paragraph Generator

### Concept
Both the frontend (`static/js/words.js`, used by Practice and Bot Race) and backend (`words.py`, used by Online Race so every player gets the exact same passage from the server) store categorized word pools: `easy`, `medium`, and `hard`. Race modes use `'mixed'` (`easy` + `medium`).

`buildText(options)` picks words randomly while avoiding repeating the last two words (`last` and `beforeLast`), and optionally applies capitals, numbers, and punctuation add-ons in Practice mode.

---

## Part 5 — Live Typing Engine (`static/js/typer.js`)

### Concept
Instead of letting users type directly inside a visible `<textarea>`, WPM LAB renders every character of the target paragraph as its own `<span class="ch">`:
- Untyped character → `.ch` (muted gray)
- Correct character → `.ch.correct` (crisp foreground ink)
- Wrong character → `.ch.incorrect` (red text, tinted red background, red underline)

Keystrokes are captured by a hidden `<input>` (`.visually-hidden`) with `paste`, `drop`, and `cut` blocked.

### Custom Caret & Smooth 3-Line Viewport
`position(len)` measures the active `<span class="ch">` via `getBoundingClientRect()` relative to `#typing-text` and positions `#caret` with `transform: translate(x, y)`. `autoScroll(y)` keeps the active line centered inside the 3-line viewport (`height: calc(1.98em * 3)`). A `ResizeObserver` repositions the caret automatically on screen rotation or resize.

### Two Typing Modes
1. **Standard Mode (Practice):** Full string diff against `t.target` on every `input` event; users can `Backspace` and correct mistakes.
2. **Strict Correct-Only Mode (`strictCorrect: true`, Bot Race & Online Race):** Handled directly inside `keydown` for zero latency:
   - Wrong key increments `t.wrong`, flashes the current character red (`.ch.incorrect`), triggers error sound + climber shake (`slip`), and **does not advance `t.prefix`**.
   - Right key advances `t.prefix` immediately and moves the climber forward.
   - `Backspace` is ignored because wrong characters never enter the buffer.

```javascript
if (strictCorrect) {
  if (e.key === 'Backspace') { e.preventDefault(); return; }
  if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && e.key.length === 1) {
    e.preventDefault();
    processStrictChars(e.key);
    return;
  }
}
```

---

## Part 6 — Practice Mode, Storage, Charts & Sound

- **WPM formula (`practice.js`):** Standard typing formula — 5 characters = 1 word:
  `netWpm = Math.round((finalCorrect / 5) / (elapsedSeconds / 60))`
- **Consistency:** Coefficient-of-variation style score derived from per-second instantaneous WPM samples (`P.instSamples`).
- **Browser Storage (`storage.js`):** Stores everything private to the player inside `localStorage`:
  - `tp_settings_v2`: duration, difficulty, add-ons (`caps`, `nums`, `punct`), sound toggle, daily goal minutes, saved player name
  - `tp_days_v1`: daily typing seconds & streak tracking across 7-day dots
  - Personal bests (`PB`) keyed by `duration + difficulty + addonCode`
  - Test/race history array rendered in `historyView.js`
- **Charts (`charts.js`):** Hand-drawn responsive SVG `<polyline>` + gradient `<polygon>` area chart with `viewBox="0 0 720 220"` and unique gradient IDs (`wpm-area-${chartSeq}`).
- **Sound (`sound.js`):** Zero audio files! Synthesizes key clicks, error buzzes, countdown beeps, finish chords, and personal best fanfares using `AudioContext` oscillators and gain envelopes.

---

## Part 7 — Animated Cartoon Climbers & Bot Race

### Cartoon SVG Climbers (`static/js/cliff.js`)
Each racer is an inline `<svg viewBox="0 0 48 54">` with separate `<g>` groups for `.climber-body`, `.arm-l`, `.arm-r`, `.leg-l`, `.leg-r`, and `.surge-flame`. Progress is controlled through a single CSS custom property `--p` (from `0.0000` to `1.0000`):

```css
.climber {
  transform: translateY(calc(var(--p, 0) * (var(--lane-h) - var(--tok)) * -1));
  transition: transform 45ms linear;
}
.lane-rope {
  height: calc(var(--p, 0) * (var(--lane-h) - var(--tok)) + 16px);
}
```
- While climbing → `.is-climbing` triggers bobbing arm/leg keyframes.
- 8+ correct streak → `.surge` lights up the rocket flame and glow.
- Wrong key → `.slip` shakes `.climber-svg` (animated on the child SVG so it doesn't conflict with the parent `translateY`!).
- Leader automatically wears a floating crown emoji (`.crown`).
- Finishing sets `.celebrating`, adds the placement badge (`1st`, `2nd`, ...), and locks progress at `100%` so the character reaches the summit right when the final letter is typed.

### Bot Race Balancing (`static/js/botRace.js`)
- Shared word counts: **25** (Short), **40** (Medium), **50** (Long).
- Bot base WPM adapts to your recent average WPM (defaulting to **40 WPM** if you have no history):
  ```javascript
  const SPEED = { relaxed: 0.68, even: 0.88, fierce: 1.08 };
  const mults = [0.74, 0.86, 0.96, 1.04];
  ```
- Smooth bot pacing uses `requestAnimationFrame`, delta-time (`dt`), slight random speed drift, and occasional brief stumbles.

---

## Part 8 — Real-Time Online Multiplayer (`race_manager.py` & `onlineRace.js`)

### Concept
Up to **5 players** join either a **Quick race** (public auto-starting lobby) or a **Private room** (4-letter code, shareable `?room=CODE` invite URL). The server creates one shared **25-word** passage (`PASSAGE_WORDS = 25`), synchronizes the countdown, relays progress updates, verifies anti-cheat bounds (`MAX_CPS = 28.0`), and broadcasts final standings.

### WebSocket Flow
1. Client connects to `/ws` (`wss://` on HTTPS, `ws://` on localhost).
2. Server replies `{ "type": "welcome", "id": "<hex>" }`.
3. Client sends `{ "type": "hello", "name": "..." }` and one of `quick`, `create`, or `join` (with `code`).
4. Server broadcasts `room` snapshots whenever players join/leave.
5. Countdown begins → server sends `start` with `{ text, players }`.
6. During the race, client sends throttled `progress` (`pos`) updates (every ~35–45ms while typing) and `finish` when done.
7. Server broadcasts batched `progress`, individual `finished`, and final `results`.

### Safety Built Into `race_manager.py`
- Player names stripped to `[A-Za-z0-9 _-]` (max 14 chars).
- Token-bucket rate limiter (`RATE_PER_SEC = 40` messages/sec per socket).
- Connection/room caps (`MAX_CONNECTIONS = 1000`, `MAX_ROOMS = 300`, `MSG_LIMIT = 4000`).
- `warmBackend()` sends a silent `/health` fetch when opening the Online tab on static hosting to wake up a sleeping Render free-tier backend early.

---

## Part 9 — Home, Contact Us & Login Pages

- **Home (`home.js`):** Displays hero CTA, live metric strip pulled from `localStorage` (Best WPM, Average WPM, Tests Completed, Daily Streak), 3 showcase mode cards with bespoke art, feature grid, 3-step overview, and bottom CTA banner.
- **Contact Us (`contact.js`):** Validates name/email/message client-side, tracks live character count (`0 / 2000`), pre-fills fields from the signed-in user, posts JSON to `POST /api/contact`, and falls back gracefully to saving in `localStorage` (`tp_contact_outbox_v1`) if the backend is offline.
- **Login / Register (`auth.js`):** Split-screen artwork + forms with Show/Hide password toggles, tab switcher (`Sign in` / `Create account`), silent startup session check (`GET /api/auth/me`), auto-sync of display name into Settings for Online Races, navbar profile pill/avatar update, and a signed-in profile summary card showing live best WPM, test count, and streak.
- **API Helper (`api.js`):**
  - If `tp-server="on"` (running locally via `python main.py`), uses relative `/api/...`.
  - Otherwise converts `tp-ws-url` (`wss://.../ws` → `https://...`) so static deployments talk to the FastAPI backend seamlessly.

---

## Part 10 — Backend REST API & SQLite Database (`db.py` & `routes/api.py`)

### Database Schema (`wpm_lab.db`)
`db.init_db()` creates 6 SQLite tables automatically with foreign keys enabled (`PRAGMA foreign_keys = ON`):
- **`users`**: `id`, `name`, `email` (`UNIQUE`), `pw_salt`, `pw_hash`, `created_at`
- **`sessions`**: `token_hash` (`PRIMARY KEY`, SHA-256 of bearer token), `user_id` (`FK → users.id`), `created_at`
- **`typing_history`**: saved tests & races for signed-in users
- **`daily_progress`**: per-day practice seconds, test count, and goal completion
- **`personal_bests`**: per-user best WPM per mode/setting key
- **`contact_messages`**: `id`, `name`, `email`, `topic`, `message`, `created_at`

> **Guest mode** never writes to SQLite — guest session & stats stay only in the browser (`tp_guest_*`) and auto-delete after **15 days**.

### Endpoints
| Method & Path | Purpose | Status Codes |
| --- | --- | --- |
| `POST /api/auth/register` | Create account & issue Bearer token | `201`, `400`, `409` |
| `POST /api/auth/login` | Verify password & issue Bearer token | `200`, `400`, `401` |
| `GET /api/auth/me` | Return current user from Bearer token | `200`, `401` |
| `POST /api/auth/logout` | Delete session row | `200` |
| `POST /api/contact` | Validate & save Contact Us message | `201`, `400` |
| `GET /health` | Server health, room & connection counts | `200` |

### Security Practices
- Passwords hashed with **`hashlib.scrypt`** (`n=2**14, r=8, p=1`) + random 16-byte per-user salt.
- Constant-time hash comparison via **`hmac.compare_digest`**.
- Session tokens generated with `secrets.token_urlsafe(32)`; only their **SHA-256 hash** is stored in SQLite.
- Parameterized SQL queries (`?` placeholders) prevent SQL injection.
- **Render Note:** SQLite needs zero setup locally and runs on Render too, though Render's free tier has an ephemeral filesystem (data resets on redeploy/restart).

### Inspecting `wpm_lab.db` Locally
```powershell
python -c "import sqlite3; c=sqlite3.connect('wpm_lab.db'); print(list(c.execute('SELECT id, name, email FROM users'))); print(list(c.execute('SELECT id, mode, wpm, accuracy FROM typing_history')))"
```

---

## Part 11 — Running Locally, Testing & Git Workflow

### Run Locally
```powershell
pip install -r requirements.txt
python main.py
# Opens http://localhost:8000
```

### Run Automated Tests
```powershell
$env:PYTHONDONTWRITEBYTECODE="1"
python -m pytest -p no:cacheprovider tests/test_server.py -v
```
Tests verify:
1. `/` serves HTML with `tp-server="on"`, Bootstrap 5, all 7 main view IDs, and zero forbidden frameworks.
2. `/health` returns CORS header and counts.
3. Every JS, CSS, and JPG asset returns `200 OK`.
4. Full register → duplicate check → `/me` → bad/good login → `GET/POST/DELETE /api/user/*` → logout → contact validation/save flow on a real temporary SQLite DB (`tmp_path`).
5. WebSocket private room create & join flow.
6. `build_static.py` URL normalization & `<meta name="tp-ws-url">` injection.

### Keeping Private/Generated Files Out of GitHub
- `.gitignore` excludes `.env`, `*.db`, `*.sqlite3`, `dist/`, `__pycache__/`, and `.pytest_cache/`, so local secrets and build artifacts stay out of version control.
