import { state, fixtureById, evaluate, marketOddsFor, setOdds, finalProb, effectiveConfidence, recommendations } from '../engine.js';
import { esc, pct, num, fmtDate, fmtDay, formStrip, toast, friendly, valueTag, compIcon } from '../ui.js';
import { allMarkets, selectionInfo } from '../../shared/markets.js';
import { parseOdds } from '../../shared/odds.js';
import { readOddsFromImage } from '../ocr.js';

let filter = { when: 'semana', comp: 'todas' };

function banners() {
  const out = [];
  if (state.error) out.push(`<div class="banner warn">${esc(state.error)}</div>`);
  if (state.meta?.demo) out.push('<div class="banner bad"><b>MODO DEMO</b></div>');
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
    ${list.length ? list.map(f => card(f, recoIds.has(f.id))).join('') : `<div class="empty"><div class="big">No hay partidos</div>${state.fixtures.length ? 'Prueba con «Todos».' : ''}</div>`}`;
  view.querySelectorAll('[data-f]').forEach(b => b.onclick = () => { filter[b.dataset.f] = b.dataset.v; renderMatches(view); });
}

function card(f, isReco) {
  const p = k => f.selections.find(s => s.k === k);
  const h = p('1X2:H'), d = p('1X2:D'), a = p('1X2:A');
  const fp = s => s ? Math.round(finalProb(s).prob * 100) : null;
  return `<a class="card mcard" href="#/partido/${encodeURIComponent(f.id)}">
    <div class="meta"><span>${compIcon(f.comp)} ${esc(f.comp)}</span><span class="sp"></span>${isReco ? '<span class="val good">⭐ Valor</span>' : ''}<span>${fmtDate(f.kickoff)}</span></div>
    ${h ? `<div class="tline"><span>${esc(f.homeName)}</span><span class="p" style="color:var(--accent)">${fp(h)}%</span></div>
      <div class="tline" style="margin-top:2px"><span>${esc(f.awayName)}</span><span class="p" style="color:var(--accent2)">${fp(a)}%</span></div>
      <div class="probbar"><span style="width:${fp(h)}%"></span><span style="width:${fp(d)}%"></span><span style="width:${fp(a)}%"></span></div>
      <div class="tiny muted" style="text-align:center;margin-top:3px">Empate ${fp(d)}%</div>`
      : `<div class="tline"><span>${esc(f.homeName)}</span></div><div class="tline" style="margin-top:2px"><span>${esc(f.awayName)}</span></div><div class="tiny muted" style="margin-top:4px">Sin datos suficientes</div>`}
  </a>`;
}

// ------------------------- Ficha del partido -------------------------
let ocrMarket = '1X2';
let grp = 'res';
let lastMatchId = null;
const GROUPS = [
  { id: 'res', name: '🏁 Resultado', test: m => ['1X2', 'DC', 'DNB'].includes(m.market) },
  { id: 'goles', name: '⚽ Goles', test: m => /^(OU|BTTS|TG|WTN)/.test(m.market) },
  { id: 'desc', name: '⏱️ Descanso', test: m => m.kind === 'ht' },
  { id: 'cor', name: '🚩 Córners', test: m => m.kind === 'corners', weak: true },
  { id: 'tar', name: '🟨 Tarjetas', test: m => m.kind === 'cards', weak: true },
  { id: 'exa', name: '🎯 Exacto', test: m => m.market === 'CS' },
];

export function renderMatch(view, id) {
  const f = fixtureById(id);
  if (!f) { view.innerHTML = '<div class="empty"><div class="big">Partido no encontrado</div><a href="#/partidos">Volver</a></div>'; return; }
  const started = f.kickoff <= Date.now();
  const vals = state.odds[f.id]?.values || {};
  const has = m => m.selections.some(s => f.selections.some(x => x.k === s.key));
  const groups = GROUPS.filter(g => allMarkets().some(m => g.test(m) && has(m)));
  if (!groups.some(g => g.id === grp)) grp = 'res';
  const G = GROUPS.find(g => g.id === grp);
  const markets = allMarkets().filter(m => G.test(m) && has(m));
  const ahMarkets = grp !== 'res' ? [] : allMarkets().filter(m => m.market.startsWith('AH')).filter(m => {
    const s = f.selections.find(x => x.k === m.selections[0].key);
    const p = s ? finalProb(s).prob : 0;
    return (p > 0.2 && p < 0.8) || m.selections.some(x => vals[x.key] || f.selections.find(y => y.k === x.key)?.ref?.wfr);
  });
  const scrollY = lastMatchId === id ? window.scrollY : 0;
  lastMatchId = id;
  const P = k => { const s = f.selections.find(x => x.k === k); return s ? finalProb(s).prob : null; };
  const x3 = [['1X2:H', f.homeName], ['1X2:D', 'Empate'], ['1X2:A', f.awayName]].map(([k, l]) => ({ k, l, p: P(k) }));
  const best = Math.max(...x3.map(x => x.p || 0));
  view.innerHTML = `${banners()}
    <a href="#/partidos" class="small" style="text-decoration:none">← Partidos</a>
    <div class="card" style="margin-top:8px">
      <div class="meta row small muted"><span>${compIcon(f.comp)} ${esc(f.comp)}</span><span class="sp"></span><span>${fmtDate(f.kickoff)}</span></div>
      <div class="teamsbig"><div class="tn">${esc(f.homeName)}</div><div class="vs">VS</div><div class="tn">${esc(f.awayName)}</div></div>
      ${x3[0].p != null ? `<div class="x3">${x3.map(x => `<div class="${x.p === best ? 'top' : ''}"><div class="v">${Math.round(x.p * 100)}%</div><div class="l">${esc(x.k === '1X2:D' ? 'Empate' : 'Gana ' + x.l)}</div></div>`).join('')}</div>` : ''}
      ${f.goals ? `<div class="x3" style="margin-top:6px">
        <div><div class="v" style="font-size:16px">${f.topScores?.[0]?.s ?? '—'}</div><div class="l">Resultado más probable</div></div>
        <div><div class="v" style="font-size:16px">${num(f.goals.lh + f.goals.la, 1)}</div><div class="l">Goles esperados</div></div>
        <div><div class="v" style="font-size:16px">${{ alta: '●●●', media: '●●○', baja: '●○○' }[f.confidence] || '○○○'}</div><div class="l">Datos</div></div></div>
        ${f.corners || f.cards ? `<div class="x3" style="margin-top:6px">
        <div><div class="v" style="font-size:16px">${f.corners ? num(f.corners.lh + f.corners.la, 1) : '—'}</div><div class="l">🚩 Córners</div></div>
        <div><div class="v" style="font-size:16px">${f.cards ? num(f.cards.lh + f.cards.la, 1) : '—'}</div><div class="l">🟨 Tarjetas</div></div>
        <div><div class="v" style="font-size:16px">${P('HTOU:0.5:O') != null ? Math.round(P('HTOU:0.5:O') * 100) + '%' : '—'}</div><div class="l">Gol 1.ª parte</div></div></div>` : ''}`
        : `<div class="small muted" style="margin-top:8px;text-align:center">${f.mode === 'market' ? 'Rival sin datos: probabilidades de Pinnacle' : 'Sin datos suficientes'}</div>`}
      ${f.rotation?.home || f.rotation?.away ? `<div class="small" style="margin-top:8px">🔄 Puede rotar: ${[f.rotation.home && esc(f.homeName), f.rotation.away && esc(f.awayName)].filter(Boolean).join(' y ')}</div>` : ''}
    </div>

    ${f.selections.length ? `<div class="card">
      <div class="row"><h3 class="sp" style="margin:0">💰 Apuestas</h3>
        <label class="btn sec small">📷 Captura<input type="file" accept="image/*" id="ocrFile" hidden></label></div>
      <div class="row small muted" style="margin-top:6px"><span>Leer:</span><select id="ocrMarket" style="flex:1">${[...markets, ...ahMarkets].map(m => `<option value="${esc(m.market)}" ${m.market === ocrMarket ? 'selected' : ''}>${esc(m.label)}</option>`).join('')}</select></div>
      <div id="ocrStatus" class="small muted"></div>
      <div class="chips wrap" style="margin-top:10px">${groups.map(g => `<button class="chip ${g.id === grp ? 'on' : ''}" data-grp="${g.id}">${g.name}</button>`).join('')}</div>
      ${G.weak ? '<div class="small muted" style="margin-bottom:4px">📉 Solo estimación de la app (fiabilidad baja)</div>' : ''}
      ${grp === 'exa' ? scoreGrid(f) : `<div class="mrow h"><span>Apuesta</span><span>Prob.</span><span>Mínima</span><span>Winamax</span></div>
      ${markets.map(m => marketTable(f, m, vals)).join('')}
      ${ahMarkets.length ? `<details><summary class="small">Hándicap</summary>${ahMarkets.map(m => marketTable(f, m, vals)).join('')}</details>` : ''}`}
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
  view.querySelectorAll('[data-grp]').forEach(b => b.onclick = () => { grp = b.dataset.grp; const m = allMarkets().find(x => GROUPS.find(g => g.id === grp).test(x)); if (m) ocrMarket = m.market; renderMatch(view, id); });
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
    const odds = v || s.ref?.wfr;
    let res = '';
    if (odds) {
      const e = evaluate(f, s, odds, v ? marketOddsFor(f.id, m.market) : null);
      res = `<div class="res">${e.ok && v ? '<span class="val good">⭐ Recomendada</span> ' : ''}${valueTag(e.ev, state.settings.minEV)}${v ? '' : ' <span class="tiny muted">con Winamax FR ' + num(s.ref.wfr) + '</span>'}</div>`;
    }
    return `<div class="mrow"><span>${esc(friendly(f, s.k))}</span><b>${Math.round(fp.prob * 100)}%</b><span>${num(1 / fp.prob)}</span>
      <input class="odds" inputmode="decimal" data-k="${esc(s.k)}" value="${v ? String(v).replace('.', ',') : ''}" placeholder="${s.ref?.wfr ? num(s.ref.wfr) : '—'}">${res}</div>`;
  }).join('');
  return `<div class="mk-title">${esc(m.label)}</div>${rows}`;
}

// Resultado exacto: cuadrícula con la probabilidad de cada marcador.
function scoreGrid(f) {
  const P = k => { const s = f.selections.find(x => x.k === k); return s ? finalProb(s).prob : 0; };
  const max = Math.max(...[0, 1, 2, 3].flatMap(h => [0, 1, 2, 3].map(a => P(`CS:${h}-${a}`))));
  let html = `<div style="display:grid;grid-template-columns:auto repeat(4,1fr);gap:4px;margin-top:6px;text-align:center;font-size:12px">
    <div></div>${[0, 1, 2, 3].map(a => `<div class="muted">${esc(f.awayName.slice(0, 10))} ${a}</div>`).join('')}`;
  for (let h = 0; h <= 3; h++) {
    html += `<div class="muted" style="text-align:right;align-self:center">${esc(f.homeName.slice(0, 10))} ${h}</div>`;
    for (let a = 0; a <= 3; a++) {
      const p = P(`CS:${h}-${a}`);
      html += `<div style="border-radius:8px;padding:7px 2px;background:color-mix(in srgb, var(--accent) ${Math.round(8 + 60 * p / max)}%, var(--bg3))"><b>${Math.round(p * 100)}%</b><div class="tiny">${num(1 / Math.max(p, 0.001), 1)}</div></div>`;
    }
  }
  return html + '</div><div class="tiny muted" style="margin-top:6px">Debajo de cada % va la cuota mínima.</div>';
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
  const st = s => s ? `${s.pos}º` : '';
  const strip = (name, fm, s) => `<div class="row" style="padding:6px 0"><b class="sp">${esc(name)} <span class="muted small">${st(s)}</span></b>${formStrip((fm.all || []).slice(0, 5))}</div>`;
  return `<div class="card"><h3>📈 Últimos 5 partidos</h3>
    ${strip(f.homeName, f.form.home, f.standing?.home)}${strip(f.awayName, f.form.away, f.standing?.away)}
    <div class="tiny muted">V = victoria · E = empate · D = derrota</div>
    <details style="margin:6px 0 0"><summary class="small">Estadísticas</summary>${team(f.homeName, f.form.home)}${team(f.awayName, f.form.away)}</details></div>`;
}

function h2hBlock(f) {
  if (!f.h2h?.length) return '';
  return `<div class="card"><h3>⚔️ Entre ellos</h3><table>${f.h2h.slice(0, 5).map(m => `<tr><td class="small muted">${fmtDay(m.d)}</td><td>${esc(m.home)}</td><td style="text-align:center"><b>${m.hg}-${m.ag}</b></td><td>${esc(m.away)}</td></tr>`).join('')}</table></div>`;
}

function injuriesBlock(f) {
  const inj = f.injuries, lu = f.lineups;
  if (!inj?.fetched && !lu) return '';
  const list = l => l?.length ? l.map(i => `<div class="small">${/Questionable/i.test(i.type) ? '❓' : '❌'} ${esc(i.player)}</div>`).join('') : '<div class="small muted">Ninguna</div>';
  return `<div class="card"><h3>🚑 Bajas</h3>
    ${inj?.fetched ? `<div class="grid2"><div><b>${esc(f.homeName)}</b>${list(inj.home)}</div><div><b>${esc(f.awayName)}</b>${list(inj.away)}</div></div>` : ''}
    ${lu ? `<div class="grid2" style="margin-top:8px"><div><b>XI ${esc(lu.home?.formation || '')}</b><div class="tiny">${esc((lu.home?.xi || []).join(', '))}</div></div><div><b>XI ${esc(lu.away?.formation || '')}</b><div class="tiny">${esc((lu.away?.xi || []).join(', '))}</div></div></div>` : ''}
  </div>`;
}

function refBlock(f) {
  const r = f.referee;
  if (!r) return '';
  return `<div class="card"><h3>🟨 Árbitro: ${esc(r.name)}</h3>${r.matches ? `<div class="small muted">${num(r.cardsAvg, 1)} tarjetas y ${num(r.pensAvg, 2)} penaltis por partido</div>` : ''}</div>`;
}
