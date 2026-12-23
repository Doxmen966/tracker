import { Minus, Plus, X } from 'lucide-react';
import { useLayoutEffect, useRef } from 'react';
import type { Field, Value } from '../../shared/types.ts';
import { formatNumber } from '../../shared/values.ts';
import { Chip, DurationInput, NumberInput, Segmented } from './ui.tsx';

interface Props {
  field: Field;
  value: Value | undefined;
  onChange: (v: Value | null) => void;
}

/** Diese Typen passen neben den Feldnamen, die übrigen brauchen eine eigene Zeile. */
export const isInline = (f: Field) => ['boolean', 'count', 'number', 'time', 'duration'].includes(f.type);

export function AutoTextarea(props: { value: string; onChange: (s: string) => void; placeholder?: string; label: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [props.value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      aria-label={props.label}
      placeholder={props.placeholder}
      value={props.value}
      onChange={(e) => props.onChange(e.target.value)}
    />
  );
}

export function FieldControl({ field, value, onChange }: Props) {
  const { config, type, name } = field;
  switch (type) {
    case 'boolean': {
      const v = value === undefined ? '' : value ? 'y' : 'n';
      return (
        <Segmented
          label={name}
          value={v}
          options={[['y', 'Ja'], ['n', 'Nein']]}
          onChange={(x) => onChange(x === v ? null : x === 'y')}
        />
      );
    }
    case 'choice':
    case 'multi': {
      const selected = value === undefined ? [] : type === 'multi' ? (value as string[]) : [value as string];
      const shown = (config.options ?? []).filter((o) => !o.archived || selected.includes(o.id));
      return (
        <div className="chips" role={type === 'choice' ? 'radiogroup' : 'group'} aria-label={name}>
          {shown.map((o) => {
            const on = selected.includes(o.id);
            return (
              <Chip
                key={o.id}
                on={on}
                role={type === 'choice' ? 'radio' : undefined}
                onClick={() => {
                  if (type === 'choice') onChange(on ? null : o.id);
                  else onChange(on ? selected.filter((x) => x !== o.id) : [...selected, o.id]);
                }}
              >
                {o.label}
              </Chip>
            );
          })}
        </div>
      );
    }
    case 'count': {
      const step = config.step ?? 1;
      const n = value as number | undefined;
      const round = (x: number) => Math.round(x * 1000) / 1000;
      return (
        <div className="stepper">
          <button
            type="button"
            aria-label={`${name}: weniger`}
            // Von leer auf 0, von 0 zurück auf leer
            onClick={() => onChange(n === undefined ? 0 : n <= 0 ? null : Math.max(0, round(n - step)))}
          >
            <Minus size={18} />
          </button>
          <output aria-live="polite" className={n === undefined ? 'unset' : ''}>
            {n === undefined ? '–' : formatNumber(n, 3)}
            {config.unit && <small>{config.unit}</small>}
          </output>
          <button type="button" aria-label={`${name}: mehr`} onClick={() => onChange(round((n ?? 0) + step))}>
            <Plus size={18} />
          </button>
        </div>
      );
    }
    case 'scale': {
      const min = config.min ?? 1;
      const max = config.max ?? 5;
      const steps = Array.from({ length: max - min + 1 }, (_, i) => min + i);
      return (
        <div>
          <div className="scale" role="radiogroup" aria-label={name}>
            {steps.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={value === s}
                className={value !== undefined && s < (value as number) ? 'below' : ''}
                onClick={() => onChange(value === s ? null : s)}
              >
                {s}
              </button>
            ))}
          </div>
          {(config.minLabel || config.maxLabel) && (
            <div className="scale-ends">
              <span>{config.minLabel}</span>
              <span>{config.maxLabel}</span>
            </div>
          )}
        </div>
      );
    }
    case 'number':
      return <NumberInput label={name} unit={config.unit} value={value as number | undefined} onChange={onChange} />;
    case 'time':
      return (
        <span className="time-input">
          <input
            type="time"
            aria-label={name}
            className={value === undefined ? 'unset' : ''}
            value={(value as string) ?? ''}
            onChange={(e) => onChange(e.target.value || null)}
          />
          {value !== undefined && (
            <button type="button" className="icon-btn small" aria-label={`${name}: leeren`} onClick={() => onChange(null)}>
              <X size={16} />
            </button>
          )}
        </span>
      );
    case 'duration':
      return <DurationInput label={name} value={value as number | undefined} onChange={onChange} />;
    case 'text':
      return <AutoTextarea label={name} placeholder="Schreib etwas …" value={(value as string) ?? ''} onChange={(s) => onChange(s || null)} />;
  }
}
