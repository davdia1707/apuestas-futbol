// Utilidades de interfaz y formato (en español).
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const pct = (x, d = 1) => (x == null || !Number.isFinite(x) ? '—' : (x * 100).toFixed(d).replace('.', ',') + ' %');
export const spct = (x, d = 1) => (x == null || !Number.isFinite(x) ? '—' : (x > 0 ? '+' : '') + (x * 100).toFixed(d).replace('.', ',') + ' %');
export const num = (x, d = 2) => (x == null || !Number.isFinite(x) ? '—' : x.toFixed(d).replace('.', ','));
export const eur = x => (x == null || !Number.isFinite(x) ? '—' : x.toLocaleString('es-ES', { style: 'currency', currency: 'EUR' }));
export const seur = x => (x == null ? '—' : (x > 0 ? '+' : '') + eur(x));
export const cls = x => (x > 0 ? 'pos' : x < 0 ? 'neg' : '');

const DAYS = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
export function fmtDate(ts, withTime = true) {
  const d = new Date(ts);
  const today = new Date(); today.setHours(0, 0, 0, 0);
  const dd = new Date(d); dd.setHours(0, 0, 0, 0);
  const diff = Math.round((dd - today) / 86400000);
  const day = diff === 0 ? 'Hoy' : diff === 1 ? 'Mañana' : diff === -1 ? 'Ayer' : `${DAYS[d.getDay()]} ${d.getDate()}/${d.getMonth() + 1}`;
  return withTime ? `${day} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}` : day;
}
export const fmtDay = ts => { const d = new Date(ts); return `${d.getDate()}/${d.getMonth() + 1}/${String(d.getFullYear()).slice(2)}`; };

export function toast(msg, ms = 2600) {
  const el = document.createElement('div');
  el.className = 'toast'; el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), ms);
}

export function confBadge(c) {
  return `<span class="badge ${c === 'alta' ? 'good' : c === 'media' ? 'info' : 'warn'}">Confianza ${esc(c || '—')}</span>`;
}

export function statusBadge(s) {
  const m = { pendiente: 'info', acertada: 'good', fallada: 'bad', nula: '' };
  return `<span class="badge ${m[s] ?? ''}">${esc(s)}</span>`;
}

export function formStrip(list) {
  return `<span class="form">${list.map(e => `<span class="${e.r}" title="${esc(e.opp)} ${e.gf}-${e.ga}">${e.r}</span>`).join('')}</span>`;
}

export function download(filename, text, type = 'text/csv;charset=utf-8') {
  const blob = new Blob([type.startsWith('text/csv') ? '﻿' + text : text], { type });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

// ---------- Componentes visuales ----------
const line = l => String(Math.abs(l)).replace('.', ',');
// Nombre de la apuesta en lenguaje sencillo: "Gana Barcelona", "Más de 2,5 goles"...
export function friendly(fx, key) {
  const H = fx?.homeName || 'Local', A = fx?.awayName || 'Visitante';
  const p = key.split(':');
  if (p[0] === '1X2') return p[1] === 'H' ? `Gana ${H}` : p[1] === 'A' ? `Gana ${A}` : 'Empate';
  if (p[0] === 'DC') return p[1] === '1X' ? `${H} no pierde` : p[1] === 'X2' ? `${A} no pierde` : 'No hay empate';
  if (p[0] === 'OU') return `${p[2] === 'O' ? 'Más' : 'Menos'} de ${line(Number(p[1]))} goles`;
  if (p[0] === 'BTTS') return p[1] === 'Y' ? 'Marcan los dos' : 'No marcan los dos';
  if (p[0] === 'AH') { const l = Number(p[1]); return `${p[2] === 'H' ? H : A} ${l > 0 ? '+' : l < 0 ? '−' : ''}${line(l)} (hándicap)`; }
  const T = s => (s === 'H' ? H : A);
  const ou = (o, l, what) => `${o === 'O' ? 'Más' : 'Menos'} de ${line(Number(l))} ${what}`;
  if (p[0] === 'DNB') return `Gana ${T(p[1])} (empate devuelve)`;
  if (p[0] === 'TG') return p[2] === '0.5' ? (p[3] === 'O' ? `Marca ${T(p[1])}` : `${T(p[1])} no marca`) : `${T(p[1])}: ${ou(p[3], p[2], 'goles')}`;
  if (p[0] === 'WTN') return `Gana ${T(p[1])} sin recibir gol`;
  if (p[0] === 'CS') return `Resultado ${p[1]}`;
  if (p[0] === 'HT1X2') return p[1] === 'D' ? 'Empate al descanso' : `Gana ${T(p[1])} al descanso`;
  if (p[0] === 'HTOU') return p[1] === '0.5' ? (p[2] === 'O' ? 'Gol en la 1.ª parte' : 'Sin goles en la 1.ª parte') : `1.ª parte: ${ou(p[2], p[1], 'goles')}`;
  if (p[0] === 'CO') return ou(p[2], p[1], 'córners');
  if (p[0] === 'COT') return `${T(p[1])}: ${ou(p[3], p[2], 'córners')}`;
  if (p[0] === 'CO1X2') return p[1] === 'D' ? 'Mismos córners' : `Más córners ${T(p[1])}`;
  if (p[0] === 'CA') return ou(p[2], p[1], 'tarjetas');
  if (p[0] === 'CAT') return `${T(p[1])}: ${ou(p[3], p[2], 'tarjetas')}`;
  if (p[0] === 'CA1X2') return p[1] === 'D' ? 'Mismas tarjetas' : `Más tarjetas ${T(p[1])}`;
  return key;
}

// Etiqueta de valor: 🟢 Buena / 🟡 Justa / 🔴 Mala
export function valueTag(ev, minEV = 0.03, showPct = true, justFloor = -0.04) {
  if (ev == null || !Number.isFinite(ev)) return '<span class="val none">sin cuota</span>';
  const p = showPct ? ` ${spct(ev, 0)}` : '';
  if (ev >= minEV) return `<span class="val good">▲ Buena${p}</span>`;
  if (ev > justFloor) return `<span class="val ok">● Justa${p}</span>`;
  return `<span class="val bad">▼ Mala${p}</span>`;
}

export function ring(prob, size = '') {
  const p = Math.round((prob || 0) * 100);
  const c = p >= 70 ? 'var(--good)' : p >= 45 ? 'var(--accent2)' : p >= 25 ? 'var(--warn)' : 'var(--bad)';
  return `<div class="ring ${size}" style="--p:${p};--c:${c}"><b>${p}%</b></div>`;
}

export const compIcon = c => /Champions/.test(c) ? '⭐' : /Copa/.test(c) ? '🏆' : '⚽';
