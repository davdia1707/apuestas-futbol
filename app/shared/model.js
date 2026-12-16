// Modelo estadístico: Dixon-Coles con decaimiento temporal (los partidos recientes pesan más),
// "goles efectivos" que mezclan goles reales con xG (o un xG aproximado a partir de tiros),
// y un rating ELO que corrige la superioridad esperada.

import { dcTau } from './poisson.js';

export const DEFAULT_MODEL_OPTS = {
  xi: 0.0019,          // decaimiento por día (vida media ≈ 1 año)
  windowDays: 3 * 365, // se usan como máximo los últimos 3 años
  xgBlend: 0.5,        // peso del xG frente a los goles reales
  prior: 3,            // regularización (goles "ficticios" que tiran hacia la media)
  eloWeight: 0.25,     // peso del ELO en la superioridad final
  iterations: 120,
};

const DAY = 86400000;

// Ajuste por mínimos cuadrados de goles ≈ a·tirosAPuerta + b·tirosFuera. Da un xG aproximado
// cuando no hay xG real (football-data.co.uk no trae xG).
export function fitShotXg(matches) {
  let s11 = 0, s12 = 0, s22 = 0, t1 = 0, t2 = 0;
  for (const m of matches) {
    for (const [g, sh, sot] of [[m.hg, m.hs, m.hst], [m.ag, m.as, m.ast]]) {
      if (sh == null || sot == null) continue;
      const off = Math.max(0, sh - sot);
      s11 += sot * sot; s12 += sot * off; s22 += off * off; t1 += sot * g; t2 += off * g;
    }
  }
  const det = s11 * s22 - s12 * s12;
  if (det <= 0) return { a: 0.3, b: 0.03 };
  return { a: (t1 * s22 - t2 * s12) / det, b: (s11 * t2 - s12 * t1) / det };
}

function xgFor(m, side, shotXg) {
  const real = side === 'h' ? m.hxg : m.axg;
  if (real != null) return real;
  const sh = side === 'h' ? m.hs : m.as, sot = side === 'h' ? m.hst : m.ast;
  if (sh == null || sot == null || !shotXg) return null;
  return Math.max(0.05, shotXg.a * sot + shotXg.b * Math.max(0, sh - sot));
}

// matches: [{date: ms, home, away, hg, ag, hs, as, hst, ast, hxg?, axg?, neutral?}]
export function fitDixonColes(allMatches, refDate, opts = {}) {
  const o = { ...DEFAULT_MODEL_OPTS, ...opts };
  const matches = allMatches.filter(m => m.date < refDate && refDate - m.date <= o.windowDays * DAY && m.hg != null);
  if (matches.length < 50) return null;
  const shotXg = fitShotXg(matches);
  const teams = new Map();
  const idx = t => { if (!teams.has(t)) teams.set(t, teams.size); return teams.get(t); };
  const rows = matches.map(m => {
    const w = Math.exp(-o.xi * (refDate - m.date) / DAY);
    const hx = o.xgBlend > 0 ? xgFor(m, 'h', shotXg) : null;
    const ax = o.xgBlend > 0 ? xgFor(m, 'a', shotXg) : null;
    const eh = hx != null ? (1 - o.xgBlend) * m.hg + o.xgBlend * hx : m.hg;
    const ea = ax != null ? (1 - o.xgBlend) * m.ag + o.xgBlend * ax : m.ag;
    return { h: idx(m.home), a: idx(m.away), w, eh, ea, hg: m.hg, ag: m.ag, neutral: !!m.neutral };
  });
  const n = teams.size;
  const att = new Float64Array(n).fill(1), def = new Float64Array(n).fill(1);
  const wCount = new Float64Array(n);
  for (const r of rows) { wCount[r.h] += r.w; wCount[r.a] += r.w; }
  let home = 1.25, scale = 1.3;
  const P = o.prior;
  for (let it = 0; it < o.iterations; it++) {
    const numA = new Float64Array(n).fill(P), denA = new Float64Array(n).fill(P);
    for (const r of rows) {
      const hf = r.neutral ? 1 : home;
      numA[r.h] += r.w * r.eh; denA[r.h] += r.w * scale * hf * def[r.a];
      numA[r.a] += r.w * r.ea; denA[r.a] += r.w * scale * def[r.h];
    }
    for (let i = 0; i < n; i++) att[i] = numA[i] / denA[i];
    const numD = new Float64Array(n).fill(P), denD = new Float64Array(n).fill(P);
    for (const r of rows) {
      const hf = r.neutral ? 1 : home;
      numD[r.a] += r.w * r.eh; denD[r.a] += r.w * scale * hf * att[r.h];
      numD[r.h] += r.w * r.ea; denD[r.h] += r.w * scale * att[r.a];
    }
    for (let i = 0; i < n; i++) def[i] = numD[i] / denD[i];
    // normalización: media geométrica 1
    let la = 0, ld = 0;
    for (let i = 0; i < n; i++) { la += Math.log(att[i]); ld += Math.log(def[i]); }
    const ga = Math.exp(la / n), gd = Math.exp(ld / n);
    for (let i = 0; i < n; i++) { att[i] /= ga; def[i] /= gd; }
    let hn = 0, hd = 0, sn = 0, sd = 0;
    for (const r of rows) {
      if (!r.neutral) { hn += r.w * r.eh; hd += r.w * scale * att[r.h] * def[r.a]; }
      const hf = r.neutral ? 1 : home;
      sn += r.w * (r.eh + r.ea); sd += r.w * (hf * att[r.h] * def[r.a] + att[r.a] * def[r.h]);
    }
    home = hd > 0 ? hn / hd : home;
    scale = sd > 0 ? sn / sd : scale;
  }
  // rho por búsqueda en rejilla con los goles reales
  let bestRho = 0, bestLL = -Infinity;
  for (let rho = -0.2; rho <= 0.1001; rho += 0.01) {
    let ll = 0;
    for (const r of rows) {
      if (r.hg > 1 || r.ag > 1) continue;
      const hf = r.neutral ? 1 : home;
      const lh = scale * hf * att[r.h] * def[r.a], la2 = scale * att[r.a] * def[r.h];
      const t = dcTau(r.hg, r.ag, lh, la2, rho);
      if (t <= 0) { ll = -Infinity; break; }
      ll += r.w * Math.log(t);
    }
    if (ll > bestLL) { bestLL = ll; bestRho = rho; }
  }
  const team = {};
  for (const [name, i] of teams) team[name] = { att: att[i], def: def[i], weight: wCount[i] };
  return { team, home, scale, rho: Math.round(bestRho * 100) / 100, shotXg, refDate, nMatches: matches.length };
}

export function predictGoals(model, home, away, { neutral = false } = {}) {
  const th = model?.team[home], ta = model?.team[away];
  if (!th || !ta) return null;
  const hf = neutral ? 1 : model.home;
  return { lh: model.scale * hf * th.att * ta.def, la: model.scale * ta.att * th.def };
}

// ---------- ELO ----------
export const ELO_OPTS = { k: 20, hfa: 65, initTop: 1550, initSecond: 1400 };

export function eloExpected(diff) { return 1 / (1 + Math.pow(10, -diff / 400)); }

// Recorre los partidos en orden y devuelve el rating previo a cada partido (para no "ver el futuro").
export function runElo(matches, opts = {}) {
  const o = { ...ELO_OPTS, ...opts };
  const ratings = new Map();
  const pre = new Map();
  const sorted = [...matches].sort((a, b) => a.date - b.date);
  for (const m of sorted) {
    const init = m.div === 'SP2' ? o.initSecond : o.initTop;
    if (!ratings.has(m.home)) ratings.set(m.home, init);
    if (!ratings.has(m.away)) ratings.set(m.away, init);
    const rh = ratings.get(m.home), ra = ratings.get(m.away);
    pre.set(m.id, { home: rh, away: ra });
    if (m.hg == null) continue;
    const diff = rh - ra + (m.neutral ? 0 : o.hfa);
    const e = eloExpected(diff);
    const s = m.hg > m.ag ? 1 : m.hg === m.ag ? 0.5 : 0;
    const gd = Math.abs(m.hg - m.ag);
    const mult = gd <= 1 ? 1 : gd === 2 ? 1.5 : (11 + gd) / 8;
    const delta = o.k * mult * (s - e);
    ratings.set(m.home, rh + delta);
    ratings.set(m.away, ra - delta);
  }
  return { ratings, pre };
}

// Relación lineal entre diferencia de ELO y diferencia de goles (se aprende de los datos).
export function fitEloToGoals(matches, pre, hfa = ELO_OPTS.hfa) {
  let sxy = 0, sxx = 0;
  for (const m of matches) {
    const r = pre.get(m.id);
    if (!r || m.hg == null) continue;
    const x = (r.home - r.away + (m.neutral ? 0 : hfa)) / 100;
    sxy += x * (m.hg - m.ag); sxx += x * x;
  }
  return sxx > 0 ? sxy / sxx : 0.25;
}

// Combina la superioridad de Dixon-Coles con la del ELO manteniendo el total de goles.
export function blendWithElo(goals, eloDiff, k, weight = DEFAULT_MODEL_OPTS.eloWeight) {
  if (!goals || eloDiff == null || !weight) return goals;
  const total = goals.lh + goals.la;
  const supDc = goals.lh - goals.la;
  const supElo = k * eloDiff / 100;
  const sup = (1 - weight) * supDc + weight * supElo;
  return { lh: Math.max(0.1, (total + sup) / 2), la: Math.max(0.1, (total - sup) / 2) };
}

// Ajustes de contexto (heurísticos, documentados en la ficha del partido).
export function applyContext(goals, ctx = {}) {
  if (!goals) return goals;
  let { lh, la } = goals;
  const notes = [];
  const cap = x => Math.min(0.10, x);
  if (ctx.homeMissing) { const f = cap(0.015 * ctx.homeMissing); lh *= 1 - f; la *= 1 + f / 2; notes.push(`Bajas local: −${Math.round(f * 100)} % ataque`); }
  if (ctx.awayMissing) { const f = cap(0.015 * ctx.awayMissing); la *= 1 - f; lh *= 1 + f / 2; notes.push(`Bajas visitante: −${Math.round(f * 100)} % ataque`); }
  if (ctx.homeRest != null && ctx.homeRest < 3) { lh *= 0.97; la *= 1.03; notes.push('Local con menos de 3 días de descanso'); }
  if (ctx.awayRest != null && ctx.awayRest < 3) { la *= 0.97; lh *= 1.03; notes.push('Visitante con menos de 3 días de descanso'); }
  if (ctx.homeRotation) { lh *= 0.98; notes.push('Posibles rotaciones del local'); }
  if (ctx.awayRotation) { la *= 0.98; notes.push('Posibles rotaciones del visitante'); }
  return { lh, la, notes };
}

// Nivel de confianza: datos suficientes y sin bajas importantes por confirmar.
export function confidenceLevel({ homeWeight, awayWeight, questionable = 0, eloOnly = false, lineupsKnown = false }) {
  const minW = Math.min(homeWeight ?? 0, awayWeight ?? 0);
  let level = minW >= 15 ? 2 : minW >= 8 ? 1 : 0;
  if (eloOnly) level = Math.min(level, 1);
  if (questionable >= 3) level = Math.min(level, 0);
  else if (questionable >= 1 && !lineupsKnown) level = Math.min(level, 1);
  return ['baja', 'media', 'alta'][level];
}
