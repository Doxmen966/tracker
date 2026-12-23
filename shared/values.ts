import type { Entry, Field, FieldConfig, FieldType, Goal, Value } from './types.ts';

export const FIELD_TYPES: Record<FieldType, { label: string; hint: string }> = {
  boolean: { label: 'Ja / Nein', hint: 'z. B. Trainiert?' },
  choice: { label: 'Auswahl', hint: 'genau eine Option' },
  multi: { label: 'Mehrfachauswahl', hint: 'mehrere Optionen' },
  count: { label: 'Anzahl', hint: 'mit Plus und Minus' },
  scale: { label: 'Skala', hint: 'z. B. 1 bis 5' },
  number: { label: 'Zahl', hint: 'z. B. Gewicht' },
  time: { label: 'Uhrzeit', hint: 'z. B. Einschlafzeit' },
  duration: { label: 'Dauer', hint: 'Stunden und Minuten' },
  text: { label: 'Freitext', hint: 'ein paar Worte' },
};

export const MOODS = ['Schlecht', 'Mäßig', 'Okay', 'Gut', 'Großartig'];

const NUMERIC: FieldType[] = ['count', 'scale', 'number', 'time', 'duration'];
export const isNumeric = (t: FieldType) => NUMERIC.includes(t);
export const canSum = (t: FieldType) => t === 'count' || t === 'number' || t === 'duration';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
export const isTime = (s: unknown): s is string => typeof s === 'string' && TIME.test(s);

/**
 * Uhrzeiten vor 4 Uhr zählen als späte Nacht (0:15 → 24:15).
 * So liegt "0:15 ins Bett" hinter "23:30" und der Durchschnitt stimmt.
 */
const NIGHT_ENDS = 4 * 60;
export function timeToMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number);
  const min = h * 60 + m;
  return min < NIGHT_ENDS ? min + 1440 : min;
}
export function minutesToTime(min: number): string {
  const m = ((Math.round(min) % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

/** Zahlenwert für Berechnungen. Ja/Nein wird zu 1/0, Text und Auswahl haben keinen. */
export function toNumber(type: FieldType, v: Value | undefined): number | null {
  if (v === undefined) return null;
  if (type === 'boolean') return v ? 1 : 0;
  if (type === 'time') return timeToMinutes(v as string);
  return isNumeric(type) ? (v as number) : null;
}

export const formatNumber = (n: number, digits = 1) =>
  new Intl.NumberFormat('de-DE', { maximumFractionDigits: digits }).format(n);

export function formatDuration(min: number): string {
  const m = Math.round(Math.abs(min));
  const sign = min < 0 && m > 0 ? '-' : '';
  const h = Math.floor(m / 60);
  if (h === 0) return `${sign}${m} min`;
  if (h >= 100) return `${sign}${formatNumber(Math.round(m / 60))} h`;
  return m % 60 ? `${sign}${h} h ${m % 60} min` : `${sign}${h} h`;
}

/** Formatiert einen berechneten Zahlenwert (Schnitt, Summe, Ziel) in der Einheit des Felds. */
export function formatFor(type: FieldType, config: FieldConfig, n: number, digits = 1): string {
  if (type === 'boolean') return `${Math.round(n * 100)} %`;
  if (type === 'time') return minutesToTime(n);
  if (type === 'duration') return formatDuration(n);
  const s = formatNumber(n, digits);
  return config.unit ? `${s} ${config.unit}` : s;
}

export function optionLabel(config: FieldConfig, id: string): string {
  return config.options?.find((o) => o.id === id)?.label ?? '?';
}

export function formatValue(field: Pick<Field, 'type' | 'config'>, v: Value | undefined): string {
  if (v === undefined) return '';
  switch (field.type) {
    case 'boolean':
      return v ? 'Ja' : 'Nein';
    case 'choice':
      return optionLabel(field.config, v as string);
    case 'multi':
      return (v as string[]).map((id) => optionLabel(field.config, id)).join(', ');
    case 'time':
    case 'text':
      return v as string;
    default:
      return formatFor(field.type, field.config, v as number, 3);
  }
}

class Invalid extends Error {}
export { Invalid as InvalidInput };

/** Prüft einen Wert gegen das Feld. Leere Texte und leere Auswahlen gelten als "nicht ausgefüllt". */
export function checkValue(field: Pick<Field, 'type' | 'config' | 'name'>, v: unknown): Value | null {
  const bad = () => new Invalid(`Ungültiger Wert für „${field.name}“`);
  const ids = new Set(field.config.options?.map((o) => o.id));
  if (v === null) return null;
  switch (field.type) {
    case 'boolean':
      if (typeof v !== 'boolean') throw bad();
      return v;
    case 'choice':
      if (typeof v !== 'string' || !ids.has(v)) throw bad();
      return v;
    case 'multi':
      if (!Array.isArray(v) || !v.every((x) => typeof x === 'string' && ids.has(x))) throw bad();
      return v.length ? [...new Set(v as string[])] : null;
    case 'time':
      if (!isTime(v)) throw bad();
      return v;
    case 'text':
      if (typeof v !== 'string' || v.length > 10_000) throw bad();
      return v.trim() ? v : null;
    default: {
      if (typeof v !== 'number' || !Number.isFinite(v)) throw bad();
      if (field.type === 'scale' && (v < (field.config.min ?? 1) || v > (field.config.max ?? 5))) throw bad();
      if ((field.type === 'count' || field.type === 'duration') && v < 0) throw bad();
      return v;
    }
  }
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);

export function checkOptions(raw: unknown): Option[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: Option[] = [];
  for (const o of raw) {
    const id = str(o?.id, 40);
    const label = str(o?.label, 60);
    if (!id || !label || seen.has(id)) continue;
    seen.add(id);
    out.push(o.archived ? { id, label, archived: true } : { id, label });
  }
  return out;
}
type Option = NonNullable<FieldConfig['options']>[number];

export function checkConfig(type: FieldType, raw: Record<string, unknown>): FieldConfig {
  const c: FieldConfig = {};
  if (type === 'choice' || type === 'multi') {
    c.options = checkOptions(raw.options);
    if (!c.options.some((o) => !o.archived)) throw new Invalid('Bitte mindestens eine Option anlegen.');
  }
  if (type === 'count' || type === 'number') {
    const unit = str(raw.unit, 20);
    if (unit) c.unit = unit;
  }
  if (type === 'count') {
    const step = num(raw.step);
    if (step !== undefined && step <= 0) throw new Invalid('Die Schrittweite muss größer als 0 sein.');
    if (step !== undefined && step !== 1) c.step = step;
  }
  if (type === 'scale') {
    c.min = Math.round(num(raw.min) ?? 1);
    c.max = Math.round(num(raw.max) ?? 5);
    if (c.max <= c.min || c.max - c.min > 10) throw new Invalid('Die Skala braucht 2 bis 11 Stufen.');
    const lo = str(raw.minLabel, 30);
    const hi = str(raw.maxLabel, 30);
    if (lo) c.minLabel = lo;
    if (hi) c.maxLabel = hi;
  }
  return c;
}

export function checkGoals(type: FieldType, config: FieldConfig, raw: unknown): Goal[] {
  if (type === 'text' || !Array.isArray(raw)) return [];
  const ids = new Set(config.options?.map((o) => o.id));
  return raw.map((g, i): Goal => {
    const id = str(g?.id, 40) || `z${i}`;
    const period = g?.period;
    if (period !== 'day' && period !== 'week' && period !== 'month') throw new Invalid('Ziel ohne Zeitraum.');
    const mode = period === 'day' ? 'day' : g.mode;
    const cmp = g.cmp === 'max' ? 'max' : 'min';
    const target = num(g.target);
    if (mode === 'sum' || mode === 'avg') {
      if (mode === 'sum' ? !canSum(type) : !isNumeric(type)) throw new Invalid('Dieses Ziel passt nicht zum Feld.');
      if (target === undefined) throw new Invalid('Bitte einen Zielwert eintragen.');
      return { id, period, mode, cmp, target };
    }
    if (mode !== 'day' && mode !== 'days') throw new Invalid('Unbekannte Zielart.');
    const cond: Goal['cond'] = {};
    if (type === 'boolean') cond.value = g.cond?.value !== false;
    else if (type === 'choice' || type === 'multi') {
      cond.options = (Array.isArray(g.cond?.options) ? g.cond.options : []).filter((x: string) => ids.has(x));
      if (!cond.options?.length) throw new Invalid('Bitte für das Ziel mindestens eine Option wählen.');
    } else {
      cond.cmp = g.cond?.cmp === 'max' ? 'max' : 'min';
      cond.target = num(g.cond?.target);
      if (cond.target === undefined) throw new Invalid('Bitte einen Zielwert eintragen.');
    }
    if (mode === 'day') return { id, period, mode, cond };
    if (target === undefined || target < 0) throw new Invalid('Bitte die Anzahl der Tage eintragen.');
    return { id, period, mode, cond, cmp, target };
  });
}

export const isEmptyEntry = (e: Entry) =>
  e.mood === null && !e.feelings.length && !e.note.trim() && !Object.keys(e.values).length;
