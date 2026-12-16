// Pestaña "Combinadas": 3 combinadas automáticas por semana, una por nivel de riesgo.
import { state, finalProb, selectionInfo, currentBankroll, addCombo, limits } from '../engine.js';
import { suggestCombos, comboStake, comboVerdict, COMBO_DEFAULTS } from '../../shared/combos.js';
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

  const keyOf = combo => combo.legs.map(l => l.id).sort().join('+');
  const all = new Map();
  suggestions.forEach(s => s.combos.forEach((c, i) => all.set(keyOf(c), { tier: s.tier, combo: c, rank: i })));
  // Si no compensa, se puede jugar "por ocio" con muy poco: 0,5 % del bankroll (nada si es cara).
  const stakeFor = c => blocked ? 0 : c.ev >= 0 ? comboStake(c, bank) : c.ev > -0.10 ? Math.floor(bank * 0.005 / 0.5 + 1e-9) * 0.5 : 0;

  const comboBody = (combo, rank) => {
    const v = comboVerdict(combo.ev);
    const stake = stakeFor(combo);
    const key = keyOf(combo);
    return `<div class="${rank ? 'alt' : ''}" style="${rank ? 'border-top:1px solid var(--line);margin-top:10px;padding-top:10px' : ''}">
      <div class="row small"><b>${rank === 0 ? '🥇 La que más compensa' : rank === 1 ? '🥈 2.ª opción' : '🥉 3.ª opción'}</b><span class="sp"></span><span class="badge ${v.cls}">${v.text}</span></div>
      <table style="margin-top:4px">${combo.legs.map(l => `<tr><td><a href="#/partido/${encodeURIComponent(l.fixtureId)}">${esc(l.match)}</a><div class="tiny muted">${fmtDate(l.kickoff)} · ${esc(l.comp)} · <b>${esc(l.label)}</b></div></td><td>@${num(l.odds)}<div class="tiny muted">${l.src}</div></td><td>${pct(l.prob, 0)}</td></tr>`).join('')}</table>
      <div class="grid2" style="margin-top:6px">
        <div>Cuota total: <b>${num(combo.odds)}</b></div>
        <div>Prob. de acertar: <b>${pct(combo.prob, 0)}</b></div>
        <div>Cuota justa: <b>${num(1 / combo.prob)}</b></div>
        <div>EV: <b class="${combo.ev >= 0 ? 'pos' : 'neg'}">${spct(combo.ev)}</b></div>
      </div>
      <div class="small muted" style="margin-top:4px">${esc(v.detail[0].toUpperCase() + v.detail.slice(1))}. A la larga, de cada 100 € apostados así recuperarías unos <b>${num(100 * (1 + combo.ev), 0)} €</b>.</div>
      <div class="row" style="margin-top:6px"><span class="small">${combo.ev >= 0 ? `Stake sugerido: <b>${eur(stake)}</b>` : stake ? `Si la juegas, como mucho <b>${eur(stake)}</b>` : 'Mejor no jugarla'}</span><span class="sp"></span>
        ${saved.has(key) ? '<span class="small muted">✓ Guardada</span>' : `<button class="small sec" data-save="${esc(key)}" data-stake="${stake}">Guardar</button>`}</div>
    </div>`;
  };

  const card = ({ tier, combos }) => `<div class="card">
      <h3>${tier.icon} ${tier.name} <span class="small muted">(${pct(tier.min, 0)}–${pct(tier.max, 0)} de acertar)</span></h3>
      <div class="tiny muted" style="margin-bottom:6px">${esc(tier.hint)}</div>
      ${combos.length ? combos.map((c, i) => comboBody(c, i)).join('') : '<div class="small muted">Esta semana no hay combinadas en este nivel con las cuotas disponibles.</div>'}
    </div>`;
  view.innerHTML = `
    ${state.meta?.demo ? '<div class="banner bad"><b>MODO DEMO</b>: no apuestes con estas combinadas.</div>' : ''}
    <h2 style="font-size:17px;margin:4px 0 2px">🎟️ Combinadas de la semana</h2>
    <div class="small muted" style="margin-bottom:8px">Las 3 combinadas que más compensan de cada nivel de riesgo, con partidos de los próximos 7 días, ordenadas de mejor a peor relación cuota/probabilidad (de ${COMBO_DEFAULTS.minLegs} a ${COMBO_DEFAULTS.maxLegs} partidos distintos). Se recalculan cada hora con las cuotas nuevas.</div>
    <div class="banner warn small">Ojo: en una combinada <b>el margen de la casa se multiplica</b> en cada partido, así que casi ninguna es «justa». Aquí tienes las que <b>menos</b> pierden. Si fallas un solo partido, pierdes toda la combinada.<br>Etiquetas: <b>Compensa</b> (EV ≥ 0) · <b>Casi justa</b> (hasta −5 %) · <b>Normal</b> (−5 a −10 %) · <b>Cara</b> (peor de −10 %).</div>
    ${suggestions.map(card).join('')}
    <div class="small muted">¿Quieres hacer tu propia combinada? En <a href="#/recomendadas">Recomendadas</a>, abajo, tienes la combinada manual.</div>`;

  view.querySelectorAll('[data-save]').forEach(b => b.onclick = async () => {
    const sug = all.get(b.dataset.save);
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
