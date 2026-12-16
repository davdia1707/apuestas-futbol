// Combinadas automáticas por niveles de riesgo.
// Cada nivel es un intervalo de probabilidad de acertar la combinada entera.
// Dentro de cada nivel se elige la combinada (2-4 selecciones de partidos distintos)
// con mayor EV = probabilidad × cuota − 1. Se supone que los partidos son independientes.

export const COMBO_TIERS = [
  { id: 'bajo', name: 'Riesgo bajo', icon: '🟢', min: 0.55, max: 1.0, hint: '2-3 selecciones muy probables. Paga poco, se acierta a menudo.' },
  { id: 'medio', name: 'Riesgo medio', icon: '🟡', min: 0.35, max: 0.55, hint: 'Se acierta aproximadamente 1 de cada 2 veces.' },
  { id: 'alto', name: 'Riesgo alto', icon: '🔴', min: 0.15, max: 0.35, hint: 'Paga mucho, pero falla la mayoría de las veces.' },
];

export const COMBO_DEFAULTS = { minLegs: 2, maxLegs: 4, poolSize: 30, minLegProb: 0.4, minLegEV: -0.08, minLegOdds: 1.08, kellyMult: 0.25, maxStakePct: 0.01, round: 0.5 };

function* choose(arr, k, start = 0, acc = []) {
  if (acc.length === k) { yield acc; return; }
  for (let i = start; i <= arr.length - (k - acc.length); i++) {
    acc.push(arr[i]);
    yield* choose(arr, k, i + 1, acc);
    acc.pop();
  }
}

export function comboStats(legs) {
  const odds = legs.reduce((a, l) => a * l.odds, 1);
  const prob = legs.reduce((a, l) => a * l.prob, 1);
  return { odds, prob, ev: prob * odds - 1 };
}

// Stake para una combinada: ¼ Kelly con un máximo más prudente (1 % del bankroll). 0 si no compensa.
export function comboStake(c, bankroll, o = COMBO_DEFAULTS) {
  if (!(c.ev > 0) || c.odds <= 1) return 0;
  const f = Math.min((c.ev / (c.odds - 1)) * o.kellyMult, o.maxStakePct);
  return Math.floor((f * bankroll) / o.round + 1e-9) * o.round;
}

// legs: [{ id, fixtureId, prob, odds, ... }]
export function suggestCombos(allLegs, opts = {}) {
  const o = { ...COMBO_DEFAULTS, ...opts };
  const tiers = opts.tiers || COMBO_TIERS;
  // Selecciones válidas, ordenadas por EV (las de un mismo partido nunca se combinan entre sí).
  const pool = allLegs
    .filter(l => l.prob >= o.minLegProb && l.odds >= o.minLegOdds && l.prob * l.odds - 1 >= o.minLegEV)
    .sort((a, b) => (b.prob * b.odds) - (a.prob * a.odds));
  const used = new Set();
  const out = [];
  for (const tier of tiers) {
    const find = exclude => {
      let best = null;
      const legs = pool.filter(l => !exclude.has(l.id));
      const cand = legs.slice(0, o.poolSize);
      for (let k = o.minLegs; k <= o.maxLegs; k++) {
        for (const combo of choose(cand, k)) {
          if (new Set(combo.map(l => l.fixtureId)).size !== combo.length) continue;
          const c = comboStats(combo);
          if (c.prob < tier.min || c.prob >= tier.max) continue;
          if (!best || c.ev > best.ev + 1e-9 || (Math.abs(c.ev - best.ev) < 1e-9 && c.prob > best.prob)) best = { ...c, legs: [...combo] };
        }
      }
      return best;
    };
    // Primero sin repetir selecciones de otros niveles; si no hay, se permite repetir.
    const best = find(used) || find(new Set());
    if (best) best.legs.forEach(l => used.add(l.id));
    out.push({ tier, combo: best });
  }
  return out;
}
