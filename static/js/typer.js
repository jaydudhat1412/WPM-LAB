/* Shared typing engine used by Practice, Bot race, and Online race. */

export function createTyper(cfg) {
  const input = cfg.input;
  const textEl = cfg.text;
  const viewport = cfg.viewport;
  const caretEl = cfg.caret;
  const hintEl = cfg.hint || null;
  const strictCorrect = !!cfg.strictCorrect;

  const t = {
    target: '',
    els: [],
    prev: '',
    total: 0,
    correct: 0,
    wrong: 0,
    prefix: 0,
    started: false,
    done: false,
    locked: false,
  };
  let hintRevealed = false;
  let hintHideTimer = null;

  /* ---------- Rendering & Highlighting ---------- */
  function render() {
    textEl.textContent = '';
    t.els = [];

    const frag = document.createDocumentFragment();
    for (let i = 0; i < t.target.length; i++) {
      const span = document.createElement('span');
      span.className = 'ch';
      span.textContent = t.target[i];
      t.els.push(span);
      frag.appendChild(span);
    }

    textEl.appendChild(frag);
    textEl.appendChild(caretEl);
  }

  function recolor(typed) {
    for (let i = 0; i < t.els.length; i++) {
      if (i >= typed.length) {
        t.els[i].className = 'ch';
      } else {
        t.els[i].className = typed[i] === t.target[i] ? 'ch correct' : 'ch incorrect';
      }
    }
  }

  /* ---------- Caret & Viewport Scrolling ---------- */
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
    if (len < t.els.length) {
      rect = t.els[len].getBoundingClientRect();
    } else {
      const last = t.els[t.els.length - 1].getBoundingClientRect();
      rect = { left: last.right, top: last.top, height: last.height };
    }

    const x = rect.left - box.left;
    const y = rect.top - box.top;
    caretEl.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    caretEl.style.height = `${rect.height}px`;
    autoScroll(y);
  }

  function hideHint() {
    if (!hintEl || hintRevealed) return;
    hintRevealed = true;
    hintEl.style.opacity = '0';
    clearTimeout(hintHideTimer);
    hintHideTimer = setTimeout(() => {
      if (hintRevealed) hintEl.style.display = 'none';
    }, 160);
  }

  function begin() {
    t.started = true;
    hideHint();
    if (cfg.onStart) cfg.onStart();
  }

  /* ---------- Strict Correct-Only Input Handler ---------- */
  function processStrictChars(str) {
    if (!str || t.done || t.locked) return;

    let hadError = false;
    for (let i = 0; i < str.length && t.prefix < t.target.length; i++) {
      const expected = t.target[t.prefix];
      if (str[i] === expected) {
        if (!t.started) begin();
        t.total++;
        t.correct++;
        t.els[t.prefix].className = 'ch correct';
        t.prefix++;
        t.prev = t.target.slice(0, t.prefix);
        hadError = false;
        if (cfg.onKey) cfg.onKey(true);
      } else {
        if (!t.started) begin();
        t.total++;
        t.wrong++;
        hadError = true;
        if (cfg.onKey) cfg.onKey(false);
      }
    }

    if (t.prefix < t.els.length) {
      t.els[t.prefix].className = hadError ? 'ch incorrect' : 'ch';
    }

    position(t.prefix);
    if (cfg.onInput) cfg.onInput(t.prefix, t.prefix);

    if (t.prefix >= t.target.length) {
      t.done = true;
      if (cfg.onComplete) cfg.onComplete();
    }
  }

  function handleStrictInput() {
    const raw = input.value;
    input.value = '';
    if (raw) processStrictChars(raw);
  }

  /* ---------- Input & Keyboard Events ---------- */
  input.addEventListener('beforeinput', (e) => {
    if (t.done || t.locked) {
      e.preventDefault();
      return;
    }
    if (strictCorrect && e.inputType && e.inputType.indexOf('delete') === 0) {
      e.preventDefault();
      return;
    }
    if (e.inputType === 'deleteContentBackward' && !t.started) {
      e.preventDefault();
    }
  });

  input.addEventListener('paste', (e) => e.preventDefault());
  input.addEventListener('drop', (e) => e.preventDefault());
  input.addEventListener('cut', (e) => e.preventDefault());

  input.addEventListener('input', (e) => {
    if (e && e.isComposing) return;
    if (t.done || t.locked) {
      input.value = strictCorrect ? '' : t.prev;
      return;
    }

    if (strictCorrect) {
      handleStrictInput();
      return;
    }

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
        if (ok) t.correct++;
        else t.wrong++;
        if (cfg.onKey) cfg.onKey(ok);
      }
    } else if (!t.started && typed.length > 0) {
      begin();
    }

    t.prev = typed;

    let prefix = 0;
    while (prefix < typed.length && typed[prefix] === t.target[prefix]) {
      prefix++;
    }
    t.prefix = prefix;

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
    const blockedKeys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', 'PageUp', 'PageDown'];
    const blockedCombos = ['a', 'A', 'x', 'X', 'v', 'V'];

    if (e.key === 'Tab') {
      e.preventDefault();
      if (cfg.onTab) cfg.onTab();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      if (cfg.onEsc) cfg.onEsc();
      return;
    }

    if (strictCorrect) {
      if (e.key === 'Backspace') {
        e.preventDefault();
        return;
      }
      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.isComposing && e.key && e.key.length === 1) {
        e.preventDefault();
        processStrictChars(e.key);
        return;
      }
    }

    if (
      blockedKeys.indexOf(e.key) !== -1 ||
      ((e.ctrlKey || e.metaKey) && blockedCombos.indexOf(e.key) !== -1)
    ) {
      e.preventDefault();
    }
  });

  input.addEventListener('focus', () => {
    if (strictCorrect) {
      input.value = '';
      return;
    }
    const n = input.value.length;
    try {
      input.setSelectionRange(n, n);
    } catch (e) { /* ignore */ }
  });

  if (cfg.card) {
    cfg.card.addEventListener('mousedown', (e) => {
      e.preventDefault();
      input.focus();
    });
    cfg.card.addEventListener('click', () => {
      input.focus();
      if (cfg.revealOnClick && !t.done && !t.locked) {
        hideHint();
      }
    });
  }

  /* ---------- Public Controller API ---------- */
  t.setTarget = (str) => {
    t.target = str;
    t.prev = '';
    t.total = 0;
    t.correct = 0;
    t.wrong = 0;
    t.prefix = 0;
    t.started = false;
    t.done = false;

    input.value = '';
    viewport.scrollTop = 0;
    render();
    recolor('');

    if (hintEl) {
      clearTimeout(hintHideTimer);
      hintRevealed = false;
      hintEl.style.display = 'flex';
      hintEl.style.opacity = '1';
    }
    requestAnimationFrame(() => position(0));
  };

  t.lock = (v) => {
    t.locked = !!v;
  };

  t.focus = () => {
    input.focus();
  };

  t.typed = () => t.prev;

  t.reposition = () => {
    requestAnimationFrame(() => position(t.prev.length));
  };

  t.finalCorrect = () => {
    const n = Math.min(t.prev.length, t.target.length);
    let count = 0;
    for (let i = 0; i < n; i++) {
      if (t.prev[i] === t.target[i]) count++;
    }
    return count;
  };

  t.accuracy = () => (t.total ? Math.round((t.correct / t.total) * 100) : 100);

  t.appendTarget = (extra) => {
    t.target += extra;
    const frag = document.createDocumentFragment();
    for (let i = 0; i < extra.length; i++) {
      const span = document.createElement('span');
      span.className = 'ch';
      span.textContent = extra[i];
      t.els.push(span);
      frag.appendChild(span);
    }
    textEl.insertBefore(frag, caretEl);
  };

  if (window.ResizeObserver) {
    new ResizeObserver(() => {
      if (t.els.length) t.reposition();
    }).observe(textEl);
  }

  return t;
}
