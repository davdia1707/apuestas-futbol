// Lógica de la app: datos, ajustes, evaluación de cuotas, recomendaciones e historial.
import { db, uid } from './db.js';
import { DEFAULT_SETTINGS, evaluateSelection, stakeFor, houseProb, lossLimitStatus } from '../shared/criteria.js';
import { selectionInfo, settleSelection, outcomeStatus, profitFor, allMarkets } from '../shared/markets.js';
import { blendProb } from '../shared/blend.js';
import { expectedValue } from '../shared/odds.js';
import { displayName } from '../shared/teams.js';

export const state = { fixtures: [], results: {}, meta: null, settings: { ...DEFAULT_SETTINGS }, odds: {}, bets: [], loadedAt: 0, error: null };

async function getJson(url) {
  const r = await fetch(url + '?t=' + Date.now(), { cache: 'no-store' });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

export async function loadSettings() {
  const s = await db.get('kv', 'settings');
  state.settings = { ...DEFAULT_SETTINGS, ...(s || {}) };
  return state.settings;
}
export async function saveSettings(s) { state.settings = { ...DEFAULT_SETTINGS, ...s }; await db.put('kv', state.settings, 'settings'); }

export async function loadAll() {
  await loadSettings();
  try {
    const [fx, rs, meta] = await Promise.all([getJson('data/fixtures.json'), getJson('data/results.json'), getJson('data/meta.json')]);
    state.fixtures = fx.fixtures || []; state.results = rs.results || {}; state.meta = meta; state.error = null;
    await db.put('kv', { fx, rs, meta }, 'cache');
  } catch (e) {
    const c = await db.get('kv', 'cache');
    if (c) { state.fixtures = c.fx.fixtures; state.results = c.rs.results; state.meta = c.meta; }
    state.error = 'Sin conexión: mostrando los últimos datos guardados.';
  }
  const odds = await db.all('odds');
  state.odds = Object.fromEntries(odds.map(o => [o.fixtureId, o]));
  state.bets = await db.all('bets');
  state.loadedAt = Date.now();
  const resolved = await resolvePending();
  await autoSaveRecommendations();
  return { resolved };
}

export const fixtureById = id => state.fixtures.find(f => f.id === id);

export function currentBankroll() {
  const placedProfit = state.bets.filter(b => b.placed && b.status !== 'pendiente').reduce((a, b) => a + (b.profit || 0), 0);
  return Math.round((state.settings.bankroll + placedProfit) * 100) / 100;
}

export function limits() { return lossLimitStatus(state.bets, state.settings); }

// Probabilidad final de una selección con los ajustes del usuario (mezcla con Pinnacle).
export function finalProb(s) {
  const prob = blendProb(s.pm, s.ps, state.settings.marketBlend);
  return { prob, pw: prob * (1 - (s.pp || 0)), pp: s.pp || 0 };
}

export function effectiveConfidence(fx, s) {
  if (state.settings.requireSharp && s.ps == null) return 'baja';
  return fx.confidence || 'baja';
}

// Evalúa una selección con una cuota (de Winamax ES o de referencia).
export function evaluate(fx, s, odds, marketOdds) {
  const fp = finalProb(s);
  const confidence = effectiveConfidence(fx, s);
  const ev = evaluateSelection({ ...fp, odds, confidence }, state.settings);
  const lim = limits();
  const stake = (lim.dayHit || lim.weekHit) ? { stake: 0, pct: 0, blocked: true } : stakeFor({ ...fp, odds }, state.settings, currentBankroll());
  const house = marketOdds ? houseProb(s.k, marketOdds) : { prob: 1 / odds, devigged: false };
  return { ...fp, odds, confidence, ...ev, stake, house };
}

export function marketOddsFor(fixtureId, market) {
  const o = state.odds[fixtureId]?.values || {};
  const out = {};
  for (const [k, v] of Object.entries(o)) if (selectionInfo(k)?.market === market && v > 1) out[k] = v;
  return out;
}

// Todas las evaluaciones con cuotas de Winamax ES introducidas.
export function evaluations({ includeStarted = false } = {}) {
  const now = Date.now();
  const out = [];
  for (const fx of state.fixtures) {
    if (!includeStarted && fx.kickoff <= now) continue;
    const vals = state.odds[fx.id]?.values || {};
    for (const s of fx.selections || []) {
      const odds = vals[s.k];
      if (!(odds > 1)) continue;
      const info = selectionInfo(s.k);
      const e = evaluate(fx, s, odds, marketOddsFor(fx.id, info.market));
      out.push({ fx, s, info, e, source: 'es' });
    }
  }
  return out;
}

// Candidatas según la cuota de referencia de Winamax FR (hay que confirmar la cuota en Winamax ES).
export function referenceCandidates() {
  const now = Date.now();
  const out = [];
  for (const fx of state.fixtures) {
    if (fx.kickoff <= now) continue;
    for (const s of fx.selections || []) {
      if (!(s.ref?.wfr > 1)) continue;
      if (state.odds[fx.id]?.values?.[s.k]) continue;
      const e = evaluate(fx, s, s.ref.wfr, null);
      if (e.ok) out.push({ fx, s, info: selectionInfo(s.k), e, source: 'wfr' });
    }
  }
  return out.sort((a, b) => b.e.score - a.e.score);
}

export function recommendations() {
  const list = evaluations().filter(x => x.e.ok).sort((a, b) => b.e.score - a.e.score);
  if (!state.settings.onePerMatch) return { top: list, others: [] };
  const seen = new Set(), top = [], others = [];
  for (const x of list) { if (seen.has(x.fx.id)) others.push(x); else { seen.add(x.fx.id); top.push(x); } }
  return { top, others };
}

// Resumen de 2-3 líneas con el motivo.
export function summaryFor(fx, s, e) {
  const lines = [];
  const L = x => lines.push(x);
  const label = selectionInfo(s.k).label;
  const housePart = e.house?.prob != null ? ` frente a un ${(e.house.prob * 100).toFixed(0)} % de la casa${e.house.devigged ? ' sin margen' : ''}` : '';
  L(`${label}: probabilidad estimada ${(e.prob * 100).toFixed(0)} %${housePart}; la cuota ${String(e.odds).replace('.', ',')} deja un EV de ${(e.ev * 100).toFixed(1).replace('.', ',')} %.`);
  const parts = [];
  if (fx.goals) parts.push(`goles esperados ${fx.goals.lh.toFixed(2).replace('.', ',')}–${fx.goals.la.toFixed(2).replace('.', ',')}`);
  if (fx.eloInfo) parts.push(`ELO ${fx.eloInfo.home} vs ${fx.eloInfo.away}`);
  const fh = fx.form?.home?.home || [], fa = fx.form?.away?.away || [];
  if (fh.length) parts.push(`local en casa ${fh.map(x => x.r).join('')}`);
  if (fa.length) parts.push(`visitante fuera ${fa.map(x => x.r).join('')}`);
  if (parts.length) L(cap(parts.join(', ')) + '.');
  const ctx = [];
  if (s.ps != null) ctx.push(`Pinnacle sin margen: ${(s.ps * 100).toFixed(0)} %; modelo solo: ${(s.pm * 100).toFixed(0)} %`);
  if (fx.notes?.length) ctx.push(fx.notes.join('; '));
  const inj = (fx.injuries?.home?.length || 0) + (fx.injuries?.away?.length || 0);
  ctx.push(fx.injuries?.fetched ? (inj ? `${inj} baja(s)/duda(s) registradas` : 'sin bajas registradas') : 'bajas no consultadas');
  L(cap(ctx.join('. ')) + '.');
  return lines.join(' ');
}
function cap(s) { return s ? s[0].toUpperCase() + s.slice(1) : s; }

// --------- Guardar cuotas de Winamax ES ---------
export async function setOdds(fixtureId, values, via = 'manual') {
  const prev = state.odds[fixtureId]?.values || {};
  const merged = { ...prev, ...values };
  for (const k of Object.keys(merged)) if (!(merged[k] > 1)) delete merged[k];
  const rec = { fixtureId, values: merged, updatedAt: Date.now(), via };
  state.odds[fixtureId] = rec;
  await db.put('odds', rec);
  // Guardar evaluaciones (para que el historial pueda proponer ajustes de umbrales)
  const fx = fixtureById(fixtureId);
  if (fx) {
    for (const [k, odds] of Object.entries(values)) {
      const s = fx.selections.find(x => x.k === k);
      if (!s || !(odds > 1)) continue;
      const e = evaluate(fx, s, odds, marketOddsFor(fixtureId, selectionInfo(k).market));
      await db.put('evals', { id: `${fixtureId}|${k}`, fixtureId, selKey: k, kickoff: fx.kickoff, comp: fx.comp, odds, prob: e.prob, pw: e.pw, pp: e.pp, ev: e.ev, confidence: e.confidence, ok: e.ok, status: 'pendiente' });
    }
  }
  return autoSaveRecommendations();
}

// Cada recomendación se guarda automáticamente en el historial (una vez por partido y selección).
export async function autoSaveRecommendations() {
  const { top, others } = recommendations();
  const all = state.settings.onePerMatch ? top : [...top, ...others];
  let added = 0;
  for (const x of all) {
    if (state.bets.some(b => b.fixtureId === x.fx.id && b.selKey === x.s.k && b.type !== 'combo')) continue;
    await addBet(x, true);
    added++;
  }
  return added;
}

export async function addBet(x, recommended) {
  const { fx, s, e } = x;
  const bet = {
    id: uid(), type: 'single', createdAt: Date.now(), fixtureId: fx.id, kickoff: fx.kickoff, comp: fx.comp,
    match: `${fx.homeName} - ${fx.awayName}`, selKey: s.k, label: selectionInfo(s.k).label,
    odds: e.odds, prob: e.prob, modelProb: s.pm, sharpProb: s.ps, houseProb: e.house?.prob ?? null, ev: e.ev,
    confidence: e.confidence, stake: e.stake.stake, score: e.score, summary: summaryFor(fx, s, e),
    refWfr: s.ref?.wfr || null, refPin: s.ref?.pin || null, recommended,
    status: 'pendiente', placed: false, realStake: null, realOdds: null, profit: null, w: null, l: null,
    closingOdds: null, closingOddsBook: null, closingES: null,
  };
  state.bets.push(bet);
  await db.put('bets', bet);
  return bet;
}

export async function updateBet(bet, changes) {
  Object.assign(bet, changes);
  recomputeProfit(bet);
  await db.put('bets', bet);
}

export async function deleteBet(id) {
  state.bets = state.bets.filter(b => b.id !== id);
  await db.del('bets', id);
}

function usedStake(b) { return b.placed && b.realStake != null ? b.realStake : b.stake; }
function usedOdds(b) { return b.placed && b.realOdds ? b.realOdds : b.odds; }

export function recomputeProfit(b) {
  if (b.status === 'pendiente') { b.profit = null; return; }
  if (b.type === 'combo') { b.profit = Math.round(usedStake(b) * (b.ret - 1) * 100) / 100; return; }
  if (b.status === 'nula') { b.profit = 0; return; }
  if (b.w == null) { b.w = b.status === 'acertada' ? 1 : 0; b.l = b.status === 'fallada' ? 1 : 0; }
  b.profit = Math.round(profitFor({ w: b.w, p: 1 - b.w - b.l, l: b.l }, usedOdds(b), usedStake(b)) * 100) / 100;
}

// Cambiar el estado a mano (por si la API no resuelve un partido).
export async function setStatusManual(bet, status) {
  bet.status = status;
  bet.w = status === 'acertada' ? 1 : 0; bet.l = status === 'fallada' ? 1 : 0;
  bet.settledAt = status === 'pendiente' ? null : Date.now();
  bet.manual = true;
  recomputeProfit(bet);
  await db.put('bets', bet);
}

// --------- Resolución automática con results.json ---------
export async function resolvePending() {
  const resolved = [];
  for (const b of state.bets) {
    if (b.status !== 'pendiente') continue;
    if (b.type === 'combo') { if (await resolveCombo(b)) resolved.push(b); continue; }
    const r = state.results[b.fixtureId];
    if (!r) continue;
    if (r.status === 'void') { b.status = 'nula'; b.w = 0; b.l = 0; }
    else {
      const o = settleSelection(b.selKey, r.hg, r.ag, r.stats);
      if (!o) continue; // faltan córners/tarjetas/descanso: sigue pendiente (o márcala a mano)
      b.status = outcomeStatus(o); b.w = o.w; b.l = o.l; b.result = `${r.hg}-${r.ag}`;
    }
    b.closingOdds = r.closing?.pinnacle?.[b.selKey] ?? null;
    b.closingOddsBook = b.closingES || r.closing?.winamax_fr?.[b.selKey] || null;
    b.settledAt = Date.now();
    recomputeProfit(b);
    await db.put('bets', b);
    resolved.push(b);
  }
  // evaluaciones (para las propuestas de umbrales)
  const evals = await db.all('evals');
  for (const ev of evals) {
    if (ev.status !== 'pendiente') continue;
    const r = state.results[ev.fixtureId];
    if (!r) continue;
    if (r.status === 'void') { ev.status = 'nula'; ev.unitProfit = 0; }
    else { const o = settleSelection(ev.selKey, r.hg, r.ag, r.stats); if (!o) continue; ev.status = outcomeStatus(o); ev.unitProfit = profitFor(o, ev.odds, 1); }
    await db.put('evals', ev);
  }
  return resolved;
}

async function resolveCombo(b) {
  let ret = 1;
  for (const leg of b.legs) {
    const r = state.results[leg.fixtureId];
    if (!r) return false;
    if (r.status === 'void') continue;
    const o = settleSelection(leg.selKey, r.hg, r.ag, r.stats);
    if (!o) return false;
    ret *= o.w * leg.odds + (1 - o.w - o.l) * 1;
  }
  b.ret = ret;
  b.status = ret > 1.0001 ? 'acertada' : Math.abs(ret - 1) < 1e-4 ? 'nula' : 'fallada';
  b.w = b.status === 'acertada' ? 1 : 0; b.l = b.status === 'fallada' ? 1 : 0;
  b.settledAt = Date.now();
  recomputeProfit(b);
  await db.put('bets', b);
  return true;
}

// --------- Combinadas manuales ---------
export function comboInfo(legs) {
  const odds = legs.reduce((a, l) => a * l.odds, 1);
  const prob = legs.reduce((a, l) => a * l.prob, 1);
  return { odds, prob, ev: expectedValue(prob, 0, odds) };
}

export async function addCombo(legs, stake, extra = {}) {
  const c = comboInfo(legs);
  const bet = {
    id: uid(), type: 'combo', createdAt: Date.now(), kickoff: Math.max(...legs.map(l => l.kickoff)), comp: 'Combinada',
    match: legs.map(l => l.match).join(' + '), selKey: 'COMBO', label: `Combinada de ${legs.length}`, legs,
    odds: Math.round(c.odds * 100) / 100, prob: c.prob, ev: c.ev, confidence: '—', stake, recommended: false,
    status: 'pendiente', placed: false, realStake: null, realOdds: null, profit: null,
    summary: 'Combinada propia.',
    ...extra,
  };
  state.bets.push(bet); await db.put('bets', bet);
  return bet;
}

export { displayName, allMarkets, selectionInfo };
