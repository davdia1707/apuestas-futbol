// Pestaña "Combinadas": las 3 que más compensan de cada nivel de riesgo + combinada propia.
import { state, finalProb, currentBankroll, addCombo, limits } from '../engine.js';
import { suggestCombos, comboStake, comboStats } from '../../shared/combos.js';
import { esc, num, eur, fmtDate, toast, friendly, valueTag, ring, compIcon } from '../ui.js';

const WEEK = 7 * 24 * 3600 * 1000;
let tierSel = 'medio';
const mine = new Set();

function candidateLegs() {
  const now = Date.now();
  const legs = [];
  for (const fx of state.fixtures) {
    if (fx.kickoff <= now || fx.kickoff > now + WEEK) continue;
    for (const s of fx.selections || []) {
      if (s.k.startsWith('AH')) continue;
      const es = state.odds[fx.id]?.values?.[s.k];
      const odds = es || s.ref?.wfr;
      if (!odds) continue;
      legs.push({
        id: `${fx.id}|${s.k}`, fixtureId: fx.id, selKey: s.k, prob: finalProb(s).prob, odds,
        kickoff: fx.kickoff, comp: fx.comp, match: `${fx.homeName} - ${fx.awayName}`, label: friendly(fx, s.k),
      });
    }
  }
  return legs;
}

const keyOf = c => c.legs.map(l => l.id).sort().join('+');

export function renderCombos(view) {
  const bank = currentBankroll();
  const lim = limits();
  const blocked = lim.dayHit || lim.weekHit;
  const legs = candidateLegs();
  const sugg = suggestCombos(legs);
  const saved = new Set(state.bets.filter(b => b.type === 'combo' && b.autoKey).map(b => b.autoKey));
  // Si no compensa, como mucho un 0,5 % de la banca (nada si es mala).
  const stakeFor = c => blocked ? 0 : c.ev >= 0 ? comboStake(c, bank) : c.ev > -0.10 ? Math.floor(bank * 0.005 / 0.5 + 1e-9) * 0.5 : 0;
  const cur = sugg.find(s => s.tier.id === tierSel) || sugg[0];
  const all = new Map();
  sugg.forEach(s => s.combos.forEach(c => all.set(keyOf(c), { tier: s.tier, combo: c })));

  const comboCard = (c, i) => {
    const stake = stakeFor(c);
    const key = keyOf(c);
    return `<div class="card">
      <div class="row">${ring(c.prob, 'lg')}
        <div class="sp"><div class="small muted">${['🥇 La mejor', '🥈 2.ª opción', '🥉 3.ª opción'][i]}</div>
          <div style="font-size:26px;font-weight:800;line-height:1.1">${num(c.odds)}</div>
          <div class="small muted">cuota total · ${c.legs.length} partidos</div></div>
        <div style="text-align:right">${valueTag(c.ev, 0, true, -0.07)}</div></div>
      <div class="legs" style="margin-top:8px">${c.legs.map((l, n) => `<a class="leg" href="#/partido/${encodeURIComponent(l.fixtureId)}">
        <span class="n">${n + 1}</span><div class="sp"><div style="font-weight:700;font-size:14px">${esc(l.label)}</div>
        <div class="tiny muted">${compIcon(l.comp)} ${esc(l.match)} · ${fmtDate(l.kickoff)}</div></div>
        <div style="text-align:right"><b>${num(l.odds)}</b><div class="tiny muted">${Math.round(l.prob * 100)}%</div></div></a>`).join('')}</div>
      <div class="row" style="margin-top:10px"><span class="small">${stake ? `Apostar: <b>${eur(stake)}</b>` : '<span class="muted">Mejor no</span>'}</span><span class="sp"></span>
        ${saved.has(key) ? '<span class="small muted">✓ Guardada</span>' : `<button class="small sec" data-save="${esc(key)}" data-stake="${stake}">Guardar</button>`}</div>
    </div>`;
  };

  // Combinada propia
  const myLegs = legs.filter(l => mine.has(l.id));
  const sameMatch = new Set(myLegs.map(l => l.fixtureId)).size !== myLegs.length;
  const myC = myLegs.length >= 2 && !sameMatch ? comboStats(myLegs) : null;
  const options = legs.filter(l => l.prob >= 0.4).sort((a, b) => b.prob - a.prob).slice(0, 40);

  view.innerHTML = `
    <div class="sec-title">🎟️ Combinadas<span class="sp"></span><a class="help" href="#/ayuda">¿Qué es?</a></div>
    <div class="seg">${sugg.map(s => `<button class="${s.tier.id === cur.tier.id ? 'on' : ''}" data-tier="${s.tier.id}">${s.tier.icon} ${s.tier.name.replace('Riesgo ', '')}</button>`).join('')}</div>
    <div class="small muted" style="text-align:center;margin:-4px 0 10px">Aciertas ${Math.round(cur.tier.min * 100)}–${Math.round(cur.tier.max * 100)} de cada 100</div>
    ${cur.combos.length ? cur.combos.map(comboCard).join('') : '<div class="card hero"><div class="e">🤷</div><div class="t">Esta semana no hay</div></div>'}

    <details class="card" ${mine.size ? 'open' : ''}><summary>✍️ Hacer la mía</summary>
      <div class="list">${options.map(l => `<label class="pick" style="cursor:pointer">
        <input type="checkbox" data-mine="${esc(l.id)}" ${mine.has(l.id) ? 'checked' : ''} style="width:20px;height:20px">
        <div class="sp"><div style="font-weight:700;font-size:14px">${esc(l.label)}</div><div class="tiny muted">${esc(l.match)} · ${fmtDate(l.kickoff)}</div></div>
        <div class="odd"><b>${num(l.odds)}</b><div class="tiny muted">${Math.round(l.prob * 100)}%</div></div></label>`).join('')}</div>
      ${sameMatch ? '<div class="banner bad small" style="margin-top:8px">Elige partidos distintos.</div>' : ''}
      ${myC ? `<div class="stats3"><div><div class="v">${num(myC.odds)}</div><div class="l">Cuota</div></div><div><div class="v">${Math.round(myC.prob * 100)}%</div><div class="l">Acertar</div></div><div><div class="v" style="font-size:14px;padding-top:3px">${valueTag(myC.ev, 0, true, -0.07)}</div><div class="l">Valor</div></div></div>
        <div class="row" style="margin-top:10px"><input id="myStake" inputmode="decimal" placeholder="€" style="width:90px"><span class="sp"></span><button class="small" id="saveMine">Guardar</button></div>` : ''}
    </details>`;

  view.querySelectorAll('[data-tier]').forEach(b => b.onclick = () => { tierSel = b.dataset.tier; renderCombos(view); });
  view.querySelectorAll('[data-mine]').forEach(c => c.onchange = () => { c.checked ? mine.add(c.dataset.mine) : mine.delete(c.dataset.mine); renderCombos(view); });
  const toLegs = ls => ls.map(l => ({ fixtureId: l.fixtureId, selKey: l.selKey, odds: l.odds, prob: l.prob, kickoff: l.kickoff, match: l.match, label: l.label }));
  view.querySelectorAll('[data-save]').forEach(b => b.onclick = async () => {
    const sug = all.get(b.dataset.save);
    if (!sug) return;
    await addCombo(toLegs(sug.combo.legs), Number(b.dataset.stake) || 0, {
      autoKey: b.dataset.save, auto: true, label: `Combinada ${sug.tier.name.toLowerCase()} (${sug.combo.legs.length})`,
      summary: `Combinada automática (${sug.tier.name.toLowerCase()}): ${Math.round(sug.combo.prob * 100)} % de acertar.`,
    });
    toast('✓ Guardada en el historial');
    renderCombos(view);
  });
  view.querySelector('#saveMine')?.addEventListener('click', async () => {
    const stake = Number(view.querySelector('#myStake').value.replace(',', '.')) || 0;
    await addCombo(toLegs(myLegs), stake, { label: `Mi combinada (${myLegs.length})` });
    mine.clear();
    toast('✓ Guardada en el historial');
    renderCombos(view);
  });
}
