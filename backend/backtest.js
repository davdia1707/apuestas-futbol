// BACKTEST: simula cómo habría funcionado el modelo y los criterios en temporadas pasadas,
// sin "ver el futuro": cada semana el modelo se reajusta solo con los partidos anteriores.
//
// Uso:  npm run backtest            (temporadas 2023/24, 2024/25 y 2025/26)
//       npm run backtest -- 2022 2023 2024 2025
import fs from 'node:fs';
import path from 'node:path';
import { loadSeasons } from './sources/footballDataUk.js';
import { runElo, confidenceLevel, DEFAULT_MODEL_OPTS } from '../app/shared/model.js';
import { settleSelection, outcomeStatus, profitFor, AH_LINES, selectionInfo } from '../app/shared/markets.js';
import { devig } from '../app/shared/odds.js';
import { DEFAULT_SETTINGS, evaluateSelection, stakeFor } from '../app/shared/criteria.js';
import { computeStats, suggestThresholds } from '../app/shared/stats.js';
import { buildModel, predictMatch } from './lib/predict.js';
import { blendedSelection } from '../app/shared/blend.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const DAY = 86400000;
const COMP = { SP1: 'LaLiga', SP2: 'Segunda' };

const testSeasons = process.argv.slice(2).map(Number).filter(Boolean);
if (!testSeasons.length) testSeasons.push(2023, 2024, 2025);
const firstData = Math.min(...testSeasons) - 4;
const lastData = Math.max(...testSeasons);
const settings = { ...DEFAULT_SETTINGS, bankroll: 1000 };

const pct = x => (x == null ? '—' : (x * 100).toFixed(1) + ' %');

function weekStart(ts) {
  const d = new Date(ts); d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.getTime();
}

// Selecciones con cuotas reales disponibles en los datos históricos.
function candidatesFor(m, pred, conf) {
  const o = m.odds, out = [];
  const add = (selKey, odds, marketOdds, idx, closePin, closeBook, pinMarket) => {
    if (!(odds > 1)) return;
    const p = pred.probs[selKey];
    if (!p) return;
    const dv = marketOdds.every(x => x > 1) ? devig(marketOdds) : null;
    const pinDv = pinMarket && pinMarket.every(x => x > 1) ? devig(pinMarket) : null;
    out.push({ selKey, odds, pw: p.pw, pp: p.pp, prob: p.prob, modelProb: p.prob, pinProb: pinDv ? pinDv[idx] : null, confidence: conf, houseProb: dv ? dv[idx] : 1 / odds, closingOdds: closePin || null, closingOddsBook: closeBook || null });
  };
  const b = o.b365, pn = o.pin;
  ['H', 'D', 'A'].forEach((s, i) => add(`1X2:${s}`, b[s], [b.H, b.D, b.A], i, o.pinC[s], o.b365C[s], [pn.H, pn.D, pn.A]));
  add('OU:2.5:O', b.O25, [b.O25, b.U25], 0, o.pinC.O25, o.b365C.O25, [pn.O25, pn.U25]);
  add('OU:2.5:U', b.U25, [b.O25, b.U25], 1, o.pinC.U25, o.b365C.U25, [pn.O25, pn.U25]);
  if (b.AHh != null && AH_LINES.includes(b.AHh)) {
    const sameP = o.pinC.AHh === b.AHh, sameB = o.b365C.AHh === b.AHh;
    add(`AH:${b.AHh}:H`, b.AHH, [b.AHH, b.AHA], 0, sameP ? o.pinC.AHH : null, sameB ? o.b365C.AHH : null, [pn.AHH, pn.AHA]);
    add(`AH:${-b.AHh}:A`, b.AHA, [b.AHH, b.AHA], 1, sameP ? o.pinC.AHA : null, sameB ? o.b365C.AHA : null, [pn.AHH, pn.AHA]);
  }
  return out;
}

function logLoss(p) { return -Math.log(Math.max(1e-9, p)); }

async function main() {
  console.log(`Cargando datos ${firstData}/${firstData + 1} – ${lastData}/${lastData + 1} (LaLiga y Segunda)...`);
  const years = []; for (let y = firstData; y <= lastData; y++) years.push(y);
  const matches = await loadSeasons(['SP1', 'SP2'], years);
  const elo = runElo(matches);
  const test = matches.filter(m => testSeasons.includes(m.season) && m.hg != null && m.div === 'SP1'); // Segunda solo se usa para entrenar
  console.log(`${matches.length} partidos cargados; ${test.length} en las temporadas de prueba.`);

  const variants = {
    'Solo goles (Dixon-Coles clásico)': { xgBlend: 0, eloWeight: 0 },
    'Goles + xG aproximado por tiros': { xgBlend: 0.5, eloWeight: 0 },
    'Goles + xG aprox. + ELO (modelo final)': { ...DEFAULT_MODEL_OPTS },
  };
  const weeks = new Map();
  for (const m of test) { const w = weekStart(m.date); if (!weeks.has(w)) weeks.set(w, []); weeks.get(w).push(m); }
  const weekKeys = [...weeks.keys()].sort((a, b) => a - b);

  const variantLL = {};
  const allCandidates = [];
  const quality = { n: 0, model: 0, b365: 0, pinC: 0, nPin: 0, modelOnPin: 0, brierModel: 0, brierB365: 0 };
  let t0 = Date.now();
  for (const [vname, vopts] of Object.entries(variants)) {
    const final = vname.includes('final');
    let ll = 0, n = 0;
    for (const w of weekKeys) {
      const model = buildModel(matches, elo, w, vopts);
      if (!model) continue;
      for (const m of weeks.get(w)) {
        const pred = predictMatch(model, elo, m);
        if (!pred) continue;
        const res = m.hg > m.ag ? 'H' : m.hg === m.ag ? 'D' : 'A';
        const pm = pred.probs[`1X2:${res}`].pw;
        ll += logLoss(pm); n++;
        if (!final) continue;
        // Calidad del modelo frente al mercado
        const b = m.odds.b365, pc = m.odds.pinC;
        if (b.H && b.D && b.A) {
          const bp = devig([b.H, b.D, b.A]);
          const idx = { H: 0, D: 1, A: 2 }[res];
          quality.n++; quality.model += logLoss(pm); quality.b365 += logLoss(bp[idx]);
          for (const [k, i] of [['H', 0], ['D', 1], ['A', 2]]) {
            const y = k === res ? 1 : 0;
            quality.brierModel += (pred.probs[`1X2:${k}`].pw - y) ** 2; quality.brierB365 += (bp[i] - y) ** 2;
          }
          if (pc.H && pc.D && pc.A) { quality.nPin++; quality.pinC += logLoss(devig([pc.H, pc.D, pc.A])[idx]); quality.modelOnPin += logLoss(pm); }
        }
        const t = model.dc.team;
        const conf = confidenceLevel({ homeWeight: t[m.home]?.weight, awayWeight: t[m.away]?.weight });
        for (const c of candidatesFor(m, pred, conf)) {
          const r = settleSelection(c.selKey, m.hg, m.ag);
          const ev = evaluateSelection(c, settings);
          allCandidates.push({
            ...c, ev: ev.ev, score: ev.score, ok: ev.ok, matchId: m.id, date: m.date, settledAt: m.date + 2 * 3600000,
            season: m.season, competition: COMP[m.div], match: `${m.home} - ${m.away}`, result: `${m.hg}-${m.ag}`,
            status: outcomeStatus(r), w: r.w, l: r.l, unitProfit: profitFor(r, c.odds, 1),
          });
        }
      }
    }
    variantLL[vname] = { logLoss: ll / n, n };
    console.log(`  ${vname}: log-loss 1X2 = ${(ll / n).toFixed(4)}  (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
    t0 = Date.now();
  }

  // ---------- Simulación de apuestas con los criterios ----------
  function simulate(cands, crit, { flat = false } = {}) {
    const byMatch = new Map();
    for (const c of cands) {
      const e = evaluateSelection(c, crit);
      if (!e.ok) continue;
      const prev = byMatch.get(c.matchId);
      if (!crit.onePerMatch || !prev || e.score > prev.score) byMatch.set(c.matchId, { ...c, score: e.score });
      if (!crit.onePerMatch) byMatch.set(c.matchId + c.selKey, { ...c, score: e.score });
    }
    const picks = [...byMatch.values()].sort((a, b) => a.date - b.date);
    let bank = crit.bankroll, dayKey = null, dayPL = 0, dayStart = bank, wk = null, wkPL = 0, wkStart = bank, skipped = 0;
    const bets = [];
    for (const c of picks) {
      const dk = new Date(c.date).toISOString().slice(0, 10), wkk = weekStart(c.date);
      if (dk !== dayKey) { dayKey = dk; dayPL = 0; dayStart = bank; }
      if (wkk !== wk) { wk = wkk; wkPL = 0; wkStart = bank; }
      if (dayPL <= -crit.dailyLossPct * dayStart || wkPL <= -crit.weeklyLossPct * wkStart) { skipped++; continue; }
      const stake = flat ? 10 : stakeFor(c, crit, dayStart).stake;
      if (stake <= 0) continue;
      const profit = Math.round(c.unitProfit * stake * 100) / 100;
      bank += profit; dayPL += profit; wkPL += profit;
      bets.push({ ...c, stake, profit });
    }
    return { bets, skipped };
  }

  // Probabilidad final = mezcla modelo / Pinnacle sin margen (solo partidos con cuota de Pinnacle)
  const withBlend = w => (w > 0 ? allCandidates.filter(c => c.pinProb != null).map(c => {
    const b = blendedSelection(c, c.pinProb, w);
    return { ...c, ...b, ev: b.pw * c.odds + b.pp - 1 };
  }) : allCandidates);
  const blendTable = [];
  for (const w of [0, 0.5, 0.7, 0.8, 0.9, 1]) {
    const cands = withBlend(w).filter(c => w > 0 || c.pinProb != null); // misma muestra para comparar
    const sim = simulate(cands, settings);
    const s = computeStats(sim.bets, settings.bankroll);
    const flat = simulate(cands, { ...settings, dailyLossPct: 99, weeklyLossPct: 99 }, { flat: true });
    const fs2 = computeStats(flat.bets, settings.bankroll);
    // calibración global: todas las selecciones (no solo las apostadas)
    let ll = 0, n = 0;
    for (const c of cands) if (c.selKey.startsWith('1X2') && c.status !== 'nula') { const y = c.status === 'acertada' ? 1 : 0; ll += (c.prob - y) ** 2; n++; }
    blendTable.push({ weight: w, bets: s.settled, hitRate: s.hitRate, yield: s.yield, profit: s.profit, flatYield: fs2.yield, clv: s.clv.avg, clvBook: s.clvBook.avg, brier1x2: n ? ll / n : null });
  }
  for (const r of blendTable) console.log(`  mezcla ${r.weight}: ${r.bets} apuestas, acierto ${pct(r.hitRate)}, yield ${pct(r.yield)} (plano ${pct(r.flatYield)}), CLV ${pct(r.clv)}, brier ${r.brier1x2?.toFixed(4)}`);

  const slimBet = b => ({ date: b.date, settledAt: b.settledAt, competition: b.competition, match: b.match, result: b.result, selKey: b.selKey, label: selectionInfo(b.selKey)?.label, odds: b.odds, prob: b.prob, modelProb: b.modelProb, pinProb: b.pinProb, houseProb: b.houseProb, ev: b.ev, confidence: b.confidence, stake: b.stake, profit: b.profit, status: b.status, w: b.w, l: b.l, closingOdds: b.closingOdds, closingOddsBook: b.closingOddsBook, season: b.season });
  const scenario = (name, w, desc) => {
    const sim = simulate(withBlend(w), settings);
    const st = computeStats(sim.bets, settings.bankroll);
    const perSeason = testSeasons.map(y => {
      const s = computeStats(sim.bets.filter(x => x.season === y), settings.bankroll);
      return { season: `${y}/${String(y + 1).slice(2)}`, settled: s.settled, hitRate: s.hitRate, profit: s.profit, yield: s.yield, clv: s.clv.avg, clvBook: s.clvBook.avg };
    });
    return { name, marketBlend: w, description: desc, stats: st, perSeason, skippedByLossLimits: sim.skipped, bets: sim.bets.map(slimBet) };
  };
  const scenarios = [
    scenario('Modelo + Pinnacle (0,7) — por defecto', 0.7, 'Probabilidad = 70 % Pinnacle sin margen + 30 % modelo. Solo partidos con cuota de Pinnacle.'),
    scenario('Modelo + Pinnacle (0,5)', 0.5, 'Probabilidad = 50 % Pinnacle sin margen + 50 % modelo.'),
    scenario('Solo modelo', 0, 'Probabilidad = solo el modelo estadístico (Dixon-Coles + xG aprox. + ELO).'),
  ];
  const main = { skipped: scenarios[2].skippedByLossLimits };
  const stats = scenarios[2].stats;
  const perSeason = scenarios[2].perSeason;
  // Diagnóstico: todas las apuestas con EV ≥ +3 % (sin exigir probabilidad ni confianza), stake plano
  const evOnly = simulate(allCandidates, { ...settings, minProb: 0, minOdds: 1.01, minConfidence: 'baja', dailyLossPct: 99, weeklyLossPct: 99 }, { flat: true });
  const evOnlyStats = computeStats(evOnly.bets, settings.bankroll);

  // Sensibilidad de umbrales (yield con stake plano por combinación)
  const sensitivity = [];
  for (const p of [0.55, 0.6, 0.65, 0.7, 0.75]) for (const e of [0, 0.03, 0.05, 0.08]) for (const o of [1.3, 1.4, 1.5]) {
    const sel = [];
    const seen = new Map();
    for (const c of allCandidates) {
      const r = evaluateSelection(c, { ...settings, minProb: p, minEV: e, minOdds: o });
      if (!r.ok) continue;
      const prev = seen.get(c.matchId);
      if (!prev || r.score > prev.score) seen.set(c.matchId, { ...c, score: r.score });
    }
    for (const v of seen.values()) sel.push(v);
    const prof = sel.reduce((a, c) => a + c.unitProfit, 0);
    sensitivity.push({ minProb: p, minEV: e, minOdds: o, n: sel.length, hitRate: sel.length ? sel.filter(c => c.status === 'acertada').length / sel.filter(c => c.status !== 'nula').length : null, yield: sel.length ? prof / sel.length : null });
  }
  const suggestion = suggestThresholds(allCandidates.filter(c => c.ev > -0.5), settings);

  const q = {
    n: quality.n,
    logLossModel: quality.model / quality.n, logLossB365: quality.b365 / quality.n,
    brierModel: quality.brierModel / quality.n, brierB365: quality.brierB365 / quality.n,
    nPin: quality.nPin, logLossModelOnPin: quality.modelOnPin / quality.nPin, logLossPinClose: quality.pinC / quality.nPin,
  };

  const out = {
    generatedAt: new Date().toISOString(),
    testSeasons: testSeasons.map(y => `${y}/${String(y + 1).slice(2)}`),
    competitions: ['LaLiga'],
    settings,
    oddsSource: 'Bet365 (cuotas de apertura de football-data.co.uk) como sustituto de Winamax',
    closingSource: 'Cierre de Pinnacle (hasta mediados de 2025/26) y cierre de Bet365',
    markets: ['1X2', 'Más/menos 2,5', 'Hándicap asiático (línea principal)'],
    variants: variantLL,
    modelQuality: q,
    blendTable,
    scenarios,
    stats,
    perSeason,
    skippedByLossLimits: main.skipped,
    evOnly: { settled: evOnlyStats.settled, hitRate: evOnlyStats.hitRate, yield: evOnlyStats.yield, clv: evOnlyStats.clv.avg, clvBook: evOnlyStats.clvBook.avg },
    sensitivity,
    suggestion,
    candidatesEvaluated: allCandidates.length,
  };
  const dataDir = path.join(ROOT, 'app', 'data');
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(path.join(dataDir, 'backtest.json'), JSON.stringify(out));

  // ---------- Resumen en consola y en BACKTEST.md ----------
  const lines = [];
  const L = s => { lines.push(s); console.log(s); };
  L(`# Resultados del backtest (${out.testSeasons.join(', ')})`);
  L('');
  L(`Generado: ${out.generatedAt}. Competición: LaLiga (Segunda solo se usa para entrenar el modelo). Mercados: ${out.markets.join(', ')}.`);
  L(`Cuotas de apuesta: ${out.oddsSource}. Bankroll inicial: ${settings.bankroll} €.`);
  L(`Criterios: prob. ≥ ${pct(settings.minProb)}, EV ≥ ${pct(settings.minEV)}, cuota ≥ ${settings.minOdds}, confianza ≥ ${settings.minConfidence}, ¼ Kelly con máx. 3 %, una apuesta por partido.`);
  L('');
  L('## Calidad del modelo (1X2, menor es mejor)');
  L(`| Comparación | Log-loss | Brier |`); L('|---|---|---|');
  L(`| Modelo | ${q.logLossModel.toFixed(4)} | ${q.brierModel.toFixed(4)} |`);
  L(`| Bet365 apertura (sin margen) | ${q.logLossB365.toFixed(4)} | ${q.brierB365.toFixed(4)} |`);
  L(`| Pinnacle cierre (sin margen, ${q.nPin} partidos) | ${q.logLossPinClose.toFixed(4)} (modelo en esos partidos: ${q.logLossModelOnPin.toFixed(4)}) | |`);
  L('');
  L('Variantes del modelo:');
  for (const [k, v] of Object.entries(variantLL)) L(`- ${k}: ${v.logLoss.toFixed(4)}`);
  L('');
  L('## Escenarios (mismos criterios, distinta forma de calcular la probabilidad)');
  L('| Escenario | Apuestas | % acierto | Beneficio | Yield | CLV Pinnacle | Caída máx. |'); L('|---|---|---|---|---|---|---|');
  for (const sc of scenarios) L(`| ${sc.name} | ${sc.stats.settled} | ${pct(sc.stats.hitRate)} | ${sc.stats.profit} € | ${pct(sc.stats.yield)} | ${pct(sc.stats.clv.avg)} | ${pct(sc.stats.maxDrawdown)} |`);
  L('');
  L('Peso de Pinnacle en la mezcla (solo partidos con cuota de Pinnacle):');
  L('| Peso | Apuestas | % acierto | Yield | Yield stake plano | CLV Pinnacle | Brier 1X2 (todas) |'); L('|---|---|---|---|---|---|---|');
  for (const r of blendTable) L(`| ${r.weight} | ${r.bets} | ${pct(r.hitRate)} | ${pct(r.yield)} | ${pct(r.flatYield)} | ${pct(r.clv)} | ${r.brier1x2?.toFixed(4)} |`);
  L('');
  L('## Detalle del escenario "Solo modelo" (la muestra más grande)');
  L(`- Apuestas: ${stats.settled} (acertadas ${stats.won}, falladas ${stats.lost}, nulas ${stats.voids})`);
  L(`- % de acierto: ${pct(stats.hitRate)} · cuota media ${stats.avgOdds?.toFixed(2) ?? '—'}`);
  L(`- Beneficio: ${stats.profit} € · Yield: ${pct(stats.yield)} · ROI sobre bankroll: ${pct(stats.roi)}`);
  L(`- Bankroll final: ${stats.finalBankroll} € · Caída máxima: ${pct(stats.maxDrawdown)}`);
  L(`- CLV vs Pinnacle cierre: ${pct(stats.clv.avg)} (${stats.clv.n} apuestas, mejores que el cierre ${pct(stats.clv.beatRate)})`);
  L(`- CLV vs Bet365 cierre: ${pct(stats.clvBook.avg)} (${stats.clvBook.n} apuestas)`);
  L(`- Rachas: máx. aciertos ${stats.streaks.maxWin}, máx. fallos ${stats.streaks.maxLoss}`);
  L(`- Apuestas omitidas por límites de pérdidas: ${main.skipped}`);
  L('');
  L('| Temporada | Apuestas | % acierto | Beneficio | Yield | CLV Pinnacle |'); L('|---|---|---|---|---|---|');
  for (const s of perSeason) L(`| ${s.season} | ${s.settled} | ${pct(s.hitRate)} | ${s.profit} € | ${pct(s.yield)} | ${pct(s.clv)} |`);
  L('');
  L('| Mercado | Apuestas | % acierto | Yield |'); L('|---|---|---|---|');
  for (const g of stats.byMarket) L(`| ${g.key} | ${g.settled} | ${pct(g.hitRate)} | ${pct(g.yield)} |`);
  L('');
  L('| Competición | Apuestas | % acierto | Yield |'); L('|---|---|---|---|');
  for (const g of stats.byCompetition) L(`| ${g.key} | ${g.settled} | ${pct(g.hitRate)} | ${pct(g.yield)} |`);
  L('');
  L('Calibración (prob. del modelo vs. frecuencia real):');
  for (const c of stats.calibration) L(`- ${pct(c.lo)}–${pct(c.hi)}: esperado ${pct(c.expected)}, real ${pct(c.actual)} (${c.n})`);
  L('');
  L(`## Diagnóstico: todas las apuestas con EV ≥ +3 % (sin filtro de probabilidad), stake plano`);
  L(`- ${out.evOnly.settled} apuestas · acierto ${pct(out.evOnly.hitRate)} · yield ${pct(out.evOnly.yield)} · CLV Pinnacle ${pct(out.evOnly.clv)}`);
  fs.writeFileSync(path.join(ROOT, 'BACKTEST.md'), lines.join('\n') + '\n');
  console.log('\nGuardado en app/data/backtest.json y BACKTEST.md');
}

main().catch(e => { console.error(e); process.exit(1); });
