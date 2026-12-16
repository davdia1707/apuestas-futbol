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
