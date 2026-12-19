/* Home landing page live stats updater. */

import { Days, loadHistory } from './storage.js?v=6';
import { $ } from './utils.js?v=6';

export function initHomeView() {
  function render() {
    const hist = loadHistory().filter((h) => h && typeof h === 'object');
    const best = hist.length ? Math.max.apply(null, hist.map((h) => Number(h.wpm) || 0)) : 0;
    const avg = hist.length
      ? Math.round(hist.reduce((sum, h) => sum + (Number(h.wpm) || 0), 0) / hist.length)
      : 0;
    const streak = Days.streak();

    if ($('home-stat-best')) $('home-stat-best').textContent = best ? `${best}` : '—';
    if ($('home-stat-tests')) $('home-stat-tests').textContent = String(hist.length);
    if ($('home-stat-avg')) $('home-stat-avg').textContent = avg ? `${avg}` : '—';
    if ($('home-stat-streak')) $('home-stat-streak').textContent = `${streak}d`;
  }

  return {
    enter() {
      render();
    },
    render,
  };
}
