// Construye el modelo completo (Dixon-Coles + ELO) a una fecha dada y predice partidos.
import { fitDixonColes, predictGoals, blendWithElo, fitEloToGoals, DEFAULT_MODEL_OPTS } from '../../app/shared/model.js';
import { scoreMatrix } from '../../app/shared/poisson.js';
import { selectionProbs } from '../../app/shared/markets.js';

const DAY = 86400000;

export function buildModel(matches, elo, refDate, opts = {}) {
  const o = { ...DEFAULT_MODEL_OPTS, ...opts };
  const dc = fitDixonColes(matches, refDate, o);
  if (!dc) return null;
  const train = matches.filter(m => m.date < refDate && refDate - m.date <= o.windowDays * DAY);
  const kElo = fitEloToGoals(train, elo.pre);
  return { dc, kElo, opts: o };
}

export function predictMatch(model, elo, m, { context, eloDiffOverride } = {}) {
  let goals = predictGoals(model.dc, m.home, m.away, { neutral: m.neutral });
  if (!goals) return null;
  const pre = elo.pre.get(m.id);
  const eloDiff = eloDiffOverride ?? (pre ? pre.home - pre.away + (m.neutral ? 0 : 65) : null);
  goals = blendWithElo(goals, eloDiff, model.kElo, model.opts.eloWeight);
  let notes = [];
  if (context) { const g = context(goals); notes = g.notes || []; goals = { lh: g.lh, la: g.la }; }
  const matrix = scoreMatrix(goals.lh, goals.la, model.dc.rho);
  return { goals, matrix, probs: selectionProbs(matrix), eloDiff, notes };
}
