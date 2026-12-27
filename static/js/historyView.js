/* History view rendering and reset controls. */

import { buildLineChartSVG } from './charts.js?v=18';
import { clearHistory, getStorageMode, loadHistory } from './storage.js?v=18';
import { $, addonNames, capitalize, esc, ordinal } from './utils.js?v=18';

export function initHistoryView({ getUser } = {}) {
  function updateStorageNote() {
    const note = $('history-storage-note');
    if (!note) return;
    const mode = getStorageMode();
    const user = getUser ? getUser() : null;
    if (mode === 'guest' && user && user.expiresAt) {
      const daysLeft = Math.max(1, Math.ceil((user.expiresAt - Date.now()) / (24 * 60 * 60 * 1000)));
      note.textContent = `Guest mode · saved in this browser only (${daysLeft}d left before auto-delete)`;
    } else if (mode === 'user') {
      note.textContent = 'Saved to your SQLite account';
    } else {
      note.textContent = 'Sign in or continue as guest to save your history';
    }
  }
  function formatDate(ts) {
    try {
      return new Date(ts).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
    } catch (e) { return ''; }
  }

  function modeLabel(h) {
    const mode = ['practice', 'race', 'online'].indexOf(h.mode) !== -1 ? h.mode : 'practice';
    if (mode === 'race') return `Race · ${ordinal(Number(h.place) || 1)} of ${Number(h.players) || 5}`;
    if (mode === 'online') return `Online · ${ordinal(Number(h.place) || 1)} of ${Number(h.players) || 2}`;
    const diff = ['easy', 'medium', 'hard'].indexOf(h.difficulty) !== -1 ? h.difficulty : 'medium';
    const extras = addonNames(typeof h.addons === 'string' ? h.addons : '');
    return `${Number(h.duration) || 0}s · ${capitalize(diff)}${extras.length ? ` + ${extras.join(', ')}` : ''}`;
  }

  function render() {
    updateStorageNote();
    const hist = loadHistory().filter((h) => h && typeof h === 'object');
    if (!hist.length) {
      $('history-empty').classList.remove('hidden');
      $('history-content').classList.add('hidden');
      return;
    }
    $('history-empty').classList.add('hidden');
    $('history-content').classList.remove('hidden');
    const best = Math.max.apply(null, hist.map((h) => Number(h.wpm) || 0));
    const avgWpm = Math.round(hist.reduce((a, h) => a + (Number(h.wpm) || 0), 0) / hist.length);
    const avgAcc = Math.round(hist.reduce((a, h) => a + (Number(h.accuracy) || 0), 0) / hist.length);
    $('hist-count').textContent = hist.length;
    $('hist-best').textContent = best;
    $('hist-avg-wpm').textContent = avgWpm;
    $('hist-avg-acc').textContent = `${avgAcc}%`;
    const recent = hist.slice(-20);
    $('history-chart').innerHTML = buildLineChartSVG(
      recent.map((h) => Number(h.wpm) || 0),
      `WPM across your last ${recent.length} tests`,
    );
    $('history-tbody').innerHTML = hist.slice().reverse().slice(0, 25).map((h) => (
      `<tr style="border-bottom:1px solid var(--border)">` +
      `<td class="py-2.5 px-3">${esc(formatDate(Number(h.date)))}</td>` +
      `<td class="py-2.5 px-3" style="color:var(--muted)">${esc(modeLabel(h))}</td>` +
      `<td class="py-2.5 px-3 text-right font-mono" style="color:var(--accent-text)">${Number(h.wpm) || 0}</td>` +
      `<td class="py-2.5 px-3 text-right font-mono">${Number(h.accuracy) || 0}%</td>` +
      `<td class="py-2.5 px-3 text-right font-mono" style="color:var(--bad)">${Number(h.mistakes) || 0}</td>` +
      `</tr>`
    )).join('');
  }

  $('clear-history-btn').addEventListener('click', () => {
    const isGuest = getStorageMode() === 'guest';
    const msg = isGuest
      ? 'Clear your guest test history stored in this browser? This cannot be undone.'
      : 'Clear your saved test history from your account and this device? This cannot be undone.';
    if (window.confirm(msg)) {
      clearHistory();
      render();
    }
  });

  return { render };
}
