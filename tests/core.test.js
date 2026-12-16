import test from 'node:test';
import assert from 'node:assert/strict';
import { scoreMatrix, poissonPmf, lgamma } from '../app/shared/poisson.js';
import { selectionProbs, settleSelection, settleAH, outcomeStatus, profitFor } from '../app/shared/markets.js';
import { devig, devigShin, expectedValue, kellyFraction, suggestedStake, parseOdds } from '../app/shared/odds.js';
import { evaluateSelection, houseProb, lossLimitStatus, DEFAULT_SETTINGS } from '../app/shared/criteria.js';
import { computeStats } from '../app/shared/stats.js';
import { fitDixonColes, predictGoals } from '../app/shared/model.js';
import { canonicalTeam } from '../app/shared/teams.js';
import { extractOdds } from '../app/js/ocr.js';

const close = (a, b, eps = 1e-6) => assert.ok(Math.abs(a - b) < eps, `${a} ≉ ${b}`);

test('Poisson y matriz de marcadores suman 1', () => {
  let s = 0; for (let k = 0; k < 30; k++) s += poissonPmf(k, 1.7);
  close(s, 1);
  close(lgamma(5), Math.log(24), 1e-9);
  const m = scoreMatrix(1.5, 1.1, -0.05);
  close(m.flat().reduce((a, b) => a + b, 0), 1);
});

test('Probabilidades de mercado coherentes', () => {
  const p = selectionProbs(scoreMatrix(1.6, 1.0, -0.04));
  close(p['1X2:H'].pw + p['1X2:D'].pw + p['1X2:A'].pw, 1);
  close(p['DC:1X'].pw, p['1X2:H'].pw + p['1X2:D'].pw);
  close(p['OU:2.5:O'].pw + p['OU:2.5:U'].pw, 1);
  close(p['BTTS:Y'].pw + p['BTTS:N'].pw, 1);
  // AH 0 (empate = devolución): prob. condicionada = P(1)/(P(1)+P(2))
  close(p['AH:0:H'].prob, p['1X2:H'].pw / (p['1X2:H'].pw + p['1X2:A'].pw));
  close(p['AH:-0.5:H'].pw, p['1X2:H'].pw);
});

test('Hándicap asiático de cuarto', () => {
  assert.deepEqual(settleAH(0, -0.25), { w: 0, p: 0.5, l: 0.5 }); // empate con -0,25: media perdida
  assert.deepEqual(settleAH(1, -0.75), { w: 0.5, p: 0.5, l: 0 });   // gana por 1 con -0,75: media ganada
  assert.deepEqual(settleAH(-1, 1), { w: 0, p: 1, l: 0 });          // pierde por 1 con +1: nula
  const r = settleSelection('AH:-0.25:H', 1, 1);
  assert.equal(outcomeStatus(r), 'fallada');
  close(profitFor(r, 1.9, 10), -5);
  close(profitFor(settleSelection('AH:-0.75:H', 2, 1), 2.0, 10), 5);
});

test('Margen de la casa y EV', () => {
  const p = devig([1.9, 3.6, 4.2]);
  close(p.reduce((a, b) => a + b, 0), 1);
  const s = devigShin([1.5, 2.6]);
  close(s[0] + s[1], 1);
  close(expectedValue(0.6, 0, 1.8), 0.08);
  close(kellyFraction(0.6, 0, 1.8), (0.6 * 0.8 - 0.4) / 0.8);
  const st = suggestedStake({ pw: 0.6, odds: 1.8, bankroll: 1000, kellyMult: 0.25, maxPct: 0.03 });
  assert.equal(st.stake, 25); // 1/4 de Kelly = 2,5 %
  const st2 = suggestedStake({ pw: 0.8, odds: 1.8, bankroll: 1000, kellyMult: 0.25, maxPct: 0.03 });
  assert.equal(st2.stake, 30); // tope del 3 %
  assert.equal(parseOdds('1,85'), 1.85);
  assert.equal(parseOdds('0,9'), null);
});

test('Criterios: todos deben cumplirse', () => {
  const ok = evaluateSelection({ pw: 0.7, pp: 0, prob: 0.7, odds: 1.5, confidence: 'media' }, DEFAULT_SETTINGS);
  assert.equal(ok.ok, true); close(ok.ev, 0.05);
  assert.equal(evaluateSelection({ pw: 0.7, prob: 0.7, odds: 1.45, confidence: 'media' }, DEFAULT_SETTINGS).ok, false); // EV 1,5 % < 3 %
  assert.equal(evaluateSelection({ pw: 0.7, prob: 0.7, odds: 1.48, confidence: 'media' }, DEFAULT_SETTINGS).ok, true);
  assert.equal(evaluateSelection({ pw: 0.7, prob: 0.7, odds: 1.47, confidence: 'baja' }, DEFAULT_SETTINGS).ok, false);
  assert.equal(evaluateSelection({ pw: 0.8, prob: 0.8, odds: 1.35, confidence: 'alta' }, DEFAULT_SETTINGS).ok, false);
  assert.equal(evaluateSelection({ pw: 0.6, prob: 0.6, odds: 1.9, confidence: 'alta' }, DEFAULT_SETTINGS).ok, false);
  const h = houseProb('1X2:H', { '1X2:H': 1.9, '1X2:D': 3.6, '1X2:A': 4.2 });
  assert.equal(h.devigged, true); assert.ok(h.prob < 1 / 1.9);
});

test('Límite de pérdidas', () => {
  const now = Date.now();
  const bets = [{ placed: true, status: 'fallada', settledAt: now - 1000, profit: -30 }];
  const s = lossLimitStatus(bets, { ...DEFAULT_SETTINGS, bankroll: 500 }, now);
  assert.equal(s.dayHit, true); // 5 % de 500 = 25
});

test('Estadísticas del panel', () => {
  const t = Date.now();
  const bets = [
    { date: t, settledAt: t, odds: 2, prob: 0.6, stake: 10, profit: 10, status: 'acertada', selKey: '1X2:H', competition: 'LaLiga', closingOdds: 1.8 },
    { date: t, settledAt: t + 1, odds: 1.5, prob: 0.7, stake: 10, profit: -10, status: 'fallada', selKey: 'OU:2.5:O', competition: 'LaLiga', closingOdds: 1.6 },
    { date: t, settledAt: t + 2, odds: 1.9, prob: 0.55, stake: 10, profit: 0, status: 'nula', selKey: 'AH:0:H', competition: 'Segunda' },
  ];
  const s = computeStats(bets, 100);
  assert.equal(s.won, 1); assert.equal(s.lost, 1); assert.equal(s.voids, 1);
  close(s.hitRate, 0.5); close(s.profit, 0); close(s.yield, 0);
  close(s.clv.avg, ((2 / 1.8 - 1) + (1.5 / 1.6 - 1)) / 2);
  assert.equal(s.streaks.maxWin, 1);
});

test('Dixon-Coles recupera un equipo fuerte', () => {
  const teams = ['A', 'B', 'C', 'D'];
  const matches = [];
  let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const pois = l => { let k = 0, p = Math.exp(-l), s = p; const u = rnd(); while (u > s && k < 15) { k++; p *= l / k; s += p; } return k; };
  for (let r = 0; r < 40; r++) for (const h of teams) for (const a of teams) if (h !== a) {
    const lh = (h === 'A' ? 2.2 : 1.3) * (a === 'A' ? 0.6 : 1), la = (a === 'A' ? 1.8 : 1.0) * (h === 'A' ? 0.6 : 1);
    matches.push({ date: Date.UTC(2024, 0, 1) + r * 86400000 * 3, home: h, away: a, hg: pois(lh), ag: pois(la) });
  }
  const m = fitDixonColes(matches, Date.UTC(2024, 6, 1), { xgBlend: 0 });
  const g = predictGoals(m, 'A', 'B'), g2 = predictGoals(m, 'B', 'A');
  assert.ok(g.lh > g.la && g2.la > g2.lh, 'A debe ser favorito en casa y fuera');
});

test('Conversión de cuotas de The Odds API', async () => {
  const { eventToSelections } = await import('../backend/sources/oddsApi.js');
  const ev = {
    home_team: 'Atlético Madrid', away_team: 'Valencia', commence_time: '2026-12-20T20:00:00Z',
    bookmakers: [{ key: 'pinnacle', markets: [
      { key: 'h2h', outcomes: [{ name: 'Atlético Madrid', price: 1.5 }, { name: 'Valencia', price: 7.2 }, { name: 'Draw', price: 4.3 }] },
      { key: 'totals', outcomes: [{ name: 'Over', price: 1.9, point: 2.5 }, { name: 'Under', price: 1.95, point: 2.5 }] },
      { key: 'spreads', outcomes: [{ name: 'Atlético Madrid', price: 1.93, point: -1 }, { name: 'Valencia', price: 1.97, point: 1 }] },
    ] }],
  };
  const e = eventToSelections(ev, n => canonicalTeam(n));
  assert.equal(e.home, 'Ath Madrid');
  assert.deepEqual(e.books.pinnacle, { '1X2:H': 1.5, '1X2:A': 7.2, '1X2:D': 4.3, 'OU:2.5:O': 1.9, 'OU:2.5:U': 1.95, 'AH:-1:H': 1.93, 'AH:1:A': 1.97 });
  // las claves coinciden con las de los mercados del modelo
  const p = selectionProbs(scoreMatrix(1.8, 0.8, 0));
  for (const k of Object.keys(e.books.pinnacle)) assert.ok(p[k], `falta ${k}`);
});

test('Nombres de equipos y OCR', () => {
  assert.equal(canonicalTeam('Atlético Madrid'), 'Ath Madrid');
  assert.equal(canonicalTeam('Athletic Club'), 'Ath Bilbao');
  assert.equal(canonicalTeam('Deportivo Alavés'), 'Alaves');
});

test('combinadas automáticas por nivel de riesgo', async () => {
  const { suggestCombos, comboStake } = await import('../app/shared/combos.js');
  const legs = [
    { id: 'a|1', fixtureId: 'a', prob: 0.85, odds: 1.22 },
    { id: 'a|2', fixtureId: 'a', prob: 0.80, odds: 1.30 },
    { id: 'b|1', fixtureId: 'b', prob: 0.80, odds: 1.30 },
    { id: 'c|1', fixtureId: 'c', prob: 0.60, odds: 1.70 },
    { id: 'd|1', fixtureId: 'd', prob: 0.55, odds: 1.85 },
    { id: 'e|1', fixtureId: 'e', prob: 0.50, odds: 1.95 },
  ];
  const out = suggestCombos(legs);
  assert.equal(out.length, 3);
  for (const { tier, combo } of out) {
    if (!combo) continue;
    assert.ok(combo.prob >= tier.min && combo.prob < tier.max, `${tier.id} fuera de su intervalo`);
    assert.equal(new Set(combo.legs.map(l => l.fixtureId)).size, combo.legs.length, 'no repite partido');
    assert.ok(combo.legs.length >= 2 && combo.legs.length <= 4);
  }
  assert.ok(out[0].combo, 'hay combinada de riesgo bajo');
  for (const t of out) for (let i = 1; i < t.combos.length; i++) assert.ok(t.combos[i - 1].ev >= t.combos[i].ev, 'ordenadas por EV');
  assert.equal(comboStake({ ev: -0.05, odds: 2 }, 500), 0);
  assert.equal(comboStake({ ev: 0.5, odds: 3 }, 500), 5); // tope del 1 %
});

test('mercados nuevos: córners, tarjetas, descanso y goles por equipo', async () => {
  const { settleSelection, selectionProbs } = await import('../app/shared/markets.js');
  const { fitCounts, predictCounts, countMatrix, nbPmf, fitGoalsToMarket } = await import('../app/shared/counts.js');
  const stats = { hc: 6, ac: 5, hy: 2, ay: 3, hr: 1, ar: 0, hthg: 1, htag: 0 };
  assert.equal(settleSelection('CO:10.5:O', 2, 1, stats).w, 1);
  assert.equal(settleSelection('CA:5.5:O', 2, 1, stats).w, 1); // 2+3 amarillas + 1 roja = 6
  assert.equal(settleSelection('HT1X2:H', 2, 1, stats).w, 1);
  assert.equal(settleSelection('CO:10.5:O', 2, 1, null), null); // sin datos: pendiente
  assert.equal(settleSelection('DNB:A', 1, 1).p, 1);
  assert.equal(settleSelection('TG:H:1.5:O', 2, 1).w, 1);
  assert.equal(settleSelection('WTN:H', 2, 1).w, 0);
  // La binomial negativa suma 1 y tiene la media correcta
  let s = 0, mean = 0; for (let k = 0; k < 60; k++) { const p = nbPmf(k, 5, 1.4); s += p; mean += k * p; }
  assert.ok(Math.abs(s - 1) < 1e-6 && Math.abs(mean - 5) < 1e-3);
  const cm = countMatrix(5, 4, 1.3);
  const pr = selectionProbs(cm, 'corners');
  assert.ok(Math.abs(pr['CO:9.5:O'].prob + pr['CO:9.5:U'].prob - 1) < 1e-9);
  // Un equipo que siempre saca más córners sale con más esperados
  const day = 86400000, ms = [];
  for (let i = 0; i < 400; i++) { const t = ['A', 'B', 'C', 'D']; const h = t[i % 4], a = t[(i + 1 + (i >> 2) % 3) % 4]; if (h === a) continue; ms.push({ date: i * day, home: h, away: a, hc: h === 'A' ? 9 : 4, ac: a === 'A' ? 8 : 4 }); }
  const fm = fitCounts(ms, m => m.hc, m => m.ac, 401 * day, { xi: 0 });
  assert.ok(predictCounts(fm, 'A', 'B').lh > predictCounts(fm, 'B', 'A').lh);
  // Ajuste de goles al mercado
  const g = fitGoalsToMarket({ pH: 0.6, pA: 0.15, pO25: 0.55 });
  assert.ok(g.lh > g.la && g.err < 1e-3);
});

test('nombres de equipos de Copa y OCR', () => {
  const known = new Set(['Real Madrid', 'Santander', 'La Coruna', 'Sociedad']);
  assert.equal(canonicalTeam('Real Ávila', known), 'Real Ávila'); // no confundir con el Real Madrid
  assert.equal(canonicalTeam('Real Racing Club de Santander', known), 'Santander');
  assert.equal(canonicalTeam('Reus FC Reddis', known), 'Reus FC Reddis');
  assert.deepEqual(extractOdds('Real Madrid 1,45  Empate 4.60 Barcelona 6,25 75%'), [1.45, 4.6, 6.25]);
});
