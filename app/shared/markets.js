// Mercados: 1X2, doble oportunidad, más/menos goles, ambos marcan y hándicap asiático.
// Cada selección se describe con una función "settle(golesLocal, golesVisitante)" que devuelve
// qué fracción de la apuesta se gana (w), se devuelve (p) o se pierde (l). Así la misma función
// sirve para calcular probabilidades a partir de la matriz de marcadores y para resolver apuestas.

export const OU_LINES = [0.5, 1.5, 2.5, 3.5, 4.5];
export const CORNER_LINES = [7.5, 8.5, 9.5, 10.5, 11.5, 12.5];
export const CARD_LINES = [2.5, 3.5, 4.5, 5.5, 6.5];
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
  const L = x => String(x).replace('.', ',');
  // --- Más mercados de goles ---
  defs.push({ market: 'DNB', label: 'Empate no válido', selections: [
    { key: 'DNB:H', label: 'Local (empate devuelve)', settle: (h, a) => (h > a ? WIN : h === a ? PUSH : LOSS) },
    { key: 'DNB:A', label: 'Visitante (empate devuelve)', settle: (h, a) => (h < a ? WIN : h === a ? PUSH : LOSS) },
  ] });
  for (const side of ['H', 'A']) {
    for (const line of [0.5, 1.5, 2.5]) {
      const g = (h, a) => (side === 'H' ? h : a);
      defs.push({ market: `TG:${side}:${line}`, label: `Goles del ${side === 'H' ? 'local' : 'visitante'} ${L(line)}`, selections: [
        { key: `TG:${side}:${line}:O`, label: `Más de ${L(line)}`, settle: (h, a) => (g(h, a) > line ? WIN : LOSS) },
        { key: `TG:${side}:${line}:U`, label: `Menos de ${L(line)}`, settle: (h, a) => (g(h, a) < line ? WIN : LOSS) },
      ] });
    }
  }
  defs.push({ market: 'WTN', label: 'Gana sin recibir gol', selections: [
    { key: 'WTN:H', label: 'Local', settle: (h, a) => (h > a && a === 0 ? WIN : LOSS) },
    { key: 'WTN:A', label: 'Visitante', settle: (h, a) => (a > h && h === 0 ? WIN : LOSS) },
  ] });
  const cs = [];
  for (let h = 0; h <= 3; h++) for (let a = 0; a <= 3; a++) cs.push({ key: `CS:${h}-${a}`, label: `${h}-${a}`, settle: (x, y) => (x === h && y === a ? WIN : LOSS) });
  defs.push({ market: 'CS', label: 'Resultado exacto', selections: cs });
  // --- Descanso (goles de la 1.ª parte) ---
  defs.push({ market: 'HT1X2', kind: 'ht', label: 'Resultado al descanso', selections: [
    { key: 'HT1X2:H', label: '1', settle: (h, a) => (h > a ? WIN : LOSS) },
    { key: 'HT1X2:D', label: 'X', settle: (h, a) => (h === a ? WIN : LOSS) },
    { key: 'HT1X2:A', label: '2', settle: (h, a) => (h < a ? WIN : LOSS) },
  ] });
  for (const line of [0.5, 1.5]) {
    defs.push({ market: `HTOU:${line}`, kind: 'ht', label: `Goles 1.ª parte ${L(line)}`, selections: [
      { key: `HTOU:${line}:O`, label: `Más de ${L(line)}`, settle: (h, a) => (h + a > line ? WIN : LOSS) },
      { key: `HTOU:${line}:U`, label: `Menos de ${L(line)}`, settle: (h, a) => (h + a < line ? WIN : LOSS) },
    ] });
  }
  // --- Córners y tarjetas ---
  const countDefs = (kind, P, lines, teamLines, name) => {
    for (const line of lines) defs.push({ market: `${P}:${line}`, kind, label: `${name} totales ${L(line)}`, selections: [
      { key: `${P}:${line}:O`, label: `Más de ${L(line)}`, settle: (h, a) => (h + a > line ? WIN : LOSS) },
      { key: `${P}:${line}:U`, label: `Menos de ${L(line)}`, settle: (h, a) => (h + a < line ? WIN : LOSS) },
    ] });
    for (const side of ['H', 'A']) for (const line of teamLines[side]) {
      const g = (h, a) => (side === 'H' ? h : a);
      defs.push({ market: `${P}T:${side}:${line}`, kind, label: `${name} del ${side === 'H' ? 'local' : 'visitante'} ${L(line)}`, selections: [
        { key: `${P}T:${side}:${line}:O`, label: `Más de ${L(line)}`, settle: (h, a) => (g(h, a) > line ? WIN : LOSS) },
        { key: `${P}T:${side}:${line}:U`, label: `Menos de ${L(line)}`, settle: (h, a) => (g(h, a) < line ? WIN : LOSS) },
      ] });
    }
    defs.push({ market: `${P}1X2`, kind, label: `Más ${name.toLowerCase()}`, selections: [
      { key: `${P}1X2:H`, label: 'Local', settle: (h, a) => (h > a ? WIN : LOSS) },
      { key: `${P}1X2:D`, label: 'Igual', settle: (h, a) => (h === a ? WIN : LOSS) },
      { key: `${P}1X2:A`, label: 'Visitante', settle: (h, a) => (h < a ? WIN : LOSS) },
    ] });
  };
  countDefs('corners', 'CO', CORNER_LINES, { H: [3.5, 4.5, 5.5, 6.5], A: [2.5, 3.5, 4.5, 5.5] }, 'Córners');
  countDefs('cards', 'CA', CARD_LINES, { H: [1.5, 2.5], A: [1.5, 2.5] }, 'Tarjetas');
  for (const d of defs) d.kind ||= 'goals';
  return defs;
}

// Qué par de números (local, visitante) usa cada tipo de mercado para resolverse.
export const KIND_STATS = {
  goals: x => [x.hg, x.ag],
  ht: x => [x.hthg, x.htag],
  corners: x => [x.hc, x.ac],
  cards: x => [x.hy == null ? null : x.hy + (x.hr || 0), x.ay == null ? null : x.ay + (x.ar || 0)],
};

const DEFS = marketDefs();
const BY_KEY = new Map();
for (const d of DEFS) for (const s of d.selections) BY_KEY.set(s.key, { ...s, market: d.market, marketLabel: d.label, kind: d.kind });

export function selectionInfo(key) { return BY_KEY.get(key); }
export function allMarkets() { return DEFS; }

export function marketFamily(key) {
  const m = key.split(':')[0];
  return { '1X2': '1X2', DC: 'Doble oportunidad', OU: 'Más/menos goles', BTTS: 'Ambos marcan', AH: 'Hándicap asiático', COMBO: 'Combinada',
    DNB: 'Empate no válido', TG: 'Goles de un equipo', WTN: 'Gana sin recibir gol', CS: 'Resultado exacto', HT1X2: 'Descanso', HTOU: 'Descanso',
    CO: 'Córners', COT: 'Córners', CO1X2: 'Córners', CA: 'Tarjetas', CAT: 'Tarjetas', CA1X2: 'Tarjetas' }[m] || m;
}

// Probabilidades del modelo para cada selección: pw (ganar), pp (devolución), prob (ganar sin contar nulas).
export function selectionProbs(matrix, kind = 'goals') {
  const out = {};
  for (const [key, s] of BY_KEY) {
    if (s.kind !== kind) continue;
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

// Resuelve una selección dado el resultado final (90 minutos). 'stats' trae córners, tarjetas y goles al descanso; si faltan, devuelve null (pendiente).
export function settleSelection(key, hg, ag, stats = null) {
  const s = BY_KEY.get(key);
  if (!s) return null;
  if (s.kind === 'goals') return s.settle(hg, ag);
  const [h, a] = KIND_STATS[s.kind]({ hg, ag, ...(stats || {}) });
  if (h == null || a == null) return null;
  return s.settle(h, a);
}

export function marketKind(key) { return BY_KEY.get(key)?.kind || 'goals'; }

// Estado legible a partir de la fracción ganada/devuelta.
export function outcomeStatus(r) {
  if (r.p === 1) return 'nula';
  if (r.w >= 0.5) return 'acertada';
  return 'fallada';
}

export function profitFor(r, odds, stake) {
  return stake * (r.w * (odds - 1) - r.l);
}
