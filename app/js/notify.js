// Notificaciones: suscripción Web Push (para avisos con la app cerrada) y avisos locales.
import { state } from './engine.js';

export function pushSupported() { return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window; }

function b64ToUint8(b64) {
  const pad = '='.repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from([...raw].map(c => c.charCodeAt(0)));
}

export async function subscribePush() {
  if (!pushSupported()) throw new Error('Este navegador no admite notificaciones push. En Android usa Chrome e instala la app.');
  const key = state.meta?.vapidPublicKey;
  if (!key) throw new Error('El servidor aún no tiene claves VAPID configuradas (ver guía, paso de notificaciones).');
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Permiso de notificaciones denegado.');
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64ToUint8(key) });
  return JSON.stringify(sub.toJSON());
}

export async function currentSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration();
  const sub = await reg?.pushManager.getSubscription();
  return sub ? JSON.stringify(sub.toJSON()) : null;
}

export async function enableLocalNotifications() {
  if (!('Notification' in window)) throw new Error('No disponible en este navegador');
  return Notification.requestPermission();
}

// Aviso local cuando, al abrir la app, se resuelven apuestas.
export async function notifyResolved(bets) {
  if (!('Notification' in window) || Notification.permission !== 'granted') return;
  const reg = await navigator.serviceWorker?.getRegistration();
  const won = bets.filter(b => b.status === 'acertada').length, lost = bets.filter(b => b.status === 'fallada').length;
  const body = bets.length === 1 ? `${bets[0].match}: ${bets[0].label} → ${bets[0].status}` : `${won} acertada(s), ${lost} fallada(s)`;
  if (reg) reg.showNotification('Apuestas resueltas', { body, icon: 'icons/icon-192.png', tag: 'resueltas', data: { url: './#/historial' } });
}
