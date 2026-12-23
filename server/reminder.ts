import webpush from './webpush.ts';
import { logicalDay, type Day } from '../shared/dates.ts';
import type { Settings } from '../shared/types.ts';
import type { Db } from './db.ts';

export interface Message {
  title: string;
  body: string;
}

/** Nach einem Neustart wird eine verpasste Erinnerung noch so lange nachgeholt. */
const CATCH_UP_MINUTES = 180;

/** Liefert den Tag, an den jetzt erinnert werden soll, oder null. */
export function reminderDue(now: Date, s: Settings, lastSent: Day | undefined, filled: (day: Day) => boolean): Day | null {
  if (!s.reminderEnabled) return null;
  const day = logicalDay(now, s.dayStartHour);
  if (day === lastSent) return null;
  const [h, m] = s.reminderTime.split(':').map(Number);
  // Minuten seit Tagesbeginn, damit auch eine Erinnerung um 0:30 Uhr zum Vortag gehört
  const since = (min: number) => (min - s.dayStartHour * 60 + 1440) % 1440;
  const late = since(now.getHours() * 60 + now.getMinutes()) - since(h * 60 + m);
  if (late < 0 || late > CATCH_UP_MINUTES || filled(day)) return null;
  return day;
}

export class Notifier {
  private db: Db;

  constructor(db: Db) {
    this.db = db;
    if (!db.get('vapid')) db.set('vapid', webpush.generateVAPIDKeys());
  }

  get publicKey(): string {
    return this.db.get<{ publicKey: string }>('vapid')!.publicKey;
  }

  /** Sendet an alle Geräte und an ntfy. Gibt zurück, wie viele Wege geklappt haben. */
  async send(msg: Message): Promise<{ sent: number; errors: string[] }> {
    const keys = this.db.get<{ publicKey: string; privateKey: string }>('vapid')!;
    const errors: string[] = [];
    let sent = 0;
    const jobs = this.db.subscriptions().map(async ({ endpoint, subscription }) => {
      try {
        await webpush.sendNotification(subscription, JSON.stringify(msg), {
          vapidDetails: { subject: 'https://github.com/Doxmen966/tracker', ...keys },
          TTL: 4 * 3600,
          urgency: 'high',
          timeout: 15_000,
        });
        sent++;
      } catch (e: any) {
        // 404/410: Das Gerät hat die Benachrichtigungen abbestellt.
        if (e?.statusCode === 404 || e?.statusCode === 410) this.db.removeSubscription(endpoint);
        errors.push(`Push: ${e?.statusCode ?? e?.message ?? e}`);
      }
    });
    const { ntfyUrl } = this.db.settings();
    if (ntfyUrl) jobs.push(this.ntfy(ntfyUrl, msg).then(() => void sent++, (e) => void errors.push(`ntfy: ${e.message}`)));
    await Promise.all(jobs);
    for (const e of errors) console.error(`[Erinnerung] ${e}`);
    return { sent, errors };
  }

  private async ntfy(url: string, msg: Message) {
    const res = await fetch(url, {
      method: 'POST',
      headers: { Title: msg.title, Tags: 'crescent_moon' },
      body: msg.body,
      signal: AbortSignal.timeout(15_000),
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
  }

  async tick(now = new Date()) {
    const day = reminderDue(now, this.db.settings(), this.db.get('lastReminder'), (d) => (this.db.entry(d)?.mood ?? null) !== null);
    if (!day) return;
    // Vor dem Senden merken: lieber eine Erinnerung zu wenig als alle 20 Sekunden eine.
    this.db.set('lastReminder', day);
    await this.send({ title: 'Tracker', body: 'Wie war dein Tag? Nimm dir kurz Zeit für deinen Eintrag.' });
  }

  start() {
    return setInterval(() => void this.tick().catch((e) => console.error('[Erinnerung]', e)), 20_000);
  }
}
