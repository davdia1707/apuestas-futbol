import { state, recommendations, referenceCandidates, evaluations, limits, currentBankroll, comboInfo, addCombo, updateBet, summaryFor } from '../engine.js';
import { esc, pct, spct, num, eur, fmtDate, confBadge, toast } from '../ui.js';

const comboSel = new Set();

export function renderReco(view) {
  const { top, others } = recommendations();
  const refs = referenceCandidates();
  const lim = limits();
  const bank = currentBankroll();
  const s = state.settings;
  const limitBanner = lim.dayHit || lim.weekHit
    ? `<div class="banner bad"><b>Has llegado a tu límite de pérdidas ${lim.dayHit ? 'diario' : 'semanal'}</b> (${eur(lim.dayHit ? lim.day : lim.week)}). El stake sugerido es 0 hasta ${lim.dayHit ? 'mañana' : 'el lunes'}. Respeta el límite.</div>`
    : (lim.day < 0 || lim.week < 0) ? `<div class="banner info small">Hoy: ${eur(lim.day)} (límite ${eur(lim.dayLimit)}) · Semana: ${eur(lim.week)} (límite ${eur(lim.weekLimit)})</div>` : '';

  view.innerHTML = `
    ${state.meta?.demo ? '<div class="banner bad"><b>MODO DEMO</b>: no apuestes con estas recomendaciones.</div>' : ''}
    ${limitBanner}
    <div class="small muted" style="margin-bottom:8px">Criterios: prob. ≥ ${pct(s.minProb, 0)} · EV ≥ ${pct(s.minEV, 0)} · cuota ≥ ${num(s.minOdds)} · confianza ≥ ${esc(s.minConfidence)} · bankroll actual ${eur(bank)}</div>
    ${top.length ? top.map(x => recoCard(x)).join('') : `<div class="card empty"><div class="big">Hoy no hay apuestas recomendadas</div>
      Ninguna cuota de Winamax ES introducida cumple a la vez todos los criterios. Es lo normal muchos días: forzar apuestas sin valor es la forma más rápida de perder dinero.</div>`}
    ${others.length ? `<details><summary>También cumplen (mismo partido que otra recomendación): ${others.length}</summary>${others.map(x => recoCard(x, true)).join('')}</details>` : ''}

    <div class="card"><h3>Candidatas según Winamax Francia (${refs.length})</h3>
      <div class="small muted">Cumplen los criterios con la cuota de <b>Winamax FR</b>, que solo es una referencia. Abre el partido y escribe la cuota real de Winamax ES para confirmarlo.</div>
      ${refs.length ? `<table style="margin-top:6px">${refs.map(x => `<tr><td><a href="#/partido/${encodeURIComponent(x.fx.id)}">${esc(x.fx.homeName)} - ${esc(x.fx.awayName)}</a><div class="tiny muted">${fmtDate(x.fx.kickoff)} · ${esc(x.info.label)}</div></td><td>@${num(x.e.odds)}</td><td>${pct(x.e.prob, 0)}</td><td class="ok">${spct(x.e.ev)}</td></tr>`).join('')}</table>`
        : `<div class="small" style="margin-top:6px">${state.fixtures.some(f => f.hasWinamaxFr) ? 'Ninguna.' : 'No hay cuotas de Winamax FR (falta ODDS_API_KEY en el servidor o no hay partidos próximos).'}</div>`}
    </div>

    ${comboBlock()}`;

  view.querySelectorAll('[data-placed]').forEach(b => b.onclick = async () => {
    const bet = state.bets.find(x => x.id === b.dataset.placed);
    if (!bet) return;
    await updateBet(bet, { placed: !bet.placed, realStake: bet.realStake ?? bet.stake, realOdds: bet.realOdds ?? bet.odds });
    toast(bet.placed ? 'Marcada como apostada' : 'Desmarcada');
    renderReco(view);
  });
  view.querySelectorAll('[data-combo]').forEach(c => c.onchange = () => { c.checked ? comboSel.add(c.dataset.combo) : comboSel.delete(c.dataset.combo); renderReco(view); });
  const save = view.querySelector('#saveCombo');
  if (save) save.onclick = async () => {
    const legs = comboLegs();
    const stake = Number(view.querySelector('#comboStake').value.replace(',', '.'));
    if (!(stake > 0)) { toast('Indica un stake'); return; }
    await addCombo(legs, stake);
    comboSel.clear();
    toast('Combinada guardada en el historial');
    renderReco(view);
  };
}

function recoCard(x, small = false) {
  const { fx, s, e, info } = x;
  const bet = state.bets.find(b => b.fixtureId === fx.id && b.selKey === s.k && b.type !== 'combo');
  return `<div class="card reco">
    <div class="row small muted"><span class="badge">${esc(fx.comp)}</span><span>${fmtDate(fx.kickoff)}</span><span class="sp"></span><span class="badge good">Puntuación ${num(e.score, 1)}</span></div>
    <div style="margin-top:6px"><a href="#/partido/${encodeURIComponent(fx.id)}">${esc(fx.homeName)} - ${esc(fx.awayName)}</a></div>
    <div class="row" style="margin-top:4px"><span class="sel">${esc(info.label)}</span><span class="sp"></span><span class="sel">@${num(e.odds)}</span></div>
    <div class="grid2" style="margin-top:8px">
      <div>Prob. modelo: <b>${pct(e.prob)}</b></div><div>Prob. casa: <b>${pct(e.house?.prob)}</b>${e.house?.devigged ? '' : ' <span class="tiny muted">(con margen)</span>'}</div>
      <div>EV: <b class="pos">${spct(e.ev)}</b></div><div>${confBadge(e.confidence)}</div>
      <div>Stake: <b>${eur(e.stake.stake)}</b> <span class="tiny muted">(${pct(e.stake.pct)} del bankroll${e.stake.capped ? ', tope 3 %' : ''})</span></div>
    </div>
    ${small ? '' : `<div class="small" style="margin-top:8px">${esc(summaryFor(fx, s, e))}</div>`}
    <div class="row" style="margin-top:8px"><span class="tiny muted">${bet ? '✓ Guardada en el historial' : ''}</span><span class="sp"></span>
      ${bet ? `<button class="small ${bet.placed ? 'sec' : ''}" data-placed="${bet.id}">${bet.placed ? '✓ Apostada' : 'Marcar como apostada'}</button>` : ''}</div>
  </div>`;
}

function comboLegs() {
  return evaluations().filter(x => comboSel.has(`${x.fx.id}|${x.s.k}`)).map(x => ({ fixtureId: x.fx.id, selKey: x.s.k, odds: x.e.odds, prob: x.e.prob, kickoff: x.fx.kickoff, match: `${x.fx.homeName} - ${x.fx.awayName}`, label: x.info.label }));
}

function comboBlock() {
  const evs = evaluations();
  if (evs.length < 2) return `<details class="card"><summary>Combinada manual</summary><div class="small muted">Necesitas cuotas de Winamax ES en al menos dos partidos distintos.</div></details>`;
  const legs = comboLegs();
  const sameMatch = new Set(legs.map(l => l.fixtureId)).size !== legs.length;
  const c = legs.length >= 2 ? comboInfo(legs) : null;
  return `<details class="card" ${comboSel.size ? 'open' : ''}><summary>Combinada manual (opcional)</summary>
    <div class="banner warn small">Las combinadas multiplican el margen de la casa en cada selección. La app nunca las recomienda; aquí solo puedes calcular su EV. Se supone que los partidos son independientes.</div>
    <table>${evs.map(x => { const k = `${x.fx.id}|${x.s.k}`; return `<tr><td><label><input type="checkbox" data-combo="${esc(k)}" ${comboSel.has(k) ? 'checked' : ''}> ${esc(x.fx.homeName)} - ${esc(x.fx.awayName)}: ${esc(x.info.label)}</label></td><td>@${num(x.e.odds)}</td><td>${pct(x.e.prob, 0)}</td><td class="${x.e.ev >= 0 ? 'ok' : 'no'}">${spct(x.e.ev)}</td></tr>`; }).join('')}</table>
    ${sameMatch ? '<div class="banner bad small">No combines selecciones del mismo partido: están correlacionadas y el cálculo no sería correcto.</div>' : ''}
    ${c && !sameMatch ? `<div class="grid2" style="margin-top:8px"><div>Cuota total: <b>${num(c.odds)}</b></div><div>Probabilidad: <b>${pct(c.prob)}</b></div><div>EV: <b class="${c.ev >= 0 ? 'pos' : 'neg'}">${spct(c.ev)}</b></div></div>
      <div class="row" style="margin-top:8px"><input id="comboStake" inputmode="decimal" placeholder="Stake €" style="width:110px"><button id="saveCombo" class="small sec">Guardar en historial</button></div>` : ''}
  </details>`;
}
