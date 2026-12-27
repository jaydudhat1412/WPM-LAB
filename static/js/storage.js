/* Storage layer:
 * - Signed-in users: account-scoped browser cache synced with SQLite (/api/user/*).
 * - Guest sessions: browser-only localStorage keys that auto-delete after 15 days.
 */

import { apiFetch } from './api.js?v=18';
import { lsGet, lsSet } from './utils.js?v=18';

export const GUEST_TTL_DAYS = 15;
export const GUEST_TTL_MS = GUEST_TTL_DAYS * 24 * 60 * 60 * 1000;

const SETTINGS_KEY = 'tp_settings_v2';
const GUEST_SESSION_KEY = 'tp_guest_session_v1';
const GUEST_DAYS_KEY = 'tp_guest_days_v1';
const GUEST_PB_KEY = 'tp_guest_pb_v1';
const GUEST_HISTORY_KEY = 'tp_guest_history_v1';

const scope = {
  mode: 'none', // 'none' | 'guest' | 'user'
  userId: null,
  token: '',
};

function removeKey(k) {
  try { localStorage.removeItem(k); } catch (e) { /* ignore */ }
}

function activeKeys() {
  if (scope.mode === 'guest') {
    return {
      days: GUEST_DAYS_KEY,
      pb: GUEST_PB_KEY,
      history: GUEST_HISTORY_KEY,
    };
  }
  if (scope.mode === 'user' && scope.userId !== null && scope.userId !== undefined) {
    const prefix = `tp_u_${scope.userId}_`;
    return {
      days: `${prefix}days_v1`,
      pb: `${prefix}pb_v1`,
      history: `${prefix}history_v1`,
    };
  }
  return null;
}

/* ---------- Guest 15-Day Browser Session & Auto-Delete ---------- */
export function clearGuestData() {
  removeKey(GUEST_SESSION_KEY);
  removeKey(GUEST_DAYS_KEY);
  removeKey(GUEST_PB_KEY);
  removeKey(GUEST_HISTORY_KEY);
  if (scope.mode === 'guest') {
    scope.mode = 'none';
    scope.userId = null;
    scope.token = '';
  }
}

export function pruneExpiredGuest() {
  const raw = lsGet(GUEST_SESSION_KEY, null);
  if (!raw || typeof raw !== 'object') return false;
  const expiresAt = Number(raw.expiresAt) || 0;
  if (!expiresAt || Date.now() >= expiresAt) {
    clearGuestData();
    return true;
  }
  return false;
}

export function getGuestSession() {
  if (pruneExpiredGuest()) return null;
  const raw = lsGet(GUEST_SESSION_KEY, null);
  if (!raw || typeof raw !== 'object' || !raw.name) return null;
  return {
    name: String(raw.name).slice(0, 14),
    createdAt: Number(raw.createdAt) || Date.now(),
    expiresAt: Number(raw.expiresAt) || (Date.now() + GUEST_TTL_MS),
    guest: true,
  };
}

export function startGuestSession(name) {
  clearGuestData();
  const now = Date.now();
  const cleanName = String(name || 'Guest').replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 14) || 'Guest';
  const session = {
    name: cleanName,
    createdAt: now,
    expiresAt: now + GUEST_TTL_MS,
  };
  lsSet(GUEST_SESSION_KEY, session);
  scope.mode = 'guest';
  scope.userId = null;
  scope.token = '';
  return { ...session, guest: true };
}

export function configureStorageMode({ mode = 'none', userId = null, token = '' } = {}) {
  if (mode === 'guest') {
    if (!getGuestSession()) {
      scope.mode = 'none';
      scope.userId = null;
      scope.token = '';
      return false;
    }
    scope.mode = 'guest';
    scope.userId = null;
    scope.token = '';
    return true;
  }
  if (mode === 'user' && userId !== null && userId !== undefined) {
    scope.mode = 'user';
    scope.userId = String(userId);
    scope.token = token || '';
    return true;
  }
  scope.mode = 'none';
  scope.userId = null;
  scope.token = '';
  return false;
}

export function getStorageMode() {
  if (scope.mode === 'guest' && pruneExpiredGuest()) {
    return 'none';
  }
  return scope.mode;
}

export function hydrateUserData({ history = [], days = {}, pbs = {} } = {}) {
  if (scope.mode !== 'user') return;
  const keys = activeKeys();
  if (!keys) return;
  if (Array.isArray(history)) lsSet(keys.history, history.slice(-50));
  if (days && typeof days === 'object' && !Array.isArray(days)) lsSet(keys.days, days);
  if (pbs && typeof pbs === 'object' && !Array.isArray(pbs)) lsSet(keys.pb, pbs);
}

/* ---------- Settings ---------- */
export const Settings = (() => {
  const DEFAULTS = {
    duration: 60, difficulty: 'medium',
    caps: false, nums: false, punct: false,
    sound: false, goalMin: 5, name: '', server: '',
  };
  let data = {};
  function sanitize(raw) {
    const o = {};
    const r = (raw && typeof raw === 'object') ? raw : {};
    o.duration = [15, 30, 60, 120].indexOf(r.duration) !== -1 ? r.duration : DEFAULTS.duration;
    o.difficulty = ['easy', 'medium', 'hard'].indexOf(r.difficulty) !== -1 ? r.difficulty : DEFAULTS.difficulty;
    o.caps = r.caps === true;
    o.nums = r.nums === true;
    o.punct = r.punct === true;
    o.sound = r.sound === true;
    o.goalMin = [5, 10, 15, 30].indexOf(r.goalMin) !== -1 ? r.goalMin : DEFAULTS.goalMin;
    o.name = typeof r.name === 'string' ? r.name.slice(0, 14) : '';
    o.server = typeof r.server === 'string' ? r.server.slice(0, 200) : '';
    return o;
  }
  data = sanitize(lsGet(SETTINGS_KEY, null));
  return {
    get: (k) => data[k],
    set: (k, v) => { data[k] = v; data = sanitize(data); lsSet(SETTINGS_KEY, data); },
  };
})();

export function addonCode() {
  return (Settings.get('caps') ? 'c' : '') + (Settings.get('nums') ? 'n' : '') + (Settings.get('punct') ? 'p' : '');
}

/* ---------- Daily Goal & Streaks ---------- */
function todayDayKey(d = new Date()) {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return `${d.getFullYear()}-${m < 10 ? '0' : ''}${m}-${day < 10 ? '0' : ''}${day}`;
}

export const Days = (() => {
  function load() {
    if (getStorageMode() === 'none') return {};
    const keys = activeKeys();
    if (!keys) return {};
    const o = lsGet(keys.days, {});
    return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
  }
  function daysAgo(n) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - n);
    return d;
  }
  function entry(all, k) {
    const e = all[k];
    if (!e || typeof e !== 'object') return { s: 0, t: 0, m: 0 };
    return { s: Number(e.s) || 0, t: Number(e.t) || 0, m: e.m ? 1 : 0 };
  }
  return {
    add(seconds) {
      if (getStorageMode() === 'none') return { justMet: false, streak: 0 };
      const keys = activeKeys();
      if (!keys) return { justMet: false, streak: 0 };
      const all = load();
      const k = todayDayKey(new Date());
      const d = entry(all, k);
      const wasMet = !!d.m;
      d.s += Math.max(0, Math.round(seconds));
      d.t += 1;
      if (!d.m && d.s >= Settings.get('goalMin') * 60) d.m = 1;
      all[k] = d;
      const cutoff = todayDayKey(daysAgo(400));
      Object.keys(all).forEach((kk) => { if (kk < cutoff) delete all[kk]; });
      lsSet(keys.days, all);
      return { justMet: !wasMet && !!d.m, streak: this.streak() };
    },
    today() { return entry(load(), todayDayKey(new Date())); },
    streak() {
      const all = load();
      let n = 0;
      let i = 0;
      if (entry(all, todayDayKey(daysAgo(0))).m) { n = 1; i = 1; } else { i = 1; }
      while (i < 400 && entry(all, todayDayKey(daysAgo(i))).m) { n++; i++; }
      return n;
    },
    week() {
      const all = load();
      const out = [];
      for (let i = 6; i >= 0; i--) {
        const d = daysAgo(i);
        const e = entry(all, todayDayKey(d));
        out.push({ label: ['S', 'M', 'T', 'W', 'T', 'F', 'S'][d.getDay()], met: !!e.m, part: e.s > 0, today: i === 0 });
      }
      return out;
    },
  };
})();

/* ---------- Personal Bests ---------- */
export const PB = (() => {
  function load() {
    if (getStorageMode() === 'none') return {};
    const keys = activeKeys();
    if (!keys) return {};
    const o = lsGet(keys.pb, {});
    return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
  }
  return {
    key: (duration, difficulty, addons) => `${duration}|${difficulty}|${addons || 'plain'}`,
    get: (k) => Number(load()[k]) || 0,
    submit(k, wpm) {
      if (getStorageMode() === 'none') return { isNew: false, prev: 0 };
      const keys = activeKeys();
      if (!keys) return { isNew: false, prev: 0 };
      const all = load();
      const prev = Number(all[k]) || 0;
      if (wpm > prev && wpm > 0) {
        all[k] = wpm;
        lsSet(keys.pb, all);
        return { isNew: true, prev };
      }
      return { isNew: false, prev };
    },
  };
})();

/* ---------- History (SQLite for signed-in users, 15-day browser for guests) ---------- */
export function loadHistory() {
  if (getStorageMode() === 'none') return [];
  const keys = activeKeys();
  if (!keys) return [];
  const arr = lsGet(keys.history, []);
  return Array.isArray(arr) ? arr : [];
}

export function saveHistoryEntry(entry) {
  const mode = getStorageMode();
  if (mode === 'none') return;
  const keys = activeKeys();
  if (!keys) return;

  let arr = loadHistory();
  arr.push(entry);
  if (arr.length > 50) arr = arr.slice(-50);
  lsSet(keys.history, arr);

  // Guest data NEVER touches the database — browser only for 15 days.
  if (mode === 'user' && scope.token) {
    const activeToken = scope.token;
    const entryCopy = { ...entry };
    const pbKey = entry.mode === 'practice'
      ? PB.key(entry.duration, entry.difficulty, entry.addons)
      : '';
    const dayKey = todayDayKey(new Date());

    queueMicrotask(() => {
      if (scope.mode !== 'user' || scope.token !== activeToken) return;
      apiFetch('/api/user/history', {
        method: 'POST',
        token: activeToken,
        body: {
          entry: entryCopy,
          dayKey,
          day: Days.today(),
          pbKey,
          pbWpm: pbKey ? PB.get(pbKey) : 0,
        },
      }).catch(() => { /* keep cached copy if server/DB is temporarily offline */ });
    });
  }
}

export function clearHistory() {
  const mode = getStorageMode();
  const keys = activeKeys();
  if (keys) removeKey(keys.history);

  if (mode === 'user' && scope.token) {
    apiFetch('/api/user/history', {
      method: 'DELETE',
      token: scope.token,
    }).catch(() => { /* ignore offline clear */ });
  }
}

export function recentAverageWpm() {
  const h = loadHistory().filter((x) => x && x.mode !== 'online' && Number(x.wpm) > 0).slice(-10);
  if (!h.length) return 0;
  return Math.round(h.reduce((a, x) => a + Number(x.wpm), 0) / h.length);
}
