import { useState } from 'react';
import { api } from '../api.ts';
import { MoodFace } from '../components/Mood.tsx';
import { Labeled } from '../components/ui.tsx';

export function LoginPage({ configured, onDone }: { configured: boolean; onDone: () => Promise<void> }) {
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await api('POST', configured ? '/login' : '/setup', { password });
      await onDone();
    } catch (err) {
      setError((err as Error).message);
      setBusy(false);
    }
  }

  return (
    <main className="gate">
      <div className="gate-faces" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((m) => (
          <MoodFace key={m} mood={m} size={34} />
        ))}
      </div>
      <h1>{configured ? 'Guten Abend' : 'Willkommen'}</h1>
      <p>{configured ? 'Melde dich an, um deinen Tag festzuhalten.' : 'Lege ein Passwort fest. Deine Einträge bleiben auf deinem Server.'}</p>
      <form onSubmit={submit}>
        <Labeled label="Passwort" hint={configured ? undefined : 'Mindestens 8 Zeichen'}>
          {(id) => (
            <input
              id={id}
              type="password"
              autoFocus
              required
              minLength={configured ? undefined : 8}
              autoComplete={configured ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          )}
        </Labeled>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="btn primary" disabled={busy}>
          {configured ? 'Anmelden' : 'Passwort festlegen'}
        </button>
      </form>
    </main>
  );
}
