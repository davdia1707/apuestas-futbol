// PIPELINE: se ejecuta cada hora en GitHub Actions (o a mano con `npm run pipeline`).
// 1) Descarga datos  2) Ajusta el modelo  3) Predice los próximos partidos
// 4) Recoge cuotas de referencia y de cierre  5) Resuelve partidos terminados
// 6) Escribe app/data/*.json (lo que lee el móvil)  7) Envía notificaciones
//
// Variables de entorno (todas opcionales; sin ellas funciona en "modo básico"):
//   API_FOOTBALL_KEY   → calendario de todas las competiciones, lesiones, alineaciones, árbitro, xG, resultados
//   ODDS_API_KEY       → cuotas de Pinnacle y Winamax FR (referencia y cierre)
//   ODDS_MARKETS       → mercados de The Odds API (por defecto "h2h,totals"; añadir ",spreads" cuesta más créditos)
//   ODDS_REFRESH_HOURS → cada cuántas horas refrescar cuotas de referencia (por defecto 12)
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, PUSH_SUBSCRIPTION → notificaciones
import fs from 'node:fs';
import path from 'node:path';
import { loadSeasons, loadUpcomingFixtures, currentSeasonStart } from './sources/footballDataUk.js';
import { ApiFootball, LEAGUES, isFinished, isVoidStatus, fullTimeScore, statValue, penaltiesFromEvents } from './sources/apiFootball.js';
import { OddsApi, SPORTS, eventToSelections } from './sources/oddsApi.js';
import { loadClubElo, findElo } from './sources/clubElo.js';
import { runElo, applyContext, confidenceLevel, ELO_OPTS } from '../app/shared/model.js';
import { scoreMatrix } from '../app/shared/poisson.js';
import { selectionProbs, selectionInfo } from '../app/shared/markets.js';
import { fitCounts, predictCounts, countMatrix, fitGoalsToMarket } from '../app/shared/counts.js';
import { devig } from '../app/shared/odds.js';
import { DEFAULT_SETTINGS, evaluateSelection } from '../app/shared/criteria.js';
import { blendedSelection } from '../app/shared/blend.js';
import { canonicalTeam, displayName, norm } from '../app/shared/teams.js';
import { buildModel, predictMatch } from './lib/predict.js';
import { teamForm, h2h, lastMatchDate, standings, importance } from './lib/features.js';
import { sendPush } from './push.js';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const DATA = path.join(ROOT, 'app', 'data');
const DEMO = process.argv.includes('--demo');
const STATE_FILE = path.join(ROOT, 'backend', 'state', DEMO ? 'state-demo.json' : 'state.json');
const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v > 1));
const CONFIG_FILE = path.join(ROOT, 'config', 'settings.json');
const H = 3600000, DAY = 24 * H;
const COMP = { SP1: 'LaLiga', SP2: 'Segunda' };

const readJson = (f, def) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return def; } };
const writeJson = (f, obj) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(obj)); };
const log = (...a) => console.log('[pipeline]', ...a);

// Claves locales en el archivo .env (nunca se sube a GitHub). En GitHub se usan los "secretos".
function loadDotEnv() {
  const f = path.join(ROOT, '.env');
  if (!fs.existsSync(f)) return;
  for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
}

async function main() {
  loadDotEnv();
  const now = Date.now();
  const state = readJson(STATE_FILE, {});
  for (const k of ['oddsSnapshots', 'openingOdds', 'oddsRefFetch', 'results', 'tracked', 'injuries', 'notified']) state[k] ||= {};
  state.xg ||= [];
  const settings = { ...DEFAULT_SETTINGS, ...readJson(CONFIG_FILE, {}) };
  const warnings = [];
  const sources = {};

  // ---------- 1. Datos históricos y modelo ----------
  const season = currentSeasonStart();
  const hist = await loadSeasons(['SP1', 'SP2'], [season - 4, season - 3, season - 2, season - 1, season], { maxAgeHours: 12 });
  for (const m of hist) m.comp = COMP[m.div];
  // xG real recogido de API-Football (sustituye al xG aproximado por tiros cuando existe)
  for (const x of state.xg) {
    const m = hist.find(h => h.home === x.home && h.away === x.away && Math.abs(h.date - x.date) < 2 * DAY);
    if (m && x.hxg != null) { m.hxg = x.hxg; m.axg = x.axg; }
  }
  sources.footballDataUk = { ok: hist.length > 0, matches: hist.length };
  const known = new Set(hist.flatMap(m => [m.home, m.away]));
  const canon = n => canonicalTeam(n, known);
  const strictSpanish = n => { const c = canonicalTeam(n); return known.has(c) ? c : null; };
  const elo = runElo(hist);
  const model = buildModel(hist, elo, now);
  if (!model) throw new Error('No hay datos suficientes para ajustar el modelo');
  log(`Modelo ajustado con ${model.dc.nMatches} partidos (casa ×${model.dc.home.toFixed(2)}, rho ${model.dc.rho})`);
  // Córners y tarjetas (amarillas + rojas) por equipo, y qué parte de los goles llega antes del descanso.
  const cornersModel = fitCounts(hist, m => m.hc, m => m.ac, now, { prior: 60 }); // prior alto: validado en backend/validate-counts.js
  const cardsModel = fitCounts(hist, m => (m.hy == null ? null : m.hy + (m.hr || 0)), m => (m.ay == null ? null : m.ay + (m.ar || 0)), now, { prior: 80 });
  const htRows = hist.filter(m => m.hthg != null && m.hg != null && now - m.date < 1095 * DAY);
  const htShare = htRows.length > 100 ? htRows.reduce((s, m) => s + m.hthg + m.htag, 0) / Math.max(1, htRows.reduce((s, m) => s + m.hg + m.ag, 0)) : 0.44;
  log(`Córners: media ${cornersModel ? (cornersModel.muH + cornersModel.muA).toFixed(1) : '—'} · Tarjetas: media ${cardsModel ? (cardsModel.muH + cardsModel.muA).toFixed(1) : '—'} · Goles antes del descanso: ${(htShare * 100).toFixed(0)} %`);

  // ---------- 2. Calendario ----------
  const AF_KEY = process.env.API_FOOTBALL_KEY;
  const af = AF_KEY ? new ApiFootball(AF_KEY) : null;
  let fixtures = [];
  if (af) {
    try {
      if (!state.fixturesCache || now - (state.lastFixturesFetch || 0) > 3 * H) {
        const from = new Date(now - 7 * DAY).toISOString().slice(0, 10), to = new Date(now + 10 * DAY).toISOString().slice(0, 10);
        const list = [];
        for (const lg of LEAGUES) {
          let resp = [];
          try { resp = await af.fixtures(lg.id, season, from, to); }
          catch (e) { warnings.push(`API-Football ${lg.name}: ${e.message}`); continue; }
          for (const fx of resp) {
            const hName = fx.teams.home.name, aName = fx.teams.away.name;
            const spanish = strictSpanish(hName) || strictSpanish(aName);
            if (lg.spanishOnly && !spanish) continue;
            const round = fx.league.round || '';
            list.push({
              id: `af_${fx.fixture.id}`, afId: fx.fixture.id, source: 'af', comp: lg.name, leagueId: lg.id,
              kickoff: fx.fixture.timestamp * 1000, home: lg.spanishOnly ? (strictSpanish(hName) || hName) : canon(hName),
              away: lg.spanishOnly ? (strictSpanish(aName) || aName) : canon(aName), homeName: hName, awayName: aName,
              homeId: fx.teams.home.id, awayId: fx.teams.away.id,
              neutral: !!lg.neutral || /final$/i.test(round) && lg.id === 143, knockout: lg.id === 143 || lg.id === 556 || /final|round of|play-off|knockout/i.test(round),
              final: /^final$/i.test(round.trim()), round, referee: fx.fixture.referee || null, venue: fx.fixture.venue?.name || null,
              status: fx.fixture.status.short,
            });
          }
        }
        state.fixturesCache = list; state.lastFixturesFetch = now;
      }
      fixtures = state.fixturesCache;
      sources.apiFootball = { ok: true, fixtures: fixtures.length };
    } catch (e) { warnings.push(`API-Football: ${e.message}`); sources.apiFootball = { ok: false, error: e.message }; }
  }
  // Sin API-Football pero con The Odds API: los partidos salen de la propia lista de cuotas.
  const ODDS_KEY_EARLY = process.env.ODDS_API_KEY;
  if (!af && ODDS_KEY_EARLY && !DEMO) {
    try {
      const oa = new OddsApi(ODDS_KEY_EARLY, { markets: process.env.ODDS_MARKETS || 'h2h,totals' });
      const refreshH = Number(process.env.ODDS_REFRESH_HOURS || 24);
      state.oaEvents ||= {};
      for (const [comp, sport] of Object.entries(SPORTS)) {
        const cached = state.oaEvents[sport];
        const soon = (cached?.list || []).some(f => f.kickoff > now && f.kickoff - now < 75 * 60000);
        const age = now - (cached?.t || 0);
        if (cached && age < refreshH * H && !(soon && age > 45 * 60000)) continue;
        const events = await oa.odds(sport);
        const list = [];
        for (const ev of events) {
          const e = eventToSelections(ev, n => canonicalTeam(n, known));
          const spanish = strictSpanish(ev.home_team) || strictSpanish(ev.away_team);
          if (comp === 'Champions League' && !spanish) continue;
          if (e.kickoff > now + 8 * DAY) continue;
          const id = `oa_${ev.id}`;
          const name = n => strictSpanish(n) || (comp === 'Champions League' ? n : canon(n));
          list.push({ id, source: 'oa', comp, kickoff: e.kickoff, home: name(ev.home_team), away: name(ev.away_team), homeName: ev.home_team, awayName: ev.away_team, neutral: false, knockout: comp !== 'LaLiga', final: false, sport, oaId: ev.id });
          if (e.kickoff > now) {
            state.oddsSnapshots[id] = { t: now, books: e.books };
            if (!state.openingOdds[id]) state.openingOdds[id] = { t: now, books: e.books };
          }
        }
        state.oaEvents[sport] = { t: now, list };
        state.oddsRefFetch[sport] = now;
      }
      const nameFor = (comp, n) => strictSpanish(n) || (comp === 'Champions League' ? n : canon(n));
      fixtures = Object.values(state.oaEvents).flatMap(x => x.list).map(f => ({ ...f, home: nameFor(f.comp, f.homeName), away: nameFor(f.comp, f.awayName) }));
      sources.oddsApiFixtures = { ok: true, fixtures: fixtures.length, remaining: oa.remaining };
      warnings.push('Sin API_FOOTBALL_KEY: hay partidos y cuotas, pero no lesiones, alineaciones ni árbitro.');
    } catch (e) { warnings.push(`The Odds API (calendario): ${e.message}`); }
  }
  if (!fixtures.length && !DEMO) {
    try {
      const up = await loadUpcomingFixtures(['SP1']);
      fixtures = up.map(m => ({
        id: `fd_${m.div}_${new Date(m.date).toISOString().slice(0, 10)}_${m.home}_${m.away}`.replace(/\s+/g, '-'),
        source: 'fd', comp: COMP[m.div], div: m.div, kickoff: m.date, home: m.home, away: m.away, homeName: m.home, awayName: m.away,
        neutral: false, knockout: false, final: false, refOdds: { bet365: m.odds.b365, avg: m.odds.avg },
      }));
      sources.fixturesCsv = { ok: true, fixtures: fixtures.length };
      if (!af) warnings.push('Modo básico: sin API_FOOTBALL_KEY solo hay LaLiga (sin Champions ni Copa, sin lesiones ni alineaciones).');
    } catch (e) { warnings.push(`Calendario football-data.co.uk: ${e.message}`); }
  }
  // MODO DEMO: partidos reales recientes con la fecha movida a los próximos días (para probar la app)
  if (DEMO) {
    const played = hist.filter(m => m.hg != null && m.div === 'SP1').slice(-10);
    fixtures = played.map((m, i) => {
      const id = `demo_${i}_${m.home}_${m.away}`.replace(/\s+/g, '-');
      const kickoff = now + (3 + i * 7) * H;
      const toBook = o => o ? { '1X2:H': o.H, '1X2:D': o.D, '1X2:A': o.A, 'OU:2.5:O': o.O25, 'OU:2.5:U': o.U25, ...(o.AHH && m.odds.b365.AHh != null ? { [`AH:${m.odds.b365.AHh}:H`]: o.AHH, [`AH:${-m.odds.b365.AHh}:A`]: o.AHA } : {}) } : {};
      const pinLike = m.odds.pin.H ? m.odds.pin : { ...m.odds.avg, AHH: m.odds.b365C.AHH, AHA: m.odds.b365C.AHA };
      state.oddsSnapshots[id] = { t: now, books: { pinnacle: clean(toBook(pinLike)), winamax_fr: clean(toBook(m.odds.b365)) } };
      state.demoScores ||= {}; state.demoScores[id] = { hg: m.hg, ag: m.ag };
      return { id, source: 'demo', comp: COMP[m.div], div: m.div, kickoff, home: m.home, away: m.away, homeName: m.home, awayName: m.away, neutral: false, knockout: false, final: false, refOdds: { bet365: m.odds.b365, avg: m.odds.avg } };
    });
    warnings.push('MODO DEMO: partidos reales ya jugados con la fecha cambiada. Las cuotas "Pinnacle" pueden ser la media del mercado. No apuestes con esto.');
    if (process.argv.includes('--resolve')) {
      for (const f of fixtures) state.results[f.id] = { status: 'final', ...state.demoScores[f.id], t: now, closing: { t: now, pinnacle: state.oddsSnapshots[f.id].books.pinnacle, winamax_fr: state.oddsSnapshots[f.id].books.winamax_fr } };
    }
  }
  // Mantener los partidos publicados para resolverlos después
  for (const f of fixtures) if (f.kickoff > now - 3 * DAY && !state.results[f.id]) state.tracked[f.id] = { kickoff: f.kickoff, home: f.home, away: f.away, comp: f.comp, source: f.source, afId: f.afId, div: f.div, sport: f.sport, oaId: f.oaId };

  const upcoming = fixtures.filter(f => f.kickoff > now - 2 * H && f.kickoff < now + 8 * DAY && !['FT', 'AET', 'PEN', 'PST', 'CANC', 'ABD'].includes(f.status));

  // ---------- 3. Lesiones y alineaciones (API-Football) ----------
  if (af) {
    for (const f of upcoming) {
      const inj = state.injuries[f.id];
      if (f.kickoff - now < 48 * H && (!inj || now - inj.t > 6 * H)) {
        try {
          const r = await af.injuries(f.afId);
          state.injuries[f.id] = { t: now, list: r.map(x => ({ team: x.team.id, player: x.player.name, type: x.player.type, reason: x.player.reason })) };
        } catch (e) { warnings.push(`Lesiones ${f.home}-${f.away}: ${e.message}`); }
      }
    }
    const soon = upcoming.filter(f => f.kickoff - now < 90 * 60000 && f.kickoff > now && !(state.lineups?.[f.id]?.ok));
    if (soon.length) {
      state.lineups ||= {};
      try {
        for (const fx of await af.fixturesByIds(soon.map(f => f.afId))) {
          const lu = fx.lineups || [];
          if (lu.length === 2) state.lineups[`af_${fx.fixture.id}`] = { ok: true, t: now, teams: lu.map(l => ({ team: l.team.id, formation: l.formation, xi: (l.startXI || []).map(p => p.player.name) })) };
        }
      } catch (e) { warnings.push(`Alineaciones: ${e.message}`); }
    }
  }

  // ---------- 4. Cuotas (The Odds API) ----------
  const ODDS_KEY = process.env.ODDS_API_KEY;
  if (ODDS_KEY) {
    const oa = new OddsApi(ODDS_KEY, { markets: process.env.ODDS_MARKETS || 'h2h,totals' });
    const refreshH = Number(process.env.ODDS_REFRESH_HOURS || 24);
    const byComp = new Map();
    for (const f of upcoming) if (f.kickoff > now && f.kickoff < now + 72 * H) { if (!byComp.has(f.comp)) byComp.set(f.comp, []); byComp.get(f.comp).push(f); }
    for (const [comp, list] of byComp) {
      const sport = SPORTS[comp];
      if (!sport) continue;
      const last = state.oddsRefFetch[sport] || 0;
      const closingSoon = list.some(f => f.kickoff - now < 75 * 60000);
      if (!(now - last > refreshH * H || (closingSoon && now - last > 45 * 60000))) continue;
      try {
        const events = await oa.odds(sport);
        state.oddsRefFetch[sport] = now;
        for (const ev of events) {
          const e = eventToSelections(ev, n => canonicalTeam(n, known));
          const f = list.find(x => Math.abs(x.kickoff - e.kickoff) < 6 * H && (
            (norm(x.home) === norm(e.home) && norm(x.away) === norm(e.away)) ||
            (norm(x.homeName) === norm(ev.home_team) && norm(x.awayName) === norm(ev.away_team))));
          if (!f || e.kickoff <= now) continue;
          state.oddsSnapshots[f.id] = { t: now, books: e.books };
          if (!state.openingOdds[f.id]) state.openingOdds[f.id] = { t: now, books: e.books };
        }
      } catch (e) { warnings.push(`The Odds API ${comp}: ${e.message}`); }
    }
    sources.oddsApi = { ok: true, remaining: oa.remaining, used: oa.used, calls: oa.calls, markets: oa.markets };
  } else {
    warnings.push('Sin ODDS_API_KEY: no hay cuotas de Pinnacle de referencia, así que no habrá recomendaciones (ver Ajustes).');
  }

  // ---------- 5. Predicciones ----------
  let clubElo = null;
  const needClubElo = upcoming.some(f => !model.dc.team[f.home] || !model.dc.team[f.away]);
  if (needClubElo) { try { clubElo = await loadClubElo(); sources.clubElo = { ok: true }; } catch (e) { warnings.push(`ClubElo: ${e.message}`); } }
  const extraPast = fixtures.filter(f => f.kickoff < now).map(f => ({ date: f.kickoff, home: f.home, away: f.away }));
  const refStats = refereeStats(state.xg);
  const tables = { SP1: standings(hist, 'SP1', season), SP2: standings(hist, 'SP2', season) };

  const out = [];
  for (const f of upcoming) {
    const inj = state.injuries[f.id]?.list || [];
    const missH = inj.filter(i => i.team === f.homeId && /Missing/i.test(i.type)), missA = inj.filter(i => i.team === f.awayId && /Missing/i.test(i.type));
    const questionable = inj.filter(i => /Questionable/i.test(i.type)).length;
    const lastH = lastMatchDate(hist, f.home, f.kickoff, extraPast), lastA = lastMatchDate(hist, f.away, f.kickoff, extraPast);
    const next = team => fixtures.filter(x => x.id !== f.id && (x.home === team || x.away === team) && x.kickoff > f.kickoff).sort((a, b) => a.kickoff - b.kickoff)[0];
    const nH = next(f.home), nA = next(f.away);
    const ctx = {
      homeMissing: missH.length, awayMissing: missA.length,
      homeRest: lastH ? (f.kickoff - lastH) / DAY : null, awayRest: lastA ? (f.kickoff - lastA) / DAY : null,
      homeRotation: !!(nH && nH.comp !== f.comp && (nH.kickoff - f.kickoff) < 3.5 * DAY && /Champions|Copa/.test(nH.comp)),
      awayRotation: !!(nA && nA.comp !== f.comp && (nA.kickoff - f.kickoff) < 3.5 * DAY && /Champions|Copa/.test(nA.comp)),
    };
    let pred = null, mode = 'none', eloInfo = null;
    const m = { id: f.id, home: f.home, away: f.away, neutral: f.neutral };
    if (model.dc.team[f.home] && model.dc.team[f.away]) {
      const rh = elo.ratings.get(f.home), ra = elo.ratings.get(f.away);
      const diff = rh != null && ra != null ? rh - ra + (f.neutral ? 0 : ELO_OPTS.hfa) : null;
      pred = predictMatch(model, elo, m, { eloDiffOverride: diff, context: g => applyContext(g, ctx) });
      mode = 'dc'; eloInfo = { home: Math.round(rh), away: Math.round(ra), scale: 'propio' };
    } else if (clubElo) {
      const eh = findElo(clubElo, f.homeName), ea = findElo(clubElo, f.awayName);
      if (eh && ea) {
        const diff = eh - ea + (f.neutral ? 0 : ELO_OPTS.hfa);
        const total = 2.6, sup = model.kElo * diff / 100;
        const g = applyContext({ lh: Math.max(0.15, (total + sup) / 2), la: Math.max(0.15, (total - sup) / 2) }, ctx);
        const matrix = scoreMatrix(g.lh, g.la, model.dc.rho);
        pred = { goals: { lh: g.lh, la: g.la }, matrix, probs: selectionProbs(matrix), notes: g.notes };
        mode = 'elo'; eloInfo = { home: Math.round(eh), away: Math.round(ea), scale: 'ClubElo' };
      }
    }
    const snap = state.oddsSnapshots[f.id]?.books || {};
    const pin = snap.pinnacle || {}, wfr = snap.winamax_fr || {};
    let confidence = pred ? confidenceLevel({
      homeWeight: mode === 'dc' ? model.dc.team[f.home].weight : 10, awayWeight: mode === 'dc' ? model.dc.team[f.away].weight : 10,
      questionable, eloOnly: mode === 'elo', lineupsKnown: !!state.lineups?.[f.id]?.ok,
    }) : null;
    const selections = [];
    const pushSel = (k, p, sharp) => {
      const fin = blendedSelection(p, sharp, settings.marketBlend);
      const ref = {};
      if (wfr[k]) ref.wfr = wfr[k];
      if (pin[k]) ref.pin = pin[k];
      if (f.refOdds) { const r = fdRefOdds(f.refOdds, k); if (r.b365) ref.b365 = r.b365; if (r.avg) ref.avg = r.avg; }
      selections.push({ k, p: r4(fin.prob), pw: r4(fin.pw), pp: r4(p.pp || 0), pm: r4(p.prob), ps: sharp != null ? r4(sharp) : null, ref });
    };
    // Goles esperados que encajan con Pinnacle (1X2 y más/menos 2,5): de ahí salen las probabilidades
    // "de mercado" de todos los mercados de goles que Pinnacle no publica en la fuente.
    const s1x2 = pin['1X2:H'] && pin['1X2:D'] && pin['1X2:A'] ? devig([pin['1X2:H'], pin['1X2:D'], pin['1X2:A']]) : null;
    let mkt = null, mktProbs = null;
    if (s1x2) {
      const o = groupOdds(pin, 'OU:2.5');
      const pO25 = o.keys.length === 2 ? devig(o.keys.map(x => pin[x]))[o.keys.indexOf('OU:2.5:O')] : null;
      mkt = fitGoalsToMarket({ pH: s1x2[0], pA: s1x2[2], pO25 }, model.dc.rho, pred?.goals || undefined);
      mktProbs = selectionProbs(scoreMatrix(mkt.lh, mkt.la, model.dc.rho));
    }
    // Sin datos del modelo (p. ej. rival modesto en Copa): se usan solo las probabilidades de Pinnacle sin margen.
    if (!pred && pin['1X2:H'] && pin['1X2:D'] && pin['1X2:A']) {
      mode = 'market'; confidence = 'media';
      const byMarket = new Map();
      for (const k of Object.keys(pin)) { const info = selectionInfo(k); if (!info) continue; if (!byMarket.has(info.market)) byMarket.set(info.market, []); byMarket.get(info.market).push(k); }
      const add = (k, p) => {
        const ref = {};
        if (wfr[k]) ref.wfr = wfr[k];
        if (pin[k]) ref.pin = pin[k];
        selections.push({ k, p: r4(p), pw: r4(p), pp: 0, pm: r4(p), ps: r4(p), ref });
      };
      for (const [market, keys] of byMarket) {
        if (keys.length < 2 || market.startsWith('AH')) continue;
        const dv = devig(keys.map(k => pin[k]));
        keys.forEach((k, i) => add(k, dv[i]));
      }
      const s = devig([pin['1X2:H'], pin['1X2:D'], pin['1X2:A']]);
      add('DC:1X', s[0] + s[1]); add('DC:X2', s[1] + s[2]); add('DC:12', s[0] + s[2]);
      // Resto de mercados de goles y descanso, sacados de los goles esperados que encajan con Pinnacle.
      const done = new Set(selections.map(x => x.k));
      for (const [k, p] of Object.entries(mktProbs)) if (!done.has(k) && !k.startsWith('AH')) pushSel(k, p, p.prob);
      const ht = selectionProbs(scoreMatrix(mkt.lh * htShare, mkt.la * htShare, 0), 'ht');
      for (const [k, p] of Object.entries(ht)) pushSel(k, p, p.prob);
    }
    if (pred) {
      const dcSharp = s1x2 ? { 'DC:1X': s1x2[0] + s1x2[1], 'DC:X2': s1x2[1] + s1x2[2], 'DC:12': s1x2[0] + s1x2[2] } : {};
      for (const [k, p] of Object.entries(pred.probs)) {
        const info = selectionInfo(k);
        const mk = groupOdds(pin, info.market);
        const idx = mk.keys.indexOf(k);
        const sharp = mk.keys.length >= 2 && idx >= 0 ? devig(mk.keys.map(x => pin[x]))[idx] : (dcSharp[k] ?? mktProbs?.[k]?.prob ?? null);
        pushSel(k, p, sharp);
      }
      // Descanso
      const htM = selectionProbs(scoreMatrix(pred.goals.lh * htShare, pred.goals.la * htShare, 0), 'ht');
      const htS = mkt ? selectionProbs(scoreMatrix(mkt.lh * htShare, mkt.la * htShare, 0), 'ht') : {};
      for (const [k, p] of Object.entries(htM)) pushSel(k, p, htS[k]?.prob ?? null);
    }
    // Córners y tarjetas (solo modelo: no hay cuotas de referencia gratuitas para estos mercados)
    const cor = predictCounts(cornersModel, f.home, f.away), car = predictCounts(cardsModel, f.home, f.away);
    if (cor) for (const [k, p] of Object.entries(selectionProbs(countMatrix(cor.lh, cor.la, cor.phi, 25), 'corners'))) pushSel(k, p, null);
    if (car) {
      // En eliminatorias y partidos importantes suele haber algo más de tarjetas.
      const bump = f.knockout ? 1.06 : 1;
      for (const [k, p] of Object.entries(selectionProbs(countMatrix(car.lh * bump, car.la * bump, car.phi, 15), 'cards'))) pushSel(k, p, null);
    }
    const table = f.div ? tables[f.div] : (f.comp === 'LaLiga' ? tables.SP1 : f.comp === 'Segunda' ? tables.SP2 : []);
    const shotXg = model.dc.shotXg;
    const ref = f.referee ? { name: f.referee, ...(refStats[norm(f.referee)] || {}) } : null;
    const lu = state.lineups?.[f.id];
    out.push({
      id: f.id, comp: f.comp, kickoff: f.kickoff, round: f.round || null, venue: f.venue || null,
      home: f.home, away: f.away, homeName: displayName(f.home), awayName: displayName(f.away),
      mode, confidence, eloInfo,
      goals: pred ? { lh: r4(pred.goals.lh), la: r4(pred.goals.la) } : null,
      corners: cor ? { lh: r4(cor.lh), la: r4(cor.la) } : null,
      cards: car ? { lh: r4(car.lh), la: r4(car.la) } : null,
      topScores: pred ? topScores(pred.matrix) : [],
      notes: pred?.notes || [],
      reason: mode === 'market' ? 'No hay datos estadísticos de uno de los equipos (rival modesto): se usan las probabilidades de Pinnacle sin margen.' : !pred ? 'Sin datos suficientes de uno de los equipos (no está en LaLiga/Segunda ni en ClubElo; pasa con equipos modestos en Copa).' : null,
      selections,
      hasSharp: Object.keys(pin).length > 0, hasWinamaxFr: Object.keys(wfr).length > 0,
      oddsTime: state.oddsSnapshots[f.id]?.t || null,
      form: { home: teamForm([...hist], f.home, f.kickoff, shotXg), away: teamForm([...hist], f.away, f.kickoff, shotXg) },
      h2h: h2h(hist, f.home, f.away, f.kickoff),
      injuries: { home: inj.filter(i => i.team === f.homeId), away: inj.filter(i => i.team === f.awayId), fetched: !!state.injuries[f.id] },
      lineups: lu ? { home: lu.teams.find(t => t.team === f.homeId), away: lu.teams.find(t => t.team === f.awayId) } : null,
      rest: { home: ctx.homeRest != null ? +ctx.homeRest.toFixed(1) : null, away: ctx.awayRest != null ? +ctx.awayRest.toFixed(1) : null },
      rotation: { home: ctx.homeRotation ? nH.comp : null, away: ctx.awayRotation ? nA.comp : null },
      importance: importance(table, f.home, f.away, { knockout: f.knockout, final: f.final }),
      standing: { home: table.find(r => r.team === f.home) || null, away: table.find(r => r.team === f.away) || null },
      referee: ref,
    });
  }
  out.sort((a, b) => a.kickoff - b.kickoff);

  // ---------- 6. Resultados ----------
  const newlyResolved = [];
  const pendingIds = Object.entries(state.tracked).filter(([id, t]) => t.kickoff + 2 * H < now && !state.results[id]);
  if (af) {
    const ids = pendingIds.filter(([, t]) => t.afId).map(([, t]) => t.afId);
    if (ids.length) {
      try {
        for (const fx of await af.fixturesByIds(ids)) {
          const id = `af_${fx.fixture.id}`;
          if (isVoidStatus(fx)) { state.results[id] = { status: 'void', t: now }; newlyResolved.push(id); continue; }
          if (!isFinished(fx)) continue;
          const sc = fullTimeScore(fx);
          if (!sc) continue;
          state.results[id] = { status: 'final', hg: sc.hg, ag: sc.ag, t: now };
          newlyResolved.push(id);
          const hId = fx.teams.home.id, aId = fx.teams.away.id;
          state.xg.push({
            date: fx.fixture.timestamp * 1000, home: canon(fx.teams.home.name), away: canon(fx.teams.away.name),
            hxg: statValue(fx, hId, 'expected_goals'), axg: statValue(fx, aId, 'expected_goals'),
            hy: statValue(fx, hId, 'Yellow Cards'), ay: statValue(fx, aId, 'Yellow Cards'), hr: statValue(fx, hId, 'Red Cards'), ar: statValue(fx, aId, 'Red Cards'),
            pens: penaltiesFromEvents(fx), ref: fx.fixture.referee || null, comp: fx.league?.name,
          });
        }
      } catch (e) { warnings.push(`Resultados API-Football: ${e.message}`); }
    }
  }
  // Resultados de Champions y Copa desde The Odds API (football-data.co.uk solo tiene la liga)
  const oaPending = pendingIds.filter(([id, t]) => t.oaId && t.comp !== 'LaLiga' && !state.results[id]);
  if (oaPending.length && process.env.ODDS_API_KEY) {
    const oa = new OddsApi(process.env.ODDS_API_KEY);
    for (const sport of new Set(oaPending.map(([, t]) => t.sport))) {
      try {
        const scores = await oa.scores(sport);
        for (const [id, t] of oaPending.filter(([, t]) => t.sport === sport)) {
          const s = scores.find(x => x.id === t.oaId);
          if (!s?.completed || !s.scores) continue;
          const g = n => Number(s.scores.find(x => x.name === n)?.score);
          const hg = g(s.home_team), ag = g(s.away_team);
          if (!Number.isFinite(hg) || !Number.isFinite(ag)) continue;
          // En Copa puede incluir la prórroga: la app lo indica para que lo revises.
          state.results[id] = { status: 'final', hg, ag, t: now, maybeExtraTime: t.comp === 'Copa del Rey', home: t.home, away: t.away, kickoff: t.kickoff };
          newlyResolved.push(id);
        }
      } catch (e) { warnings.push(`Resultados ${sport}: ${e.message}`); }
    }
  }
  for (const [id, t] of pendingIds) {
    if (state.results[id] || t.afId) continue;
    const m = hist.find(h => h.home === t.home && h.away === t.away && Math.abs(h.date - t.kickoff) < 2 * DAY && h.hg != null);
    if (m) { state.results[id] = { status: 'final', hg: m.hg, ag: m.ag, t: now, home: t.home, away: t.away, kickoff: t.kickoff, stats: statsOf(m) }; newlyResolved.push(id); }
    else if (now - t.kickoff > 5 * DAY) warnings.push(`Sin resultado todavía para ${t.home}-${t.away}`);
  }
  // Córners, tarjetas y descanso para resultados que llegaron sin ellos (p. ej. desde The Odds API)
  for (const r of Object.values(state.results)) {
    if (r.status !== 'final' || r.stats || !r.home) continue;
    const m = hist.find(h => h.home === r.home && h.away === r.away && Math.abs(h.date - r.kickoff) < 2 * DAY && h.hg != null);
    if (m) r.stats = statsOf(m);
  }
  // cuota de cierre = última foto tomada antes del inicio
  for (const id of newlyResolved) {
    const snap = state.oddsSnapshots[id];
    if (snap) state.results[id].closing = { t: snap.t, pinnacle: snap.books.pinnacle || null, winamax_fr: snap.books.winamax_fr || null };
    delete state.tracked[id];
  }

  // ---------- 7. Notificaciones ----------
  const messages = [];
  for (const f of out) {
    if (f.kickoff < now) continue;
    for (const s of f.selections) {
      if (!s.ref.wfr) continue;
      const conf = settings.requireSharp && s.ps == null ? 'baja' : f.confidence;
      const ev = evaluateSelection({ pw: s.pw, pp: s.pp, prob: s.p, odds: s.ref.wfr, confidence: conf }, settings);
      const key = `${f.id}|${s.k}`;
      if (ev.ok && !state.notified[key]) {
        state.notified[key] = now;
        messages.push({ title: 'Posible apuesta recomendada', body: `${f.homeName} - ${f.awayName}: ${selectionInfo(s.k).label} @${s.ref.wfr} (Winamax FR). Confirma la cuota en Winamax ES.`, url: `./#/partido/${encodeURIComponent(f.id)}`, tag: key });
      }
    }
  }
  if (newlyResolved.length) messages.push({ title: 'Partidos finalizados', body: `${newlyResolved.length} partido(s) terminado(s). Abre la app para actualizar tu historial.`, url: './#/historial', tag: 'resueltos' });
  const push = await sendPush(messages);
  if (push.reason && messages.length) warnings.push(`Notificaciones: ${push.reason}`);
  if (push.errors?.length) warnings.push(`Errores push: ${push.errors.slice(0, 3).join('; ')}`);

  // ---------- 8. Guardar ----------
  const cutoff = now - 60 * DAY;
  for (const [id, r] of Object.entries(state.results)) if (r.t < cutoff) delete state.results[id];
  for (const obj of [state.oddsSnapshots, state.openingOdds, state.injuries]) for (const [id, v] of Object.entries(obj)) if (v.t < now - 20 * DAY) delete obj[id];
  for (const [k, t] of Object.entries(state.notified)) if (t < now - 20 * DAY) delete state.notified[k];
  if (state.lineups) for (const [id, v] of Object.entries(state.lineups)) if (v.t < now - 3 * DAY) delete state.lineups[id];
  state.xg = state.xg.filter(x => x.date > now - 3 * 365 * DAY);

  const results = {};
  for (const [id, r] of Object.entries(state.results)) results[id] = { ...r, opening: state.openingOdds[id] ? { pinnacle: state.openingOdds[id].books.pinnacle || null, winamax_fr: state.openingOdds[id].books.winamax_fr || null } : null };
  writeJson(path.join(DATA, 'fixtures.json'), { generatedAt: now, fixtures: out });
  writeJson(path.join(DATA, 'results.json'), { generatedAt: now, results });
  writeJson(path.join(DATA, 'meta.json'), {
    generatedAt: now, demo: DEMO, sources, warnings, push: { sent: push.sent || 0 },
    vapidPublicKey: process.env.VAPID_PUBLIC_KEY || null,
    apiFootball: af ? { calls: af.calls, remaining: af.remaining } : null,
    model: { matches: model.dc.nMatches, home: r4(model.dc.home), rho: model.dc.rho, shotXg: model.dc.shotXg, kElo: r4(model.kElo), realXgMatches: hist.filter(h => h.hxg != null).length },
    serverSettings: settings,
  });
  writeJson(STATE_FILE, state);
  log(`${out.length} partidos publicados, ${newlyResolved.length} resueltos, ${messages.length} notificaciones.`);
  for (const w of warnings) log('Aviso:', w);
}

function r4(x) { return x == null ? null : Math.round(x * 10000) / 10000; }

function statsOf(m) { return { hc: m.hc, ac: m.ac, hy: m.hy, ay: m.ay, hr: m.hr, ar: m.ar, hthg: m.hthg, htag: m.htag }; }

function groupOdds(book, market) {
  const keys = Object.keys(book).filter(k => selectionInfo(k)?.market === market && book[k] > 1);
  return { keys };
}

function fdRefOdds(o, k) {
  const map = { '1X2:H': 'H', '1X2:D': 'D', '1X2:A': 'A', 'OU:2.5:O': 'O25', 'OU:2.5:U': 'U25' };
  const f = map[k];
  if (f) return { b365: o.bet365?.[f] || null, avg: o.avg?.[f] || null };
  if (o.bet365?.AHh != null) {
    if (k === `AH:${o.bet365.AHh}:H`) return { b365: o.bet365.AHH || null };
    if (k === `AH:${-o.bet365.AHh}:A`) return { b365: o.bet365.AHA || null };
  }
  return {};
}

function topScores(matrix, n = 5) {
  const all = [];
  for (let h = 0; h < matrix.length; h++) for (let a = 0; a < matrix[h].length; a++) all.push({ s: `${h}-${a}`, p: r4(matrix[h][a]) });
  return all.sort((x, y) => y.p - x.p).slice(0, n);
}

function refereeStats(xg) {
  const m = {};
  for (const x of xg) {
    if (!x.ref) continue;
    const k = norm(x.ref.split(',')[0]);
    m[k] ||= { matches: 0, cards: 0, pens: 0 };
    m[k].matches++; m[k].cards += (x.hy || 0) + (x.ay || 0) + (x.hr || 0) + (x.ar || 0); m[k].pens += x.pens || 0;
  }
  for (const v of Object.values(m)) { v.cardsAvg = +(v.cards / v.matches).toFixed(2); v.pensAvg = +(v.pens / v.matches).toFixed(2); }
  return m;
}

main().catch(e => { console.error(e); process.exit(1); });
