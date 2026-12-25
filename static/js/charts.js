/* Hand-drawn SVG line chart builder with smooth gradient area fill. */

import { esc } from './utils.js?v=16';

let chartSeq = 0;

export function buildLineChartSVG(data, ariaLabel) {
  if (!data || data.length < 2) {
    return '<p class="text-sm py-10 text-center" style="color:var(--muted)">Not enough data yet — finish a longer test to see a graph.</p>';
  }
  chartSeq += 1;
  const gradId = `wpm-area-${chartSeq}`;
  const w = 720;
  const h = 220;
  const padL = 42;
  const padR = 12;
  const padT = 14;
  const padB = 14;
  const innerW = w - padL - padR;
  const innerH = h - padT - padB;
  const maxVal = Math.max.apply(null, data);
  const niceMax = Math.max(10, Math.ceil((maxVal || 10) / 10) * 10);
  const x = (i) => padL + (data.length <= 1 ? 0 : (i / (data.length - 1)) * innerW);
  const y = (v) => padT + innerH - (v / niceMax) * innerH;

  const gridParts = [];
  const steps = 4;
  for (let s = 0; s <= steps; s++) {
    const val = Math.round((niceMax * s) / steps);
    const yy = y(val);
    gridParts.push(`<line x1="${padL}" y1="${yy.toFixed(1)}" x2="${w - padR}" y2="${yy.toFixed(1)}" style="stroke:var(--border)" stroke-width="1" stroke-dasharray="${s === 0 ? 'none' : '3 4'}"/>`);
    gridParts.push(`<text x="${padL - 8}" y="${(yy + 4).toFixed(1)}" font-size="11" style="fill:var(--muted)" text-anchor="end" font-family="JetBrains Mono,Inter,sans-serif">${val}</text>`);
  }
  const pts = [];
  const dots = [];
  for (let i = 0; i < data.length; i++) {
    const px = x(i).toFixed(1);
    const py = y(Number(data[i]) || 0).toFixed(1);
    pts.push(`${px},${py}`);
    dots.push(`<circle cx="${px}" cy="${py}" r="3.8" style="fill:var(--surface);stroke:var(--accent)" stroke-width="2.2"/>`);
  }
  const baseLineY = (padT + innerH).toFixed(1);
  const firstX = x(0).toFixed(1);
  const lastX = x(data.length - 1).toFixed(1);
  const areaPts = `${firstX},${baseLineY} ${pts.join(' ')} ${lastX},${baseLineY}`;

  return `<svg viewBox="0 0 ${w} ${h}" class="w-full h-auto block" role="img" aria-label="${esc(ariaLabel)}"><defs><linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" style="stop-color:var(--accent);stop-opacity:0.28"/><stop offset="100%" style="stop-color:var(--accent);stop-opacity:0"/></linearGradient></defs>${
    gridParts.join('')
  }<polygon points="${areaPts}" fill="url(#${gradId})"/><polyline points="${pts.join(' ')}" fill="none" style="stroke:var(--accent)" stroke-width="3" stroke-linejoin="round" stroke-linecap="round"/>${
    dots.join('')
  }</svg>`;
}
