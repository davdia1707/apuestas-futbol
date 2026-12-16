// Mercados: 1X2, doble oportunidad, más/menos goles, ambos marcan y hándicap asiático.
// Cada selección se describe con una función "settle(golesLocal, golesVisitante)" que devuelve
// qué fracción de la apuesta se gana (w), se devuelve (p) o se pierde (l). Así la misma función
// sirve para calcular probabilidades a partir de la matriz de marcadores y para resolver apuestas.

export const OU_LINES = [1.5, 2.5, 3.5];
export const AH_LINES = [-2, -1.75, -1.5, -1.25, -1, -0.75, -0.5, -0.25, 0, 0.25, 0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

const WIN = { w: 1, p: 0, l: 0 };
const LOSS = { w: 0, p: 0, l: 1 };
const PUSH = { w: 0, p: 1, l: 0 };

function halfLine(diff) { return diff > 0 ? WIN : diff < 0 ? LOSS : PUSH; }

// Hándicap asiático para un lado con hándicap h. diff = goles del lado - goles del rival.
export function settleAH(diff, h) {
  const q = Math.round(h * 4);
  if (Math.abs(q % 2) === 1) { // línea de cuarto (-0.25, -0.75...) → mitad y mitad
    const a = halfLine(diff + h - 0.25), b = halfLine(diff + h + 0.25);
    return { w: (a.w + b.w) / 2, p: (a.p + b.p) / 2, l: (a.l + b.l) / 2 };
  }
  return halfLine(diff + h);
}

export function fmtLine(x) { return (x > 0 ? '+' : '') + String(x).replace('.', ','); }

// Lista de mercados con sus selecciones.
export function marketDefs() {
  const defs = [
    { market: '1X2', label: '1X2', selections: [
      { key: '1X2:H', label: '1 (local)', settle: (h, a) => (h > a ? WIN : LOSS) },
      { key: '1X2:D', label: 'X (empate)', settle: (h, a) => (h === a ? WIN : LOSS) },
      { key: '1X2:A', label: '2 (visitante)', settle: (h, a) => (h < a ? WIN : LOSS) },
    ] },
    { market: 'DC', label: 'Doble oportunidad', selections: [
      { key: 'DC:1X', label: '1X', settle: (h, a) => (h >= a ? WIN : LOSS) },
      { key: 'DC:X2', label: 'X2', settle: (h, a) => (h <= a ? WIN : LOSS) },
      { key: 'DC:12', label: '12', settle: (h, a) => (h !== a ? WIN : LOSS) },
    ] },
  ];
  for (const line of OU_LINES) {
    defs.push({ market: `OU:${line}`, label: `Más/menos ${fmtLine(line).replace('+', '')} goles`, selections: [
      { key: `OU:${line}:O`, label: `Más de ${String(line).replace('.', ',')}`, settle: (h, a) => (h + a > line ? WIN : LOSS) },
      { key: `OU:${line}:U`, label: `Menos de ${String(line).replace('.', ',')}`, settle: (h, a) => (h + a < line ? WIN : LOSS) },
    ] });
  }
  defs.push({ market: 'BTTS', label: 'Ambos marcan', selections: [
    { key: 'BTTS:Y', label: 'Sí', settle: (h, a) => (h > 0 && a > 0 ? WIN : LOSS) },
    { key: 'BTTS:N', label: 'No', settle: (h, a) => (h > 0 && a > 0 ? LOSS : WIN) },
  ] });
  for (const line of AH_LINES) {
    defs.push({ market: `AH:${line}`, label: `Hándicap asiático ${fmtLine(line)} / ${fmtLine(-line)}`, selections: [
      { key: `AH:${line}:H`, label: `Local ${fmtLine(line)}`, settle: (h, a) => settleAH(h - a, line) },
      { key: `AH:${-line}:A`, label: `Visitante ${fmtLine(-line)}`, settle: (h, a) => settleAH(a - h, -line) },
    ] });
  }
  return defs;
}

const DEFS = marketDefs();
const BY_KEY = new Map();
for (const d of DEFS) for (const s of d.selections) BY_KEY.set(s.key, { ...s, market: d.market, marketLabel: d.label });

export function selectionInfo(key) { return BY_KEY.get(key); }
export function allMarkets() { return DEFS; }

export function marketFamily(key) {
  const m = key.split(':')[0];
  return { '1X2': '1X2', DC: 'Doble oportunidad', OU: 'Más/menos goles', BTTS: 'Ambos marcan', AH: 'Hándicap asiático', COMBO: 'Combinada' }[m] || m;
}

// Probabilidades del modelo para cada selección: pw (ganar), pp (devolución), prob (ganar sin contar nulas).
export function selectionProbs(matrix) {
  const out = {};
  for (const [key, s] of BY_KEY) {
    let w = 0, p = 0;
    for (let h = 0; h < matrix.length; h++) {
      for (let a = 0; a < matrix[h].length; a++) {
        const m = matrix[h][a];
        if (m < 1e-12) continue;
        const r = s.settle(h, a);
        w += m * r.w; p += m * r.p;
      }
    }
    out[key] = { pw: w, pp: p, prob: p < 1 ? w / (1 - p) : 0 };
  }
  return out;
}

// Resuelve una selección dado el resultado final (90 minutos).
export function settleSelection(key, hg, ag) {
  const s = BY_KEY.get(key);
  if (!s) return null;
  return s.settle(hg, ag);
}

// Estado legible a partir de la fracción ganada/devuelta.
export function outcomeStatus(r) {
  if (r.p === 1) return 'nula';
  if (r.w >= 0.5) return 'acertada';
  return 'fallada';
}

export function profitFor(r, odds, stake) {
  return stake * (r.w * (odds - 1) - r.l);
}
