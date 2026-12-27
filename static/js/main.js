/* Application bootstrap: multi-page navigation, theme & sound toggles, auth, contact, and keyboard focus. */

import { initAuthView } from './auth.js?v=18';
import { initBotRace } from './botRace.js?v=18';
import { initContactView } from './contact.js?v=18';
import { initHistoryView } from './historyView.js?v=18';
import { initHomeView } from './home.js?v=18';
import { initOnlineRace } from './onlineRace.js?v=18';
import { initPractice } from './practice.js?v=18';
import { Sound } from './sound.js?v=18';
import { Settings } from './storage.js?v=18';
import { $, toast } from './utils.js?v=18';

const PROTECTED_VIEWS = {
  test: 'Practice',
  race: 'Bot Race',
  online: 'Online Multiplayer',
  history: 'History',
};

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
const historyView = initHistoryView({ getUser: () => authView.getUser() });
const authView = initAuthView({
  showView: goTo,
  onSessionChange: () => {
    if (currentView === 'home') homeView.render();
    if (currentView === 'history') historyView.render();
  },
});
const contactView = initContactView({ getUser: () => authView.getUser() });

/* ---------- View Navigation ---------- */
function closeMobileNav() {
  const collapseEl = $('mainNavCollapse');
  if (collapseEl && collapseEl.classList.contains('show') && window.bootstrap && window.bootstrap.Collapse) {
    const instance = window.bootstrap.Collapse.getOrCreateInstance(collapseEl);
    instance.hide();
  }
}

const homeHeroBand = $('home-hero-band');

/* ---------- Scroll-Reveal Animations (progressive enhancement) ---------- */
const REVEAL_SELECTOR = [
  '.ledger-strip',
  '.demo-strip',
  '.mode-card',
  '.feature-item',
  '.rank-card',
  '.step-card',
  '.cta-banner',
  '.contact-banner-css',
  '.auth-shell-css',
].join(', ');

const prefersReducedMotion =
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let revealObserver = null;

function revealVisibleIn(container) {
  if (!container) return;
  const vh = window.innerHeight || document.documentElement.clientHeight || 800;
  container.querySelectorAll('.reveal-init:not(.is-visible)').forEach((node) => {
    const rect = node.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return;
    if (rect.top < vh * 0.96) node.classList.add('is-visible');
  });
}

function initScrollReveals() {
  if (prefersReducedMotion || !('IntersectionObserver' in window)) return;

  const nodes = Array.from(document.querySelectorAll(REVEAL_SELECTOR));
  const staggerGroups = new Map();

  nodes.forEach((node) => {
    node.classList.add('reveal-init');
    const parent = node.parentElement && node.parentElement.parentElement
      ? node.parentElement.parentElement
      : node.parentElement;
    const isCardSibling =
      node.classList.contains('mode-card') ||
      node.classList.contains('feature-item') ||
      node.classList.contains('rank-card') ||
      node.classList.contains('step-card');
    if (isCardSibling && parent) {
      const idx = staggerGroups.get(parent) || 0;
      staggerGroups.set(parent, idx + 1);
      node.style.setProperty('--reveal-delay', `${Math.min(idx * 75, 260)}ms`);
    }
  });

  revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-visible');
        revealObserver.unobserve(entry.target);
      });
    },
    { threshold: 0.08, rootMargin: '0px 0px -24px 0px' },
  );

  nodes.forEach((node) => revealObserver.observe(node));
}

function showView(name) {
  currentView = name;

  if (homeHeroBand) {
    homeHeroBand.classList.toggle('hidden', name !== 'home');
  }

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

  if (revealObserver && views[name]) {
    requestAnimationFrame(() => revealVisibleIn(views[name]));
  }
}

function goTo(viewName) {
  if (!views[viewName]) return;
  authView.checkExpiry();
  if (PROTECTED_VIEWS[viewName] && !authView.isAuthenticated()) {
    authView.requireFor(viewName, PROTECTED_VIEWS[viewName]);
    closeMobileNav();
    showView('login');
    return;
  }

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

/* ---------- Sound Toggle ---------- */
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
const heroCarousel = $('heroCarousel');
const heroSlideIdx = $('hero-slide-index');
if (heroCarousel && heroSlideIdx) {
  heroCarousel.addEventListener('slid.bs.carousel', (e) => {
    const n = (typeof e.to === 'number' ? e.to : 0) + 1;
    heroSlideIdx.textContent = `0${n} / 03`;
  });
}

/* ---------- Cursor Spotlight Sheen on Premium Cards ---------- */
function initCardSpotlights() {
  if (!window.matchMedia || !window.matchMedia('(hover: hover)').matches) return;
  document.querySelectorAll('.mode-card, .feature-item, .rank-card, .step-card').forEach((card) => {
    card.addEventListener('pointermove', (e) => {
      const r = card.getBoundingClientRect();
      const x = ((e.clientX - r.left) / Math.max(r.width, 1)) * 100;
      const y = ((e.clientY - r.top) / Math.max(r.height, 1)) * 100;
      card.style.setProperty('--mx', `${x.toFixed(1)}%`);
      card.style.setProperty('--my', `${y.toFixed(1)}%`);
    });
  });
}

renderSoundButton();
initScrollReveals();
initCardSpotlights();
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
