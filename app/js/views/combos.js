// Pestaña "Combinadas": 3 combinadas automáticas por semana, una por nivel de riesgo.
import { state, finalProb, selectionInfo, currentBankroll, addCombo, limits } from '../engine.js';
import { suggestCombos, comboStake, COMBO_DEFAULTS } from '../../shared/combos.js';
import { esc, pct, spct, num, eur, fmtDate, toast } from '../ui.js';

const WEEK = 7 * 24 * 3600 * 1000;

function candidateLegs() {
  const now = Date.now();
  const legs = [];
  for (const fx of state.fixtures) {
    if (fx.kickoff <= now || fx.kickoff > now + WEEK) continue;
    for (const s of fx.selections || []) {
      if (s.k.startsWith('AH')) continue; // el hándicap asiático puede devolver la apuesta: se deja fuera
      const es = state.odds[fx.id]?.values?.[s.k];
      const odds = es || s.ref?.wfr;
      if (!odds) continue;
      const fp = finalProb(s);
      legs.push({
        id: `${fx.id}|${s.k}`, fixtureId: fx.id, selKey: s.k, prob: fp.prob, odds, src: es ? 'Winamax ES' : 'Winamax FR',
        kickoff: fx.kickoff, comp: fx.comp, match: `${fx.homeName} - ${fx.awayName}`, label: selectionInfo(s.k).label,
      });
    }
  }
  return legs;
}

export function renderCombos(view) {
  const bank = currentBankroll();
  const lim = limits();
  const blocked = lim.dayHit || lim.weekHit;
  const suggestions = suggestCombos(candidateLegs());
  const saved = new Set(state.bets.filter(b => b.type === 'combo' && b.autoKey).map(b => b.autoKey));

  const card = ({ tier, combo }) => {
    if (!combo) return `<div class="card"><h3>${tier.icon} ${tier.name} <span class="small muted">(${pct(tier.min, 0)}–${pct(tier.max, 0)} de acertar)</span></h3>
      <div class="small muted">Esta semana no hay una combinada razonable en este nivel con las cuotas disponibles.</div></div>`;
    const stake = blocked ? 0 : comboStake(combo, bank);
    const good = combo.ev > 0;
    const key = combo.legs.map(l => l.id).sort().join('+');
    const isSaved = saved.has(key);
    return `<div class="card">
      <h3>${tier.icon} ${tier.name} <span class="small muted">(${pct(tier.min, 0)}–${pct(tier.max, 0)} de acertar)</span></h3>
      <div class="tiny muted" style="margin-bottom:6px">${esc(tier.hint)}</div>
      <table>${combo.legs.map(l => `<tr><td><a href="#/partido/${encodeURIComponent(l.fixtureId)}">${esc(l.match)}</a><div class="tiny muted">${fmtDate(l.kickoff)} · ${esc(l.comp)} · <b>${esc(l.label)}</b></div></td><td>@${num(l.odds)}<div class="tiny muted">${l.src}</div></td><td>${pct(l.prob, 0)}</td></tr>`).join('')}</table>
      <div class="grid2" style="margin-top:8px">
        <div>Cuota total: <b>${num(combo.odds)}</b></div>
        <div>Prob. de acertar: <b>${pct(combo.prob, 0)}</b></div>
        <div>Cuota justa: <b>${num(1 / combo.prob)}</b></div>
        <div>EV: <b class="${good ? 'pos' : 'neg'}">${spct(combo.ev)}</b></div>
      </div>
      <div class="banner ${good ? 'info' : 'warn'} small" style="margin-top:8px">${good
        ? `<b>Compensa</b>: la cuota total es mayor que la justa. Stake sugerido: <b>${eur(stake)}</b>${blocked ? ' (límite de pérdidas alcanzado)' : ''}.`
        : `<b>No compensa</b>: la cuota total (${num(combo.odds)}) es menor que la justa (${num(1 / combo.prob)}). Es la menos mala de este nivel; la app no la recomienda.`}</div>
      <div class="row" style="margin-top:8px">${isSaved ? '<span class="small muted">✓ Guardada en el historial</span>'
        : `<button class="small sec" data-save="${esc(key)}" data-stake="${stake}">Guardar en el historial</button>`}</div>
    </div>`;
  };

  view.innerHTML = `
    ${state.meta?.demo ? '<div class="banner bad"><b>MODO DEMO</b>: no apuestes con estas combinadas.</div>' : ''}
    <h2 style="font-size:17px;margin:4px 0 2px">🎟️ Combinadas de la semana</h2>
    <div class="small muted" style="margin-bottom:8px">Una combinada por nivel de riesgo, con partidos de los próximos 7 días. Dentro de cada nivel se elige la de mejor relación cuota/probabilidad (de ${COMBO_DEFAULTS.minLegs} a ${COMBO_DEFAULTS.maxLegs} partidos distintos). Se recalculan cada hora con las cuotas nuevas.</div>
    <div class="banner warn small">Ojo: en una combinada <b>el margen de la casa se multiplica</b> en cada partido, así que casi siempre pagan menos de lo que deberían. Si fallas un solo partido, pierdes toda la combinada. Stake máximo: 1 % del bankroll (${eur(bank * COMBO_DEFAULTS.maxStakePct)}).</div>
    ${suggestions.map(card).join('')}
    <div class="small muted">¿Quieres hacer tu propia combinada? En <a href="#/recomendadas">Recomendadas</a>, abajo, tienes la combinada manual.</div>`;

  view.querySelectorAll('[data-save]').forEach(b => b.onclick = async () => {
    const sug = suggestions.find(x => x.combo && x.combo.legs.map(l => l.id).sort().join('+') === b.dataset.save);
    if (!sug) return;
    const legs = sug.combo.legs.map(l => ({ fixtureId: l.fixtureId, selKey: l.selKey, odds: l.odds, prob: l.prob, kickoff: l.kickoff, match: l.match, label: l.label }));
    await addCombo(legs, Number(b.dataset.stake) || 0, {
      autoKey: b.dataset.save, label: `Combinada ${sug.tier.name.toLowerCase()} (${legs.length})`, auto: true,
      summary: `Combinada automática de ${sug.tier.name.toLowerCase()}: ${pct(sug.combo.prob, 0)} de acertar, EV ${spct(sug.combo.ev)}.`,
    });
    toast('Combinada guardada en el historial');
    renderCombos(view);
  });
}
