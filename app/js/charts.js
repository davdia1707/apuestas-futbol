// Gráficos SVG sencillos (sin librerías).
import { fmtDay } from './ui.js';

export function lineChart(series, { height = 170, baseline = null } = {}) {
  if (!series || series.length < 2) return '<div class="muted small">Aún no hay datos suficientes para la gráfica.</div>';
  const W = 600, H = height, P = { l: 46, r: 10, t: 10, b: 22 };
  const vs = series.map(p => p.v);
  let min = Math.min(...vs, baseline ?? Infinity), max = Math.max(...vs, baseline ?? -Infinity);
  if (min === max) { min -= 1; max += 1; }
  const pad = (max - min) * 0.08; min -= pad; max += pad;
  const x = i => P.l + (i / (series.length - 1)) * (W - P.l - P.r);
  const y = v => P.t + (1 - (v - min) / (max - min)) * (H - P.t - P.b);
  const d = series.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
  const last = vs[vs.length - 1], first = baseline ?? vs[0];
  const color = last >= first ? 'var(--good)' : 'var(--bad)';
  const ticks = [min + pad, (min + max) / 2, max - pad];
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" role="img" aria-label="Evolución del bankroll">
    ${ticks.map(t => `<line x1="${P.l}" x2="${W - P.r}" y1="${y(t)}" y2="${y(t)}" stroke="var(--line)" stroke-width="1"/><text x="${P.l - 6}" y="${y(t) + 3}" text-anchor="end">${Math.round(t)}</text>`).join('')}
    ${baseline != null ? `<line x1="${P.l}" x2="${W - P.r}" y1="${y(baseline)}" y2="${y(baseline)}" stroke="var(--muted)" stroke-dasharray="4 4"/>` : ''}
    <path d="${d}" fill="none" stroke="${color}" stroke-width="2.2" stroke-linejoin="round"/>
    <text x="${P.l}" y="${H - 6}">${fmtDay(series[0].t)}</text>
    <text x="${W - P.r}" y="${H - 6}" text-anchor="end">${fmtDay(series[series.length - 1].t)}</text>
  </svg>`;
}

export function calibrationChart(cal) {
  if (!cal?.length) return '';
  const W = 300, H = 220, P = 30;
  const lo = Math.min(...cal.map(c => c.lo), 0.4), hi = 1;
  const sx = v => P + (v - lo) / (hi - lo) * (W - P - 10);
  const sy = v => H - P - Math.max(0, Math.min(1, (v - lo) / (hi - lo))) * (H - P - 10);
  const maxN = Math.max(...cal.map(c => c.n));
  return `<svg class="chart" viewBox="0 0 ${W} ${H}" style="max-width:340px" role="img" aria-label="Calibración">
    <line x1="${sx(lo)}" y1="${sy(lo)}" x2="${sx(hi)}" y2="${sy(hi)}" stroke="var(--muted)" stroke-dasharray="4 4"/>
    <line x1="${P}" y1="${H - P}" x2="${W - 10}" y2="${H - P}" stroke="var(--line)"/>
    <line x1="${P}" y1="10" x2="${P}" y2="${H - P}" stroke="var(--line)"/>
    ${cal.map(c => `<circle cx="${sx(c.expected)}" cy="${sy(c.actual)}" r="${3 + 7 * Math.sqrt(c.n / maxN)}" fill="var(--accent2)" fill-opacity=".7"><title>${Math.round(c.expected * 100)} % esperado → ${Math.round(c.actual * 100)} % real (${c.n})</title></circle>`).join('')}
    <text x="${W / 2}" y="${H - 6}" text-anchor="middle">Probabilidad del modelo</text>
    <text x="10" y="${H / 2}" transform="rotate(-90 10 ${H / 2})" text-anchor="middle">Acierto real</text>
    <text x="${sx(lo)}" y="${H - P + 12}" text-anchor="middle">${Math.round(lo * 100)}%</text>
    <text x="${sx(hi)}" y="${H - P + 12}" text-anchor="end">100%</text>
  </svg>`;
}
