/* Cliff climbing visualization, countdowns, and standings shared by Bot & Online races. */

import { Sound } from './sound.js';
import { el, ordinal } from './utils.js';

export function initials(name) {
  const s = String(name || '?').replace(/[^A-Za-z0-9]/g, '');
  return (s.slice(0, 2) || '?').toUpperCase();
}

export function createCliff(container, players) {
  container.textContent = '';
  const grid = el('div', 'cliff-grid');
  grid.style.gridTemplateColumns = `repeat(${players.length}, minmax(0, 1fr))`;

  const map = {};
  let crownHolder = null;

  players.forEach((p, i) => {
    const col = el('div', 'lane-col');
    const lane = el('div', 'lane');
    lane.appendChild(el('div', 'summit'));

    const climber = el(
      'div',
      `climber${p.you ? ' you' : ''}${p.bot ? ' bot' : ''}`,
      p.you ? 'YOU' : initials(p.name),
    );
    if (!p.you) {
      climber.style.setProperty('--c', `hsl(${(i * 67 + 200) % 360} 55% 58%)`);
    }
    lane.appendChild(climber);

    const nameEl = el('div', 'lane-name', p.name);
    if (p.you) nameEl.style.color = 'var(--accent-text)';
    const subEl = el('div', 'lane-sub', '0 WPM');

    col.appendChild(lane);
    col.appendChild(nameEl);
    col.appendChild(subEl);
    grid.appendChild(col);

    map[p.id] = { col, climber, sub: subEl, badge: null, crownEl: null, frac: 0 };
  });

  container.appendChild(grid);

  function updateCrown() {
    let best = null;
    let bestFrac = -1;
    Object.keys(map).forEach((id) => {
      if (map[id].frac > bestFrac) {
        bestFrac = map[id].frac;
        best = id;
      }
    });

    if (best === crownHolder || bestFrac <= 0) return;

    if (crownHolder && map[crownHolder] && map[crownHolder].crownEl) {
      map[crownHolder].crownEl.remove();
      map[crownHolder].crownEl = null;
    }

    crownHolder = best;
    const crown = el('span', 'crown', '👑');
    map[best].climber.appendChild(crown);
    map[best].crownEl = crown;
  }

  return {
    set(id, frac) {
      const m = map[id];
      if (!m) return;
      const validFrac = Math.max(0, Math.min(1, frac));
      m.frac = Math.max(m.frac || 0, validFrac);
      m.climber.style.setProperty('--p', m.frac.toFixed(4));
      updateCrown();
    },

    sub(id, text) {
      const m = map[id];
      if (m) m.sub.textContent = text;
    },

    place(id, n) {
      const m = map[id];
      if (!m) return;
      if (!m.badge) {
        m.badge = el('span', 'badge');
        m.climber.appendChild(m.badge);
      }
      m.badge.textContent = ordinal(n);
      this.set(id, 1);
    },

    surge(id, isSurging) {
      const m = map[id];
      if (m) m.climber.classList.toggle('surge', !!isSurging);
    },

    slip(id) {
      const m = map[id];
      if (!m) return;
      m.climber.classList.remove('slip');
      void m.climber.offsetWidth;
      m.climber.classList.add('slip');
    },

    left(id) {
      const m = map[id];
      if (!m) return;
      m.col.classList.add('left');
      m.sub.textContent = 'left';
    },
  };
}

export function runCountdown(overlay, onGo, timers) {
  const steps = ['3', '2', '1', 'GO'];
  overlay.classList.remove('hidden');

  steps.forEach((label, i) => {
    timers.push(setTimeout(() => {
      overlay.textContent = '';
      overlay.appendChild(el('span', null, label));

      if (label === 'GO') {
        Sound.go();
        onGo();
        timers.push(setTimeout(() => overlay.classList.add('hidden'), 500));
      } else {
        Sound.beep();
      }
    }, i * 1000));
  });
}

export function clearTimers(list) {
  while (list.length) clearTimeout(list.pop());
}

export function renderStandings(container, rows, youId) {
  container.textContent = '';

  rows.forEach((r) => {
    const row = el('div', `standing${r.id === youId ? ' you' : ''}`);
    row.appendChild(el('span', `place-dot${r.place === 1 ? ' first' : ''}`, r.place ? String(r.place) : '–'));

    const name = el('div', 'font-semibold truncate', r.name);
    if (r.id === youId) name.appendChild(el('span', 'tag', 'you'));
    if (r.bot) name.appendChild(el('span', 'tag', 'bot'));
    row.appendChild(name);

    const pct = el('span', 'text-xs', r.finished ? '' : `${r.pct}%`);
    pct.style.color = 'var(--muted)';
    row.appendChild(pct);

    const wpm = el('span', 'font-mono font-semibold', `${r.wpm} WPM`);
    wpm.style.color = 'var(--accent-text)';
    row.appendChild(wpm);

    container.appendChild(row);
  });
}
