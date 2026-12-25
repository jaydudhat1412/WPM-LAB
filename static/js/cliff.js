/* Cliff climbing visualization, animated cartoon climbers, countdowns, and standings. */

import { Sound } from './sound.js?v=16';
import { el, ordinal } from './utils.js?v=16';

export function initials(name) {
  const s = String(name || '?').replace(/[^A-Za-z0-9]/g, '');
  return (s.slice(0, 2) || '?').toUpperCase();
}

export function climberAvatarSVG(isYou, isBot) {
  const suit = isYou ? '#62B6CB' : 'var(--c, #4A6575)';
  const pack = isYou ? '#7FA0B2' : '#263B47';
  const visor = isBot ? '#F1F5F7' : '#0D1418';

  return (
    `<svg class="climber-svg" viewBox="0 0 48 54" aria-hidden="true">` +
      `<g class="surge-flame">` +
        `<path d="M18 44 L24 53 L30 44 Z" fill="#FB923C"/>` +
        `<path d="M20.5 44 L24 50 L27.5 44 Z" fill="#FEF08A"/>` +
      `</g>` +
      `<g class="climber-body">` +
        `<rect x="14" y="20" width="20" height="15" rx="5" fill="${pack}"/>` +
        `<g class="leg leg-l">` +
          `<rect x="17" y="34" width="5" height="11" rx="2.5" fill="#1E293B"/>` +
          `<rect x="15.5" y="42" width="7.5" height="4.5" rx="2" fill="#F8FAFC"/>` +
        `</g>` +
        `<g class="leg leg-r">` +
          `<rect x="26" y="34" width="5" height="11" rx="2.5" fill="#1E293B"/>` +
          `<rect x="25" y="42" width="7.5" height="4.5" rx="2" fill="#F8FAFC"/>` +
        `</g>` +
        `<rect x="16" y="21" width="16" height="15" rx="6" fill="${suit}"/>` +
        `<g class="arm arm-l">` +
          `<rect x="10.5" y="13" width="5" height="12" rx="2.5" fill="${suit}"/>` +
          `<circle cx="13" cy="13" r="3" fill="#FDE68A"/>` +
        `</g>` +
        `<g class="arm arm-r">` +
          `<rect x="32.5" y="13" width="5" height="12" rx="2.5" fill="${suit}"/>` +
          `<circle cx="35" cy="13" r="3" fill="#FDE68A"/>` +
        `</g>` +
        `<circle cx="24" cy="14" r="9.5" fill="#FDE68A"/>` +
        `<path d="M14.5 13 C14.5 6.5, 33.5 6.5, 33.5 13 Z" fill="${suit}"/>` +
        `<rect x="17" y="11.5" width="14" height="5" rx="2.5" fill="${visor}"/>` +
        `<circle cx="20.5" cy="14" r="1.1" fill="#FFFFFF"/>` +
        `<circle cx="27.5" cy="14" r="1.1" fill="#FFFFFF"/>` +
        `<path d="M21 19 Q24 21.5 27 19" fill="none" stroke="#92400E" stroke-width="1.4" stroke-linecap="round"/>` +
      `</g>` +
    `</svg>`
  );
}

function buildSkyBackdrop() {
  const sky = el('div', 'cliff-sky');
  sky.setAttribute('aria-hidden', 'true');
  sky.innerHTML =
    `<span class="sky-star s1">✦</span>` +
    `<span class="sky-star s2">✦</span>` +
    `<span class="sky-star s3">✦</span>` +
    `<svg class="sky-cloud c1" viewBox="0 0 80 34"><path d="M18 28 H64 A10 10 0 0 0 65 9 A14 14 0 0 0 38 6 A11 11 0 0 0 18 14 A8 8 0 0 0 18 28 Z" fill="currentColor"/></svg>` +
    `<svg class="sky-cloud c2" viewBox="0 0 80 34"><path d="M18 28 H64 A10 10 0 0 0 65 9 A14 14 0 0 0 38 6 A11 11 0 0 0 18 14 A8 8 0 0 0 18 28 Z" fill="currentColor"/></svg>`;
  return sky;
}

export function createCliff(container, players) {
  container.textContent = '';
  container.appendChild(buildSkyBackdrop());

  const grid = el('div', 'cliff-grid');
  grid.style.gridTemplateColumns = `repeat(${players.length}, minmax(0, 1fr))`;

  const map = {};
  let crownHolder = null;

  players.forEach((p, i) => {
    const col = el('div', 'lane-col');
    const lane = el('div', 'lane');

    const summit = el('div', 'summit');
    summit.appendChild(el('span', 'summit-flag', '🚩'));
    lane.appendChild(summit);

    const rope = el('div', 'lane-rope');
    lane.appendChild(rope);

    const climber = el('div', `climber${p.you ? ' you' : ''}${p.bot ? ' bot' : ''}`);
    if (!p.you) {
      const botPalette = ['#74C69D', '#9BB3C2', '#E2A87C', '#7F9BC4', '#A8B8C2'];
      climber.style.setProperty('--c', botPalette[i % botPalette.length]);
    }
    climber.innerHTML = climberAvatarSVG(!!p.you, !!p.bot);

    const tag = el('span', 'climber-tag', p.you ? 'YOU' : initials(p.name));
    climber.appendChild(tag);
    lane.appendChild(climber);

    const nameEl = el('div', 'lane-name', p.name);
    if (p.you) nameEl.style.color = 'var(--accent-text)';
    const subEl = el('div', 'lane-sub', '0 WPM');

    col.appendChild(lane);
    col.appendChild(nameEl);
    col.appendChild(subEl);
    grid.appendChild(col);

    map[p.id] = {
      col,
      climber,
      rope,
      sub: subEl,
      badge: null,
      crownEl: null,
      climbTimer: null,
      frac: 0,
    };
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
      const movedUp = validFrac > m.frac + 0.0005;
      m.frac = Math.max(m.frac || 0, validFrac);

      const pStr = m.frac.toFixed(4);
      m.climber.style.setProperty('--p', pStr);
      m.rope.style.setProperty('--p', pStr);

      if (movedUp && m.frac < 1) {
        m.climber.classList.add('is-climbing');
        clearTimeout(m.climbTimer);
        m.climbTimer = setTimeout(() => {
          m.climber.classList.remove('is-climbing');
        }, 360);
      }

      updateCrown();
    },

    sub(id, text) {
      const m = map[id];
      if (m) m.sub.textContent = text;
    },

    place(id, n) {
      const m = map[id];
      if (!m) return;
      clearTimeout(m.climbTimer);
      m.climber.classList.remove('is-climbing');
      m.climber.classList.add('celebrating');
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
      requestAnimationFrame(() => m.climber.classList.add('slip'));
    },

    left(id) {
      const m = map[id];
      if (!m) return;
      clearTimeout(m.climbTimer);
      m.climber.classList.remove('is-climbing');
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
        timers.push(setTimeout(() => overlay.classList.add('hidden'), 350));
      } else {
        Sound.beep();
      }
    }, i * 600));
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
