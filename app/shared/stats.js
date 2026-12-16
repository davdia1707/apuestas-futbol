// Métricas del panel (las mismas para el historial real y para el backtest).
import { marketFamily } from './markets.js';

export const ODDS_BUCKETS = [
  [0, 1.4, '< 1,40'], [1.4, 1.6, '1,40–1,59'], [1.6, 1.8, '1,60–1,79'],
  [1.8, 2.0, '1,80–1,99'], [2.0, 2.5, '2,00–2,49'], [2.5, 1e9, '≥ 2,50'],
];

function summarize(bets) {
  let won = 0, lost = 0, voids = 0, pending = 0, staked = 0, profit = 0, oddsSum = 0, evSum = 0, n = 0;
  for (const b of bets) {
    if (b.status === 'pendiente') { pending++; continue; }
    n++;
    // w / l: fracción ganada / perdida (en hándicap de cuarto puede ser 0,5)
    const w = b.w ?? (b.status === 'acertada' ? 1 : 0), l = b.l ?? (b.status === 'fallada' ? 1 : 0);
    if (b.status === 'nula') voids++;
    won += w; lost += l;
    staked += b.stake || 0; profit += b.profit || 0; oddsSum += b.odds; evSum += b.ev || 0;
  }
  const decided = won + lost;
  return {
    settled: n, won: round(won, 1), lost: round(lost, 1), voids, pending,
    hitRate: decided > 0 ? won / decided : null,
    staked: round(staked, 2), profit: round(profit, 2),
    yield: staked > 0 ? profit / staked : null,
    avgOdds: n ? oddsSum / n : null, avgEV: n ? evSum / n : null,
  };
}

function round(x, d) { const f = 10 ** d; return Math.round(x * f) / f; }

function groupBy(bets, fn) {
  const m = new Map();
  for (const b of bets) { const k = fn(b); if (!m.has(k)) m.set(k, []); m.get(k).push(b); }
  return [...m.entries()].map(([key, list]) => ({ key, ...summarize(list) })).sort((a, b) => b.settled - a.settled);
}

export function oddsBucket(o) { return (ODDS_BUCKETS.find(([lo, hi]) => o >= lo && o < hi) || ODDS_BUCKETS[0])[2]; }

export function calibration(bets, step = 0.05) {
  const bins = new Map();
  for (const b of bets) {
    if (b.status === 'pendiente' || b.status === 'nula' || b.prob == null) continue;
    const lo = Math.floor(b.prob / step) * step;
    const k = lo.toFixed(2);
    if (!bins.has(k)) bins.set(k, { lo, hi: lo + step, n: 0, expected: 0, actual: 0 });
    const bin = bins.get(k);
    const w = b.w ?? (b.status === 'acertada' ? 1 : 0), l = b.l ?? (b.status === 'fallada' ? 1 : 0);
    bin.n++; bin.expected += b.prob; bin.actual += w + l > 0 ? w / (w + l) : 0;
  }
  return [...bins.values()].sort((a, b) => a.lo - b.lo).map(b => ({ ...b, expected: b.expected / b.n, actual: b.actual / b.n }));
}

export function clv(bets, field = 'closingOdds') {
  const list = bets.filter(b => b[field] > 1 && b.odds > 1);
  if (!list.length) return { n: 0, avg: null, beatRate: null };
  const vals = list.map(b => b.odds / b[field] - 1);
  return { n: list.length, avg: vals.reduce((a, b) => a + b, 0) / list.length, beatRate: vals.filter(v => v > 0).length / list.length };
}

export function streaks(bets) {
  const seq = bets.filter(b => b.status === 'acertada' || b.status === 'fallada').sort((a, b) => (a.settledAt ?? a.date) - (b.settledAt ?? b.date));
  let maxW = 0, maxL = 0, cur = 0, curType = null, w = 0, l = 0;
  for (const b of seq) {
    if (b.status === 'acertada') { w++; l = 0; } else { l++; w = 0; }
    maxW = Math.max(maxW, w); maxL = Math.max(maxL, l);
  }
  if (seq.length) { curType = seq[seq.length - 1].status; cur = curType === 'acertada' ? w : l; }
  return { current: cur, currentType: curType, maxWin: maxW, maxLoss: maxL };
}

export function bankrollSeries(bets, initial) {
  const seq = bets.filter(b => b.status !== 'pendiente').sort((a, b) => (a.settledAt ?? a.date) - (b.settledAt ?? b.date));
  let v = initial;
  const out = [{ t: seq.length ? (seq[0].settledAt ?? seq[0].date) : Date.now(), v }];
  for (const b of seq) { v += b.profit || 0; out.push({ t: b.settledAt ?? b.date, v: round(v, 2) }); }
  return out;
}

export function computeStats(bets, initialBankroll) {
  const s = summarize(bets);
  const series = bankrollSeries(bets, initialBankroll);
  let peak = initialBankroll, maxDD = 0;
  for (const p of series) { peak = Math.max(peak, p.v); maxDD = Math.max(maxDD, (peak - p.v) / peak); }
  return {
    ...s,
    roi: initialBankroll > 0 ? s.profit / initialBankroll : null,
    finalBankroll: series[series.length - 1].v,
    maxDrawdown: maxDD,
    series,
    byCompetition: groupBy(bets, b => b.competition || '—'),
    byMarket: groupBy(bets, b => marketFamily(b.selKey)),
    byOdds: groupBy(bets, b => oddsBucket(b.odds)),
    calibration: calibration(bets),
    clv: clv(bets, 'closingOdds'),
    clvBook: clv(bets, 'closingOddsBook'),
    streaks: streaks(bets),
  };
}

// Propuesta de umbrales a partir del historial (no los cambia: solo sugiere).
// candidates: todas las selecciones evaluadas y resueltas (aunque no se recomendaran), con prob, ev, odds, profitPerUnit.
export function suggestThresholds(candidates, current, { minBets = 40 } = {}) {
  const settled = candidates.filter(c => c.status && c.status !== 'pendiente' && c.unitProfit != null);
  if (settled.length < minBets) return { enough: false, n: settled.length, minBets, options: [] };
  const evalFor = (p, e, o) => {
    const sel = settled.filter(c => c.prob >= p && c.ev >= e && c.odds >= o);
    const profit = sel.reduce((a, c) => a + c.unitProfit, 0);
    return { minProb: p, minEV: e, minOdds: o, n: sel.length, yield: sel.length ? profit / sel.length : null };
  };
  const base = evalFor(current.minProb, current.minEV, current.minOdds);
  const options = [];
  for (const p of [0.55, 0.6, 0.65, 0.7, 0.75]) for (const e of [0.02, 0.03, 0.05, 0.08]) for (const o of [1.3, 1.4, 1.5, 1.6]) {
    const r = evalFor(p, e, o);
    if (r.n >= minBets) options.push(r);
  }
  options.sort((a, b) => b.yield - a.yield);
  // Para no sobreajustar, solo se propone si mejora claramente y con muestra suficiente.
  const best = options[0];
  const propose = best && base.yield != null && best.yield - base.yield > 0.02 ? best : null;
  return { enough: true, n: settled.length, base, best: propose, top: options.slice(0, 5) };
}
