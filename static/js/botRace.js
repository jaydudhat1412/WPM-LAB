/* Bot race mode: race against 4 AI players on the same shared word passage. */

import { clearTimers, createCliff, renderStandings, runCountdown } from './cliff.js?v=16';
import { Sound } from './sound.js?v=16';
import { Days, recentAverageWpm, saveHistoryEntry } from './storage.js?v=16';
import { createTyper } from './typer.js?v=16';
import { $, el, ordinal, setActivePill, srSay, toast } from './utils.js?v=16';
import { buildText } from './words.js?v=16';

const BOT_NAMES = ['Ada', 'Bolt', 'Cleo', 'Dash', 'Echo', 'Finn', 'Gigi', 'Hugo', 'Iris', 'Jax', 'Kai', 'Luna'];
const SPEED = { relaxed: 0.68, even: 0.88, fierce: 1.08 };

export function initBotRace() {
  const A = {
    speed: 'even',
    words: 40,
    totalChars: 1,
    streak: 0,
    maxFrac: 0,
    errorTimer: null,
    phase: 'setup', // setup | countdown | racing | done
    text: '',
    bots: [],
    finished: 0,
    t0: 0,
    raf: 0,
    timers: [],
    cliff: null,
    youTime: 0,
    lastFrame: 0,
  };

  const aEl = {
    setup: $('race-setup'),
    arena: $('race-arena'),
    results: $('race-results'),
    lanes: $('race-lanes'),
    countdown: $('race-countdown'),
    summitBanner: $('race-summit-banner'),
    summitTitle: $('race-summit-title'),
    summitSub: $('race-summit-sub'),
    battleStatus: $('race-battle-status'),
    streakEl: $('race-streak'),
    wpm: $('race-wpm'),
    acc: $('race-acc'),
    prog: $('race-prog'),
    speedPills: $('race-speed-pills'),
    lengthPills: $('race-length-pills'),
    note: $('race-speed-note'),
    ruler: $('race-altitude-ruler'),
    card: $('race-card'),
  };

  function flashError() {
    if (!aEl.card) return;
    aEl.card.classList.add('has-error');
    clearTimeout(A.errorTimer);
    A.errorTimer = setTimeout(() => {
      if (aEl.card) aEl.card.classList.remove('has-error');
    }, 220);
  }

  const raceTyper = createTyper({
    input: $('race-input'),
    text: $('race-text'),
    viewport: $('race-viewport'),
    caret: $('race-caret'),
    card: $('race-card'),
    strictCorrect: true,
    onKey: (ok) => {
      Sound.key(ok);
      if (!ok) {
        A.streak = 0;
        if (A.cliff) {
          A.cliff.surge('you', false);
          A.cliff.slip('you');
        }
        flashError();
      } else {
        A.streak++;
        clearTimeout(A.errorTimer);
        if (aEl.card) aEl.card.classList.remove('has-error');
        if (A.streak >= 8 && A.cliff) A.cliff.surge('you', true);
      }
      updateRaceStats();
    },
    onInput: (len, prefix) => {
      if (A.phase !== 'racing') return;

      const frac = Math.min(1, prefix / Math.max(1, A.totalChars));
      A.maxFrac = Math.max(A.maxFrac || 0, frac);

      if (A.cliff) A.cliff.set('you', A.maxFrac);
      updateRaceStats();
    },
    onComplete: () => raceYouFinished(),
    onEsc: () => raceQuit(),
  });
  raceTyper.lock(true);

  function raceElapsed() {
    return (performance.now() - A.t0) / 1000;
  }

  function renderProgressRuler() {
    if (!aEl.ruler) return;
    aEl.ruler.textContent = '';

    const marks = [
      { label: '🏁 100%', cls: 'mark-100' },
      { label: '75%', cls: '' },
      { label: '50%', cls: '' },
      { label: '25%', cls: '' },
      { label: '▶ 0%', cls: '' },
    ];

    marks.forEach((mk) => {
      const div = el('div', `ruler-mark${mk.cls ? ` ${mk.cls}` : ''}`);
      const span = document.createElement('span');
      span.textContent = mk.label;
      div.appendChild(span);
      aEl.ruler.appendChild(div);
    });
  }

  function updateRaceStats() {
    const elapsed = Math.max(raceElapsed(), 0.5);
    aEl.wpm.textContent = String(Math.round((raceTyper.finalCorrect() / 5) / (elapsed / 60)));
    aEl.acc.textContent = `${raceTyper.accuracy()}%`;

    const progress = raceTyper.prefix;
    const frac = Math.max(A.maxFrac || 0, Math.min(1, progress / Math.max(1, A.totalChars)));
    A.maxFrac = frac;

    aEl.prog.textContent = `${Math.round(frac * 100)}%`;

    if (aEl.streakEl) {
      if (A.streak >= 5) {
        aEl.streakEl.classList.remove('hidden');
        aEl.streakEl.textContent = `⚡ ${A.streak}${A.streak >= 10 ? ' 🔥 Surge!' : ' clean'}`;
      } else {
        aEl.streakEl.classList.add('hidden');
      }
    }

    if (aEl.battleStatus && A.phase === 'racing' && A.bots.length) {
      const ahead = A.bots.filter((b) => b.finishedAt !== null || b.pos > progress);
      const rank = ahead.length + 1;

      if (rank === 1) {
        const behind = A.bots.reduce((prev, cur) => (cur.pos > prev.pos ? cur : prev), A.bots[0]);
        const leadPct = Math.max(1, Math.round(((progress - behind.pos) / Math.max(1, A.totalChars)) * 100));
        aEl.battleStatus.textContent = `🥇 1st Place · Leading by ${leadPct}%`;
      } else {
        const leader = ahead.reduce((prev, cur) => (cur.pos > prev.pos ? cur : prev), ahead[0]);
        const gapPct = Math.max(1, Math.round(((leader.pos - progress) / Math.max(1, A.totalChars)) * 100));
        const rankLabel = rank === 2 ? '🥈 2nd Place' : (rank === 3 ? '🥉 3rd Place' : `${ordinal(rank)} Place`);
        aEl.battleStatus.textContent = `${rankLabel} · ${gapPct}% behind ${leader.name}`;
      }
    }
  }

  function raceShow(panel) {
    ['setup', 'arena', 'results'].forEach((k) => {
      aEl[k].classList.toggle('hidden', k !== panel);
    });
  }

  function renderRaceNote() {
    const avg = recentAverageWpm();
    const base = avg || 40;
    aEl.note.textContent = avg
      ? `Bots are tuned to your recent average of ${avg} WPM.`
      : 'No tests yet, so bots are tuned to about 40 WPM. Practice to personalise them.';
    return base;
  }

  /* ---------- Race Lifecycle ---------- */
  function raceStart() {
    raceCleanup();
    A.maxFrac = 0;

    // Generate one fixed passage shared by the player and all 4 bots.
    A.text = buildText({ words: A.words, difficulty: 'mixed' });
    A.totalChars = Math.max(1, A.text.length);

    const base = Math.max(20, Math.min(220, recentAverageWpm() || 40)) * SPEED[A.speed];
    const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5).slice(0, 4);
    const mults = [0.74, 0.86, 0.96, 1.04];

    A.bots = names.map((name, i) => {
      const wpm = Math.max(12, base * mults[i] * (0.96 + Math.random() * 0.08));
      return {
        id: `bot${i}`,
        name,
        bot: true,
        wpm,
        pos: 0,
        factor: 1,
        target: 1,
        nextChange: 0,
        delay: 0.3 + Math.random() * 0.6,
        stumbleUntil: 0,
        finishedAt: null,
        place: 0,
      };
    });

    const players = [{ id: 'you', name: 'You', you: true }].concat(
      A.bots.map((b) => ({ id: b.id, name: b.name, bot: true })),
    );

    A.cliff = createCliff(aEl.lanes, players);
    A.finished = 0;
    A.youTime = 0;
    A.phase = 'countdown';
    A.streak = 0;

    aEl.wpm.textContent = '0';
    aEl.acc.textContent = '100%';
    aEl.prog.textContent = '0%';
    if (aEl.battleStatus) aEl.battleStatus.textContent = `🏁 Ready · ${A.words} shared words`;
    if (aEl.streakEl) aEl.streakEl.classList.add('hidden');
    if (aEl.summitBanner) aEl.summitBanner.classList.add('hidden');

    renderProgressRuler();
    raceTyper.lock(true);
    raceTyper.setTarget(A.text);
    raceShow('arena');
    Sound.prime();
    runCountdown(aEl.countdown, raceGo, A.timers);
    srSay('Race starting');
  }

  function raceGo() {
    A.phase = 'racing';
    A.t0 = performance.now();
    A.lastFrame = A.t0;
    raceTyper.lock(false);
    raceTyper.focus();
    A.raf = requestAnimationFrame(raceFrame);
  }

  function raceFrame(now) {
    if (A.phase !== 'racing') return;

    const dt = Math.min(0.1, (now - A.lastFrame) / 1000);
    A.lastFrame = now;
    const t = (now - A.t0) / 1000;

    A.bots.forEach((b) => {
      if (b.finishedAt !== null || t < b.delay) return;

      if (t >= b.nextChange) {
        b.target = 0.90 + Math.random() * 0.2;
        if (Math.random() < 0.06) {
          b.stumbleUntil = t + 0.4 + Math.random() * 0.5;
        }
        b.nextChange = t + 0.4 + Math.random() * 0.6;
      }

      b.factor += (b.target - b.factor) * Math.min(1, dt * 4);
      const factor = t < b.stumbleUntil ? b.factor * 0.15 : b.factor;
      b.pos += ((b.wpm * 5) / 60) * factor * dt;

      if (b.pos >= A.totalChars) {
        b.pos = A.totalChars;
        b.finishedAt = t;
        b.place = ++A.finished;
        A.cliff.place(b.id, b.place);
        A.cliff.sub(b.id, `${Math.round((A.totalChars / 5) / (t / 60))} WPM`);
      } else {
        A.cliff.set(b.id, b.pos / A.totalChars);
        A.cliff.sub(b.id, `${Math.round(b.wpm * b.factor)} WPM`);
      }
    });

    A.cliff.sub('you', `${aEl.wpm.textContent} WPM`);
    if (A.maxFrac) A.cliff.set('you', A.maxFrac);

    updateRaceStats();
    A.raf = requestAnimationFrame(raceFrame);
  }

  function raceYouFinished() {
    if (A.phase !== 'racing') return;
    A.phase = 'done';
    cancelAnimationFrame(A.raf);

    const t = raceElapsed();
    A.youTime = t;
    const youPlace = ++A.finished;
    A.cliff.place('you', youPlace);
    if (A.cliff) A.cliff.surge('you', true);

    const rest = A.bots.filter((b) => b.finishedAt === null).sort((a, b) => b.pos - a.pos);
    rest.forEach((b, i) => {
      b.place = A.finished + 1 + i;
    });

    const len = A.totalChars;
    const youWpm = Math.round((len / 5) / (t / 60));
    const acc = raceTyper.accuracy();
    const rows = [{ id: 'you', name: 'You', place: youPlace, wpm: youWpm, finished: true, pct: 100 }];

    A.bots.forEach((b) => {
      const wpm = b.finishedAt !== null
        ? Math.round((len / 5) / (b.finishedAt / 60))
        : Math.round((b.pos / 5) / (t / 60));
      rows.push({
        id: b.id,
        name: b.name,
        bot: true,
        place: b.place,
        wpm,
        finished: b.finishedAt !== null,
        pct: Math.round((b.pos / len) * 100),
      });
    });
    rows.sort((a, b) => a.place - b.place);

    saveHistoryEntry({
      date: Date.now(),
      mode: 'race',
      duration: Math.round(t),
      difficulty: A.speed,
      wpm: youWpm,
      accuracy: acc,
      mistakes: raceTyper.wrong,
      place: youPlace,
      players: 5,
      samples: [],
    });

    const goal = Days.add(t);
    if (goal.justMet) toast(`Daily goal reached! ${goal.streak}-day streak`);
    if (youPlace === 1) Sound.pb();
    else Sound.finish();

    aEl.prog.textContent = '100%';
    if (aEl.summitBanner) {
      aEl.summitBanner.classList.remove('hidden');
      aEl.summitTitle.textContent = youPlace === 1
        ? '🏆 1st Place! Finished First!'
        : `🏁 Finished (${ordinal(youPlace)} Place)`;
      aEl.summitSub.textContent = `${A.words} words completed in ${t.toFixed(1)}s at ${youWpm} WPM`;
    }

    $('race-res-title').textContent = youPlace === 1 ? 'You won the race!' : `You came ${ordinal(youPlace)} of 5`;
    $('race-res-sub').textContent = `${A.words} shared words · ${{ relaxed: 'Relaxed', even: 'Even match', fierce: 'Fierce' }[A.speed]} bots`;
    $('race-res-wpm').textContent = youWpm;
    $('race-res-acc').textContent = `${acc}%`;
    $('race-res-time').textContent = `${t.toFixed(1)}s`;

    renderStandings($('race-standings'), rows, 'you');
    srSay(`Race finished. You came ${ordinal(youPlace)}.`);
    A.timers.push(setTimeout(() => {
      if (A.phase === 'done') raceShow('results');
    }, 1800));
  }

  function raceCleanup() {
    clearTimers(A.timers);
    clearTimeout(A.errorTimer);
    cancelAnimationFrame(A.raf);
    A.phase = 'setup';
    A.streak = 0;
    A.maxFrac = 0;

    if (aEl.card) aEl.card.classList.remove('has-error');
    if (aEl.battleStatus) aEl.battleStatus.style.color = '';
    if (A.cliff) A.cliff.surge('you', false);
    if (aEl.summitBanner) aEl.summitBanner.classList.add('hidden');
    aEl.countdown.classList.add('hidden');
    raceTyper.lock(true);
  }

  function raceQuit() {
    raceCleanup();
    raceShow('setup');
    renderRaceNote();
  }

  /* ---------- Event Listeners ---------- */
  aEl.speedPills.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-speed]');
    if (!btn) return;
    A.speed = btn.getAttribute('data-speed');
    setActivePill(aEl.speedPills, btn);
  });

  aEl.lengthPills.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-words]');
    if (!btn) return;
    A.words = parseInt(btn.getAttribute('data-words'), 10);
    setActivePill(aEl.lengthPills, btn);
  });

  $('race-start-btn').addEventListener('click', raceStart);
  $('race-again-btn').addEventListener('click', raceStart);
  $('race-settings-btn').addEventListener('click', raceQuit);
  $('race-quit-btn').addEventListener('click', raceQuit);

  return {
    enter() {
      raceCleanup();
      raceShow('setup');
      renderRaceNote();
    },
    leave() { raceCleanup(); },
    reposition() { raceTyper.reposition(); },
    focus() { raceTyper.focus(); },
    isRacing() { return A.phase === 'racing'; },
  };
}
