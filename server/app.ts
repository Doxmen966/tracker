import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { compress } from 'hono/compress';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { secureHeaders } from 'hono/secure-headers';
import { addDays, isDay, logicalDay } from '../shared/dates.ts';
import type { AppData, AreaInput, FieldInput, FieldType, ReminderLog, Settings } from '../shared/types.ts';
import { FIELD_TYPES, InvalidInput, checkConfig, checkGoals, checkOptions, isTime } from '../shared/values.ts';
import { Auth, SESSION_SECONDS } from './auth.ts';
import type { Db } from './db.ts';
import { toCsv } from './export.ts';
import type { Notifier } from './reminder.ts';

const COOKIE = 'tracker_session';

async function body(c: Context): Promise<any> {
  // Fremde Seiten können ohne CORS-Freigabe kein JSON schicken, das schließt Formular-Tricks aus.
  if (!c.req.header('content-type')?.startsWith('application/json')) throw new InvalidInput('JSON erwartet');
  const data = await c.req.json().catch(() => null);
  if (!data || typeof data !== 'object') throw new InvalidInput('Ungültige Anfrage');
  return data;
}

function checkName(raw: unknown): string {
  const name = typeof raw === 'string' ? raw.trim() : '';
  if (!name) throw new InvalidInput('Bitte einen Namen eintragen.');
  if (name.length > 60) throw new InvalidInput('Der Name ist zu lang.');
  return name;
}

function checkArea(raw: any): AreaInput {
  const color = Number.isInteger(raw.color) && raw.color >= 0 && raw.color < 8 ? raw.color : 0;
  const icon = typeof raw.icon === 'string' && /^[a-z-]{1,30}$/.test(raw.icon) ? raw.icon : 'circle';
  return { name: checkName(raw.name), icon, color };
}

function checkField(raw: any): FieldInput {
  if (!Object.hasOwn(FIELD_TYPES, raw.type)) throw new InvalidInput('Unbekannter Feldtyp');
  const type = raw.type as FieldType;
  const config = checkConfig(type, raw.config ?? {});
  return { name: checkName(raw.name), type, config, goals: checkGoals(type, config, raw.goals) };
}

function checkSettings(raw: any): Partial<Settings> {
  const s: Partial<Settings> = {};
  if (typeof raw.reminderEnabled === 'boolean') s.reminderEnabled = raw.reminderEnabled;
  if (raw.reminderTime !== undefined) {
    if (!isTime(raw.reminderTime)) throw new InvalidInput('Ungültige Uhrzeit');
    s.reminderTime = raw.reminderTime;
  }
  if (raw.dayStartHour !== undefined) {
    if (!Number.isInteger(raw.dayStartHour) || raw.dayStartHour < 0 || raw.dayStartHour > 8) {
      throw new InvalidInput('Ungültiger Tageswechsel');
    }
    s.dayStartHour = raw.dayStartHour;
  }
  if (raw.ntfyUrl !== undefined) {
    const url = String(raw.ntfyUrl).trim();
    if (url && !(URL.canParse(url) && /^https?:$/.test(new URL(url).protocol))) {
      throw new InvalidInput('Bitte eine vollständige Adresse eintragen, z. B. https://ntfy.sh/mein-thema');
    }
    s.ntfyUrl = url;
  }
  if (raw.feelings !== undefined) s.feelings = checkOptions(raw.feelings);
  return s;
}

function checkPassword(raw: unknown): string {
  if (typeof raw !== 'string' || raw.length < 8) throw new InvalidInput('Das Passwort braucht mindestens 8 Zeichen.');
  if (raw.length > 200) throw new InvalidInput('Das Passwort ist zu lang.');
  return raw;
}

export function createApp(db: Db, notifier: Notifier, envPassword?: string) {
  const auth = new Auth(db, envPassword);
  const app = new Hono();

  app.use(compress());
  app.use(
    secureHeaders({
      // HTTPS übernimmt der vorgeschaltete Proxy, im Heimnetz läuft die App auch über HTTP.
      strictTransportSecurity: false,
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        frameAncestors: ["'self'"],
      },
    }),
  );
  app.use('/api/*', bodyLimit({ maxSize: 1024 * 1024 }));
  app.use('/api/*', async (c, next) => {
    await next();
    c.header('Cache-Control', 'no-store');
  });

  app.onError((e, c) => {
    if (e instanceof InvalidInput) return c.json({ error: e.message }, 400);
    console.error(e);
    return c.json({ error: 'Auf dem Server ist etwas schiefgelaufen.' }, 500);
  });

  const login = (c: Context) =>
    setCookie(c, COOKIE, auth.createSession(), {
      httpOnly: true,
      sameSite: 'Lax',
      path: '/',
      maxAge: SESSION_SECONDS,
      secure: c.req.header('x-forwarded-proto') === 'https',
    });

  app.get('/api/health', (c) => c.json({ ok: true }));
  app.get('/api/status', (c) =>
    c.json({ configured: auth.configured, loggedIn: auth.valid(getCookie(c, COOKIE)) }),
  );

  app.post('/api/setup', async (c) => {
    const pw = checkPassword((await body(c)).password);
    if (auth.configured) return c.json({ error: 'Es gibt schon ein Passwort.' }, 409);
    await auth.setPassword(pw);
    login(c);
    return c.json({ ok: true });
  });

  app.post('/api/login', async (c) => {
    if (auth.blocked) return c.json({ error: 'Zu viele Versuche. Bitte warte 5 Minuten.' }, 429);
    const { password } = await body(c);
    if (typeof password !== 'string' || password.length > 200 || !(await auth.verify(password))) {
      auth.fail();
      return c.json({ error: 'Das Passwort stimmt nicht.' }, 403);
    }
    login(c);
    return c.json({ ok: true });
  });

  // Ab hier nur noch angemeldet
  app.use('/api/*', async (c, next) => {
    if (!auth.valid(getCookie(c, COOKIE))) return c.json({ error: 'Bitte melde dich an.' }, 401);
    await next();
  });

  app.post('/api/logout', (c) => {
    auth.destroy(getCookie(c, COOKIE));
    deleteCookie(c, COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  app.post('/api/password', async (c) => {
    const { current, password } = await body(c);
    if (auth.envPassword) return c.json({ error: 'Das Passwort ist im Container über APP_PASSWORD festgelegt.' }, 409);
    if (auth.blocked) return c.json({ error: 'Zu viele Versuche. Bitte warte 5 Minuten.' }, 429);
    if (typeof current !== 'string' || !(await auth.verify(current))) {
      auth.fail();
      return c.json({ error: 'Das bisherige Passwort stimmt nicht.' }, 403);
    }
    await auth.setPassword(checkPassword(password));
    db.removeAllSessions();
    login(c);
    return c.json({ ok: true });
  });

  app.get('/api/data', (c) => {
    const now = new Date();
    return c.json({
      areas: db.areas(),
      fields: db.fields(),
      entries: db.entries(),
      settings: db.settings(),
      vapidPublicKey: notifier.publicKey,
      devices: db.subscriptions().length,
      reminderLog: db.get<ReminderLog>('reminderLog') ?? null,
      serverTime: now.toTimeString().slice(0, 5),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
      passwordFromEnv: !!auth.envPassword,
    } satisfies AppData);
  });

  app.patch('/api/entries/:day', async (c) => {
    const day = c.req.param('day');
    // Ein Tag Spielraum, falls Handy und Server in verschiedenen Zeitzonen sind
    if (!isDay(day) || day > addDays(logicalDay(new Date(), 0), 1)) throw new InvalidInput('Ungültiges Datum');
    db.patchEntry(day, await body(c));
    return c.json({ ok: true });
  });

  app.post('/api/areas', async (c) => {
    const raw = await body(c);
    const fields = Array.isArray(raw.fields) ? raw.fields.map(checkField) : [];
    return c.json({ id: db.createArea(checkArea(raw), fields) });
  });
  app.put('/api/areas/:id{[0-9]+}', async (c) => {
    if (!db.updateArea(Number(c.req.param('id')), checkArea(await body(c)))) return c.notFound();
    return c.json({ ok: true });
  });

  const areaOf = (raw: any): number => {
    if (!db.areas().some((a) => a.id === raw.areaId)) throw new InvalidInput('Diesen Bereich gibt es nicht mehr.');
    return raw.areaId;
  };
  app.post('/api/fields', async (c) => {
    const raw = await body(c);
    return c.json({ id: db.insertField(areaOf(raw), checkField(raw)) });
  });
  app.put('/api/fields/:id{[0-9]+}', async (c) => {
    const raw = await body(c);
    if (!db.updateField(Number(c.req.param('id')), areaOf(raw), checkField(raw))) return c.notFound();
    return c.json({ ok: true });
  });

  for (const table of ['areas', 'fields'] as const) {
    app.post(`/api/${table}/order`, async (c) => {
      const { ids } = await body(c);
      if (!Array.isArray(ids) || !ids.every(Number.isInteger)) throw new InvalidInput('Ungültige Reihenfolge');
      db.setOrder(table, ids);
      return c.json({ ok: true });
    });
    app.post(`/api/${table}/:id{[0-9]+}/archived`, async (c) => {
      db.setArchived(table, Number(c.req.param('id')), (await body(c)).archived === true);
      return c.json({ ok: true });
    });
    app.delete(`/api/${table}/:id{[0-9]+}`, (c) => {
      db.remove(table, Number(c.req.param('id')));
      return c.json({ ok: true });
    });
  }

  app.patch('/api/settings', async (c) => {
    const patch = checkSettings(await body(c));
    db.updateSettings(patch);
    // Neue Uhrzeit: heute darf noch einmal erinnert werden.
    if (patch.reminderTime) db.set('lastReminder', '');
    return c.json({ ok: true });
  });

  app.post('/api/push', async (c) => {
    const sub = await body(c);
    if (!URL.canParse(sub.endpoint) || !sub.endpoint.startsWith('https://') || !sub.keys?.p256dh || !sub.keys?.auth) {
      throw new InvalidInput('Ungültige Anmeldung für Benachrichtigungen');
    }
    db.addSubscription({ endpoint: sub.endpoint, keys: sub.keys } as { endpoint: string });
    return c.json({ ok: true });
  });
  app.post('/api/push/remove', async (c) => {
    db.removeSubscription(String((await body(c)).endpoint));
    return c.json({ ok: true });
  });
  app.post('/api/push/test', async (c) =>
    c.json(await notifier.send({ title: 'Tracker', body: 'Das klappt! So sieht deine Erinnerung aus.' })),
  );

  app.get('/api/export.csv', (c) => {
    c.header('Content-Type', 'text/csv; charset=utf-8');
    c.header('Content-Disposition', `attachment; filename="tracker-${logicalDay(new Date(), 0)}.csv"`);
    return c.body(toCsv(db));
  });

  app.all('/api/*', (c) => c.json({ error: 'Nicht gefunden' }, 404));
  return app;
}
