/* Online multiplayer race over WebSocket (/ws). */

import { clearTimers, climberAvatarSVG, createCliff, initials, renderStandings, runCountdown } from './cliff.js?v=11';
import { Sound } from './sound.js?v=11';
import { Days, saveHistoryEntry, Settings } from './storage.js?v=11';
import { createTyper } from './typer.js?v=11';
import { $, el, ordinal, randInt, srSay, toast } from './utils.js?v=11';

export function initOnlineRace() {
  const O = {
    ws: null,
    connectTimer: null,
    wakeTimer: null,
    state: 'idle', // idle | connecting | lobby | countdown | racing | results
    me: '',
    room: null,
    text: '',
    cliff: null,
    cliffIds: null,
    timers: [],
    sendTimer: null,
    lastSent: -1,
    lastSentAt: 0,
    t0: 0,
    deadline: 0,
    statusTimer: null,
    wantLeave: false,
    done: false,
    saved: false,
    errorTimer: null,
    streak: 0,
    positions: {},
    finishedIds: {},
    names: {},
  };

  const oEl = {
    connect: $('on-connect'),
    lobby: $('on-lobby'),
    arena: $('on-arena'),
    results: $('on-results'),
    error: $('on-error'),
    name: $('on-name'),
    code: $('on-code'),
    quick: $('on-quick'),
    create: $('on-create'),
    join: $('on-join'),
    status: $('on-lobby-status'),
    title: $('on-lobby-title'),
    roomCode: $('on-room-code'),
    codeBox: $('on-code-box'),
    seats: $('on-seats'),
    start: $('on-start'),
    lanes: $('on-lanes'),
    countdown: $('on-countdown'),
    battleStatus: $('on-battle-status'),
    streakEl: $('on-streak'),
    summitBanner: $('on-summit-banner'),
    summitTitle: $('on-summit-title'),
    summitSub: $('on-summit-sub'),
    card: $('online-card'),
    wpm: $('on-wpm'),
    acc: $('on-acc'),
    prog: $('on-prog'),
    note: $('on-arena-note'),
  };

  function updateStreakUI() {
    if (!oEl.streakEl) return;
    if (O.streak >= 5) {
      oEl.streakEl.classList.remove('hidden');
      oEl.streakEl.textContent = `⚡ ${O.streak}${O.streak >= 10 ? ' 🔥 Surge!' : ' clean'}`;
    } else {
      oEl.streakEl.classList.add('hidden');
    }
  }

  function updateBattleStatus() {
    if (!oEl.battleStatus || O.state !== 'racing' || !O.cliffIds || !O.text) return;

    const myPos = O.positions[O.me] || 0;
    const total = Math.max(1, O.text.length);
    const others = Object.keys(O.cliffIds).filter((id) => id !== O.me);
    if (!others.length) return;

    const ahead = others.filter((id) => O.finishedIds[id] || (O.positions[id] || 0) > myPos);
    const rank = ahead.length + 1;

    if (rank === 1) {
      let bestOther = others[0];
      others.forEach((id) => {
        if ((O.positions[id] || 0) > (O.positions[bestOther] || 0)) bestOther = id;
      });
      const leadPct = Math.max(1, Math.round(((myPos - (O.positions[bestOther] || 0)) / total) * 100));
      oEl.battleStatus.textContent = `🥇 1st Place · Leading by ${leadPct}%`;
    } else {
      let leader = ahead[0];
      ahead.forEach((id) => {
        if (O.finishedIds[id] || (O.positions[id] || 0) > (O.positions[leader] || 0)) leader = id;
      });
      const leaderPos = O.finishedIds[leader] ? total : (O.positions[leader] || 0);
      const gapPct = Math.max(1, Math.round(((leaderPos - myPos) / total) * 100));
      const rankLabel = rank === 2 ? '🥈 2nd Place' : (rank === 3 ? '🥉 3rd Place' : `${ordinal(rank)} Place`);
      oEl.battleStatus.textContent = `${rankLabel} · ${gapPct}% behind ${O.names[leader] || 'Leader'}`;
    }
  }

  function flashError() {
    if (!oEl.card) return;
    oEl.card.classList.add('has-error');
    clearTimeout(O.errorTimer);
    O.errorTimer = setTimeout(() => {
      if (oEl.card) oEl.card.classList.remove('has-error');
    }, 220);
  }

  const onTyper = createTyper({
    input: $('online-input'),
    text: $('online-text'),
    viewport: $('online-viewport'),
    caret: $('online-caret'),
    card: $('online-card'),
    strictCorrect: true,
    onKey: (ok) => {
      Sound.key(ok);
      if (!ok) {
        O.streak = 0;
        if (O.cliff) {
          O.cliff.surge(O.me, false);
          O.cliff.slip(O.me);
        }
        flashError();
      } else {
        O.streak++;
        clearTimeout(O.errorTimer);
        if (oEl.card) oEl.card.classList.remove('has-error');
        if (O.streak >= 8 && O.cliff) {
          O.cliff.surge(O.me, true);
        }
      }
      updateStreakUI();
    },
    onInput: (len, prefix) => {
      if (O.state !== 'racing') return;

      const total = Math.max(1, O.text.length);
      const frac = prefix / total;
      O.positions[O.me] = Math.max(O.positions[O.me] || 0, prefix);
      if (O.cliff) O.cliff.set(O.me, frac);

      const pct = Math.round(frac * 100);
      oEl.prog.textContent = `${pct}%`;

      const elapsed = O.t0 ? Math.max((performance.now() - O.t0) / 1000, 0.5) : 0.5;
      const liveWpm = Math.round((onTyper.finalCorrect() / 5) / (elapsed / 60));
      oEl.wpm.textContent = String(liveWpm);
      oEl.acc.textContent = `${onTyper.accuracy()}%`;
      if (O.cliff && !O.done) O.cliff.sub(O.me, `${liveWpm} WPM`);

      const now = performance.now();
      if (!O.done && prefix !== O.lastSent && (now - O.lastSentAt >= 35 || prefix >= total)) {
        O.lastSent = prefix;
        O.lastSentAt = now;
        oSend({ type: 'progress', pos: prefix });
      }

      updateBattleStatus();
    },
    onComplete: () => {
      oSend({ type: 'finish', typed: onTyper.typed(), accuracy: onTyper.accuracy() });
      O.done = true;
      O.finishedIds[O.me] = true;
      if (oEl.card) oEl.card.classList.remove('has-error');
      oEl.note.textContent = 'Finished! Waiting for the others…';
    },
  });
  onTyper.lock(true);

  /* ---------- Server URL & Background Wakeup ---------- */
  function isServedByPython() {
    const meta = document.querySelector('meta[name="tp-server"]');
    return !!meta && meta.getAttribute('content') === 'on';
  }

  function configuredWsMeta() {
    const meta = document.querySelector('meta[name="tp-ws-url"]');
    return meta ? String(meta.getAttribute('content') || '').trim() : '';
  }

  function isLocalWs(url) {
    return /^wss?:\/\/(localhost|127\.0\.0\.1)(:|\/|$)/i.test(url);
  }

  function normaliseServerUrl(raw) {
    let u = String(raw || '').trim();
    if (!u) return defaultServerUrl();
    if (/^https:\/\//i.test(u)) u = `wss://${u.slice(8)}`;
    else if (/^http:\/\//i.test(u)) u = `ws://${u.slice(7)}`;
    else if (!/^wss?:\/\//i.test(u)) u = `${isLocalWs(`ws://${u}`) ? 'ws://' : 'wss://'}${u}`;
    if (!/\/ws\/?$/.test(u)) u = `${u.replace(/\/+$/, '')}/ws`;
    return u;
  }

  function defaultServerUrl() {
    if (isServedByPython()) {
      const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
      return `${proto}${location.host}/ws`;
    }
    const metaUrl = configuredWsMeta();
    if (metaUrl) return normaliseServerUrl(metaUrl);
    return 'ws://localhost:8000/ws';
  }

  function warmBackend() {
    if (isServedByPython()) return;
    const wsUrl = defaultServerUrl();
    if (!wsUrl || isLocalWs(wsUrl)) return;
    const healthUrl = wsUrl.replace(/^ws(s?):\/\//i, 'http$1://').replace(/\/ws\/?$/, '/health');
    try {
      fetch(healthUrl, { mode: 'cors' }).catch(() => {});
    } catch (e) { /* ignore */ }
  }

  /* ---------- UI & WebSocket Helpers ---------- */
  function onShow(panel) {
    ['connect', 'lobby', 'arena', 'results'].forEach((k) => {
      oEl[k].classList.toggle('hidden', k !== panel);
    });
  }

  function onError(msg) {
    oEl.error.textContent = msg;
    oEl.error.classList.toggle('hidden', !msg);
  }

  function setConnecting(v) {
    [oEl.quick, oEl.create, oEl.join].forEach((btn) => {
      btn.disabled = !!v;
    });
    oEl.quick.textContent = v ? 'Connecting…' : 'Quick race';
  }

  function myName() {
    let n = oEl.name.value.replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 14);
    if (!n) n = Settings.get('name') || `Guest${randInt(100, 999)}`;
    Settings.set('name', n);
    oEl.name.value = n;
    return n;
  }

  function oSend(obj) {
    if (O.ws && O.ws.readyState === 1) {
      O.ws.send(JSON.stringify(obj));
    }
  }

  function oReset() {
    clearTimeout(O.connectTimer);
    O.connectTimer = null;
    clearTimeout(O.wakeTimer);
    O.wakeTimer = null;
    clearTimeout(O.errorTimer);
    O.errorTimer = null;
    clearTimers(O.timers);
    clearInterval(O.sendTimer);
    O.sendTimer = null;
    clearInterval(O.statusTimer);
    O.statusTimer = null;

    O.ws = null;
    O.state = 'idle';
    O.room = null;
    O.me = '';
    O.text = '';
    O.done = false;
    O.streak = 0;
    O.positions = {};
    O.finishedIds = {};

    if (oEl.card) oEl.card.classList.remove('has-error');
    if (oEl.streakEl) oEl.streakEl.classList.add('hidden');
    if (oEl.summitBanner) oEl.summitBanner.classList.add('hidden');
    if (oEl.battleStatus) oEl.battleStatus.textContent = '🏁 Ready to race';

    O.lastSent = -1;
    O.t0 = 0;
    onTyper.lock(true);
    oEl.countdown.classList.add('hidden');
  }

  function oDisconnect() {
    O.wantLeave = true;
    const old = O.ws;
    oReset();
    onShow('connect');
    setConnecting(false);
    if (old) {
      try {
        old.close();
      } catch (e) { /* ignore */ }
    }
  }

  function oConnect(firstMsg) {
    if (O.ws) return;
    onError('');

    const url = defaultServerUrl();
    const name = myName();
    setConnecting(true);
    O.state = 'connecting';
    O.wantLeave = false;

    let ws;
    try {
      ws = new WebSocket(url);
    } catch (e) {
      setConnecting(false);
      O.state = 'idle';
      onError(`That server address is not valid: ${url}`);
      return;
    }

    O.ws = ws;
    const remote = !isLocalWs(url);
    O.connectTimer = setTimeout(() => {
      if (ws.readyState !== 1) {
        try {
          ws.close();
        } catch (e) { /* ignore */ }
      }
    }, remote ? 45000 : 6000);

    if (remote) {
      O.wakeTimer = setTimeout(() => {
        if (O.state === 'connecting') oEl.quick.textContent = 'Waking server…';
      }, 2500);
    }

    ws.onopen = () => {
      clearTimeout(O.connectTimer);
      clearTimeout(O.wakeTimer);
      oSend({ type: 'hello', name });
      oSend(firstMsg);
    };

    ws.onmessage = (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch (e) {
        return;
      }
      if (msg && typeof msg === 'object') oHandle(msg);
    };

    ws.onclose = () => {
      clearTimeout(O.connectTimer);
      clearTimeout(O.wakeTimer);
      const wasConnecting = O.state === 'connecting';
      const intended = O.wantLeave;
      oReset();
      onShow('connect');
      setConnecting(false);

      if (!intended) {
        if (wasConnecting) {
          onError(remote
            ? 'Could not reach the race server. If it was sleeping, please wait a few seconds and try again.'
            : 'Could not reach the race server. Make sure "python main.py" is running.');
        } else {
          onError('Connection to the server was lost.');
        }
      }
    };

    ws.onerror = () => {};
  }

  /* ---------- Incoming Server Messages ---------- */
  function oHandle(msg) {
    switch (msg.type) {
      case 'welcome':
        O.me = String(msg.id);
        break;
      case 'room':
        onRoom(msg);
        break;
      case 'start':
        onStartMsg(msg);
        break;
      case 'progress':
        onProgress(msg);
        break;
      case 'finished':
        onFinished(msg);
        break;
      case 'results':
        onResults(msg);
        break;
      case 'left':
        oDisconnect();
        break;
      case 'error':
        setConnecting(false);
        if (O.state === 'connecting' || O.state === 'idle') {
          oDisconnect();
          onShow('connect');
          onError(String(msg.message || 'Something went wrong.'));
        } else {
          toast(String(msg.message || 'Something went wrong.'));
        }
        break;
    }
  }

  function onRoom(msg) {
    const wasLobbyish = O.state === 'connecting' || O.state === 'lobby' || O.state === 'results';
    O.room = msg;
    msg.players.forEach((p) => {
      O.names[p.id] = p.name;
    });
    setConnecting(false);

    if (msg.state === 'lobby') {
      if (wasLobbyish || O.state === 'idle') {
        O.state = 'lobby';
        clearTimers(O.timers);
        onShow('lobby');
        renderLobby();
      }
      return;
    }

    if ((O.state === 'racing' || O.state === 'countdown') && O.cliff) {
      const present = {};
      msg.players.forEach((p) => {
        present[p.id] = true;
      });
      Object.keys(O.names).forEach((id) => {
        if (!present[id] && O.cliffIds && O.cliffIds[id]) {
          O.cliff.left(id);
        }
      });
    }
  }

  function renderLobby() {
    const r = O.room;
    if (!r) return;

    oEl.title.textContent = r.public ? 'Quick race lobby' : 'Private room';
    oEl.roomCode.textContent = r.code;
    oEl.codeBox.classList.toggle('hidden', r.public);
    oEl.seats.textContent = '';

    for (let i = 0; i < r.max; i++) {
      const p = r.players[i];
      const isYou = p && p.id === O.me;
      const seat = el('div', `seat${p ? (isYou ? ' you' : '') : ' empty'}`);

      if (p) {
        const avatar = el('span', `seat-avatar${isYou ? ' you' : ''}`);
        if (!isYou) {
          avatar.style.setProperty('--c', `hsl(${(i * 67 + 200) % 360} 72% 58%)`);
        }
        avatar.innerHTML = climberAvatarSVG(isYou, false);
        seat.appendChild(avatar);

        const nm = el('div', 'font-semibold truncate', p.name);
        if (isYou) nm.appendChild(el('span', 'tag', 'you'));
        if (p.id === r.host) nm.appendChild(el('span', 'tag', 'host'));
        seat.appendChild(nm);
      } else {
        seat.appendChild(el('span', 'text-sm', 'Waiting for climber…'));
      }
      oEl.seats.appendChild(seat);
    }

    const isHost = r.host === O.me;
    oEl.start.classList.toggle('hidden', r.public || !isHost);
    oEl.start.disabled = r.players.length < 2;
    O.deadline = r.starts_in === null || r.starts_in === undefined ? 0 : Date.now() + r.starts_in;

    updateLobbyStatus();
    clearInterval(O.statusTimer);
    O.statusTimer = setInterval(updateLobbyStatus, 250);
  }

  function updateLobbyStatus() {
    const r = O.room;
    if (!r || O.state !== 'lobby') return;

    const n = r.players.length;
    let text;
    if (O.deadline) {
      text = `Race starts in ${Math.max(0, Math.ceil((O.deadline - Date.now()) / 1000))}s…`;
    } else if (r.public) {
      text = n < 2
        ? 'Waiting for an opponent… the race starts 10 seconds after the second player joins.'
        : 'Starting soon…';
    } else {
      text = r.host === O.me
        ? (n < 2 ? 'Share the room code with friends. You can start once someone joins.' : `${n} players ready. Start whenever you like.`)
        : 'Waiting for the host to start the race.';
    }
    oEl.status.textContent = text;
  }

  function onStartMsg(msg) {
    clearInterval(O.statusTimer);
    O.statusTimer = null;
    clearTimers(O.timers);

    O.text = String(msg.text || '');
    O.state = 'countdown';
    O.done = false;
    O.saved = false;
    O.streak = 0;
    O.positions = {};
    O.finishedIds = {};

    const list = msg.players.map((p) => ({ id: p.id, name: p.name, you: p.id === O.me }));
    list.sort((a, b) => (b.you ? 1 : 0) - (a.you ? 1 : 0));

    O.cliffIds = {};
    list.forEach((p) => {
      O.cliffIds[p.id] = true;
      O.positions[p.id] = 0;
      O.names[p.id] = p.name;
    });

    O.cliff = createCliff(oEl.lanes, list);
    oEl.wpm.textContent = '0';
    oEl.acc.textContent = '100%';
    oEl.prog.textContent = '0%';
    oEl.note.textContent = 'Only correct letters move your character forward';

    if (oEl.card) oEl.card.classList.remove('has-error');
    if (oEl.streakEl) oEl.streakEl.classList.add('hidden');
    if (oEl.summitBanner) oEl.summitBanner.classList.add('hidden');
    if (oEl.battleStatus) oEl.battleStatus.textContent = '🏁 Ready to race';

    O.lastSent = -1;
    O.t0 = 0;
    onTyper.lock(true);
    onTyper.setTarget(O.text);
    onShow('arena');
    Sound.prime();

    runCountdown(oEl.countdown, () => {
      O.state = 'racing';
      O.t0 = performance.now();
      onTyper.lock(false);
      onTyper.focus();
      O.lastSent = -1;
      O.lastSentAt = 0;
      updateBattleStatus();

      O.sendTimer = setInterval(() => {
        if (O.state !== 'racing' || O.done) return;
        if (onTyper.prefix !== O.lastSent) {
          O.lastSent = onTyper.prefix;
          O.lastSentAt = performance.now();
          oSend({ type: 'progress', pos: onTyper.prefix });
        }
      }, 45);
    }, O.timers);

    srSay('Race starting');
  }

  function onProgress(msg) {
    if (!O.cliff || !O.text) return;
    const total = Math.max(1, O.text.length);
    const elapsed = O.t0 ? Math.max((performance.now() - O.t0) / 1000, 0.5) : 0.5;

    msg.p.forEach((row) => {
      const id = row[0];
      if (id === O.me || !O.cliffIds[id]) return;
      const pos = Number(row[1]) || 0;
      const prev = O.positions[id] || 0;
      O.positions[id] = Math.max(prev, pos);
      O.cliff.set(id, O.positions[id] / total);
      if (!O.finishedIds[id]) {
        const estWpm = Math.round((O.positions[id] / 5) / (elapsed / 60));
        O.cliff.sub(id, `${estWpm} WPM`);
      }
    });

    updateBattleStatus();
  }

  function onFinished(msg) {
    if (!O.cliff || !O.cliffIds || !O.cliffIds[msg.id]) return;
    const place = Number(msg.place) || 1;
    const wpm = Number(msg.wpm) || 0;
    O.finishedIds[msg.id] = true;
    O.positions[msg.id] = O.text.length;

    O.cliff.place(msg.id, place);
    O.cliff.sub(msg.id, `${wpm} WPM`);

    if (msg.id === O.me) {
      oEl.wpm.textContent = String(wpm);
      oEl.prog.textContent = '100%';
      O.cliff.surge(O.me, true);
      if (oEl.summitBanner) {
        oEl.summitBanner.classList.remove('hidden');
        oEl.summitTitle.textContent = place === 1
          ? '🏆 1st Place! Finished First!'
          : `🏁 Finished (${ordinal(place)} Place)`;
        oEl.summitSub.textContent = `${wpm} WPM · Waiting for other players…`;
      }
      if (oEl.battleStatus) {
        oEl.battleStatus.textContent = place === 1 ? '🏆 1st Place! Finished!' : `🏁 Finished ${ordinal(place)}`;
      }
    } else {
      updateBattleStatus();
    }
  }

  function onResults(msg) {
    if (O.state === 'results') return;
    clearInterval(O.sendTimer);
    O.sendTimer = null;
    O.state = 'results';
    O.lastSent = -1;
    O.t0 = 0;
    onTyper.lock(true);

    const rows = (msg.standings || []).map((s) => ({
      id: s.id,
      name: String(s.name),
      place: Number(s.place),
      wpm: Number(s.wpm) || 0,
      finished: !!s.finished,
      pct: Number(s.pct) || 0,
    }));

    const mine = rows.filter((r) => r.id === O.me)[0];
    $('on-res-title').textContent = !mine
      ? 'Race finished'
      : (!mine.finished ? 'Race over' : (mine.place === 1 ? 'You won the race!' : `You came ${ordinal(mine.place)} of ${rows.length}`));
    $('on-res-sub').textContent = `${rows.length} players · same passage for everyone`;
    renderStandings($('on-standings'), rows, O.me);

    if (mine && mine.finished && !O.saved) {
      O.saved = true;
      const secs = mine.wpm ? Math.round((O.text.length / 5) / (mine.wpm / 60)) : 0;
      saveHistoryEntry({
        date: Date.now(),
        mode: 'online',
        duration: secs,
        difficulty: 'medium',
        wpm: mine.wpm,
        accuracy: onTyper.accuracy(),
        mistakes: onTyper.wrong,
        place: mine.place,
        players: rows.length,
        samples: [],
      });
      const goal = Days.add(secs);
      if (goal.justMet) toast(`Daily goal reached! ${goal.streak}-day streak`);
      if (mine.place === 1) Sound.pb();
      else Sound.finish();
    }

    onShow('results');
    srSay('Race finished.');
  }

  /* ---------- Event Listeners ---------- */
  oEl.quick.addEventListener('click', () => oConnect({ type: 'quick' }));
  oEl.create.addEventListener('click', () => oConnect({ type: 'create' }));

  oEl.join.addEventListener('click', () => {
    const code = oEl.code.value.trim().toUpperCase();
    if (code.length !== 4) {
      onError('Enter the 4-letter room code.');
      oEl.code.focus();
      return;
    }
    oConnect({ type: 'join', code });
  });

  oEl.code.addEventListener('input', () => {
    oEl.code.value = oEl.code.value.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    if (oEl.code.value.length === 4) onError('');
  });
  oEl.code.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') oEl.join.click();
  });

  oEl.start.addEventListener('click', () => oSend({ type: 'start' }));
  $('on-leave').addEventListener('click', oDisconnect);
  $('on-arena-leave').addEventListener('click', oDisconnect);
  $('on-res-leave').addEventListener('click', oDisconnect);
  $('on-again').addEventListener('click', () => oSend({ type: 'again' }));

  $('on-copy').addEventListener('click', () => {
    const code = oEl.roomCode.textContent;
    let shareText = code;
    try {
      if (window.location && window.location.origin) {
        shareText = `${window.location.origin}${window.location.pathname}?room=${code}`;
      }
    } catch (e) { /* ignore */ }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(shareText).then(
        () => toast('Room link copied! Send to friends'),
        () => toast(`Room code: ${code}`),
      );
    } else {
      toast(`Room code: ${code}`);
    }
  });

  warmBackend();

  return {
    enter() {
      oDisconnect();
      oEl.name.value = Settings.get('name') || '';
      onError('');
      setConnecting(false);
      onShow('connect');
    },
    leave() { oDisconnect(); },
    reposition() { onTyper.reposition(); },
    focus() { onTyper.focus(); },
    isRacing() { return O.state === 'racing'; },
    setRoomCode(clean) { oEl.code.value = clean; },
  };
}
