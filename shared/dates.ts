import type { Period } from './types.ts';

/** Tage werden überall als "YYYY-MM-DD" geführt und in UTC gerechnet, damit die Sommerzeit nicht stört. */
export type Day = string;

const MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, '0');

export const toUtc = (day: Day) => new Date(`${day}T00:00:00Z`);
export const fromUtc = (d: Date): Day => d.toISOString().slice(0, 10);
export const addDays = (day: Day, n: number): Day => fromUtc(new Date(toUtc(day).getTime() + n * MS));
export const diffDays = (a: Day, b: Day) => Math.round((toUtc(a).getTime() - toUtc(b).getTime()) / MS);

/** 0 = Montag … 6 = Sonntag */
export const weekday = (day: Day) => (toUtc(day).getUTCDay() + 6) % 7;

export function isDay(s: unknown): s is Day {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = toUtc(s);
  return !Number.isNaN(d.getTime()) && fromUtc(d) === s;
}

/** Der Tag, zu dem ein Zeitpunkt gehört: um 0:30 Uhr füllt man noch den gestrigen Abend aus. */
export function logicalDay(now: Date, dayStartHour: number): Day {
  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  return now.getHours() < dayStartHour ? addDays(day, -1) : day;
}

export type Span = 'day' | 'week' | 'month' | 'year';

export function spanStart(day: Day, span: Span | Period): Day {
  if (span === 'week') return addDays(day, -weekday(day));
  if (span === 'month') return `${day.slice(0, 7)}-01`;
  if (span === 'year') return `${day.slice(0, 4)}-01-01`;
  return day;
}

/** Beginn des Zeitraums, der n Zeiträume vor (n < 0) oder nach dem von `day` liegt. */
export function shiftSpan(day: Day, span: Span | Period, n: number): Day {
  const start = spanStart(day, span);
  if (span === 'day') return addDays(start, n);
  if (span === 'week') return addDays(start, 7 * n);
  const d = toUtc(start);
  if (span === 'month') d.setUTCMonth(d.getUTCMonth() + n);
  else d.setUTCFullYear(d.getUTCFullYear() + n);
  return fromUtc(d);
}

export const spanEnd = (day: Day, span: Span | Period): Day => addDays(shiftSpan(day, span, 1), -1);

export function dayRange(from: Day, to: Day): Day[] {
  const n = diffDays(to, from);
  return Array.from({ length: Math.max(0, n + 1) }, (_, i) => addDays(from, i));
}

export function isoWeek(day: Day): number {
  const thursday = addDays(spanStart(day, 'week'), 3);
  return 1 + Math.floor(diffDays(thursday, `${thursday.slice(0, 4)}-01-01`) / 7);
}

export function formatDay(day: Day, opts: Intl.DateTimeFormatOptions): string {
  return new Intl.DateTimeFormat('de-DE', { ...opts, timeZone: 'UTC' }).format(toUtc(day));
}

export const WEEKDAYS = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];
export const WEEKDAYS_LONG = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];
