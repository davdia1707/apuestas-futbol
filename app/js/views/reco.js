import { state, recommendations, referenceCandidates, evaluations, limits, currentBankroll, comboInfo, addCombo, updateBet, summaryFor, finalProb, selectionInfo } from '../engine.js';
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
    <h2 style="font-size:17px;margin:4px 0 2px">✅ Probables y rentables</h2>
    <div class="small muted" style="margin-bottom:8px">Probabilidad ≥ ${pct(s.minProb, 0)} <b>y</b> la cuota paga más de lo que debería (EV ≥ ${pct(s.minEV, 0)}, cuota ≥ ${num(s.minOdds)}). Bankroll actual ${eur(bank)}.</div>
    ${top.length || refs.length ? `${top.map(x => recoCard(x)).join('')}${refs.map(x => recoCard(x, false, true)).join('')}` : `<div class="card empty"><div class="big">Hoy no hay apuestas recomendadas</div>
      Ninguna apuesta es a la vez muy probable y bien pagada. Es lo normal muchos días: las casas pagan poco por lo que es muy probable. Mira abajo las más probables y por qué no compensan.</div>`}
    ${others.length ? `<details><summary>También cumplen (mismo partido que otra recomendación): ${others.length}</summary>${others.map(x => recoCard(x, true)).join('')}</details>` : ''}

    ${likelyBlock()}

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

// Las apuestas más probables de la semana y si su cuota compensa o no.
function likelyBlock() {
  const minP = Math.max(0.7, state.settings.minProb);
  const rows = [];
  for (const fx of state.fixtures) {
    if (fx.kickoff <= Date.now()) continue;
    for (const s of fx.selections || []) {
      if (s.k.startsWith('AH')) continue;
      const fp = finalProb(s);
      if (fp.prob < minP) continue;
      const odds = state.odds[fx.id]?.values?.[s.k] || s.ref?.wfr || null;
      const src = state.odds[fx.id]?.values?.[s.k] ? 'Winamax ES' : s.ref?.wfr ? 'Winamax FR' : null;
      const ev = odds ? fp.pw * odds + fp.pp - 1 : null;
      rows.push({ fx, s, prob: fp.prob, odds, src, ev, fair: 1 / fp.prob });
    }
  }
  rows.sort((a, b) => b.prob - a.prob);
  const verdict = r => {
    if (!r.odds) return '<span class="badge">sin cuota</span>';
    if (r.odds < state.settings.minOdds) return `<span class="badge bad">paga muy poco</span>`;
    if (r.ev >= state.settings.minEV) return '<span class="badge good">compensa</span>';
    if (r.ev > -0.03) return '<span class="badge warn">cuota justa</span>';
    return '<span class="badge bad">no compensa</span>';
  };
  return `<h2 style="font-size:17px;margin:16px 0 2px">📈 Las más probables de la semana</h2>
    <div class="small muted" style="margin-bottom:8px">Apuestas con ${pct(minP, 0)} o más de probabilidad. Ninguna es segura al 100 %. «Compensa» = la cuota paga más de lo que corresponde a su probabilidad; «paga muy poco» = aunque se acierte mucho, a la larga no sale a cuenta. «Sin cuota» = la fuente no trae esa cuota: mírala en Winamax y, si es mayor que la «justa», escríbela en el partido para comprobarla.</div>
    <div class="card">${rows.length ? `<div class="tscroll"><table class="otable"><tr><th>Partido</th><th>Prob.</th><th>Cuota</th><th>Justa</th><th></th></tr>
      ${rows.slice(0, 25).map(r => `<tr><td><a href="#/partido/${encodeURIComponent(r.fx.id)}">${esc(r.fx.homeName)} - ${esc(r.fx.awayName)}</a><div class="tiny muted">${fmtDate(r.fx.kickoff)} · ${esc(r.fx.comp)} · <b>${esc(selectionInfo(r.s.k).label)}</b></div></td>
        <td><b>${pct(r.prob, 0)}</b></td><td>${r.odds ? num(r.odds) : '—'}<div class="tiny muted">${r.src || ''}</div></td><td>${num(r.fair)}</td><td>${verdict(r)}</td></tr>`).join('')}</table></div>` : '<div class="small muted">No hay partidos próximos con apuestas tan probables.</div>'}</div>`;
}

function recoCard(x, small = false, fromFr = false) {
  const { fx, s, e, info } = x;
  const bet = state.bets.find(b => b.fixtureId === fx.id && b.selKey === s.k && b.type !== 'combo');
  return `<div class="card reco">
    ${fromFr ? '<div class="banner warn tiny" style="margin-bottom:6px">Cuota de <b>Winamax Francia</b>. Comprueba la de Winamax España antes de apostar y escríbela en el partido.</div>' : ''}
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
