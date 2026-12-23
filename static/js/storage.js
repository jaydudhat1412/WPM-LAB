/* Browser persistence: Settings, daily goals/streaks, personal bests, and history. */

import { lsGet, lsSet } from './utils.js?v=15';

const SETTINGS_KEY = 'tp_settings_v2';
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

const DAYS_KEY = 'tp_days_v1';
export const Days = (() => {
  function key(d) {
    const m = d.getMonth() + 1;
    const day = d.getDate();
    return `${d.getFullYear()}-${m < 10 ? '0' : ''}${m}-${day < 10 ? '0' : ''}${day}`;
  }
  function load() {
    const o = lsGet(DAYS_KEY, {});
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
      const all = load();
      const k = key(new Date());
      const d = entry(all, k);
      const wasMet = !!d.m;
      d.s += Math.max(0, Math.round(seconds));
      d.t += 1;
      if (!d.m && d.s >= Settings.get('goalMin') * 60) d.m = 1;
      all[k] = d;
      const cutoff = key(daysAgo(400));
      Object.keys(all).forEach((kk) => { if (kk < cutoff) delete all[kk]; });
      lsSet(DAYS_KEY, all);
      return { justMet: !wasMet && !!d.m, streak: this.streak() };
    },
    today() { return entry(load(), key(new Date())); },
    streak() {
      const all = load();
      let n = 0;
      let i = 0;
      if (entry(all, key(daysAgo(0))).m) { n = 1; i = 1; } else { i = 1; }
      while (i < 400 && entry(all, key(daysAgo(i))).m) { n++; i++; }
      return n;
    },
    week() {
      const all = load();
      const out = [];
      for (let i = 6; i >= 0; i--) {
        const d = daysAgo(i);
        const e = entry(all, key(d));
        out.push({ label: ['S', 'M', 'T', 'W', 'T', 'F', 'S'][d.getDay()], met: !!e.m, part: e.s > 0, today: i === 0 });
      }
      return out;
    },
  };
})();

const PB_KEY = 'tp_pb_v1';
export const PB = (() => {
  function load() {
    const o = lsGet(PB_KEY, {});
    return (o && typeof o === 'object' && !Array.isArray(o)) ? o : {};
  }
  return {
    key: (duration, difficulty, addons) => `${duration}|${difficulty}|${addons || 'plain'}`,
    get: (k) => Number(load()[k]) || 0,
    submit(k, wpm) {
      const all = load();
      const prev = Number(all[k]) || 0;
      if (wpm > prev && wpm > 0) {
        all[k] = wpm;
        lsSet(PB_KEY, all);
        return { isNew: true, prev };
      }
      return { isNew: false, prev };
    },
  };
})();

const HISTORY_KEY = 'tp_history_v1';
export function loadHistory() {
  const arr = lsGet(HISTORY_KEY, []);
  return Array.isArray(arr) ? arr : [];
}

export function saveHistoryEntry(entry) {
  let arr = loadHistory();
  arr.push(entry);
  if (arr.length > 50) arr = arr.slice(-50);
  lsSet(HISTORY_KEY, arr);
}

export function clearHistory() {
  try { localStorage.removeItem(HISTORY_KEY); } catch (e) { /* ignore */ }
}

export function recentAverageWpm() {
  const h = loadHistory().filter((x) => x && x.mode !== 'online' && Number(x.wpm) > 0).slice(-10);
  if (!h.length) return 0;
  return Math.round(h.reduce((a, x) => a + Number(x.wpm), 0) / h.length);
}
