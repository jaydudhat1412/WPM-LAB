/* Home landing page live stats, rank milestones, and animated typing preview. */

import { Days, loadHistory } from './storage.js?v=15';
import { $ } from './utils.js?v=15';

const DEMO_PHRASES = [
  'Steady rhythm matters more than rushing every line.',
  'Only correct keystrokes move your racer forward.',
  'Share a four-letter code to race friends together.',
];

const RANKS = [
  { name: 'Warm-Up', min: 0, max: 35 },
  { name: 'Steady', min: 35, max: 60 },
  { name: 'Racer', min: 60, max: 90 },
  { name: 'Summit Pro', min: 90, max: 120 },
];

export function initHomeView() {
  let demoTimer = null;
  let phraseIdx = 0;
  let charIdx = 0;
  let deleting = false;

  let countRafs = [];

  function cancelCountUps() {
    countRafs.forEach((id) => cancelAnimationFrame(id));
    countRafs = [];
  }

  function animateNumber(el, target, suffix = '', duration = 680) {
    if (!el) return;
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || target <= 0) {
      el.textContent = target > 0 ? `${target}${suffix}` : el.textContent;
      return;
    }
    const start = performance.now();
    const step = (now) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      el.textContent = `${Math.round(target * eased)}${suffix}`;
      if (t < 1) {
        const id = requestAnimationFrame(step);
        countRafs.push(id);
      }
    };
    el.textContent = `0${suffix}`;
    countRafs.push(requestAnimationFrame(step));
  }

  function renderRanks(best) {
    const cards = document.querySelectorAll('.rank-card[data-rank]');
    const bar = $('home-rank-bar');
    const note = $('home-rank-note');

    let rankIdx = 0;
    if (best >= 90) rankIdx = 3;
    else if (best >= 60) rankIdx = 2;
    else if (best >= 35) rankIdx = 1;

    cards.forEach((card) => {
      const idx = Number(card.getAttribute('data-rank'));
      const active = best > 0 && idx === rankIdx;
      card.classList.toggle('rank-card-active', active);
      const badge = card.querySelector('.rank-you-badge');
      if (badge) badge.classList.toggle('hidden', !active);
    });

    if (bar) {
      const pct = best > 0 ? Math.min(100, Math.round((best / 100) * 100)) : 0;
      const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (reduceMotion) {
        bar.style.width = `${pct}%`;
      } else {
        bar.style.width = '0%';
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            bar.style.width = `${pct}%`;
          });
        });
      }
    }

    if (note) {
      if (!best) {
        note.textContent = 'Complete a test to unlock your rank';
      } else if (rankIdx === 3) {
        note.textContent = `Summit Pro reached · ${best} WPM best`;
      } else {
        const next = RANKS[rankIdx + 1];
        note.textContent = `${RANKS[rankIdx].name} (${best} WPM) · ${next.min - best} WPM to ${next.name}`;
      }
    }
  }

  function render() {
    cancelCountUps();
    const hist = loadHistory().filter((h) => h && typeof h === 'object');
    const best = hist.length ? Math.max.apply(null, hist.map((h) => Number(h.wpm) || 0)) : 0;
    const avg = hist.length
      ? Math.round(hist.reduce((sum, h) => sum + (Number(h.wpm) || 0), 0) / hist.length)
      : 0;
    const streak = Days.streak();

    const bestEl = $('home-stat-best');
    const avgEl = $('home-stat-avg');
    const testsEl = $('home-stat-tests');
    const streakEl = $('home-stat-streak');

    if (bestEl) {
      if (best) animateNumber(bestEl, best);
      else bestEl.textContent = '—';
    }
    if (testsEl) {
      if (hist.length) animateNumber(testsEl, hist.length);
      else testsEl.textContent = '0';
    }
    if (avgEl) {
      if (avg) animateNumber(avgEl, avg);
      else avgEl.textContent = '—';
    }
    if (streakEl) {
      if (streak) animateNumber(streakEl, streak, 'd');
      else streakEl.textContent = '0d';
    }
    renderRanks(best);
  }

  function tickDemo() {
    const typedEl = $('home-demo-typed');
    const restEl = $('home-demo-rest');
    const wpmEl = $('home-demo-wpm');
    if (!typedEl || !restEl) return;

    const phrase = DEMO_PHRASES[phraseIdx];
    typedEl.textContent = phrase.slice(0, charIdx);
    restEl.textContent = phrase.slice(charIdx);

    if (wpmEl && charIdx > 4 && !deleting) {
      wpmEl.textContent = String(62 + (phraseIdx * 9) + (charIdx % 7));
    }

    let delay = 52;
    if (!deleting) {
      charIdx += 1;
      if (charIdx > phrase.length) {
        charIdx = phrase.length;
        deleting = true;
        delay = 1600;
      } else if (phrase[charIdx - 1] === ' ') {
        delay = 95;
      }
    } else {
      charIdx -= 2;
      delay = 22;
      if (charIdx <= 0) {
        charIdx = 0;
        deleting = false;
        phraseIdx = (phraseIdx + 1) % DEMO_PHRASES.length;
        delay = 360;
      }
    }

    demoTimer = setTimeout(tickDemo, delay);
  }

  function stopDemo() {
    if (demoTimer) {
      clearTimeout(demoTimer);
      demoTimer = null;
    }
  }

  function startDemo() {
    stopDemo();
    const reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const typedEl = $('home-demo-typed');
    const restEl = $('home-demo-rest');
    if (!typedEl || !restEl) return;
    if (reduceMotion) {
      typedEl.textContent = DEMO_PHRASES[0];
      restEl.textContent = '';
      return;
    }
    tickDemo();
  }

  return {
    enter() {
      render();
      startDemo();
    },
    leave() {
      cancelCountUps();
      stopDemo();
    },
    render,
  };
}
