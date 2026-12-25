/* Practice mode (timed typing test) and results view. */

import { buildLineChartSVG } from './charts.js?v=16';
import { Sound } from './sound.js?v=16';
import { addonCode, Days, PB, saveHistoryEntry, Settings } from './storage.js?v=16';
import { createTyper } from './typer.js?v=16';
import { $, addonNames, capitalize, el, formatClock, setActivePill, srSay, toast } from './utils.js?v=16';
import { buildText } from './words.js?v=16';

export function initPractice({ showView }) {
  const P = {
    active: false,
    startTime: null,
    timerId: null,
    wpmSamples: [],
    instSamples: [],
    lastSampleSecond: -1,
    lastSampleCorrect: 0,
  };

  const pEl = {
    time: $('stat-time'),
    wpm: $('stat-wpm'),
    acc: $('stat-accuracy'),
    mist: $('stat-mistakes'),
    progress: $('progress-bar'),
    durationPills: $('duration-pills'),
    difficultyPills: $('difficulty-pills'),
    newText: $('new-text-btn'),
    addons: $('addon-chips'),
    pb: $('pb-badge'),
    goalStreak: $('goal-streak'),
    goalText: $('goal-text'),
    goalBar: $('goal-bar'),
    goalWeek: $('goal-week'),
    goalSelect: $('goal-select'),
  };

  const typer = createTyper({
    input: $('hidden-input'),
    text: $('typing-text'),
    viewport: $('typing-viewport'),
    caret: $('caret'),
    card: $('typing-card'),
    hint: $('start-hint'),
    revealOnClick: true,
    onStart: () => practiceBegin(),
    onKey: (ok) => Sound.key(ok),
    onInput: (len) => {
      const pct = Math.min(100, (len / Math.max(1, typer.target.length)) * 100);
      pEl.progress.style.width = `${pct}%`;
      if (P.active) updateLiveStats();
    },
    onComplete: () => practiceFinish('completed'),
    onTab: () => {
      practiceSetup();
      typer.focus();
    },
    onEsc: () => {
      practiceSetup();
      typer.focus();
    },
  });

  /* ---------- UI Rendering ---------- */
  function pbKeyNow() {
    return PB.key(Settings.get('duration'), Settings.get('difficulty'), addonCode());
  }

  function renderPbBadge() {
    const best = PB.get(pbKeyNow());
    pEl.pb.textContent = '';

    if (!best) {
      pEl.pb.textContent = 'No personal best yet for these settings';
      return;
    }

    const badge = el('span', 'inline-flex items-center gap-2 px-3 py-1.5 rounded-full font-semibold');
    badge.style.cssText = 'background: color-mix(in srgb, var(--accent) 16%, var(--surface)); border:1px solid var(--accent); color: var(--accent-text)';
    badge.textContent = `Personal best  ${best} WPM`;
    pEl.pb.appendChild(badge);
  }

  function renderGoalCard() {
    const goal = Settings.get('goalMin');
    const today = Days.today();
    const mins = today.s / 60;
    const streak = Days.streak();

    pEl.goalStreak.textContent = streak + (streak === 1 ? ' day' : ' days');
    pEl.goalText.textContent = `${mins >= 10 ? Math.round(mins) : Math.round(mins * 10) / 10} / ${goal} min`;
    pEl.goalBar.style.width = `${Math.min(100, (today.s / (goal * 60)) * 100)}%`;
    pEl.goalSelect.value = String(goal);

    pEl.goalWeek.textContent = '';
    Days.week().forEach((d) => {
      const cls = `week-dot${d.met ? ' met' : (d.part ? ' part' : '')}${d.today ? ' today' : ''}`;
      pEl.goalWeek.appendChild(el('span', cls, d.label));
    });
  }

  function syncPracticeControls() {
    const dur = String(Settings.get('duration'));
    const diff = Settings.get('difficulty');

    setActivePill(pEl.durationPills, pEl.durationPills.querySelector(`[data-duration="${dur}"]`));
    setActivePill(pEl.difficultyPills, pEl.difficultyPills.querySelector(`[data-difficulty="${diff}"]`));

    pEl.addons.querySelectorAll('[data-addon]').forEach((btn) => {
      const key = btn.getAttribute('data-addon');
      btn.setAttribute('aria-pressed', Settings.get(key) ? 'true' : 'false');
    });
  }

  /* ---------- Practice Lifecycle ---------- */
  function practiceSetup() {
    if (P.timerId) {
      clearInterval(P.timerId);
      P.timerId = null;
    }

    P.active = false;
    P.startTime = null;
    P.wpmSamples = [];
    P.instSamples = [];
    P.lastSampleSecond = -1;
    P.lastSampleCorrect = 0;

    const dur = Settings.get('duration');
    const chars = Math.max(260, Math.ceil((150 * 5 / 60) * dur * 1.3));
    typer.setTarget(buildText({
      chars,
      difficulty: Settings.get('difficulty'),
      caps: Settings.get('caps'),
      nums: Settings.get('nums'),
      punct: Settings.get('punct'),
    }));

    pEl.progress.style.width = '0%';
    pEl.time.textContent = formatClock(dur);
    pEl.wpm.textContent = '0';
    pEl.acc.textContent = '100%';
    pEl.mist.textContent = '0';

    renderPbBadge();
    renderGoalCard();
  }

  function practiceBegin() {
    if (P.active) return;
    Sound.prime();
    P.active = true;
    P.startTime = Date.now();
    P.timerId = setInterval(practiceTick, 100);
  }

  function elapsedSeconds() {
    return P.startTime ? (Date.now() - P.startTime) / 1000 : 0;
  }

  function liveWpm(elapsed) {
    return Math.round((typer.finalCorrect() / 5) / (Math.max(elapsed, 0.05) / 60));
  }

  function updateLiveStats() {
    pEl.wpm.textContent = String(liveWpm(elapsedSeconds()));
    pEl.acc.textContent = `${typer.accuracy()}%`;
    pEl.mist.textContent = String(typer.wrong);
  }

  function practiceTick() {
    const elapsed = elapsedSeconds();
    const remaining = Settings.get('duration') - elapsed;

    if (remaining <= 0) {
      practiceFinish('time');
      return;
    }

    pEl.time.textContent = formatClock(Math.ceil(remaining));
    updateLiveStats();

    const sec = Math.floor(elapsed);
    if (sec > P.lastSampleSecond && sec >= 1) {
      P.lastSampleSecond = sec;
      const now = typer.finalCorrect();
      P.wpmSamples.push(liveWpm(elapsed));
      P.instSamples.push(Math.max(0, Math.round(((now - P.lastSampleCorrect) / 5) * 60)));
      P.lastSampleCorrect = now;
    }
  }

  function computeConsistency(samples) {
    if (!samples || samples.length < 2) return null;
    const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
    if (mean <= 0) return 100;
    const variance = samples.reduce((a, b) => a + Math.pow(b - mean, 2), 0) / samples.length;
    return Math.max(0, Math.min(100, Math.round(100 - (Math.sqrt(variance) / mean) * 100)));
  }

  function renderResults(r, pb) {
    const extras = addonNames(r.addons || '');
    $('res-subtitle').textContent = `${r.duration} seconds · ${capitalize(r.difficulty)}${extras.length ? ` · ${extras.join(', ')}` : ''}`;
    $('res-wpm').textContent = r.wpm;
    $('res-accuracy').textContent = `${r.accuracy}%`;
    $('res-raw').textContent = r.rawWpm;
    $('res-consistency').textContent = r.consistency === null ? '—' : `${r.consistency}%`;
    $('res-mistakes').textContent = r.mistakes;
    $('res-time').textContent = `${r.elapsedSeconds}s`;
    $('res-chart').innerHTML = buildLineChartSVG(
      r.samples,
      `Words per minute across the ${r.elapsedSeconds} second test`,
    );

    const banner = $('res-pb');
    if (pb.isNew) {
      banner.classList.remove('hidden');
      banner.style.animation = 'none';
      void banner.offsetWidth;
      banner.style.animation = '';
      $('res-pb-title').textContent = pb.prev ? 'New personal best!' : 'First score saved — your baseline';
      $('res-pb-sub').textContent = pb.prev
        ? `+${r.wpm - pb.prev} WPM over your previous best of ${pb.prev}`
        : `Beat ${r.wpm} WPM next time to set a new best.`;
    } else {
      banner.classList.add('hidden');
    }

    const todaySec = Days.today().s;
    const goalMin = Settings.get('goalMin');
    const goalPart = todaySec >= goalMin * 60
      ? 'daily goal reached'
      : `today ${Math.round(todaySec / 6) / 10} of ${goalMin} min`;
    const pbPart = !pb.isNew && pb.prev ? ` · personal best ${pb.prev} WPM` : '';
    $('res-goal-line').textContent = `${goalPart} · ${Days.streak()}-day streak${pbPart}`;
  }

  function practiceFinish(reason) {
    if (!P.active) return;
    P.active = false;
    if (P.timerId) {
      clearInterval(P.timerId);
      P.timerId = null;
    }

    const duration = Settings.get('duration');
    const elapsed = Math.max(reason === 'completed' ? elapsedSeconds() : duration, 0.1);
    const typed = typer.typed();
    const netWpm = Math.round((typer.finalCorrect() / 5) / (elapsed / 60));
    const rawWpm = Math.round((typed.length / 5) / (elapsed / 60));
    const code = addonCode();

    const result = {
      date: Date.now(),
      mode: 'practice',
      duration,
      difficulty: Settings.get('difficulty'),
      addons: code,
      wpm: netWpm,
      rawWpm,
      accuracy: typer.accuracy(),
      mistakes: typer.wrong,
      consistency: computeConsistency(P.instSamples),
      elapsedSeconds: Math.round(elapsed),
      samples: P.wpmSamples.slice(),
    };

    const pb = PB.submit(PB.key(duration, result.difficulty, code), netWpm);
    saveHistoryEntry(result);
    const goal = Days.add(elapsed);

    renderResults(result, pb);
    if (pb.isNew) Sound.pb();
    else Sound.finish();

    if (goal.justMet) toast(`Daily goal reached! ${goal.streak}-day streak`);
    srSay(`Test complete. ${netWpm} words per minute, ${result.accuracy}% accuracy.`);
    showView('results');
  }

  /* ---------- Event Listeners ---------- */
  pEl.durationPills.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-duration]');
    if (!btn) return;
    Settings.set('duration', parseInt(btn.getAttribute('data-duration'), 10));
    syncPracticeControls();
    practiceSetup();
    if (e.detail > 0) typer.focus();
  });

  pEl.difficultyPills.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-difficulty]');
    if (!btn) return;
    Settings.set('difficulty', btn.getAttribute('data-difficulty'));
    syncPracticeControls();
    practiceSetup();
    if (e.detail > 0) typer.focus();
  });

  pEl.addons.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-addon]');
    if (!btn) return;
    const key = btn.getAttribute('data-addon');
    Settings.set(key, !Settings.get(key));
    syncPracticeControls();
    practiceSetup();
    if (e.detail > 0) typer.focus();
  });

  pEl.newText.addEventListener('click', () => {
    practiceSetup();
    typer.focus();
  });

  pEl.goalSelect.addEventListener('change', () => {
    Settings.set('goalMin', parseInt(pEl.goalSelect.value, 10));
    renderGoalCard();
  });

  $('res-try-again').addEventListener('click', () => {
    practiceSetup();
    showView('test');
    typer.focus();
  });

  $('res-new-text').addEventListener('click', () => {
    practiceSetup();
    showView('test');
    typer.focus();
  });

  return {
    enter() {
      syncPracticeControls();
      practiceSetup();
      typer.focus();
    },
    leave() {
      if (P.timerId) {
        clearInterval(P.timerId);
        P.timerId = null;
      }
      P.active = false;
    },
    reposition() { typer.reposition(); },
    focus() { typer.focus(); },
  };
}
