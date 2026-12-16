// Modelos de "conteos" por equipo (córners, tarjetas) y ajuste de goles al mercado.
//
// Córners/tarjetas: cada equipo tiene una fuerza "a favor" (a) y "en contra" (d), con decaimiento
// temporal como el modelo de goles. Esperado local = mediaLocal × a_local × d_visitante.
// Los conteos tienen más varianza que una Poisson, así que se usa una binomial negativa
// con la sobredispersión medida en los datos.
import { lgamma, scoreMatrix } from './poisson.js';

const DAY = 86400000;
export const COUNT_OPTS = { xi: 0.0019, windowDays: 1095, prior: 4, iterations: 60 };

export function fitCounts(matches, getH, getA, refDate, opts = {}) {
  const o = { ...COUNT_OPTS, ...opts };
  const rows = [];
  for (const m of matches) {
    const h = getH(m), a = getA(m);
    if (h == null || a == null || !(m.date < refDate) || refDate - m.date > o.windowDays * DAY) continue;
    rows.push({ hT: m.home, aT: m.away, h, a, w: Math.exp(-o.xi * (refDate - m.date) / DAY) });
  }
  if (rows.length < 100) return null;
  const W = rows.reduce((s, r) => s + r.w, 0);
  const muH = rows.reduce((s, r) => s + r.w * r.h, 0) / W;
  const muA = rows.reduce((s, r) => s + r.w * r.a, 0) / W;
  const teams = [...new Set(rows.flatMap(r => [r.hT, r.aT]))];
  const att = Object.fromEntries(teams.map(t => [t, 1])), def = Object.fromEntries(teams.map(t => [t, 1]));
  for (let it = 0; it < o.iterations; it++) {
    const an = {}, ad = {}, dn = {}, dd = {};
    for (const t of teams) { an[t] = o.prior; ad[t] = o.prior; dn[t] = o.prior; dd[t] = o.prior; }
    for (const r of rows) {
      an[r.hT] += r.w * r.h; ad[r.hT] += r.w * muH * def[r.aT];
      an[r.aT] += r.w * r.a; ad[r.aT] += r.w * muA * def[r.hT];
      dn[r.hT] += r.w * r.a; dd[r.hT] += r.w * muA * att[r.aT];
      dn[r.aT] += r.w * r.h; dd[r.aT] += r.w * muH * att[r.hT];
    }
    for (const t of teams) { att[t] = an[t] / ad[t]; def[t] = dn[t] / dd[t]; }
    const mean = teams.reduce((s, t) => s + att[t], 0) / teams.length;
    for (const t of teams) { att[t] /= mean; def[t] *= mean; }
  }
  // Sobredispersión: varianza / media de los residuos (≥ 1).
  let num = 0, den = 0;
  for (const r of rows) {
    const lh = muH * att[r.hT] * def[r.aT], la = muA * att[r.aT] * def[r.hT];
    num += r.w * ((r.h - lh) ** 2 + (r.a - la) ** 2); den += r.w * (lh + la);
  }
  const weight = {};
  for (const r of rows) { weight[r.hT] = (weight[r.hT] || 0) + r.w; weight[r.aT] = (weight[r.aT] || 0) + r.w; }
  return { muH, muA, att, def, weight, phi: Math.max(1, num / den), n: rows.length };
}

export function predictCounts(model, home, away) {
  if (!model || model.att[home] == null || model.att[away] == null) return null;
  return { lh: model.muH * model.att[home] * model.def[away], la: model.muA * model.att[away] * model.def[home], phi: model.phi };
}

// Binomial negativa con media mu y varianza mu·phi (phi = 1 → Poisson).
export function nbPmf(k, mu, phi) {
  if (phi <= 1.0001) return Math.exp(k * Math.log(mu) - mu - lgamma(k + 1));
  const r = mu / (phi - 1), p = r / (r + mu);
  return Math.exp(lgamma(k + r) - lgamma(r) - lgamma(k + 1) + r * Math.log(p) + k * Math.log(1 - p));
}

// Matriz conjunta (local × visitante), suponiendo independencia entre equipos.
export function countMatrix(lh, la, phi, max = 25) {
  const ph = [], pa = [];
  for (let k = 0; k <= max; k++) { ph.push(nbPmf(k, lh, phi)); pa.push(nbPmf(k, la, phi)); }
  const m = ph.map(x => pa.map(y => x * y));
  const s = m.flat().reduce((a, b) => a + b, 0);
  return m.map(r => r.map(v => v / s));
}

// Goles esperados (local, visitante) que reproducen las probabilidades sin margen de Pinnacle
// (1, 2 y, si hay, más de 2,5). Sirve para sacar de ahí todos los mercados de goles.
export function fitGoalsToMarket({ pH, pA, pO25 }, rho = 0, start = { lh: 1.4, la: 1.1 }) {
  const err = (lh, la) => {
    const m = scoreMatrix(lh, la, rho, 10);
    let h = 0, a = 0, o = 0;
    for (let i = 0; i < m.length; i++) for (let j = 0; j < m[i].length; j++) { if (i > j) h += m[i][j]; else if (i < j) a += m[i][j]; if (i + j > 2.5) o += m[i][j]; }
    return (h - pH) ** 2 + (a - pA) ** 2 + (pO25 != null ? (o - pO25) ** 2 : 0);
  };
  let lh = start.lh, la = start.la, step = 0.4, best = err(lh, la);
  while (step > 0.002) {
    let moved = false;
    for (const [dh, da] of [[step, 0], [-step, 0], [0, step], [0, -step], [step, step], [-step, -step], [step, -step], [-step, step]]) {
      const nh = lh + dh, na = la + da;
      if (nh < 0.05 || na < 0.05 || nh > 6 || na > 6) continue;
      const e = err(nh, na);
      if (e < best) { best = e; lh = nh; la = na; moved = true; }
    }
    if (!moved) step /= 2;
  }
  return { lh, la, err: best };
}
