import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { logicalDay, type Day } from '../shared/dates.ts';
import type { AppData, Area, Entry, EntryPatch, Field } from '../shared/types.ts';
import { isEmptyEntry } from '../shared/values.ts';
import { ApiError, api } from './api.ts';

export type SaveState = 'idle' | 'saving' | 'saved' | 'offline';

interface Store {
  data: AppData;
  today: Day;
  entries: Map<Day, Entry>;
  /** Sichtbare Bereiche mit ihren sichtbaren Feldern, in Reihenfolge */
  sections: { area: Area; fields: Field[] }[];
  saveState: SaveState;
  patchEntry: (day: Day, patch: EntryPatch) => void;
  reload: () => Promise<void>;
  /** Führt eine Änderung aus und lädt neu. Fehler landen als Hinweis am unteren Rand. */
  act: (fn: () => Promise<unknown>, done?: string) => Promise<boolean>;
  toast: (text: string) => void;
}

const Ctx = createContext<Store>(null!);
export const useStore = () => useContext(Ctx);

export const emptyEntry = (day: Day): Entry => ({ day, mood: null, feelings: [], note: '', values: {} });

// Noch nicht übertragene Eingaben liegen im Browser, bis der Server sie bestätigt hat.
const OUTBOX = 'tracker-outbox';
type Outbox = Record<Day, EntryPatch>;
const readOutbox = (): Outbox => {
  try {
    return JSON.parse(localStorage.getItem(OUTBOX) ?? '{}');
  } catch {
    return {};
  }
};
const writeOutbox = (o: Outbox) => {
  if (Object.keys(o).length) localStorage.setItem(OUTBOX, JSON.stringify(o));
  else localStorage.removeItem(OUTBOX);
};
export const clearOutbox = () => localStorage.removeItem(OUTBOX);

const mergePatch = (a: EntryPatch | undefined, b: EntryPatch): EntryPatch => ({
  ...a,
  ...b,
  ...(a?.values || b.values ? { values: { ...a?.values, ...b.values } } : {}),
});

function applyPatch(entries: Map<Day, Entry>, day: Day, patch: EntryPatch): Map<Day, Entry> {
  const old = entries.get(day) ?? emptyEntry(day);
  const values = { ...old.values };
  for (const [id, v] of Object.entries(patch.values ?? {})) {
    if (v === null || v === '' || (Array.isArray(v) && !v.length)) delete values[id];
    else values[id] = v;
  }
  const e: Entry = { ...old, ...patch, values };
  const next = new Map(entries);
  if (isEmptyEntry(e)) next.delete(day);
  else next.set(day, e);
  return next;
}

export function StoreProvider({ initial, children }: { initial: AppData; children: ReactNode }) {
  const withOutbox = (d: AppData) => {
    let map = new Map(d.entries.map((e) => [e.day, e]));
    for (const [day, patch] of Object.entries(readOutbox())) map = applyPatch(map, day, patch);
    return map;
  };
  const [data, setData] = useState(initial);
  const [entries, setEntries] = useState(() => withOutbox(initial));
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [message, setMessage] = useState<{ text: string; id: number } | null>(null);
  const [now, setNow] = useState(() => new Date());
  const timer = useRef(0);
  const flushing = useRef(false);

  const toast = useCallback((text: string) => setMessage({ text, id: Date.now() }), []);
  useEffect(() => {
    if (!message) return;
    const t = setTimeout(() => setMessage(null), 4000);
    return () => clearTimeout(t);
  }, [message]);

  const flush = useCallback(async () => {
    clearTimeout(timer.current);
    if (flushing.current) return;
    flushing.current = true;
    try {
      for (let box = readOutbox(); Object.keys(box).length; box = readOutbox()) {
        setSaveState('saving');
        const [day, patch] = Object.entries(box)[0];
        const sent = JSON.stringify(patch);
        try {
          await api('PATCH', `/entries/${day}`, patch);
        } catch (e) {
          if (!(e instanceof ApiError) || e.status !== 400) throw e;
          toast(e.message); // Der Server lehnt den Wert ab, ein neuer Versuch hilft nicht.
        }
        // Während der Übertragung kann weitergetippt worden sein, dann bleibt der neue Stand liegen.
        const latest = readOutbox();
        if (JSON.stringify(latest[day]) === sent) {
          delete latest[day];
          writeOutbox(latest);
        }
      }
      setSaveState((s) => (s === 'idle' ? s : 'saved'));
    } catch {
      setSaveState('offline');
      timer.current = window.setTimeout(() => void flush(), 8000);
    } finally {
      flushing.current = false;
    }
  }, [toast]);

  const patchEntry = useCallback(
    (day: Day, patch: EntryPatch) => {
      setEntries((m) => applyPatch(m, day, patch));
      const box = readOutbox();
      box[day] = mergePatch(box[day], patch);
      writeOutbox(box);
      setSaveState('saving');
      clearTimeout(timer.current);
      timer.current = window.setTimeout(() => void flush(), 500);
    },
    [flush],
  );

  const reload = useCallback(async () => {
    const d = await api<AppData>('GET', '/data');
    setData(d);
    setEntries(withOutbox(d));
  }, []);

  const act = useCallback(
    async (fn: () => Promise<unknown>, done?: string) => {
      try {
        await fn();
        await reload();
        if (done) toast(done);
        return true;
      } catch (e) {
        toast((e as Error).message);
        return false;
      }
    },
    [reload, toast],
  );

  useEffect(() => {
    void flush();
    const wake = () => {
      setNow(new Date());
      // Beim Weglegen des Handys sofort sichern, beim Zurückkehren den aktuellen Stand holen.
      void flush().then(() => {
        if (document.visibilityState === 'visible') return reload().catch(() => {});
      });
    };
    const online = () => void flush();
    const clock = setInterval(() => setNow(new Date()), 60_000);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('online', online);
    return () => {
      clearInterval(clock);
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('online', online);
    };
  }, [flush, reload]);

  const today = logicalDay(now, data.settings.dayStartHour);
  const store = useMemo<Store>(() => {
    const sections = data.areas
      .filter((a) => !a.archived)
      .map((area) => ({ area, fields: data.fields.filter((f) => f.areaId === area.id && !f.archived) }));
    return { data, today, entries, sections, saveState, patchEntry, reload, act, toast };
  }, [data, today, entries, saveState, patchEntry, reload, act, toast]);

  return (
    <Ctx.Provider value={store}>
      {children}
      <div className="toast-slot" role="status">
        {message && <div className="toast" key={message.id}>{message.text}</div>}
      </div>
    </Ctx.Provider>
  );
}
