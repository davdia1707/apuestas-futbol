// Criterio "segura Y rentable" y gestión del dinero.
import { expectedValue, suggestedStake, devig } from './odds.js';

export const DEFAULT_SETTINGS = {
  minProb: 0.65,
  minEV: 0.03,
  minOdds: 1.40,
  minConfidence: 'media',
  bankroll: 500,
  kellyMult: 0.25,
  maxStakePct: 0.03,
  dailyLossPct: 0.05,
  weeklyLossPct: 0.10,
  onePerMatch: true,
  marketBlend: 0.7,    // peso de Pinnacle sin margen en la probabilidad final (0 = solo modelo)
  requireSharp: true,  // sin cuota de Pinnacle de referencia, la confianza baja a "baja" (el backtest del modelo solo es negativo)
};

const CONF_RANK = { baja: 0, media: 1, alta: 2 };

// sel: { pw, pp, prob, odds, confidence }
export function evaluateSelection(sel, settings = DEFAULT_SETTINGS) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  const ev = expectedValue(sel.pw, sel.pp ?? 0, sel.odds);
  const checks = {
    prob: sel.prob >= s.minProb,
    ev: ev >= s.minEV,
    odds: sel.odds >= s.minOdds,
    confidence: CONF_RANK[sel.confidence] >= CONF_RANK[s.minConfidence],
  };
  const ok = Object.values(checks).every(Boolean);
  return { ev, checks, ok, score: score(sel.prob, ev) };
}

// Puntuación para ordenar: probabilidad × EV × 100 (premia a la vez seguridad y valor).
export function score(prob, ev) { return Math.round(prob * Math.max(ev, 0) * 1000) / 10; }

export function stakeFor(sel, settings, bankroll) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  return suggestedStake({ pw: sel.pw, pp: sel.pp ?? 0, odds: sel.odds, bankroll: bankroll ?? s.bankroll, kellyMult: s.kellyMult, maxPct: s.maxStakePct });
}

// Probabilidad de la casa sin margen para una selección dentro de su mercado.
// marketOdds: { selKey: odds } con todas las selecciones del mercado si se conocen.
export function houseProb(selKey, marketOdds) {
  const keys = Object.keys(marketOdds || {}).filter(k => marketOdds[k] > 1);
  if (!keys.includes(selKey)) return { prob: null, devigged: false };
  if (keys.length < 2) return { prob: 1 / marketOdds[selKey], devigged: false };
  const p = devig(keys.map(k => marketOdds[k]));
  return { prob: p[keys.indexOf(selKey)], devigged: true, margin: keys.reduce((a, k) => a + 1 / marketOdds[k], 0) - 1 };
}

// Límites de pérdidas. bets: historial con {date (ms), profit, status, placed}
export function lossLimitStatus(bets, settings, now = Date.now()) {
  const s = { ...DEFAULT_SETTINGS, ...settings };
  const startDay = new Date(now); startDay.setHours(0, 0, 0, 0);
  const startWeek = new Date(startDay); startWeek.setDate(startWeek.getDate() - ((startWeek.getDay() + 6) % 7));
  const relevant = bets.filter(b => b.placed && b.status !== 'pendiente' && b.settledAt);
  const sum = from => relevant.filter(b => b.settledAt >= from.getTime()).reduce((a, b) => a + (b.profit || 0), 0);
  const day = sum(startDay), week = sum(startWeek);
  const dayLimit = -s.dailyLossPct * s.bankroll, weekLimit = -s.weeklyLossPct * s.bankroll;
  return { day, week, dayLimit, weekLimit, dayHit: day <= dayLimit, weekHit: week <= weekLimit };
}
