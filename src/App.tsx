import { ChartNoAxesColumn, LayoutList, Moon, Settings2, type LucideIcon } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import type { AppData } from '../shared/types.ts';
import { ApiError, api, setLoggedOutHandler } from './api.ts';
import { AreaEditPage, AreasPage, FieldEditPage, TemplatesPage } from './pages/Areas.tsx';
import { LoginPage } from './pages/Login.tsx';
import { Onboarding } from './pages/Onboarding.tsx';
import { SettingsPage } from './pages/Settings.tsx';
import { StatsPage } from './pages/Stats.tsx';
import { TodayPage } from './pages/Today.tsx';
import { useRoute } from './router.ts';
import { StoreProvider, useStore } from './store.tsx';

type Phase = { name: 'loading' } | { name: 'error'; text: string } | { name: 'login'; configured: boolean } | { name: 'ready'; data: AppData };

export function App() {
  const [phase, setPhase] = useState<Phase>({ name: 'loading' });

  const load = useCallback(async () => {
    try {
      const s = await api<{ configured: boolean; loggedIn: boolean }>('GET', '/status');
      if (!s.loggedIn) return setPhase({ name: 'login', configured: s.configured });
      setPhase({ name: 'ready', data: await api<AppData>('GET', '/data') });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) return;
      setPhase({ name: 'error', text: (e as Error).message });
    }
  }, []);

  useEffect(() => {
    setLoggedOutHandler(() => setPhase({ name: 'login', configured: true }));
    void load();
  }, [load]);

  if (phase.name === 'loading') return null;
  if (phase.name === 'error') {
    return (
      <main className="gate">
        <h1>Gerade nicht erreichbar</h1>
        <p>{phase.text} Prüfe, ob dein Handy mit Tailscale verbunden ist und der Container läuft.</p>
        <button type="button" className="btn primary" onClick={() => void load()}>
          Erneut versuchen
        </button>
      </main>
    );
  }
  if (phase.name === 'login') return <LoginPage configured={phase.configured} onDone={load} />;
  return (
    <StoreProvider initial={phase.data}>
      <Shell />
    </StoreProvider>
  );
}

const TABS: [string, string, LucideIcon][] = [
  ['heute', 'Heute', Moon],
  ['auswertung', 'Auswertung', ChartNoAxesColumn],
  ['bereiche', 'Bereiche', LayoutList],
  ['einstellungen', 'Einstellungen', Settings2],
];

function Shell() {
  const route = useRoute();
  const { data } = useStore();
  const [skipped, setSkipped] = useState(false);
  const [tab = 'heute', a, b] = route;
  const key = route.join('/');
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [key]);

  if (!data.areas.length && !data.entries.length && !skipped) return <Onboarding onSkip={() => setSkipped(true)} />;

  let page = <TodayPage day={a} />;
  if (tab === 'auswertung') page = <StatsPage tab={a} arg={b} />;
  else if (tab === 'einstellungen') page = <SettingsPage />;
  else if (tab === 'bereiche') {
    if (a === 'vorlagen') page = <TemplatesPage />;
    else if (a === 'bereich') page = <AreaEditPage key={key} id={b} />;
    else if (a === 'feld') page = <FieldEditPage key={key} id={b} areaId={route[3]} />;
    else page = <AreasPage />;
  }

  return (
    <>
      <main className="page">{page}</main>
      <nav className="tabbar" aria-label="Hauptnavigation">
        {TABS.map(([id, label, Icon]) => (
          <a key={id} href={`#/${id}`} aria-current={tab === id ? 'page' : undefined}>
            <Icon size={22} strokeWidth={tab === id ? 2.3 : 1.8} />
            {label}
          </a>
        ))}
      </nav>
    </>
  );
}
