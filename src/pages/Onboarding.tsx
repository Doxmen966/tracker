import { useState } from 'react';
import { TEMPLATES } from '../../shared/templates.ts';
import { api } from '../api.ts';
import { AreaIcon, Tick } from '../components/ui.tsx';
import { useStore } from '../store.tsx';

export function Onboarding({ onSkip }: { onSkip: () => void }) {
  const { act } = useStore();
  const [picked, setPicked] = useState(() => new Set(['day', 'sleep', 'sport', 'work']));
  const [busy, setBusy] = useState(false);

  const toggle = (id: string) => {
    const next = new Set(picked);
    if (!next.delete(id)) next.add(id);
    setPicked(next);
  };
  const start = async () => {
    setBusy(true);
    const ok = await act(async () => {
      for (const t of TEMPLATES) if (picked.has(t.id)) await api('POST', '/areas', t);
    });
    if (!ok) setBusy(false);
  };

  return (
    <main className="page">
      <header className="page-head">
        <h1>Was möchtest du festhalten?</h1>
      </header>
      <p className="lead">Such dir Bereiche zum Start aus. Du kannst später alles umbenennen, ergänzen und löschen.</p>
      <div className="template-list">
        {TEMPLATES.map((t) => (
          <button key={t.id} type="button" className="template" aria-pressed={picked.has(t.id)} onClick={() => toggle(t.id)}>
            <AreaIcon icon={t.icon} color={t.color} />
            <span>
              <strong>{t.name}</strong>
              <small>{t.fields.map((f) => f.name).join(', ')}</small>
            </span>
            <i className="checkbox">{picked.has(t.id) && <Tick />}</i>
          </button>
        ))}
      </div>
      <div className="actions">
        <button type="button" className="btn primary" disabled={!picked.size || busy} onClick={() => void start()}>
          {picked.size === 1 ? 'Mit 1 Bereich starten' : `Mit ${picked.size} Bereichen starten`}
        </button>
        <button type="button" className="btn ghost" onClick={onSkip}>
          Leer anfangen
        </button>
      </div>
    </main>
  );
}
