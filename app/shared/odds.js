// Cuotas: probabilidad implícita, eliminación del margen, valor esperado y Kelly.

export function implied(odds) { return odds > 1 ? 1 / odds : null; }

export function overround(oddsArr) {
  return oddsArr.reduce((s, o) => s + 1 / o, 0) - 1;
}

// Método proporcional: reparte el margen en proporción a cada probabilidad.
export function devigProportional(oddsArr) {
  const inv = oddsArr.map(o => 1 / o);
  const s = inv.reduce((a, b) => a + b, 0);
  return inv.map(x => x / s);
}

// Método de Shin: asume que el margen se carga más en los favoritos débiles (sesgo favorito-sorpresa).
export function devigShin(oddsArr) {
  const pi = oddsArr.map(o => 1 / o);
  const S = pi.reduce((a, b) => a + b, 0);
  if (S <= 1) return pi.map(x => x / S);
  const probs = z => pi.map(p => (Math.sqrt(z * z + 4 * (1 - z) * p * p / S) - z) / (2 * (1 - z)));
  let lo = 0, hi = 0.5;
  for (let i = 0; i < 80; i++) {
    const mid = (lo + hi) / 2;
    const sum = probs(mid).reduce((a, b) => a + b, 0);
    if (sum > 1) lo = mid; else hi = mid;
  }
  const p = probs((lo + hi) / 2);
  const s = p.reduce((a, b) => a + b, 0);
  return p.map(x => x / s);
}

export function devig(oddsArr, method = 'auto') {
  if (!oddsArr || oddsArr.some(o => !(o > 1))) return null;
  if (method === 'proportional' || (method === 'auto' && oddsArr.length === 2)) return devigProportional(oddsArr);
  return devigShin(oddsArr);
}

// EV por unidad apostada. pw = prob. de ganar (fracción), pp = prob. de devolución.
export function expectedValue(pw, pp, odds) {
  return pw * odds + pp - 1;
}

// Fracción de Kelly con posibles devoluciones (se condiciona a que no sea nula).
export function kellyFraction(pw, pp, odds) {
  const pl = Math.max(0, 1 - pw - pp);
  const b = odds - 1;
  if (b <= 0 || pw + pl <= 0) return 0;
  const f = (pw * b - pl) / (b * (pw + pl));
  return Math.max(0, f);
}

export function suggestedStake({ pw, pp = 0, odds, bankroll, kellyMult = 0.25, maxPct = 0.03, round = 0.5 }) {
  const f = kellyFraction(pw, pp, odds) * kellyMult;
  const pct = Math.min(f, maxPct);
  const raw = bankroll * pct;
  const stake = round > 0 ? Math.floor(raw / round + 1e-9) * round : raw;
  return { stake, pct: bankroll > 0 ? stake / bankroll : 0, fullKelly: kellyFraction(pw, pp, odds), capped: f > maxPct };
}

export function fairOdds(p) { return p > 0 ? 1 / p : null; }

// Convierte texto "1,85" o "1.85" a número.
export function parseOdds(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).trim().replace(',', '.'));
  return Number.isFinite(n) && n > 1 ? n : null;
}
