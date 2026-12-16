// Comprueba con temporadas pasadas de LaLiga si el modelo de córners y tarjetas acierta las
// probabilidades mejor que "la media de la liga". Sin cuotas históricas de córners/tarjetas
// no se puede medir el beneficio; solo la calidad de las probabilidades (Brier y calibración).
// Uso: node backend/validate-counts.js
import { loadSeasons } from './sources/footballDataUk.js';
import { fitCounts, predictCounts, countMatrix } from '../app/shared/counts.js';
import { selectionProbs } from '../app/shared/markets.js';

const DAY = 86400000;
const PC = Number(process.argv[2] || 4), PK = Number(process.argv[3] || 4);
const years = [2019, 2020, 2021, 2022, 2023, 2024, 2025];
const all = await loadSeasons(['SP1', 'SP2'], years);
const test = all.filter(m => m.div === 'SP1' && m.season >= 2023 && m.hc != null && m.hy != null);
const cards = m => (m.hy == null ? null : m.hy + (m.hr || 0));
const cardsA = m => (m.ay == null ? null : m.ay + (m.ar || 0));

const checks = [
  { name: 'Córners más de 9,5', kind: 'corners', key: 'CO:9.5:O', y: m => m.hc + m.ac > 9.5 },
  { name: 'Córners más de 10,5', kind: 'corners', key: 'CO:10.5:O', y: m => m.hc + m.ac > 10.5 },
  { name: 'Córners del local más de 5,5', kind: 'corners', key: 'COT:H:5.5:O', y: m => m.hc > 5.5 },
  { name: 'Más córners: local', kind: 'corners', key: 'CO1X2:H', y: m => m.hc > m.ac },
  { name: 'Tarjetas más de 4,5', kind: 'cards', key: 'CA:4.5:O', y: m => cards(m) + cardsA(m) > 4.5 },
  { name: 'Tarjetas más de 5,5', kind: 'cards', key: 'CA:5.5:O', y: m => cards(m) + cardsA(m) > 5.5 },
];
const res = checks.map(c => ({ ...c, n: 0, bm: 0, bb: 0, buckets: {} }));

// Reajuste cada 4 semanas con los datos anteriores a esa fecha.
let refit = 0, cm = null, km = null, base = {};
for (const m of test.sort((a, b) => a.date - b.date)) {
  if (m.date - refit > 28 * DAY) {
    refit = m.date;
    cm = fitCounts(all, x => x.hc, x => x.ac, m.date, { prior: PC });
    km = fitCounts(all, cards, cardsA, m.date, { prior: PK });
    const prev = all.filter(x => x.div === 'SP1' && x.date < m.date && m.date - x.date < 365 * DAY && x.hc != null && x.hy != null);
    for (const c of res) base[c.key] = prev.filter(c.y).length / prev.length;
  }
  const pc = predictCounts(cm, m.home, m.away), pk = predictCounts(km, m.home, m.away);
  if (!pc || !pk) continue;
  const probs = { ...selectionProbs(countMatrix(pc.lh, pc.la, pc.phi, 25), 'corners'), ...selectionProbs(countMatrix(pk.lh, pk.la, pk.phi, 15), 'cards') };
  for (const c of res) {
    const p = probs[c.key].prob, y = c.y(m) ? 1 : 0;
    c.n++; c.bm += (p - y) ** 2; c.bb += (base[c.key] - y) ** 2;
    const b = Math.min(9, Math.floor(p * 10));
    (c.buckets[b] ||= { n: 0, p: 0, y: 0 }); c.buckets[b].n++; c.buckets[b].p += p; c.buckets[b].y += y;
  }
}
for (const c of res) {
  const skill = 1 - c.bm / c.bb;
  console.log(`\n${c.name}: ${c.n} partidos · Brier modelo ${(c.bm / c.n).toFixed(4)} vs media liga ${(c.bb / c.n).toFixed(4)} → mejora ${(skill * 100).toFixed(1)} %`);
  for (const [b, v] of Object.entries(c.buckets).sort((a, b) => a[0] - b[0])) if (v.n >= 25) console.log(`   dice ${(v.p / v.n * 100).toFixed(0).padStart(3)} % → pasó ${(v.y / v.n * 100).toFixed(0).padStart(3)} %  (${v.n})`);
}
