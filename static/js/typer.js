/* Shared typing engine used by Practice, Bot race, and Online race. */

export function createTyper(cfg) {
  const input = cfg.input;
  const textEl = cfg.text;
  const viewport = cfg.viewport;
  const caretEl = cfg.caret;
  const hintEl = cfg.hint || null;

  const t = {
    target: '', els: [], prev: '',
    total: 0, correct: 0, wrong: 0,
    prefix: 0, started: false, done: false, locked: false,
  };

  function render() {
    textEl.textContent = '';
    t.els = [];
    const frag = document.createDocumentFragment();
    for (let i = 0; i < t.target.length; i++) {
      const s = document.createElement('span');
      s.className = 'ch';
      s.textContent = t.target[i];
      t.els.push(s);
      frag.appendChild(s);
    }
    textEl.appendChild(frag);
    textEl.appendChild(caretEl);
  }

  function recolor(typed) {
    for (let i = 0; i < t.els.length; i++) {
      t.els[i].className = i < typed.length ? (typed[i] === t.target[i] ? 'ch correct' : 'ch incorrect') : 'ch';
    }
  }

  function autoScroll(y) {
    const lineHeight = parseFloat(getComputedStyle(textEl).lineHeight) || 30;
    const vh = viewport.clientHeight;
    const inView = y - viewport.scrollTop;
    const lines = Math.max(1, Math.round(vh / lineHeight));
    const line = Math.round(y / lineHeight);
    if (inView >= (lines - 1) * lineHeight - 2) {
      viewport.scrollTo({ top: Math.max(0, (line - 1) * lineHeight), behavior: 'smooth' });
    } else if (inView < 0) {
      viewport.scrollTo({ top: Math.max(0, line * lineHeight), behavior: 'smooth' });
    }
  }

  function position(len) {
    if (!t.els.length) return;
    const box = textEl.getBoundingClientRect();
    let rect;
    if (len < t.els.length) rect = t.els[len].getBoundingClientRect();
    else {
      const l = t.els[t.els.length - 1].getBoundingClientRect();
      rect = { left: l.right, top: l.top, height: l.height };
    }
    const x = rect.left - box.left;
    const y = rect.top - box.top;
    caretEl.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    caretEl.style.height = `${rect.height}px`;
    autoScroll(y);
  }

  function begin() {
    t.started = true;
    if (hintEl) {
      hintEl.style.opacity = '0';
      setTimeout(() => { if (t.started) hintEl.style.display = 'none'; }, 160);
    }
    if (cfg.onStart) cfg.onStart();
  }

  input.addEventListener('beforeinput', (e) => {
    if (t.done || t.locked) { e.preventDefault(); return; }
    if (e.inputType === 'deleteContentBackward' && !t.started) e.preventDefault();
  });
  input.addEventListener('paste', (e) => { e.preventDefault(); });
  input.addEventListener('drop', (e) => { e.preventDefault(); });
  input.addEventListener('cut', (e) => { e.preventDefault(); });

  input.addEventListener('input', () => {
    if (t.done || t.locked) { input.value = t.prev; return; }
    let typed = input.value;
    if (typed.length > t.target.length) {
      typed = typed.slice(0, t.target.length);
      input.value = typed;
    }
    const prev = t.prev;
    if (typed.length > prev.length && typed.indexOf(prev) === 0) {
      if (!t.started) begin();
      for (let i = prev.length; i < typed.length; i++) {
        t.total++;
        const ok = typed[i] === t.target[i];
        if (ok) t.correct++; else t.wrong++;
        if (cfg.onKey) cfg.onKey(ok);
      }
    } else if (!t.started && typed.length > 0) {
      begin();
    }
    t.prev = typed;
    let p = 0;
    while (p < typed.length && typed[p] === t.target[p]) p++;
    t.prefix = p;
    recolor(typed);
    position(typed.length);
    if (cfg.onInput) cfg.onInput(typed.length, t.prefix);
    const finished = cfg.requireExact ? typed === t.target : typed.length >= t.target.length;
    if (finished) {
      t.done = true;
      if (cfg.onComplete) cfg.onComplete();
    }
  });

  input.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      if (cfg.onTab) cfg.onTab();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      if (cfg.onEsc) cfg.onEsc();
    } else if (
      ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'].indexOf(e.key) !== -1 ||
      ((e.ctrlKey || e.metaKey) && ['a', 'A', 'x', 'X', 'v', 'V'].indexOf(e.key) !== -1)
    ) {
      e.preventDefault();
    }
  });

  input.addEventListener('focus', () => {
    const n = input.value.length;
    try { input.setSelectionRange(n, n); } catch (e) { /* ignore */ }
  });
  if (cfg.card) cfg.card.addEventListener('click', () => { input.focus(); });

  t.setTarget = (str) => {
    t.target = str;
    t.prev = ''; t.total = 0; t.correct = 0; t.wrong = 0; t.prefix = 0;
    t.started = false; t.done = false;
    input.value = '';
    viewport.scrollTop = 0;
    render();
    recolor('');
    if (hintEl) { hintEl.style.display = 'flex'; hintEl.style.opacity = '1'; }
    requestAnimationFrame(() => { position(0); });
  };
  t.lock = (v) => { t.locked = !!v; };
  t.focus = () => { input.focus(); };
  t.typed = () => t.prev;
  t.reposition = () => { requestAnimationFrame(() => { position(t.prev.length); }); };
  t.finalCorrect = () => {
    const n = Math.min(t.prev.length, t.target.length);
    let c = 0;
    for (let i = 0; i < n; i++) { if (t.prev[i] === t.target[i]) c++; }
    return c;
  };
  t.accuracy = () => (t.total ? Math.round((t.correct / t.total) * 100) : 100);
  t.appendTarget = (extra) => {
    t.target += extra;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < extra.length; i++) {
      const s = document.createElement('span');
      s.className = 'ch';
      s.textContent = extra[i];
      t.els.push(s);
      frag.appendChild(s);
    }
    textEl.insertBefore(frag, caretEl);
  };
  if (window.ResizeObserver) new ResizeObserver(() => { if (t.els.length) t.reposition(); }).observe(textEl);
  return t;
}
