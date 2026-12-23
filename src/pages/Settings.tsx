import { Download, LogOut } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { Option, Settings } from '../../shared/types.ts';
import { api } from '../api.ts';
import { Labeled, PageHead, Toggle } from '../components/ui.tsx';
import { currentSubscription, disablePush, enablePush, pushSupport } from '../push.ts';
import { clearOutbox, useStore } from '../store.tsx';
import { OptionsEditor } from './Areas.tsx';

function Reminder() {
  const { data, act, toast, reload } = useStore();
  const { settings } = data;
  const [subscribed, setSubscribed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [ntfy, setNtfy] = useState(settings.ntfyUrl);
  const [time, setTime] = useState(settings.reminderTime);
  const support = pushSupport();
  useEffect(() => void currentSubscription().then((s) => setSubscribed(!!s)), []);

  const save = (patch: Partial<Settings>, done?: string) => act(() => api('PATCH', '/settings', patch), done);
  const togglePush = async (on: boolean) => {
    setBusy(true);
    setError('');
    try {
      if (on) await enablePush(data.vapidPublicKey);
      else await disablePush();
      setSubscribed(on);
      await reload();
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const test = async () => {
    setBusy(true);
    setError('');
    try {
      const r = await api<{ sent: number; errors: string[] }>('POST', '/push/test', {});
      if (r.errors.length) setError(`Nicht alles kam durch: ${r.errors.join(', ')}`);
      if (r.sent) toast(r.sent === 1 ? 'Testnachricht ist unterwegs' : `Testnachricht an ${r.sent} Empfänger ist unterwegs`);
      else if (!r.errors.length) setError('Es ist noch kein Gerät angemeldet. Schalte zuerst „Nachricht auf diesem Gerät“ ein.');
    } catch (e) {
      toast((e as Error).message);
    }
    setBusy(false);
  };

  return (
    <section className="card form">
      <h2 className="card-title">Tägliche Erinnerung</h2>
      <Toggle label="Abends erinnern" hint="Nur, wenn du noch keine Stimmung eingetragen hast" on={settings.reminderEnabled} onChange={(reminderEnabled) => void save({ reminderEnabled })} />
      <Labeled label="Uhrzeit" hint={`Auf dem Server ist es ${data.serverTime} Uhr (${data.timeZone})`}>
        {(id) => (
          <input
            id={id}
            type="time"
            value={time}
            onChange={(e) => setTime(e.target.value)}
            onBlur={() => (time ? time !== settings.reminderTime && void save({ reminderTime: time }, `Erinnerung um ${time} Uhr`) : setTime(settings.reminderTime))}
          />
        )}
      </Labeled>
      {support === 'ok' ? (
        <Toggle label="Nachricht auf diesem Gerät" hint="In jedem Browser und auf jedem Gerät einmal einschalten" on={subscribed} onChange={(on) => !busy && void togglePush(on)} />
      ) : (
        <p className="note">
          {support === 'insecure'
            ? 'Benachrichtigungen brauchen eine sichere Verbindung. Öffne die App über deine HTTPS-Adresse von Tailscale.'
            : 'Dieser Browser kann hier keine Benachrichtigungen empfangen. Auf dem iPhone musst du die App zuerst zum Home-Bildschirm hinzufügen.'}
        </p>
      )}
      <Labeled label="ntfy-Thema (optional)" hint="Schickt die Erinnerung zusätzlich an die App ntfy, unabhängig vom Browser.">
        {(id) => (
          <input
            id={id}
            type="url"
            inputMode="url"
            placeholder="https://ntfy.sh/mein-thema"
            value={ntfy}
            onChange={(e) => setNtfy(e.target.value)}
            onBlur={() => ntfy !== settings.ntfyUrl && void save({ ntfyUrl: ntfy }, 'Gespeichert')}
          />
        )}
      </Labeled>
      <button type="button" className="btn" disabled={busy} onClick={() => void test()}>
        Testnachricht senden
      </button>
      {error && <p className="error" role="alert">{error}</p>}
      <p className="note">
        {data.devices === 0 ? 'Noch kein Gerät angemeldet.' : data.devices === 1 ? '1 Gerät angemeldet.' : `${data.devices} Geräte angemeldet.`}{' '}
        {data.reminderLog &&
          `Letzte Erinnerung: ${new Date(data.reminderLog.at).toLocaleString('de-DE', { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}, ${
            data.reminderLog.sent ? 'verschickt' : `fehlgeschlagen (${data.reminderLog.errors.join(', ')})`
          }.`}
      </p>
    </section>
  );
}

function Feelings() {
  const { data, act } = useStore();
  const [list, setList] = useState<Option[]>(data.settings.feelings);
  const changed = JSON.stringify(list) !== JSON.stringify(data.settings.feelings);
  return (
    <section className="card form">
      <h2 className="card-title">Gefühle</h2>
      <details>
        <summary>{list.filter((f) => !f.archived).map((f) => f.label).join(', ') || 'Keine'}</summary>
        <OptionsEditor options={list} onChange={setList} placeholder="Neues Gefühl" />
      </details>
      {changed && (
        <button type="button" className="btn primary" onClick={() => void act(() => api('PATCH', '/settings', { feelings: list }), 'Gefühle gespeichert')}>
          Gefühle speichern
        </button>
      )}
    </section>
  );
}

function Password() {
  const { data, act } = useStore();
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  if (data.passwordFromEnv) return <p className="note">Das Passwort legst du in Unraid über die Variable APP_PASSWORD fest.</p>;
  return (
    <details>
      <summary>Passwort ändern</summary>
      <form
        className="form"
        onSubmit={async (e) => {
          e.preventDefault();
          if (await act(() => api('POST', '/password', { current, password }), 'Passwort geändert')) {
            setCurrent('');
            setPassword('');
          }
        }}
      >
        <Labeled label="Bisheriges Passwort">
          {(id) => <input id={id} type="password" required autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />}
        </Labeled>
        <Labeled label="Neues Passwort" hint="Andere Geräte werden abgemeldet">
          {(id) => <input id={id} type="password" required minLength={8} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />}
        </Labeled>
        <button className="btn">Passwort ändern</button>
      </form>
    </details>
  );
}

export function SettingsPage() {
  const { data, act } = useStore();
  const logout = async () => {
    await disablePush().catch(() => {});
    await api('POST', '/logout', {});
    clearOutbox();
    location.reload();
  };
  return (
    <>
      <PageHead title="Einstellungen" />
      <Reminder />
      <Feelings />
      <section className="card form">
        <h2 className="card-title">Tageswechsel</h2>
        <Labeled label="Neuer Tag beginnt um" hint="Wenn du nach Mitternacht ausfüllst, zählt es bis dahin noch zum Vortag.">
          {(id) => (
            <select id={id} value={data.settings.dayStartHour} onChange={(e) => void act(() => api('PATCH', '/settings', { dayStartHour: Number(e.target.value) }))}>
              {[0, 1, 2, 3, 4, 5, 6].map((h) => (
                <option key={h} value={h}>{`${h}:00 Uhr`}</option>
              ))}
            </select>
          )}
        </Labeled>
      </section>
      <section className="card form">
        <h2 className="card-title">Daten und Zugang</h2>
        <a className="btn" href="/api/export.csv" download>
          <Download size={17} /> Alles als CSV exportieren
        </a>
        <Password />
        <button type="button" className="btn ghost" onClick={() => void logout()}>
          <LogOut size={17} /> Abmelden
        </button>
      </section>
    </>
  );
}
