import { state, saveSettings, loadAll } from '../engine.js';
import { db } from '../db.js';
import { esc, eur, fmtDate, toast, download } from '../ui.js';
import { DEFAULT_SETTINGS } from '../../shared/criteria.js';
import { subscribePush, currentSubscription, pushSupported, enableLocalNotifications } from '../notify.js';

const FIELDS = [
  ['bankroll', 'Bankroll inicial (€)', 'Sobre él se calcula el stake. El bankroll actual suma el beneficio de las apuestas marcadas como apostadas.', 1, '€'],
  ['minProb', 'Probabilidad mínima', 'Probabilidad final mínima para recomendar.', 100, '%'],
  ['minEV', 'EV mínimo', 'Valor esperado mínimo.', 100, '%'],
  ['minOdds', 'Cuota mínima', 'Por debajo no compensa.', 1, ''],
  ['kellyMult', 'Fracción de Kelly', '0,25 = ¼ de Kelly.', 1, ''],
  ['maxStakePct', 'Stake máximo', 'Tope por apuesta sobre el bankroll.', 100, '%'],
  ['dailyLossPct', 'Límite de pérdidas diario', 'Sobre el bankroll inicial.', 100, '%'],
  ['weeklyLossPct', 'Límite de pérdidas semanal', 'Sobre el bankroll inicial.', 100, '%'],
  ['marketBlend', 'Peso de Pinnacle', 'Parte de la probabilidad final que viene de Pinnacle sin margen (0–100 %). El backtest muestra que el modelo solo pierde frente al mercado.', 100, '%'],
];

export async function renderSettings(view) {
  const s = state.settings;
  const sub = await currentSubscription().catch(() => null);
  const meta = state.meta;
  const theme = JSON.parse(localStorage.getItem('theme') || '"auto"');
  view.innerHTML = `
    <div class="card"><h3>Criterios y dinero</h3>
      ${FIELDS.map(([k, l, hint, mult, unit]) => `<div class="field"><label>${esc(l)}<span class="hint">${esc(hint)}</span></label>
        <span class="row"><input type="number" step="any" data-k="${k}" data-mult="${mult}" value="${+(s[k] * mult).toFixed(4)}"> <span class="small muted">${unit}</span></span></div>`).join('')}
      <div class="field"><label>Confianza mínima</label><select data-k="minConfidence">${['baja', 'media', 'alta'].map(c => `<option ${s.minConfidence === c ? 'selected' : ''}>${c}</option>`).join('')}</select></div>
      <div class="field"><label>Exigir referencia de Pinnacle<span class="hint">Sin ella la confianza baja a "baja". Recomendado: sí.</span></label><input type="checkbox" data-k="requireSharp" ${s.requireSharp ? 'checked' : ''}></div>
      <div class="field"><label>Una apuesta por partido<span class="hint">Evita apostar varias selecciones correlacionadas del mismo partido.</span></label><input type="checkbox" data-k="onePerMatch" ${s.onePerMatch ? 'checked' : ''}></div>
      <div class="row" style="margin-top:10px"><button id="save">Guardar</button><button class="sec" id="reset">Valores por defecto</button></div>
    </div>

    <div class="card"><h3>Apariencia</h3>
      <div class="field"><label>Tema</label><select id="theme">${[['auto', 'Automático'], ['dark', 'Oscuro'], ['light', 'Claro']].map(([v, l]) => `<option value="${v}" ${theme === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div>

    <div class="card"><h3>Notificaciones</h3>
      ${pushSupported() ? `<div class="small">Para recibir avisos con la app cerrada: pulsa «Activar», copia el texto y pégalo en el secreto <code>PUSH_SUBSCRIPTION</code> de GitHub (ver guía).</div>
        <div class="row" style="margin:8px 0"><button class="small" id="push">${sub ? 'Volver a mostrar suscripción' : 'Activar notificaciones'}</button><button class="small sec" id="local">Solo avisos locales</button></div>
        <textarea id="subText" readonly placeholder="Aquí aparecerá tu suscripción">${esc(sub || '')}</textarea>
        <button class="small sec" id="copy">Copiar</button>` : '<div class="small muted">Este navegador no admite notificaciones push. En Android, abre la app en Chrome e instálala en la pantalla de inicio.</div>'}
    </div>

    <div class="card"><h3>Datos y copias</h3>
      <div class="small muted">Tu historial se guarda solo en este móvil. Exporta una copia de vez en cuando.</div>
      <div class="row wrap" style="margin-top:8px"><button class="small sec" id="backup">Exportar copia (JSON)</button>
        <label class="btn small sec">Importar copia<input type="file" id="restore" accept="application/json" hidden></label>
        <button class="small danger" id="wipe">Borrar todo</button></div>
    </div>

    <div class="card"><h3>Estado del servidor</h3>
      ${meta ? `<div class="small">Última actualización: <b>${fmtDate(meta.generatedAt)}</b>${meta.demo ? ' · <b>MODO DEMO</b>' : ''}</div>
        <div class="small">Modelo: ${meta.model?.matches} partidos · ventaja local ×${meta.model?.home} · partidos con xG real: ${meta.model?.realXgMatches ?? 0}</div>
        <div class="small">Fuentes: ${Object.entries(meta.sources || {}).map(([k, v]) => `${esc(k)} ${v.ok ? '✓' : '✗'}`).join(' · ') || '—'}</div>
        ${meta.sources?.oddsApi ? `<div class="small">The Odds API: ${esc(meta.sources.oddsApi.remaining ?? '?')} créditos restantes</div>` : ''}
        ${meta.apiFootball ? `<div class="small">API-Football: ${esc(meta.apiFootball.remaining ?? '?')} peticiones restantes hoy</div>` : ''}
        ${(meta.warnings || []).length ? `<div class="banner warn small" style="margin-top:6px">${meta.warnings.map(esc).join('<br>')}</div>` : ''}` : '<div class="small muted">Sin datos del servidor.</div>'}
    </div>

    <div class="card small muted">
      <b>Juego responsable.</b> Solo mayores de 18 años. Ningún modelo garantiza beneficios: el backtest de este es negativo si se usa sin referencia de mercado. Las ganancias se declaran en el IRPF. Si el juego deja de ser un entretenimiento, pide ayuda: <a href="https://www.jugarbien.es" target="_blank" rel="noopener">jugarbien.es</a>, teléfono 900 200 225 (FEJAR).
    </div>`;

  view.querySelector('#save').onclick = async () => {
    const ns = { ...state.settings };
    view.querySelectorAll('[data-k]').forEach(el => {
      const k = el.dataset.k;
      if (el.type === 'checkbox') ns[k] = el.checked;
      else if (el.tagName === 'SELECT') ns[k] = el.value;
      else { const v = Number(String(el.value).replace(',', '.')); if (Number.isFinite(v)) ns[k] = v / Number(el.dataset.mult); }
    });
    if (ns.marketBlend < 0 || ns.marketBlend > 1) { toast('El peso de Pinnacle debe estar entre 0 y 100 %'); return; }
    await saveSettings(ns); toast('Ajustes guardados'); renderSettings(view);
  };
  view.querySelector('#reset').onclick = async () => { await saveSettings({ ...DEFAULT_SETTINGS, bankroll: state.settings.bankroll }); toast('Restaurados'); renderSettings(view); };
  view.querySelector('#theme').onchange = e => {
    const v = e.target.value; localStorage.setItem('theme', JSON.stringify(v));
    const light = v === 'light' || (v === 'auto' && matchMedia('(prefers-color-scheme: light)').matches);
    if (light) document.documentElement.dataset.theme = 'light'; else delete document.documentElement.dataset.theme;
  };
  const push = view.querySelector('#push');
  if (push) push.onclick = async () => {
    try { view.querySelector('#subText').value = await subscribePush(); toast('Suscripción creada: cópiala en GitHub'); }
    catch (e) { toast(e.message, 5000); }
  };
  const local = view.querySelector('#local');
  if (local) local.onclick = async () => { const p = await enableLocalNotifications(); toast(p === 'granted' ? 'Avisos locales activados' : 'Permiso denegado'); };
  const copy = view.querySelector('#copy');
  if (copy) copy.onclick = async () => { const t = view.querySelector('#subText').value; if (!t) return; await navigator.clipboard.writeText(t); toast('Copiado'); };
  view.querySelector('#backup').onclick = async () => {
    const data = { version: 1, exportedAt: new Date().toISOString(), settings: state.settings, bets: await db.all('bets'), odds: await db.all('odds'), evals: await db.all('evals') };
    download(`copia-apuestas-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 1), 'application/json');
  };
  view.querySelector('#restore').onchange = async e => {
    try {
      const data = JSON.parse(await e.target.files[0].text());
      if (!Array.isArray(data.bets)) throw new Error('Archivo no válido');
      if (!confirm(`Se importarán ${data.bets.length} registros (se suman a los actuales; los de mismo id se sobrescriben). ¿Continuar?`)) return;
      for (const b of data.bets) await db.put('bets', b);
      for (const o of data.odds || []) await db.put('odds', o);
      for (const v of data.evals || []) await db.put('evals', v);
      if (data.settings) await saveSettings(data.settings);
      await loadAll(); toast('Copia importada'); renderSettings(view);
    } catch (err) { toast('Error: ' + err.message, 4000); }
  };
  view.querySelector('#wipe').onclick = async () => {
    if (!confirm('¿Borrar TODO el historial, cuotas y ajustes de este móvil? No se puede deshacer. Exporta antes una copia.')) return;
    if (!confirm('¿Seguro? Esta acción es definitiva.')) return;
    for (const st of ['bets', 'odds', 'evals', 'kv']) await db.clear(st);
    await loadAll(); toast('Datos borrados'); renderSettings(view);
  };
}
