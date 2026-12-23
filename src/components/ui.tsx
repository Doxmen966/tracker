import { ArrowLeft, Check } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { isTime, minutesToTime, timeToMinutes } from '../../shared/values.ts';
import type { FieldType } from '../../shared/types.ts';
import { back } from '../router.ts';
import { COLORS, iconFor } from '../icons.ts';

export function PageHead({ title, parent, children }: { title: string; parent?: string; children?: ReactNode }) {
  return (
    <header className="page-head">
      {parent !== undefined && (
        <button type="button" className="icon-btn" onClick={() => back(parent)} aria-label="Zurück">
          <ArrowLeft size={22} />
        </button>
      )}
      <h1>{title}</h1>
      {children}
    </header>
  );
}

export function AreaIcon({ icon, color, size = 18 }: { icon: string; color: number; size?: number }) {
  const Icon = iconFor(icon);
  return (
    <span className="area-icon" style={{ '--tint': COLORS[color] } as React.CSSProperties}>
      <Icon size={size} strokeWidth={2} />
    </span>
  );
}

export function Segmented<T extends string>(props: {
  value: T;
  options: [T, string][];
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div className="segmented" role="radiogroup" aria-label={props.label}>
      {props.options.map(([v, label]) => (
        <button key={v} type="button" role="radio" aria-checked={v === props.value} onClick={() => props.onChange(v)}>
          {label}
        </button>
      ))}
    </div>
  );
}

export function Chip({ on, onClick, children, role }: { on: boolean; onClick: () => void; children: ReactNode; role?: 'radio' }) {
  return (
    <button
      type="button"
      className={`chip ${on ? 'on' : ''}`}
      onClick={onClick}
      {...(role ? { role, 'aria-checked': on } : { 'aria-pressed': on })}
    >
      {children}
    </button>
  );
}

export function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="toggle-row" onClick={() => onChange(!on)}>
      <span>
        {label}
        {hint && <small>{hint}</small>}
      </span>
      <i className="toggle">
        <b />
      </i>
    </button>
  );
}

export function Labeled({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="labeled">
      <label htmlFor={id}>{label}</label>
      {children(id)}
      {hint && <small>{hint}</small>}
    </div>
  );
}

const show = (n: number | null | undefined) => (n === null || n === undefined ? '' : String(n).replace('.', ','));
const parse = (s: string): number | null | undefined => {
  if (!s.trim()) return null;
  const n = Number(s.trim().replace(/\.(?=\d{3}(\D|$))/g, s.includes(',') ? '' : '.').replace(',', '.'));
  return Number.isFinite(n) ? n : undefined;
};

/** Zahleneingabe mit Komma oder Punkt. Meldet nur gültige Zahlen und null für leer. */
export function NumberInput(props: {
  value: number | null | undefined;
  onChange: (n: number | null) => void;
  id?: string;
  label?: string;
  unit?: string;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  const text = draft ?? show(props.value);
  return (
    <span className="number-input">
      <input
        id={props.id}
        aria-label={props.label}
        type="text"
        inputMode="decimal"
        autoComplete="off"
        placeholder={props.placeholder ?? '–'}
        aria-invalid={parse(text) === undefined}
        value={text}
        onChange={(e) => {
          setDraft(e.target.value);
          const n = parse(e.target.value);
          if (n !== undefined) props.onChange(n);
        }}
        onBlur={() => setDraft(null)}
      />
      {props.unit && <span>{props.unit}</span>}
    </span>
  );
}

export function DurationInput({ value, onChange, label }: { value: number | null | undefined; onChange: (n: number | null) => void; label: string }) {
  const h = value == null ? null : Math.floor(value / 60);
  const m = value == null ? null : value % 60;
  const set = (nh: number | null, nm: number | null) => {
    if (nh === null && nm === null) return onChange(null);
    onChange(Math.max(0, Math.round((nh ?? 0) * 60 + (nm ?? 0))));
  };
  // "0 min" erst zeigen, wenn es eine Stunde dazu gibt, sonst stört die Null beim Tippen.
  return (
    <span className="duration-input">
      <NumberInput label={`${label}, Stunden`} value={h === 0 && m ? null : h} unit="h" onChange={(n) => set(n, m || null)} />
      <NumberInput label={`${label}, Minuten`} value={m === 0 ? null : m} unit="min" onChange={(n) => set(h || null, n)} />
    </span>
  );
}

/** Zielwert in der passenden Eingabe für den Feldtyp. Uhrzeiten werden als Minuten geführt. */
export function MeasureInput(props: { type: FieldType; unit?: string; value: number | undefined; onChange: (n: number | undefined) => void; label: string }) {
  if (props.type === 'duration') {
    return <DurationInput label={props.label} value={props.value} onChange={(n) => props.onChange(n ?? undefined)} />;
  }
  if (props.type === 'time') {
    return (
      <input
        type="time"
        aria-label={props.label}
        value={props.value === undefined ? '' : minutesToTime(props.value)}
        onChange={(e) => props.onChange(isTime(e.target.value) ? timeToMinutes(e.target.value) : undefined)}
      />
    );
  }
  return <NumberInput label={props.label} unit={props.unit} value={props.value} onChange={(n) => props.onChange(n ?? undefined)} />;
}

/** Löschen erst nach zweitem Tippen, ohne Systemdialog */
export function ConfirmButton({ label, confirm, onConfirm }: { label: string; confirm: string; onConfirm: () => void }) {
  const [armed, setArmed] = useState(false);
  return (
    <button type="button" className={`btn danger ${armed ? 'armed' : ''}`} onBlur={() => setArmed(false)} onClick={() => (armed ? onConfirm() : setArmed(true))}>
      {armed ? confirm : label}
    </button>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="empty">
      <strong>{title}</strong>
      {children && <p>{children}</p>}
    </div>
  );
}

export const Tick = ({ size = 14 }: { size?: number }) => <Check size={size} strokeWidth={3} aria-hidden="true" />;
