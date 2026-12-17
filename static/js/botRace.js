/* Bot race mode: race against 4 AI climbers up the mountain cliff. */

import { clearTimers, createCliff, renderStandings, runCountdown } from './cliff.js';
import { Sound } from './sound.js';
import { Days, recentAverageWpm, saveHistoryEntry } from './storage.js';
import { createTyper } from './typer.js';
import { $, el, ordinal, setActivePill, srSay, toast } from './utils.js';
import { buildText } from './words.js';

const BOT_NAMES = ['Ada', 'Bolt', 'Cleo', 'Dash', 'Echo', 'Finn', 'Gigi', 'Hugo', 'Iris', 'Jax', 'Kai', 'Luna'];
const SPEED = { relaxed: 0.72, even: 1.0, fierce: 1.28 };

export function initBotRace() {
  const A = {
    speed: 'even',
    meters: 500,
    summitMeters: 500,
    charsForSummit: 700,
    streak: 0,
    maxFrac: 0,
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

  function computeRaceProgress(typed, target) {
    if (!typed || !target) return 0;

    let prefix = 0;
    while (prefix < typed.length && prefix < target.length && typed[prefix] === target[prefix]) {
      prefix++;
    }

    const targetWords = target.split(' ');
    const typedWords = typed.split(' ');
    let correctChars = 0;

    for (let i = 0; i < typedWords.length && i < targetWords.length; i++) {
      const tw = typedWords[i];
      const targetW = targetWords[i];
      if (i < typedWords.length - 1) {
        if (tw === targetW) correctChars += targetW.length + 1;
      } else {
        let m = 0;
        while (m < tw.length && m < targetW.length && tw[m] === targetW[m]) m++;
        correctChars += m;
      }
    }

    return Math.max(prefix, correctChars);
  }

  const raceTyper = createTyper({
    input: $('race-input'),
    text: $('race-text'),
    viewport: $('race-viewport'),
    caret: $('race-caret'),
    card: $('race-card'),
    requireExact: true,
    onKey: (ok) => {
      Sound.key(ok);
      if (!ok) {
        A.streak = 0;
        if (A.cliff) A.cliff.surge('you', false);
      } else {
        A.streak++;
        if (A.streak >= 8 && A.cliff) A.cliff.surge('you', true);
      }
      updateRaceStats();
    },
    onInput: (len) => {
      if (A.phase !== 'racing') return;

      if (len > A.text.length - 120) {
        const extra = ` ${buildText({ words: 50, difficulty: 'mixed' })}`;
        A.text += extra;
        raceTyper.appendTarget(extra);
      }

      const progress = computeRaceProgress(raceTyper.typed(), A.text);
      const frac = Math.min(1, progress / Math.max(1, A.charsForSummit));
      A.maxFrac = Math.max(A.maxFrac || 0, frac);

      if (A.cliff) A.cliff.set('you', A.maxFrac);
      updateRaceStats();

      if (A.maxFrac >= 1 && A.phase === 'racing') {
        raceYouFinished();
      }
    },
    onComplete: () => {},
    onEsc: () => raceQuit(),
  });
  raceTyper.lock(true);

  function raceElapsed() {
    return (performance.now() - A.t0) / 1000;
  }

  function renderAltitudeRuler(summit) {
    if (!aEl.ruler) return;
    aEl.ruler.textContent = '';

    const marks = [
      { pct: 100, label: `${summit}m`, emoji: '🏔️', cls: 'mark-100' },
      { pct: 75, label: `${Math.round(summit * 0.75)}m`, emoji: '❄️', cls: '' },
      { pct: 50, label: `${Math.round(summit * 0.50)}m`, emoji: '🧗', cls: '' },
      { pct: 25, label: `${Math.round(summit * 0.25)}m`, emoji: '🪨', cls: '' },
      { pct: 0, label: '0m', emoji: '⛺', cls: '' },
    ];

    marks.forEach((mk) => {
      const div = el('div', `ruler-mark${mk.cls ? ` ${mk.cls}` : ''}`);
      const span = document.createElement('span');
      span.textContent = `${mk.emoji} ${mk.label}`;
      div.appendChild(span);
      aEl.ruler.appendChild(div);
    });
  }

  function updateRaceStats() {
    const elapsed = Math.max(raceElapsed(), 0.5);
    aEl.wpm.textContent = String(Math.round((raceTyper.finalCorrect() / 5) / (elapsed / 60)));
    aEl.acc.textContent = `${raceTyper.accuracy()}%`;

    const progress = computeRaceProgress(raceTyper.typed(), A.text);
    const frac = Math.max(A.maxFrac || 0, Math.min(1, progress / Math.max(1, A.charsForSummit)));
    A.maxFrac = frac;

    const meters = Math.round(frac * A.summitMeters);
    aEl.prog.textContent = `${meters}m (${Math.round(frac * 100)}%)`;
    if (progress > 0 && elapsed > 0.5) {
      aEl.prog.textContent += ` · ▲${(meters / elapsed).toFixed(1)} m/s`;
    }

    const hasError = raceTyper.typed().length > raceTyper.prefix;
    if (aEl.card) aEl.card.classList.toggle('has-error', hasError);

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
        const leadMeters = Math.max(1, Math.round(((progress - behind.pos) / A.charsForSummit) * A.summitMeters));
        aEl.battleStatus.textContent = `🥇 1st Place · Leading by ${leadMeters}m`;
      } else {
        const leader = ahead.reduce((prev, cur) => (cur.pos > prev.pos ? cur : prev), ahead[0]);
        const gap = Math.max(1, Math.round(((leader.pos - progress) / A.charsForSummit) * A.summitMeters));
        const rankLabel = rank === 2 ? '🥈 2nd Place' : (rank === 3 ? '🥉 3rd Place' : `${ordinal(rank)} Place`);
        aEl.battleStatus.textContent = `${rankLabel} · ${gap}m behind ${leader.name}`;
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
    A.summitMeters = A.meters;
    A.charsForSummit = A.meters === 250 ? 350 : (A.meters === 1000 ? 1500 : 700);

    const base = Math.max(20, Math.min(220, recentAverageWpm() || 40)) * SPEED[A.speed];
    const initialWords = Math.ceil((A.charsForSummit * 1.4) / 4.8);
    A.text = buildText({ words: initialWords, difficulty: 'mixed' });

    const names = BOT_NAMES.slice().sort(() => Math.random() - 0.5).slice(0, 4);
    const mults = [0.78, 0.92, 1.06, 1.2];

    A.bots = names.map((name, i) => {
      const wpm = Math.max(12, base * mults[i] * (0.95 + Math.random() * 0.1));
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
    aEl.prog.textContent = '0m (0%)';
    if (aEl.battleStatus) aEl.battleStatus.textContent = `🏁 Ready to climb ${A.summitMeters}m`;
    if (aEl.streakEl) aEl.streakEl.classList.add('hidden');
    if (aEl.summitBanner) aEl.summitBanner.classList.add('hidden');

    renderAltitudeRuler(A.summitMeters);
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
        b.target = 0.85 + Math.random() * 0.3;
        if (Math.random() < 0.05) {
          b.stumbleUntil = t + 0.4 + Math.random() * 0.5;
        }
        b.nextChange = t + 0.4 + Math.random() * 0.6;
      }

      b.factor += (b.target - b.factor) * Math.min(1, dt * 4);
      const factor = t < b.stumbleUntil ? b.factor * 0.15 : b.factor;
      b.pos += ((b.wpm * 5) / 60) * factor * dt;

      if (b.pos >= A.charsForSummit) {
        b.pos = A.charsForSummit;
        b.finishedAt = t;
        b.place = ++A.finished;
        A.cliff.place(b.id, b.place);
        A.cliff.sub(b.id, `${Math.round((A.charsForSummit / 5) / (t / 60))} WPM`);
      } else {
        A.cliff.set(b.id, b.pos / A.charsForSummit);
        A.cliff.sub(b.id, `${Math.round(b.wpm * b.factor)} WPM`);
      }
    });

    const youAlt = Math.round((A.maxFrac || 0) * A.summitMeters);
    A.cliff.sub('you', `${aEl.wpm.textContent} WPM · ${Math.min(A.summitMeters, youAlt)}m`);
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

    const len = A.charsForSummit;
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

    if (aEl.summitBanner) {
      aEl.summitBanner.classList.remove('hidden');
      aEl.summitTitle.textContent = youPlace === 1
        ? '🏆 Summit Conquered! 1st Place!'
        : `🏔️ Reached the Summit (${ordinal(youPlace)} Place)`;
      aEl.summitSub.textContent = `${A.summitMeters}m climbed in ${t.toFixed(1)}s at ${youWpm} WPM`;
    }

    $('race-res-title').textContent = youPlace === 1 ? 'You won the race!' : `You came ${ordinal(youPlace)} of 5`;
    $('race-res-sub').textContent = `${A.summitMeters}m climb · ${{ relaxed: 'Relaxed', even: 'Even match', fierce: 'Fierce' }[A.speed]} bots`;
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
    const btn = e.target.closest('button[data-meters]');
    if (!btn) return;
    A.meters = parseInt(btn.getAttribute('data-meters'), 10);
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
