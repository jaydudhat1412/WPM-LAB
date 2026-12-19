/* Application bootstrap: multi-page navigation, theme & sound toggles, auth, contact, and keyboard focus. */

import { initAuthView } from './auth.js?v=6';
import { initBotRace } from './botRace.js?v=6';
import { initContactView } from './contact.js?v=6';
import { initHistoryView } from './historyView.js?v=6';
import { initHomeView } from './home.js?v=7';
import { initOnlineRace } from './onlineRace.js?v=6';
import { initPractice } from './practice.js?v=6';
import { Sound } from './sound.js?v=6';
import { Settings } from './storage.js?v=6';
import { $, toast } from './utils.js?v=6';

const views = {
  home: $('view-home'),
  test: $('view-test'),
  results: $('view-results'),
  race: $('view-race'),
  online: $('view-online'),
  history: $('view-history'),
  contact: $('view-contact'),
  login: $('view-login'),
};
const navLinks = document.querySelectorAll('[data-nav-view]');
let currentView = 'home';

const homeView = initHomeView();
const practice = initPractice({ showView });
const botRace = initBotRace();
const onlineRace = initOnlineRace();
const historyView = initHistoryView();
const authView = initAuthView({ showView: goTo });
const contactView = initContactView({ getUser: () => authView.getUser() });

/* ---------- View Navigation ---------- */
function closeMobileNav() {
  const collapseEl = $('mainNavCollapse');
  if (collapseEl && collapseEl.classList.contains('show') && window.bootstrap && window.bootstrap.Collapse) {
    const instance = window.bootstrap.Collapse.getOrCreateInstance(collapseEl);
    instance.hide();
  }
}

function showView(name) {
  currentView = name;

  Object.keys(views).forEach((key) => {
    const viewEl = views[key];
    if (!viewEl) return;
    if (key === name) {
      viewEl.classList.remove('hidden', 'view-visible');
      void viewEl.offsetWidth;
      viewEl.classList.add('view-visible');
    } else {
      viewEl.classList.add('hidden');
      viewEl.classList.remove('view-visible');
    }
  });

  const navName = name === 'results' ? 'test' : name;
  navLinks.forEach((link) => {
    const active = link.getAttribute('data-nav-view') === navName;
    link.setAttribute('aria-current', active ? 'page' : 'false');
    if (link.closest('.nav-dock')) {
      link.classList.toggle('pill-active', active);
    }
  });

  if (name === 'test') practice.reposition();
  if (name === 'race') botRace.reposition();
  if (name === 'online') onlineRace.reposition();
  window.scrollTo(0, 0);
}

function goTo(viewName) {
  if (!views[viewName]) return;
  if (currentView === 'home') homeView.leave();
  if (currentView === 'test' || currentView === 'results') practice.leave();
  if (currentView === 'race') botRace.leave();
  if (currentView === 'online') onlineRace.leave();

  if (viewName === 'home') homeView.enter();
  if (viewName === 'test') practice.enter();
  if (viewName === 'race') botRace.enter();
  if (viewName === 'online') onlineRace.enter();
  if (viewName === 'history') historyView.render();
  if (viewName === 'contact') contactView.enter();
  if (viewName === 'login') authView.enter();

  closeMobileNav();
  showView(viewName);
  if (viewName === 'test') setTimeout(() => practice.focus(), 40);
}

navLinks.forEach((link) => {
  link.addEventListener('click', (e) => {
    e.preventDefault();
    goTo(link.getAttribute('data-nav-view'));
  });
});

/* Auto-focus active typing input when user starts pressing keys */
document.addEventListener('keydown', (e) => {
  if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;
  const target = e.target;
  const tag = target && target.tagName ? target.tagName.toLowerCase() : '';
  if (tag === 'input' || tag === 'textarea' || tag === 'select') return;

  const racingNow =
    (currentView === 'race' && botRace.isRacing()) ||
    (currentView === 'online' && onlineRace.isRacing());

  if (e.key === ' ') {
    if (tag === 'button' && !racingNow) return;
    if (currentView === 'test' || racingNow) e.preventDefault();
  }

  if (currentView === 'test') practice.focus();
  else if (currentView === 'race' && botRace.isRacing()) botRace.focus();
  else if (currentView === 'online' && onlineRace.isRacing()) onlineRace.focus();
});

/* ---------- Theme & Sound Toggles ---------- */
const THEME_KEY = 'tp_theme';

function applyTheme(theme) {
  document.documentElement.setAttribute('data-theme', theme);
  document.documentElement.setAttribute('data-bs-theme', theme);
  $('icon-sun').classList.toggle('hidden', theme !== 'light');
  $('icon-moon').classList.toggle('hidden', theme !== 'dark');
}

(() => {
  let saved = null;
  try {
    saved = localStorage.getItem(THEME_KEY);
  } catch (e) { /* ignore */ }
  applyTheme(saved === 'light' || saved === 'dark' ? saved : 'dark');
})();

$('theme-toggle').addEventListener('click', () => {
  const next = document.documentElement.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
  applyTheme(next);
  try {
    localStorage.setItem(THEME_KEY, next);
  } catch (e) { /* ignore */ }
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
  if (Settings.get('sound')) {
    Sound.prime();
    Sound.beep();
    toast('Sound on');
  } else {
    toast('Sound off');
  }
  if (currentView === 'test') practice.focus();
});

/* ---------- Initial Boot & Invite Link (?room=CODE) ---------- */
renderSoundButton();
homeView.enter();
showView('home');

try {
  const q = new URLSearchParams(window.location.search);
  const roomParam = q.get('room');
  if (roomParam) {
    const clean = String(roomParam).trim().toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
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
if (document.fonts && document.fonts.ready) {
  document.fonts.ready.then(repositionAll);
}
