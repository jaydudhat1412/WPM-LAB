/* Application bootstrap: view switching, theme & sound toggles, keyboard focus. */

import { initBotRace } from './botRace.js';
import { initHistoryView } from './historyView.js';
import { initOnlineRace } from './onlineRace.js';
import { initPractice } from './practice.js';
import { Sound } from './sound.js';
import { Settings } from './storage.js';
import { $, toast } from './utils.js';

const views = {
  test: $('view-test'),
  results: $('view-results'),
  race: $('view-race'),
  online: $('view-online'),
  history: $('view-history'),
};
const navLinks = document.querySelectorAll('[data-nav-view]');
let currentView = 'test';

const practice = initPractice({ showView });
const botRace = initBotRace();
const onlineRace = initOnlineRace();
const historyView = initHistoryView();

function showView(name) {
  currentView = name;
  Object.keys(views).forEach((key) => {
    const v = views[key];
    if (key === name) {
      v.classList.remove('hidden', 'view-visible');
      void v.offsetWidth;
      v.classList.add('view-visible');
    } else {
      v.classList.add('hidden');
      v.classList.remove('view-visible');
    }
  });
  const navName = name === 'results' ? 'test' : name;
  navLinks.forEach((a) => {
    const active = a.getAttribute('data-nav-view') === navName;
    a.setAttribute('aria-current', active ? 'page' : 'false');
    if (a.closest('nav')) a.classList.toggle('pill-active', active);
  });
  if (name === 'test') practice.reposition();
  if (name === 'race') botRace.reposition();
  if (name === 'online') onlineRace.reposition();
  window.scrollTo(0, 0);
}

function goTo(v) {
  if (currentView === 'test' || currentView === 'results') practice.leave();
  if (currentView === 'race') botRace.leave();
  if (currentView === 'online') onlineRace.leave();
  if (v === 'test') practice.enter();
  if (v === 'race') botRace.enter();
  if (v === 'online') onlineRace.enter();
  if (v === 'history') historyView.render();
  showView(v);
  if (v === 'test') practice.focus();
}

navLinks.forEach((a) => {
  a.addEventListener('click', (e) => {
    e.preventDefault();
    goTo(a.getAttribute('data-nav-view'));
  });
});

document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
  const t = e.target;
  const tag = t && t.tagName ? t.tagName.toLowerCase() : '';
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;
  if (tag === 'button' && e.key === ' ') return;
  if (currentView === 'test') practice.focus();
  else if (currentView === 'race' && botRace.isRacing()) botRace.focus();
  else if (currentView === 'online' && onlineRace.isRacing()) onlineRace.focus();
});

const THEME_KEY = 'tp_theme';
function applyTheme(t) {
  document.documentElement.setAttribute('data-theme', t);
  document.documentElement.setAttribute('data-bs-theme', t);
  $('icon-sun').classList.toggle('hidden', t !== 'light');
  $('icon-moon').classList.toggle('hidden', t !== 'dark');
}
(() => {
  let saved = null;
  try { saved = localStorage.getItem(THEME_KEY); } catch (e) { /* ignore */ }
  applyTheme(saved === 'light' || saved === 'dark' ? saved : 'dark');
})();
$('theme-toggle').addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  applyTheme(next);
  try { localStorage.setItem(THEME_KEY, next); } catch (e) { /* ignore */ }
});

function renderSoundButton() {
  const on = Settings.get('sound');
  $('sound-toggle').setAttribute('aria-pressed', on ? 'true' : 'false');
  $('icon-sound-on').classList.toggle('hidden', !on);
  $('icon-sound-off').classList.toggle('hidden', on);
}
$('sound-toggle').addEventListener('click', () => {
  Settings.set('sound', !Settings.get('sound'));
  renderSoundButton();
  if (Settings.get('sound')) { Sound.prime(); Sound.beep(); toast('Sound on'); } else toast('Sound off');
  if (currentView === 'test') practice.focus();
});

renderSoundButton();
practice.enter();
showView('test');
setTimeout(() => { practice.focus(); }, 50);

try {
  const q = new URLSearchParams(window.location.search);
  const rParam = q.get('room');
  if (rParam) {
    const clean = String(rParam).trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    if (clean.length === 4) {
      onlineRace.setRoomCode(clean);
      goTo('online');
    }
  }
} catch (e) { /* ignore */ }

function repositionAll() {
  if (currentView === 'test') practice.reposition();
  if (currentView === 'race') botRace.reposition();
  if (currentView === 'online') onlineRace.reposition();
}
window.addEventListener('resize', repositionAll);
window.addEventListener('load', repositionAll);
if (document.fonts && document.fonts.ready) document.fonts.ready.then(repositionAll);
