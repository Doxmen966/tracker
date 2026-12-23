import { CalendarDays, ChevronLeft, ChevronRight, CloudOff } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { WEEKDAYS, addDays, dayRange, formatDay, isDay, spanStart, weekday, type Day } from '../../shared/dates.ts';
import { describeGoal, describeProgress, entryStreak, evaluateGoal } from '../../shared/goals.ts';
import type { Field, Value } from '../../shared/types.ts';
import { AutoTextarea, FieldControl, isInline } from '../components/FieldInput.tsx';
import { MOOD_COLORS, MoodPicker, moodColor } from '../components/Mood.tsx';
import { AreaIcon, Chip, Empty, Tick } from '../components/ui.tsx';
import { enablePush, pushSupport, refreshSubscription } from '../push.ts';
import { go } from '../router.ts';
import { emptyEntry, useStore } from '../store.tsx';

const relative = (day: Day, today: Day) =>
  day === today ? 'Heute' : day === addDays(today, -1) ? 'Gestern' : formatDay(day, { weekday: 'long' });

function SaveHint() {
  const { saveState } = useStore();
  if (saveState === 'idle') return null;
  return (
    <span className={`save ${saveState}`} role="status">
      {saveState === 'offline' ? (
        <>
          <CloudOff size={14} /> Offline, wird nachgeholt
        </>
      ) : saveState === 'saving' ? (
        'Speichert …'
      ) : (
        <>
          <Tick size={12} /> Gespeichert
        </>
      )}
    </span>
  );
}

const HINT_KEY = 'tracker-push-hint';

/** Bietet die Erinnerung an, solange dieses Gerät noch nicht angemeldet ist. */
function PushHint() {
  const { data, reload, toast } = useStore();
  const [show, setShow] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (pushSupport() !== 'ok') return;
    void refreshSubscription()
      .then((known) => setShow(!known && !localStorage.getItem(HINT_KEY)))
      .catch(() => {});
  }, []);
  if (!show || !data.settings.reminderEnabled) return null;

  const enable = async () => {
    setBusy(true);
    setError('');
    try {
      await enablePush(data.vapidPublicKey);
      await reload();
      setShow(false);
      toast(`Du wirst um ${data.settings.reminderTime} Uhr erinnert`);
    } catch (e) {
      setError((e as Error).message);
    }
    setBusy(false);
  };
  const dismiss = () => {
    localStorage.setItem(HINT_KEY, 'aus');
    setShow(false);
  };
  return (
    <section className="card push-hint">
      <h2>Abends erinnern lassen?</h2>
      <p>Um {data.settings.reminderTime} Uhr bekommst du auf diesem Gerät eine Nachricht, falls der Tag noch leer ist.</p>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="actions">
        <button type="button" className="btn primary" disabled={busy} onClick={() => void enable()}>Einschalten</button>
        <button type="button" className="btn ghost" onClick={dismiss}>Nicht hier</button>
      </div>
    </section>
  );
}

function WeekStrip({ day }: { day: Day }) {
  const { today, entries } = useStore();
  const picker = useRef<HTMLInputElement>(null);
  const start = spanStart(day, 'week');
  const move = (n: number) => {
    const d = addDays(day, n);
    go(`heute/${d > today ? today : d}`, true);
  };
  return (
    <div className="week">
      <button type="button" className="icon-btn" aria-label="Woche davor" onClick={() => move(-7)}>
        <ChevronLeft size={20} />
      </button>
      {dayRange(start, addDays(start, 6)).map((d) => {
        const mood = entries.get(d)?.mood;
        const state = d > today ? 'future' : mood ? 'rated' : entries.has(d) ? 'partial' : 'missing';
        return (
          <button
            key={d}
            type="button"
            className={`week-day ${state}`}
            disabled={d > today}
            aria-current={d === day ? 'date' : undefined}
            aria-label={`${formatDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}${state === 'missing' ? ', noch nicht ausgefüllt' : ''}`}
            onClick={() => go(`heute/${d}`, true)}
          >
            <small>{WEEKDAYS[weekday(d)]}</small>
            <b style={mood ? { background: moodColor(mood) } : undefined}>{Number(d.slice(8))}</b>
          </button>
        );
      })}
      <button type="button" className="icon-btn" aria-label="Woche danach" disabled={addDays(start, 7) > today} onClick={() => move(7)}>
        <ChevronRight size={20} />
      </button>
      <button type="button" className="icon-btn" aria-label="Datum wählen" onClick={() => picker.current?.showPicker()}>
        <CalendarDays size={18} />
        <input
          ref={picker}
          type="date"
          tabIndex={-1}
          aria-hidden="true"
          max={today}
          value={day}
          onChange={(e) => isDay(e.target.value) && e.target.value <= today && go(`heute/${e.target.value}`, true)}
        />
      </button>
    </div>
  );
}

function FieldRow({ field, value, day }: { field: Field; value: Value | undefined; day: Day }) {
  const { patchEntry, entries, today } = useStore();
  return (
    <div className={`field ${isInline(field) ? 'inline' : ''}`}>
      <div className="field-name">
        {field.name}
        {field.goals.map((g) => {
          const r = evaluateGoal(field, g, entries, day, today);
          return (
            <small key={g.id} className={`goal-hint ${r.status}`}>
              {r.status === 'met' && <Tick size={11} />}
              {g.period === 'day' ? `Ziel: ${describeGoal(field, g)}` : day >= spanStart(today, g.period) ? describeProgress(field, g, r) : describeGoal(field, g)}
            </small>
          );
        })}
      </div>
      <FieldControl field={field} value={value} onChange={(v) => patchEntry(day, { values: { [field.id]: v } })} />
    </div>
  );
}

export function TodayPage({ day: param }: { day?: string }) {
  const { data, today, entries, sections, patchEntry } = useStore();
  const day = isDay(param) && param <= today ? param : today;
  const entry = entries.get(day) ?? emptyEntry(day);
  const shown = sections.filter((s) => s.fields.length);
  const all = shown.flatMap((s) => s.fields);
  const filled = all.filter((f) => entry.values[f.id] !== undefined).length;
  const streak = entryStreak(entries, today);
  const feelings = data.settings.feelings.filter((f) => !f.archived || entry.feelings.includes(f.id));
  const yesterday = addDays(today, -1);

  return (
    <div className="today" style={{ '--glow': entry.mood ? MOOD_COLORS[entry.mood - 1] : '#4a4f78' } as React.CSSProperties}>
      <header className="day-head">
        <div>
          <h1>{relative(day, today)}</h1>
          <p>{formatDay(day, { weekday: day >= yesterday ? 'long' : undefined, day: 'numeric', month: 'long', year: day.slice(0, 4) === today.slice(0, 4) ? undefined : 'numeric' })}</p>
        </div>
        <SaveHint />
      </header>
      <WeekStrip day={day} />
      {day === today && <PushHint />}

      <section className="mood-block">
        <h2>{day === today ? 'Wie war dein Tag?' : 'Wie war der Tag?'}</h2>
        <MoodPicker value={entry.mood} onChange={(mood) => patchEntry(day, { mood })} />
        {feelings.length > 0 && (
          <div className="chips feelings" role="group" aria-label="Gefühle">
            {feelings.map((f) => {
              const on = entry.feelings.includes(f.id);
              return (
                <Chip
                  key={f.id}
                  on={on}
                  onClick={() => patchEntry(day, { feelings: on ? entry.feelings.filter((x) => x !== f.id) : [...entry.feelings, f.id] })}
                >
                  {f.label}
                </Chip>
              );
            })}
          </div>
        )}
      </section>

      {shown.map(({ area, fields }) => (
        <section className="card" key={area.id}>
          <h2 className="area-title">
            <AreaIcon icon={area.icon} color={area.color} />
            {area.name}
          </h2>
          {/* Der Tag im Schlüssel leert halb getippte Eingaben beim Wechsel des Datums. */}
          {fields.map((f) => (
            <FieldRow key={`${day}-${f.id}`} field={f} day={day} value={entry.values[f.id]} />
          ))}
        </section>
      ))}
      {!shown.length && (
        <Empty title="Noch keine Felder">
          Lege unter <a href="#/bereiche">Bereiche</a> fest, was du jeden Abend festhalten möchtest.
        </Empty>
      )}

      <section className="card">
        <div className="field">
          <div className="field-name">Notiz</div>
          <AutoTextarea key={day} label="Notiz" placeholder="Was soll von diesem Tag bleiben?" value={entry.note} onChange={(note) => patchEntry(day, { note })} />
        </div>
      </section>

      <footer className="day-foot">
        {all.length > 0 && (
          <div className="progress" aria-hidden="true">
            <i style={{ width: `${(filled / all.length) * 100}%` }} />
          </div>
        )}
        <p>
          {all.length > 0 && `${filled} von ${all.length} Feldern ausgefüllt`}
          {streak > 1 && ` · ${streak} Tage in Folge`}
        </p>
        {day === today && entry.mood !== null && <p className="good-night">Das war’s für heute. Schlaf gut.</p>}
      </footer>
    </div>
  );
}
