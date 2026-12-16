import { state, loadAll } from './engine.js';
import { fmtDate, toast } from './ui.js';
import { renderMatches, renderMatch } from './views/matches.js';
import { renderReco } from './views/reco.js';
import { renderCombos } from './views/combos.js';
import { renderHelp } from './views/help.js';
import { renderHistory, renderStats, renderBacktest } from './views/history.js';
import { renderSettings } from './views/settings.js';
import { notifyResolved } from './notify.js';

const view = document.getElementById('view');

const routes = [
  [/^#\/partido\/(.+)$/, m => renderMatch(view, decodeURIComponent(m[1])), 'partidos'],
  [/^#\/recomendadas/, () => renderReco(view), 'recomendadas'],
  [/^#\/ayuda/, () => renderHelp(view), ''],
  [/^#\/combinadas/, () => renderCombos(view), 'combinadas'],
  [/^#\/historial/, () => renderHistory(view), 'historial'],
  [/^#\/estadisticas/, () => renderStats(view), 'historial'],
  [/^#\/backtest/, () => renderBacktest(view), 'historial'],
  [/^#\/ajustes/, () => renderSettings(view), 'ajustes'],
  [/.*/, () => renderMatches(view), 'partidos'],
];

export async function route() {
  const h = location.hash || '#/partidos';
  for (const [re, fn, tab] of routes) {
    const m = h.match(re);
    if (!m) continue;
    document.querySelectorAll('nav.tabs a').forEach(a => a.classList.toggle('on', a.dataset.tab === tab));
    try { await fn(m); } catch (e) { console.error(e); view.innerHTML = `<div class="banner bad">Error: ${e.message}</div>`; }
    break;
  }
}

async function refresh(showToast) {
  const { resolved } = await loadAll();
  document.getElementById('upd').textContent = state.meta ? 'Datos: ' + fmtDate(state.meta.generatedAt) : '';
  if (resolved.length) { toast(`${resolved.length} apuesta(s) resuelta(s)`); notifyResolved(resolved); }
  else if (showToast) toast('Datos actualizados');
  await route();
}

window.addEventListener('hashchange', route);
document.getElementById('refresh').addEventListener('click', () => refresh(true));
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - state.loadedAt > 10 * 60000) refresh(false); });

if ('serviceWorker' in navigator) {
  const hadController = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).then(r => r.update()).catch(e => console.warn('SW', e));
  // Cuando llega una versión nueva de la app, se recarga sola una vez.
  let reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadController && !reloaded) { reloaded = true; location.reload(); } });
}
refresh(false);
