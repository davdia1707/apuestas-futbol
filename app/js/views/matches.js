import { state, fixtureById, evaluate, marketOddsFor, setOdds, finalProb, effectiveConfidence, recommendations } from '../engine.js';
import { esc, pct, spct, num, fmtDate, fmtDay, confBadge, formStrip, toast } from '../ui.js';
import { allMarkets, selectionInfo } from '../../shared/markets.js';
import { parseOdds } from '../../shared/odds.js';
import { readOddsFromImage } from '../ocr.js';

let filter = { when: 'semana', comp: 'todas' };

function banners() {
  const out = [];
  if (state.error) out.push(`<div class="banner warn">${esc(state.error)}</div>`);
  if (state.meta?.demo) out.push('<div class="banner bad"><b>MODO DEMO.</b> Son partidos reales ya jugados con la fecha cambiada, solo para probar la app. No apuestes con esto.</div>');
  return out.join('');
}

function inRange(ts) {
  const d0 = new Date(); d0.setHours(0, 0, 0, 0);
  const day = Math.floor((ts - d0) / 86400000);
  if (filter.when === 'hoy') return day === 0;
  if (filter.when === 'manana') return day === 1;
  if (filter.when === 'semana') return day <= 7;
  return true;
}

export function renderMatches(view) {
  const comps = [...new Set(state.fixtures.map(f => f.comp))];
  const recoIds = new Set(recommendations().top.map(x => x.fx.id));
  const list = state.fixtures.filter(f => f.kickoff > Date.now() - 2 * 3600000 && inRange(f.kickoff) && (filter.comp === 'todas' || f.comp === filter.comp));
  const chip = (k, v, label) => `<button class="chip ${filter[k] === v ? 'on' : ''}" data-f="${k}" data-v="${esc(v)}">${esc(label)}</button>`;
  view.innerHTML = `${banners()}
    <div class="chips">${chip('when', 'hoy', 'Hoy')}${chip('when', 'manana', 'Mañana')}${chip('when', 'semana', 'Esta semana')}${chip('when', 'todos', 'Todos')}</div>
    <div class="chips">${chip('comp', 'todas', 'Todas')}${comps.map(c => chip('comp', c, c)).join('')}</div>
    ${list.length ? list.map(f => card(f, recoIds.has(f.id))).join('') : `<div class="empty"><div class="big">No hay partidos en este filtro</div>${state.fixtures.length ? 'Prueba con «Todos».' : 'El calendario aún no está publicado o el pipeline no se ha ejecutado.'}</div>`}`;
  view.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filter[b.dataset.f] = b.dataset.v; renderMatches(view); });
}

function card(f, isReco) {
  const p = k => f.selections.find(s => s.k === k);
  const h = p('1X2:H'), d = p('1X2:D'), a = p('1X2:A');
  const fp = s => s ? finalProb(s).prob : null;
  const hasES = Object.keys(state.odds[f.id]?.values || {}).length > 0;
  return `<a class="card match" href="#/partido/${encodeURIComponent(f.id)}">
    <div class="row small muted"><span class="badge">${esc(f.comp)}</span><span>${fmtDate(f.kickoff)}</span><span class="sp"></span>
      ${isReco ? '<span class="badge good">★ Recomendada</span>' : ''}${f.importance?.level !== 'Normal' && f.importance ? `<span class="badge warn">Importancia ${esc(f.importance.level.toLowerCase())}</span>` : ''}</div>
    <div class="row" style="margin-top:6px"><span class="teams sp">${esc(f.homeName)} <span class="muted">vs</span> ${esc(f.awayName)}</span></div>
    ${h ? `<div class="row small" style="margin-top:4px"><span>1: <b>${pct(fp(h), 0)}</b></span><span>X: <b>${pct(fp(d), 0)}</b></span><span>2: <b>${pct(fp(a), 0)}</b></span><span class="sp"></span>
      ${f.hasSharp ? '<span class="badge info">Pinnacle</span>' : ''}${hasES ? '<span class="badge good">Cuotas ES</span>' : ''}</div>
      <div class="probbar"><span style="width:${fp(h) * 100}%"></span><span style="width:${fp(d) * 100}%"></span><span style="width:${fp(a) * 100}%"></span></div>`
      : `<div class="small muted" style="margin-top:4px">${esc(f.reason || 'Sin predicción')}</div>`}
  </a>`;
}

// ------------------------- Ficha del partido -------------------------
let ocrMarket = '1X2';

export function renderMatch(view, id) {
  const f = fixtureById(id);
  if (!f) { view.innerHTML = '<div class="empty"><div class="big">Partido no encontrado</div><a href="#/partidos">Volver</a></div>'; return; }
  const started = f.kickoff <= Date.now();
  const vals = state.odds[f.id]?.values || {};
  const markets = allMarkets().filter(m => !m.market.startsWith('AH'));
  const ahMarkets = allMarkets().filter(m => m.market.startsWith('AH')).filter(m => {
    const s = f.selections.find(x => x.k === m.selections[0].key);
    const p = s ? finalProb(s).prob : 0;
    return (p > 0.2 && p < 0.8) || m.selections.some(x => vals[x.key] || f.selections.find(y => y.k === x.key)?.ref?.wfr);
  });
  const scrollY = window.scrollY;
  view.innerHTML = `${banners()}
    <a href="#/partidos" class="small">← Partidos</a>
    <div class="card" style="margin-top:8px">
      <div class="row small muted"><span class="badge">${esc(f.comp)}</span><span>${fmtDate(f.kickoff)}</span>${f.round ? `<span>${esc(f.round)}</span>` : ''}</div>
      <h3 style="margin-top:6px;font-size:18px">${esc(f.homeName)} vs ${esc(f.awayName)}</h3>
      ${f.venue ? `<div class="small muted">${esc(f.venue)}</div>` : ''}
      <div class="row wrap" style="margin-top:8px">${f.confidence ? confBadge(f.confidence) : ''}
        ${f.mode === 'elo' ? '<span class="badge warn">Solo ELO (rival fuera de LaLiga/Segunda)</span>' : ''}
        ${f.mode === 'market' ? '<span class="badge warn">Sin datos del rival: probabilidades de Pinnacle</span>' : ''}
        ${f.hasSharp ? '<span class="badge info">Con referencia Pinnacle</span>' : '<span class="badge warn">Sin referencia Pinnacle</span>'}
        ${f.importance ? `<span class="badge">Importancia: ${esc(f.importance.level)}${f.importance.why ? ' · ' + esc(f.importance.why) : ''}</span>` : ''}</div>
      ${f.goals ? `<div class="grid2" style="margin-top:10px">
        <div>Goles esperados: <b>${num(f.goals.lh)} – ${num(f.goals.la)}</b></div>
        <div>Marcadores más probables: ${f.topScores.slice(0, 3).map(s => `${s.s} (${pct(s.p, 0)})`).join(', ')}</div>
        ${f.eloInfo ? `<div>ELO (${esc(f.eloInfo.scale)}): ${f.eloInfo.home} vs ${f.eloInfo.away}</div>` : ''}
        <div>Descanso: ${f.rest?.home ?? '—'} / ${f.rest?.away ?? '—'} días</div></div>` : `<div class="banner warn" style="margin-top:8px">${esc(f.reason || '')}</div>`}
      ${f.notes?.length ? `<div class="small muted" style="margin-top:6px">Ajustes aplicados: ${esc(f.notes.join('; '))}</div>` : ''}
      ${f.rotation?.home || f.rotation?.away ? `<div class="small" style="margin-top:4px">⚠ Posibles rotaciones: ${[f.rotation.home && `${esc(f.homeName)} juega ${esc(f.rotation.home)} en ≤3 días`, f.rotation.away && `${esc(f.awayName)} juega ${esc(f.rotation.away)} en ≤3 días`].filter(Boolean).join('; ')}</div>` : ''}
    </div>

    ${f.selections.length ? `<div class="card">
      <h3>Cuotas de Winamax España</h3>
      <div class="small muted">Escribe la cuota que ves en Winamax ES (o usa una captura). La app calcula al momento el EV y si cumple los criterios. ${started ? '<b>El partido ya ha empezado: no se guardan recomendaciones.</b>' : ''}</div>
      <div class="row wrap" style="margin:8px 0">
        <select id="ocrMarket">${[...markets, ...ahMarkets].map(m => `<option value="${esc(m.market)}" ${m.market === ocrMarket ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select>
        <label class="btn sec small">📷 Leer captura<input type="file" accept="image/*" id="ocrFile" hidden></label>
        <span id="ocrStatus" class="small muted"></span>
      </div>
      ${markets.map(m => marketTable(f, m, vals)).join('')}
      <details><summary>Hándicap asiático (${ahMarkets.length} líneas)</summary>${ahMarkets.map(m => marketTable(f, m, vals)).join('')}</details>
      <div class="tiny muted">Final = ${Math.round(state.settings.marketBlend * 100)} % Pinnacle sin margen + ${Math.round((1 - state.settings.marketBlend) * 100)} % modelo (si hay Pinnacle). Justa = 1 / prob. final. Ref.: Winamax FR / Pinnacle.</div>
    </div>` : ''}

    ${formBlock(f)}
    ${h2hBlock(f)}
    ${injuriesBlock(f)}
    ${refBlock(f)}`;
  window.scrollTo(0, scrollY);

  view.querySelectorAll('input.odds').forEach(inp => {
    inp.onchange = async () => {
      const v = parseOdds(inp.value);
      if (inp.value && !v) { toast('Cuota no válida'); return; }
      const added = await setOdds(f.id, { [inp.dataset.k]: v ?? 0 });
      if (added && !started) toast('★ Nueva recomendación guardada en el historial');
      renderMatch(view, id);
    };
  });
  const sel = view.querySelector('#ocrMarket');
  if (sel) sel.onchange = () => { ocrMarket = sel.value; };
  const file = view.querySelector('#ocrFile');
  if (file) file.onchange = async () => {
    const st = view.querySelector('#ocrStatus');
    const m = [...markets, ...ahMarkets].find(x => x.market === ocrMarket);
    try {
      st.textContent = 'Leyendo la imagen… (la primera vez tarda más)';
      const nums = await readOddsFromImage(file.files[0], p => { st.textContent = `Leyendo… ${Math.round(p * 100)} %`; });
      if (!nums.length) { st.textContent = 'No se han encontrado cuotas en la imagen.'; return; }
      const values = {};
      m.selections.forEach((s, i) => { if (nums[i]) values[s.key] = nums[i]; });
      st.textContent = `Detectadas: ${nums.slice(0, 8).join(' · ')}. Asignadas en orden a ${m.label}. ¡Revísalas!`;
      await setOdds(f.id, values, 'ocr');
      renderMatch(view, id);
      toast('Cuotas leídas. Revisa que sean correctas.');
    } catch (e) { st.textContent = 'Error del OCR: ' + e.message; }
  };
}

function marketTable(f, m, vals) {
  const rows = m.selections.map(sd => {
    const s = f.selections.find(x => x.k === sd.key);
    if (!s) return '';
    const fp = finalProb(s);
    const v = vals[s.k];
    let res = '<td></td><td></td>';
    if (v) {
      const e = evaluate(f, s, v, marketOddsFor(f.id, m.market));
      const why = Object.entries(e.checks).filter(([, ok]) => !ok).map(([k]) => ({ prob: 'prob.', ev: 'EV', odds: 'cuota', confidence: 'confianza' }[k])).join(', ');
      res = `<td class="${e.ev >= 0 ? 'ok' : 'no'}">${spct(e.ev)}</td><td title="${esc(why ? 'No cumple: ' + why : 'Cumple todos los criterios')}">${e.ok ? '✅' : `<span class="tiny muted">${esc(why)}</span>`}</td>`;
    }
    const ref = [s.ref?.wfr && num(s.ref.wfr), s.ref?.pin && num(s.ref.pin)].filter(Boolean).join(' / ') || (s.ref?.b365 ? `B365 ${num(s.ref.b365)}` : '—');
    return `<tr><td>${esc(sd.label)}</td><td>${pct(s.pm, 0)}</td><td>${s.ps != null ? pct(s.ps, 0) : '—'}</td><td><b>${pct(fp.prob, 1)}</b></td><td>${num(1 / fp.prob)}</td><td class="tiny">${ref}</td>
      <td><input class="odds" inputmode="decimal" data-k="${esc(s.k)}" value="${v ? String(v).replace('.', ',') : ''}" placeholder="—"></td>${res}</tr>`;
  }).join('');
  return `<div class="mk-title">${esc(m.label)}</div><div class="tscroll"><table class="otable"><tr><th></th><th>Modelo</th><th>Pinn.</th><th>Final</th><th>Justa</th><th>Ref.</th><th>Winamax ES</th><th>EV</th><th></th></tr>${rows}</table></div>`;
}

function avg(list, k) { const v = list.map(x => x[k]).filter(x => x != null); return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null; }

function formBlock(f) {
  if (!f.form) return '';
  const team = (name, fm) => {
    const all = fm.all || [];
    const realXg = all.some(x => x.real);
    return `<div style="margin-bottom:10px"><b>${esc(name)}</b>
      <div class="row small" style="margin-top:4px">Últimos ${all.length}: ${formStrip(all)}</div>
      <div class="row small">Casa: ${formStrip(fm.home || [])} <span class="sp"></span> Fuera: ${formStrip(fm.away || [])}</div>
      <table style="margin-top:4px"><tr><th>Media últ. ${all.length}</th><th>Goles</th><th>${realXg ? 'xG' : 'xG aprox.'}</th><th>Tiros</th><th>A puerta</th><th>Córners</th><th>Tarjetas</th></tr>
      <tr><td>A favor</td><td>${num(avg(all, 'gf'), 1)}</td><td>${num(avg(all, 'xgf'), 2)}</td><td>${num(avg(all, 'sh'), 1)}</td><td>${num(avg(all, 'sot'), 1)}</td><td>${num(avg(all, 'co'), 1)}</td><td>${num(avg(all, 'ca'), 1)}</td></tr>
      <tr><td>En contra</td><td>${num(avg(all, 'ga'), 1)}</td><td>${num(avg(all, 'xga'), 2)}</td><td colspan="4"></td></tr></table></div>`;
  };
  const st = s => s ? `${s.pos}º · ${s.pts} pts (${s.pj} PJ)` : '—';
  return `<div class="card"><h3>Forma reciente (solo liga)</h3>
    ${f.standing?.home || f.standing?.away ? `<div class="small muted" style="margin-bottom:6px">Clasificación: ${esc(f.homeName)} ${st(f.standing.home)} · ${esc(f.awayName)} ${st(f.standing.away)}</div>` : ''}
    ${team(f.homeName, f.form.home)}${team(f.awayName, f.form.away)}
    <div class="tiny muted">"xG aprox." se calcula a partir de tiros y tiros a puerta (football-data.co.uk no publica xG). Con API-Football se usa el xG real cuando está disponible.</div></div>`;
}

function h2hBlock(f) {
  if (!f.h2h?.length) return '<div class="card"><h3>Enfrentamientos directos</h3><div class="small muted">Sin enfrentamientos en liga en los datos disponibles.</div></div>';
  return `<div class="card"><h3>Enfrentamientos directos (liga)</h3><table>${f.h2h.map(m => `<tr><td>${fmtDay(m.d)}</td><td>${esc(m.home)}</td><td style="text-align:center"><b>${m.hg}-${m.ag}</b></td><td>${esc(m.away)}</td></tr>`).join('')}</table></div>`;
}

function injuriesBlock(f) {
  const inj = f.injuries;
  const list = l => l?.length ? l.map(i => `<div class="small">${/Questionable/i.test(i.type) ? '❓' : '❌'} ${esc(i.player)} <span class="muted">${esc(i.reason || '')}</span></div>`).join('') : '<div class="small muted">Ninguna registrada</div>';
  const lu = f.lineups;
  return `<div class="card"><h3>Bajas y alineaciones</h3>
    ${!inj?.fetched ? '<div class="small muted">No consultadas (requiere API-Football; se consultan en las 48 h previas).</div>' : `<div class="grid2"><div><b>${esc(f.homeName)}</b>${list(inj.home)}</div><div><b>${esc(f.awayName)}</b>${list(inj.away)}</div></div>`}
    ${lu ? `<div class="grid2" style="margin-top:8px"><div><b>XI ${esc(lu.home?.formation || '')}</b><div class="tiny">${esc((lu.home?.xi || []).join(', '))}</div></div><div><b>XI ${esc(lu.away?.formation || '')}</b><div class="tiny">${esc((lu.away?.xi || []).join(', '))}</div></div></div>` : '<div class="tiny muted" style="margin-top:6px">Alineación oficial: se publica ~40-60 min antes. No hay fuente fiable de alineaciones probables.</div>'}
  </div>`;
}

function refBlock(f) {
  const r = f.referee;
  return `<div class="card"><h3>Árbitro</h3>${r ? `<div>${esc(r.name)}</div>${r.matches ? `<div class="small muted">${r.matches} partidos registrados · ${num(r.cardsAvg, 1)} tarjetas/partido · ${num(r.pensAvg, 2)} penaltis/partido</div>` : '<div class="small muted">Sin estadísticas aún (se acumulan con los partidos que procesa la app).</div>'}` : '<div class="small muted">No disponible (lo da API-Football cuando se designa).</div>'}</div>`;
}
