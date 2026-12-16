// Pestaña "Apuestas": las que tienen valor y las más probables de la semana.
import { state, recommendations, referenceCandidates, limits, currentBankroll, updateBet, summaryFor, finalProb } from '../engine.js';
import { esc, num, eur, fmtDate, toast, friendly, valueTag, ring, compIcon } from '../ui.js';

let showAll = false;

export function renderReco(view) {
  const { top } = recommendations();
  const refs = referenceCandidates();
  const picks = [...top.map(x => ({ ...x, es: true })), ...refs.map(x => ({ ...x, es: false }))];
  const lim = limits();
  const likely = likelyRows();
  const shown = showAll ? likely : likely.slice(0, 8);

  view.innerHTML = `
    ${lim.dayHit || lim.weekHit ? `<div class="banner bad small">⛔ Límite de pérdidas ${lim.dayHit ? 'de hoy' : 'de la semana'} alcanzado.</div>` : ''}

    <div class="sec-title">⭐ Con valor <span class="cnt">${picks.length}</span><span class="sp"></span><a class="help" href="#/ayuda">¿Qué es?</a></div>
    ${picks.length ? picks.map(valueCard).join('') : `<div class="card hero"><div class="e">😴</div><div class="t">Hoy no hay ninguna</div><div class="s">Mira abajo las más probables</div></div>`}

    <div class="sec-title">🎯 Más probables <span class="cnt">${likely.length}</span></div>
    <div class="card list">${shown.length ? shown.map(likelyRow).join('') : '<div class="small muted">No hay partidos próximos.</div>'}
      ${likely.length > 8 ? `<button class="more" id="more">${showAll ? 'Ver menos' : `Ver las ${likely.length}`}</button>` : ''}</div>`;

  view.querySelector('#more')?.addEventListener('click', () => { showAll = !showAll; renderReco(view); });
  view.querySelectorAll('[data-placed]').forEach(b => b.onclick = async () => {
    const bet = state.bets.find(x => x.id === b.dataset.placed);
    if (!bet) return;
    await updateBet(bet, { placed: !bet.placed, realStake: bet.realStake ?? bet.stake, realOdds: bet.realOdds ?? bet.odds });
    toast(bet.placed ? '✓ Apostada' : 'Desmarcada');
    renderReco(view);
  });
}

function valueCard(x) {
  const { fx, s, e, es } = x;
  const bet = state.bets.find(b => b.fixtureId === fx.id && b.selKey === s.k && b.type !== 'combo');
  return `<div class="card reco">
    <a class="pick" href="#/partido/${encodeURIComponent(fx.id)}">
      ${ring(e.prob, 'lg')}
      <div class="sp"><div class="what">${esc(friendly(fx, s.k))}</div>
        <div class="who">${compIcon(fx.comp)} ${esc(fx.homeName)} - ${esc(fx.awayName)} · ${fmtDate(fx.kickoff)}</div></div>
      <div class="odd"><div class="o">${num(e.odds)}</div><div class="src">${es ? 'Winamax' : 'Winamax FR'}</div></div>
    </a>
    <div class="stats3">
      <div><div class="v">${eur(e.stake.stake).replace(',00', '')}</div><div class="l">Apostar</div></div>
      <div><div class="v">${num(1 / e.prob)}</div><div class="l">Cuota mínima</div></div>
      <div><div class="v" style="font-size:14px;padding-top:3px">${valueTag(e.ev)}</div><div class="l">Valor</div></div>
    </div>
    <details class="why"><summary>¿Por qué?</summary>${esc(summaryFor(fx, s, e))}</details>
    ${bet ? `<div class="row" style="margin-top:8px"><span class="sp"></span><button class="small ${bet.placed ? 'sec' : ''}" data-placed="${bet.id}">${bet.placed ? '✓ Apostada' : 'La he apostado'}</button></div>` : ''}
  </div>`;
}

function likelyRows() {
  const minP = Math.max(0.7, state.settings.minProb);
  const rows = [];
  for (const fx of state.fixtures) {
    if (fx.kickoff <= Date.now()) continue;
    for (const s of fx.selections || []) {
      if (s.k.startsWith('AH')) continue;
      const fp = finalProb(s);
      if (fp.prob < minP) continue;
      const es = state.odds[fx.id]?.values?.[s.k];
      const odds = es || s.ref?.wfr || null;
      rows.push({ fx, s, prob: fp.prob, odds, es: !!es, ev: odds ? fp.pw * odds + fp.pp - 1 : null });
    }
  }
  // Primero las que tienen cuota, luego por probabilidad.
  return rows.sort((a, b) => (!!b.odds - !!a.odds) || (b.prob - a.prob));
}

function likelyRow(r) {
  return `<a class="pick" href="#/partido/${encodeURIComponent(r.fx.id)}">
    ${ring(r.prob, 'sm')}
    <div class="sp"><div class="what" style="font-size:14.5px">${esc(friendly(r.fx, r.s.k))}</div>
      <div class="who">${compIcon(r.fx.comp)} ${esc(r.fx.homeName)} - ${esc(r.fx.awayName)} · ${fmtDate(r.fx.kickoff)}</div></div>
    <div class="odd"><div class="o" style="font-size:16px">${r.odds ? num(r.odds) : '—'}</div>${valueTag(r.ev, state.settings.minEV, false)}</div>
  </a>`;
}
