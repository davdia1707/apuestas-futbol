// Notificaciones push al móvil (Web Push). Necesita:
//   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY  → se generan con: npx web-push generate-vapid-keys
//   PUSH_SUBSCRIPTION                    → el texto que muestra la app en Ajustes > Notificaciones
export async function sendPush(messages) {
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, PUSH_SUBSCRIPTION } = process.env;
  if (!messages.length) return { sent: 0 };
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !PUSH_SUBSCRIPTION) return { sent: 0, reason: 'Notificaciones no configuradas' };
  let webpush;
  try { webpush = (await import('web-push')).default; }
  catch { return { sent: 0, reason: 'Falta el paquete web-push (npm install)' }; }
  webpush.setVapidDetails('mailto:apuestas-futbol@users.noreply.github.com', VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  let subs = JSON.parse(PUSH_SUBSCRIPTION);
  if (!Array.isArray(subs)) subs = [subs];
  let sent = 0;
  const errors = [];
  for (const sub of subs) {
    for (const msg of messages) {
      try { await webpush.sendNotification(sub, JSON.stringify(msg), { TTL: 6 * 3600 }); sent++; }
      catch (e) { errors.push(`${e.statusCode || ''} ${e.message}`); }
    }
  }
  return { sent, errors };
}
