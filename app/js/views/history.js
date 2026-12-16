import { state, updateBet, deleteBet, setStatusManual, saveSettings } from '../engine.js';
import { db } from '../db.js';
import { esc, pct, spct, num, eur, seur, cls, fmtDate, fmtDay, statusBadge, download, toast } from '../ui.js';
import { computeStats, suggestThresholds } from '../../shared/stats.js';
import { profitFor, marketFamily } from '../../shared/markets.js';
import { parseOdds } from '../../shared/odds.js';
import { lineChart, calibrationChart } from '../charts.js';

let period = 'todo', mode = 'reales', statusFilter = 'todos';

function subtabs(on) {
  return `<div class="subtabs"><a href="#/historial" class="${on === 'h' ? 'on' : ''}">Historial</a><a href="#/estadisticas" class="${on === 's' ? 'on' : ''}">Estadísticas</a><a href="#/backtest" class="${on === 'b' ? 'on' : ''}">Backtest</a></div>`;
}

function periodStart() {
  const now = new Date();
  if (period === 'semana') return Date.now() - 7 * 86400000;
  if (period === 'mes') return Date.now() - 30 * 86400000;
  if (period === 'temporada') return new Date(now.getMonth() >= 6 ? now.getFullYear() : now.getFullYear() - 1, 6, 1).getTime();
  return 0;
}

function periodChips(rerender) {
  const c = (v, l) => `<button class="chip ${period === v ? 'on' : ''}" data-period="${v}">${l}</button>`;
  return { html: `<div class="chips">${c('semana', 'Semana')}${c('mes', 'Mes')}${c('temporada', 'Temporada')}${c('todo', 'Todo')}</div>`, bind: v => v.querySelectorAll('[data-period]').forEach(b => b.onclick = () => { period = b.dataset.period; rerender(); }) };
}

// ------------------------- Historial -------------------------
export function renderHistory(view) {
  const from = periodStart();
  let bets = state.bets.filter(b => (b.kickoff || b.createdAt) >= from).sort((a, b) => b.kickoff - a.kickoff);
  if (statusFilter !== 'todos') bets = bets.filter(b => statusFilter === 'apostadas' ? b.placed : b.status === statusFilter);
  const pc = periodChips(() => renderHistory(view));
  const sf = (v, l) => `<button class="chip ${statusFilter === v ? 'on' : ''}" data-sf="${v}">${l}</button>`;
  view.innerHTML = `${subtabs('h')}${pc.html}
    <div class="chips">${sf('todos', 'Todas')}${sf('pendiente', 'Pendientes')}${sf('acertada', 'Acertadas')}${sf('fallada', 'Falladas')}${sf('nula', 'Nulas')}${sf('apostadas', 'Apostadas de verdad')}</div>
    <div class="row" style="margin-bottom:8px"><span class="small muted">${bets.length} registro(s)</span><span class="sp"></span><button class="small sec" id="csv">Exportar CSV</button></div>
    ${bets.length ? bets.map(betCard).join('') : '<div class="empty"><div class="big">Historial vacío</div>Las recomendaciones se guardan aquí automáticamente al introducir cuotas de Winamax ES que cumplan los criterios.</div>'}`;
  pc.bind(view);
  view.querySelectorAll('[data-sf]').forEach(b => b.onclick = () => { statusFilter = b.dataset.sf; renderHistory(view); });
  view.querySelector('#csv').onclick = () => exportCsv(bets);
  view.querySelectorAll('[data-act]').forEach(el => {
    const bet = state.bets.find(b => b.id === el.dataset.id);
    const ev = el.tagName === 'INPUT' && el.type !== 'checkbox' ? 'onchange' : el.tagName === 'SELECT' ? 'onchange' : 'onclick';
    el[ev] = async () => {
      const a = el.dataset.act;
      if (a === 'placed') await updateBet(bet, { placed: el.checked, realStake: bet.realStake ?? bet.stake, realOdds: bet.realOdds ?? bet.odds });
      if (a === 'realStake') await updateBet(bet, { realStake: Number(el.value.replace(',', '.')) || 0 });
      if (a === 'realOdds') await updateBet(bet, { realOdds: parseOdds(el.value) });
      if (a === 'closingES') await updateBet(bet, { closingES: parseOdds(el.value), closingOddsBook: parseOdds(el.value) ?? bet.closingOddsBook });
      if (a === 'status') await setStatusManual(bet, el.value);
      if (a === 'del') { if (!confirm('¿Borrar este registro del historial? No se puede deshacer.')) return; await deleteBet(bet.id); }
      renderHistory(view);
    };
  });
}

function betCard(b) {
  const clvPin = b.closingOdds ? b.odds / b.closingOdds - 1 : null;
  return `<div class="card">
    <div class="row small muted"><span>${fmtDate(b.kickoff)}</span><span class="badge">${esc(b.comp)}</span>${b.recommended ? '' : b.auto ? '<span class="badge info">automática</span>' : '<span class="badge warn">manual</span>'}<span class="sp"></span>${statusBadge(b.status)}${b.w === 0.5 || b.l === 0.5 ? '<span class="badge">½</span>' : ''}</div>
    <div style="margin-top:4px"><b>${esc(b.match)}</b></div>
    <div class="row small"><span>${esc(b.label)} @${num(b.odds)}</span><span class="sp"></span>${b.result ? `<span>Resultado ${esc(b.result)}</span>` : ''}</div>
    <div class="row small muted wrap">Prob. ${pct(b.prob, 0)} · EV ${spct(b.ev)} · stake sugerido ${eur(b.stake)}${b.profit != null ? ` · <span class="${cls(b.profit)}">${seur(b.profit)}</span>` : ''}${clvPin != null ? ` · CLV ${spct(clvPin)}` : ''}</div>
    ${b.type === 'combo' ? `<div class="tiny muted">${b.legs.map(l => `${esc(l.match)}: ${esc(l.label)} @${num(l.odds)}`).join(' · ')}</div>` : ''}
    <details><summary class="small">Editar / detalles</summary>
      ${b.summary ? `<div class="small" style="margin-bottom:6px">${esc(b.summary)}</div>` : ''}
      <div class="field"><label>Apostada de verdad</label><input type="checkbox" data-act="placed" data-id="${b.id}" ${b.placed ? 'checked' : ''}></div>
      ${b.placed ? `<div class="field"><label>Stake real (€)</label><input data-act="realStake" data-id="${b.id}" inputmode="decimal" value="${b.realStake ?? ''}" style="width:90px"></div>
      <div class="field"><label>Cuota real</label><input data-act="realOdds" data-id="${b.id}" inputmode="decimal" value="${b.realOdds ?? ''}" style="width:90px"></div>` : ''}
      <div class="field"><label>Cuota de cierre Winamax ES<span class="hint">Justo antes del partido (opcional, para el CLV)</span></label><input data-act="closingES" data-id="${b.id}" inputmode="decimal" value="${b.closingES ?? ''}" style="width:90px"></div>
      <div class="field"><label>Cierre Pinnacle<span class="hint">Automático</span></label><span>${num(b.closingOdds)}</span></div>
      <div class="field"><label>Estado (manual)</label><select data-act="status" data-id="${b.id}">${['pendiente', 'acertada', 'fallada', 'nula'].map(s => `<option ${b.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select></div>
      <div style="margin-top:8px"><button class="small danger" data-act="del" data-id="${b.id}">Borrar</button></div>
    </details>
  </div>`;
}

function exportCsv(bets) {
  const cols = [
    ['Fecha', b => new Date(b.kickoff).toISOString().slice(0, 16).replace('T', ' ')], ['Competición', b => b.comp], ['Partido', b => b.match],
    ['Mercado', b => marketFamily(b.selKey)], ['Selección', b => b.label], ['Cuota', b => b.odds], ['Prob. modelo', b => b.prob?.toFixed(4)],
    ['Prob. casa', b => b.houseProb?.toFixed(4)], ['EV', b => b.ev?.toFixed(4)], ['Confianza', b => b.confidence], ['Stake sugerido', b => b.stake],
    ['Apostada', b => (b.placed ? 'sí' : 'no')], ['Stake real', b => b.realStake], ['Cuota real', b => b.realOdds], ['Estado', b => b.status],
    ['Resultado', b => b.result], ['Beneficio', b => b.profit], ['Cierre Pinnacle', b => b.closingOdds], ['Cierre Winamax', b => b.closingOddsBook],
    ['CLV Pinnacle', b => (b.closingOdds ? (b.odds / b.closingOdds - 1).toFixed(4) : '')], ['Motivo', b => b.summary],
  ];
  const e = v => { const s = v == null ? '' : String(v); return /[";\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  // separador ";" para que Excel en español lo abra bien
  const csv = [cols.map(c => c[0]).join(';'), ...bets.map(b => cols.map(c => e(typeof c[1](b) === 'number' ? String(c[1](b)).replace('.', ',') : c[1](b))).join(';'))].join('\n');
  download(`historial-apuestas-${new Date().toISOString().slice(0, 10)}.csv`, csv);
}

// ------------------------- Estadísticas -------------------------
function toStatEntries(bets) {
  return bets.map(b => {
    const real = mode === 'reales';
    const stake = real ? (b.realStake ?? b.stake) : b.stake;
    const odds = real ? (b.realOdds ?? b.odds) : b.odds;
    let profit = b.profit;
    if (!real && b.status !== 'pendiente') profit = b.type === 'combo' ? stake * ((b.ret ?? 1) - 1) : b.status === 'nula' ? 0 : profitFor({ w: b.w ?? 0, l: b.l ?? 0, p: 1 - (b.w ?? 0) - (b.l ?? 0) }, b.odds, stake);
    return { date: b.kickoff, settledAt: b.settledAt, competition: b.comp, selKey: b.selKey, odds, prob: b.prob, ev: b.ev, stake, profit, status: b.status, w: b.w, l: b.l, closingOdds: b.closingOdds, closingOddsBook: b.closingOddsBook };
  });
}

export async function renderStats(view) {
  const from = periodStart();
  const base = state.bets.filter(b => (b.kickoff || b.createdAt) >= from && (mode === 'reales' ? b.placed : b.recommended || b.type === 'combo'));
  const st = computeStats(toStatEntries(base), state.settings.bankroll);
  const pc = periodChips(() => renderStats(view));
  const evals = await db.all('evals');
  const sug = suggestThresholds(evals.filter(e => e.status !== 'pendiente').map(e => ({ ...e, unitProfit: e.unitProfit })), state.settings, { minBets: 40 });
  view.innerHTML = `${subtabs('s')}${pc.html}
    <div class="chips"><button class="chip ${mode === 'reales' ? 'on' : ''}" data-mode="reales">Solo apostadas de verdad</button><button class="chip ${mode === 'todas' ? 'on' : ''}" data-mode="todas">Todas las recomendaciones</button></div>
    ${base.length ? statsBlock(st, state.settings.bankroll) : `<div class="empty"><div class="big">Sin datos</div>${mode === 'reales' ? 'Marca en el historial las apuestas que hagas de verdad, o cambia a «Todas las recomendaciones».' : 'Aún no hay recomendaciones resueltas.'}</div>`}
    <div class="card"><h3>Propuesta de ajuste de umbrales</h3>${suggestionHtml(sug)}</div>`;
  pc.bind(view);
  view.querySelectorAll('[data-mode]').forEach(b => b.onclick = () => { mode = b.dataset.mode; renderStats(view); });
  const ap = view.querySelector('#applySug');
  if (ap) ap.onclick = async () => {
    if (!confirm('¿Aplicar los umbrales propuestos? Puedes volver a cambiarlos en Ajustes.')) return;
    await saveSettings({ ...state.settings, minProb: sug.best.minProb, minEV: sug.best.minEV, minOdds: sug.best.minOdds });
    toast('Umbrales actualizados'); renderStats(view);
  };
}

function suggestionHtml(sug) {
  if (!sug.enough) return `<div class="small muted">Hacen falta al menos ${sug.minBets} selecciones resueltas con cuota de Winamax ES (tienes ${sug.n}). Con menos datos cualquier ajuste sería ruido.</div>`;
  const row = r => `<tr><td>${pct(r.minProb, 0)}</td><td>${pct(r.minEV, 0)}</td><td>${num(r.minOdds)}</td><td>${r.n}</td><td class="${cls(r.yield)}">${spct(r.yield)}</td></tr>`;
  return `<div class="small">Con tus umbrales actuales: ${sug.base.n} selecciones, yield ${spct(sug.base.yield)} (stake plano).</div>
    ${sug.best ? `<div class="banner info small" style="margin-top:6px">Propuesta: prob. ≥ ${pct(sug.best.minProb, 0)}, EV ≥ ${pct(sug.best.minEV, 0)}, cuota ≥ ${num(sug.best.minOdds)} → yield ${spct(sug.best.yield)} en ${sug.best.n} selecciones. <b>Cuidado:</b> elegir el mejor de muchos umbrales sobreajusta; tómalo como pista, no como garantía.</div><button class="small sec" id="applySug">Aplicar propuesta</button>` : '<div class="small muted" style="margin-top:6px">No hay ninguna combinación claramente mejor (más de +2 puntos de yield). Mantén los umbrales.</div>'}
    <details><summary class="small">Mejores combinaciones</summary><table><tr><th>Prob.</th><th>EV</th><th>Cuota</th><th>N</th><th>Yield</th></tr>${sug.top.map(row).join('')}</table></details>`;
}

export function statsBlock(st, initial) {
  const g = list => `<table><tr><th></th><th>N</th><th>% acierto</th><th>Beneficio</th><th>Yield</th></tr>${list.map(r => `<tr><td>${esc(r.key)}</td><td>${r.settled}</td><td>${pct(r.hitRate)}</td><td class="${cls(r.profit)}">${seur(r.profit)}</td><td class="${cls(r.yield)}">${spct(r.yield)}</td></tr>`).join('')}</table>`;
  const k = (v, l, c = '') => `<div class="kpi"><div class="v ${c}">${v}</div><div class="l">${l}</div></div>`;
  const small = st.settled < 100 ? `<div class="banner warn small"><b>Muestra pequeña (${st.settled} apuestas resueltas).</b> Con menos de ~100-200 apuestas, el % de acierto y el yield dependen sobre todo de la suerte. Fíjate más en el CLV.</div>` : '';
  return `${small}<div class="kpis">
      ${k(`${st.won}/${st.lost}`, 'Aciertos / fallos')}${k(pct(st.hitRate), '% de acierto')}${k(seur(st.profit), 'Beneficio', cls(st.profit))}
      ${k(spct(st.roi), 'ROI (s/ bankroll)', cls(st.roi))}${k(spct(st.yield), 'Yield (s/ apostado)', cls(st.yield))}${k(eur(st.staked), 'Total apostado')}
      ${k(num(st.avgOdds), 'Cuota media')}${k(st.voids, 'Nulas')}${k(st.pending, 'Pendientes')}
      ${k(spct(st.clv.avg), `CLV Pinnacle (${st.clv.n})`, cls(st.clv.avg))}${k(spct(st.clvBook.avg), `CLV Winamax/casa (${st.clvBook.n})`, cls(st.clvBook.avg))}${k(pct(st.maxDrawdown), 'Caída máxima')}
      ${k(`${st.streaks.current} ${st.streaks.currentType === 'acertada' ? '✓' : st.streaks.currentType === 'fallada' ? '✗' : ''}`, 'Racha actual')}${k(st.streaks.maxWin, 'Racha máx. aciertos')}${k(st.streaks.maxLoss, 'Racha máx. fallos')}
    </div>
    <div class="card"><h3>Evolución del bankroll</h3>${lineChart(st.series, { baseline: initial })}<div class="small muted">Inicial ${eur(initial)} → actual ${eur(st.finalBankroll)}</div></div>
    <div class="card"><h3>Por competición</h3>${g(st.byCompetition)}</div>
    <div class="card"><h3>Por mercado</h3>${g(st.byMarket)}</div>
    <div class="card"><h3>Por rango de cuota</h3>${g(st.byOdds)}</div>
    <div class="card"><h3>Calibración</h3><div class="small muted">Si el modelo dice 70 %, ¿acierta cerca del 70 %? Los puntos deberían caer sobre la diagonal.</div>
      ${calibrationChart(st.calibration)}
      <table><tr><th>Rango</th><th>N</th><th>Esperado</th><th>Real</th></tr>${st.calibration.map(c => `<tr><td>${pct(c.lo, 0)}–${pct(c.hi, 0)}</td><td>${c.n}</td><td>${pct(c.expected)}</td><td class="${c.actual >= c.expected - 0.03 ? 'ok' : 'no'}">${pct(c.actual)}</td></tr>`).join('')}</table></div>
    <div class="card"><h3>CLV (closing line value)</h3><div class="small">Mide si tu cuota fue mejor que la de cierre. Un CLV positivo sostenido es la mejor señal de que el valor es real; el % de acierto a corto plazo es mucho más ruidoso.</div>
      <div class="small" style="margin-top:6px">Frente a Pinnacle: ${spct(st.clv.avg)} de media, mejor que el cierre en ${pct(st.clv.beatRate)} de ${st.clv.n} apuestas.<br>Frente a la casa: ${spct(st.clvBook.avg)} en ${st.clvBook.n} apuestas.</div></div>`;
}

// ------------------------- Backtest -------------------------
let bt = null, scen = 0;
export async function renderBacktest(view) {
  if (!bt) {
    try { bt = await (await fetch('data/backtest.json', { cache: 'no-store' })).json(); }
    catch { view.innerHTML = `${subtabs('b')}<div class="empty"><div class="big">No hay backtest</div>Ejecuta <code>npm run backtest</code> en el ordenador.</div>`; return; }
  }
  const sc = bt.scenarios[scen];
  const q = bt.modelQuality;
  view.innerHTML = `${subtabs('b')}
    <div class="banner warn small"><b>Resultados honestos.</b> Temporadas ${esc(bt.testSeasons.join(', '))} · ${esc(bt.competitions.join(' y '))}. Cuotas de apuesta: ${esc(bt.oddsSource)}. No hay cuotas históricas de Winamax, ni de Copa ni de Europa, ni de doble oportunidad o ambos marcan: el backtest solo cubre ${esc(bt.markets.join(', '))}.</div>
    <div class="chips">${bt.scenarios.map((s, i) => `<button class="chip ${i === scen ? 'on' : ''}" data-sc="${i}">${esc(s.name)}</button>`).join('')}</div>
    <div class="small muted" style="margin-bottom:8px">${esc(sc.description)} Bankroll inicial ${eur(bt.settings.bankroll)}, criterios por defecto.</div>
    ${sc.stats.settled ? statsBlock(sc.stats, bt.settings.bankroll) : '<div class="card empty"><div class="big">0 apuestas</div>Con estos criterios no habría salido ninguna apuesta.</div>'}
    <div class="card"><h3>Por temporada</h3><table><tr><th></th><th>N</th><th>% acierto</th><th>Beneficio</th><th>Yield</th><th>CLV</th></tr>${sc.perSeason.map(s => `<tr><td>${s.season}</td><td>${s.settled}</td><td>${pct(s.hitRate)}</td><td class="${cls(s.profit)}">${seur(s.profit)}</td><td class="${cls(s.yield)}">${spct(s.yield)}</td><td>${spct(s.clv)}</td></tr>`).join('')}</table></div>
    <div class="card"><h3>Calidad del modelo (1X2, menor es mejor)</h3><table><tr><th></th><th>Log-loss</th><th>Brier</th></tr>
      <tr><td>Modelo</td><td>${num(q.logLossModel, 4)}</td><td>${num(q.brierModel, 4)}</td></tr>
      <tr><td>Bet365 apertura sin margen</td><td>${num(q.logLossB365, 4)}</td><td>${num(q.brierB365, 4)}</td></tr>
      <tr><td>Pinnacle cierre sin margen (${q.nPin})</td><td>${num(q.logLossPinClose, 4)}</td><td></td></tr>
      <tr><td>Modelo en esos partidos</td><td>${num(q.logLossModelOnPin, 4)}</td><td></td></tr></table>
      <div class="small" style="margin-top:6px">El modelo por sí solo es <b>menos preciso que las casas</b>. Por eso, por defecto, la probabilidad final se apoya en Pinnacle y el modelo solo la corrige.</div>
      <div class="small muted" style="margin-top:6px">${Object.entries(bt.variants).map(([k, v]) => `${esc(k)}: ${num(v.logLoss, 4)}`).join(' · ')}</div></div>
    <div class="card"><h3>Peso de Pinnacle en la probabilidad</h3><table><tr><th>Peso</th><th>N</th><th>% acierto</th><th>Yield</th><th>CLV</th></tr>${bt.blendTable.map(r => `<tr><td>${r.weight}</td><td>${r.bets}</td><td>${pct(r.hitRate)}</td><td class="${cls(r.yield)}">${spct(r.yield)}</td><td>${spct(r.clv)}</td></tr>`).join('')}</table>
      <div class="small muted" style="margin-top:6px">Cuanto más peso tiene el mercado, menos apuestas pasan el filtro: es difícil que una casa pague un 3 % más que la cuota justa de Pinnacle en apuestas con un 65 % o más de probabilidad.</div></div>
    <div class="card"><h3>Diagnóstico: todas las apuestas con EV ≥ +3 % (modelo solo, stake plano)</h3><div class="small">${bt.evOnly.settled} apuestas · acierto ${pct(bt.evOnly.hitRate)} · yield <span class="${cls(bt.evOnly.yield)}">${spct(bt.evOnly.yield)}</span> · CLV ${spct(bt.evOnly.clv)}</div></div>
    <details class="card"><summary>Sensibilidad de umbrales (modelo solo, stake plano)</summary><table><tr><th>Prob.</th><th>EV</th><th>Cuota</th><th>N</th><th>% acierto</th><th>Yield</th></tr>${bt.sensitivity.filter(r => r.n > 0).map(r => `<tr><td>${pct(r.minProb, 0)}</td><td>${pct(r.minEV, 0)}</td><td>${num(r.minOdds, 2)}</td><td>${r.n}</td><td>${pct(r.hitRate)}</td><td class="${cls(r.yield)}">${spct(r.yield)}</td></tr>`).join('')}</table></details>
    <div class="small muted">Generado el ${fmtDay(Date.parse(bt.generatedAt))}. ${bt.candidatesEvaluated} selecciones evaluadas.</div>`;
  view.querySelectorAll('[data-sc]').forEach(b => b.onclick = () => { scen = Number(b.dataset.sc); renderBacktest(view); });
}
