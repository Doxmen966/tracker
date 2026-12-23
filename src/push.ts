import { api } from './api.ts';

/** Browser erlauben Push und Service Worker nur über HTTPS (oder localhost). */
export const pushSupport = (): 'ok' | 'insecure' | 'unsupported' => {
  if (!window.isSecureContext) return 'insecure';
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window ? 'ok' : 'unsupported';
};

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (pushSupport() !== 'ok') return null;
  const reg = await navigator.serviceWorker.getRegistration();
  return (await reg?.pushManager.getSubscription()) ?? null;
}

function toBytes(key: string): Uint8Array<ArrayBuffer> {
  const raw = atob(key.replaceAll('-', '+').replaceAll('_', '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function enablePush(vapidPublicKey: string) {
  if ((await Notification.requestPermission()) !== 'granted') {
    throw new Error('Benachrichtigungen sind für diese Seite blockiert. Du kannst sie in den Browser-Einstellungen erlauben.');
  }
  const reg = await navigator.serviceWorker.ready;
  const options = { userVisibleOnly: true, applicationServerKey: toBytes(vapidPublicKey) };
  let sub: PushSubscription;
  try {
    sub = await reg.pushManager.subscribe(options);
  } catch {
    // Alte Anmeldung mit anderem Schlüssel, z. B. nach neu angelegter Datenbank
    await (await reg.pushManager.getSubscription())?.unsubscribe();
    try {
      sub = await reg.pushManager.subscribe(options);
    } catch (e) {
      throw new Error(
        isBrave()
          ? 'Brave blockiert den Nachrichtendienst. Suche in den Brave-Einstellungen unter Datenschutz nach „Google-Dienste für Push-Nachrichten verwenden“, schalte das ein und starte Brave neu.'
          : `Der Nachrichtendienst des Browsers hat abgelehnt (${(e as Error).name}). Prüfe, ob das Gerät Internet hat, und versuche es noch einmal.`,
      );
    }
  }
  await api('POST', '/push', sub.toJSON());
}

const isBrave = () => 'brave' in navigator;

/** Meldet das Gerät erneut an, falls der Server es nicht mehr kennt oder der Browser die Adresse geändert hat. */
export async function refreshSubscription(): Promise<boolean> {
  const sub = await currentSubscription();
  if (!sub) return false;
  await api('POST', '/push', sub.toJSON());
  return true;
}

export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  await api('POST', '/push/remove', { endpoint: sub.endpoint });
  await sub.unsubscribe();
}
