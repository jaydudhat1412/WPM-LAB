/* Small shared DOM, formatting, and storage helpers. */

export const $ = (id) => document.getElementById(id);

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => (
    { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
  ));
}

export function el(tag, cls, text) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  return e;
}

export function formatClock(totalSeconds) {
  const m = Math.floor(totalSeconds / 60);
  const s = Math.floor(totalSeconds % 60);
  return `${m}:${s < 10 ? '0' : ''}${s}`;
}

export function capitalize(s) {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function ordinal(n) {
  const v = n % 100;
  if (v >= 11 && v <= 13) return `${n}th`;
  return n + (['th', 'st', 'nd', 'rd'][n % 10] || 'th');
}

export function randInt(a, b) {
  return a + Math.floor(Math.random() * (b - a + 1));
}

export function pick(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

export function lsGet(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw === null ? fallback : JSON.parse(raw);
  } catch (e) {
    return fallback;
  }
}

export function lsSet(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (e) { /* ignore storage errors */ }
}

export function srSay(msg) {
  const s = $('sr-status');
  if (s) s.textContent = msg;
}

let toastTimer = null;
export function toast(msg) {
  const t = $('toast');
  if (!t) return;
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { t.classList.remove('show'); }, 3200);
}

export function setActivePill(container, activeBtn) {
  const buttons = container.querySelectorAll('button');
  for (let i = 0; i < buttons.length; i++) {
    const b = buttons[i];
    const isActive = b === activeBtn;
    b.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    b.classList.toggle('pill-active', isActive);
  }
}

export function addonNames(code) {
  const n = [];
  if (code.indexOf('c') !== -1) n.push('capitals');
  if (code.indexOf('n') !== -1) n.push('numbers');
  if (code.indexOf('p') !== -1) n.push('punctuation');
  return n;
}
