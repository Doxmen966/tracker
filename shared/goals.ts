import { addDays, dayRange, shiftSpan, spanEnd, spanStart, type Day } from './dates.ts';
import type { DayCondition, Entry, Field, Goal, Value } from './types.ts';
import { canSum, formatFor, optionLabel, toNumber } from './values.ts';

export type Entries = ReadonlyMap<Day, Entry>;

/**
 * met: erreicht, missed: verfehlt, open: Zeitraum läuft noch, none: keine Daten
 */
export type GoalStatus = 'met' | 'missed' | 'open' | 'none';

export interface GoalResult {
  start: Day;
  status: GoalStatus;
  /** Aktueller Stand: Summe, Schnitt oder Anzahl Tage. Bei Tageszielen 1 oder 0. */
  value: number;
  /** Zahl der ausgefüllten Tage im Zeitraum */
  filled: number;
}

const compare = (cmp: 'min' | 'max' | undefined, v: number, target: number) =>
  cmp === 'max' ? v <= target + 1e-9 : v >= target - 1e-9;

export function meetsCondition(field: Field, cond: DayCondition, v: Value): boolean {
  if (field.type === 'boolean') return v === (cond.value ?? true);
  if (field.type === 'choice') return cond.options?.includes(v as string) ?? false;
  if (field.type === 'multi') return (v as string[]).some((x) => cond.options?.includes(x));
  return compare(cond.cmp, toNumber(field.type, v)!, cond.target ?? 0);
}

/** Wertet ein Ziel für den Zeitraum aus, in dem `day` liegt. */
export function evaluateGoal(field: Field, goal: Goal, entries: Entries, day: Day, today: Day): GoalResult {
  const start = spanStart(day, goal.period);
  const end = spanEnd(day, goal.period);
  const running = end >= today;
  const values: Value[] = [];
  for (const d of dayRange(start, end < today ? end : today)) {
    const v = entries.get(d)?.values[field.id];
    if (v !== undefined) values.push(v);
  }
  const base = { start, filled: values.length };

  if (goal.mode === 'day') {
    if (!values.length) return { ...base, value: 0, status: running ? 'open' : 'none' };
    const ok = meetsCondition(field, goal.cond!, values[0]);
    // Ein Mindestwert kann heute noch wachsen, ein überschrittener Höchstwert bleibt überschritten.
    const pending = running && !ok && canSum(field.type) && goal.cond!.cmp !== 'max';
    return { ...base, value: ok ? 1 : 0, status: ok ? 'met' : pending ? 'open' : 'missed' };
  }

  let value: number;
  if (goal.mode === 'days') value = values.filter((v) => meetsCondition(field, goal.cond!, v)).length;
  else {
    value = values.reduce((a: number, v) => a + toNumber(field.type, v)!, 0);
    if (goal.mode === 'avg') value = values.length ? value / values.length : 0;
  }
  if (!values.length) return { ...base, value, status: running ? 'open' : 'none' };

  const ok = compare(goal.cmp, value, goal.target!);
  if (!running) return { ...base, value, status: ok ? 'met' : 'missed' };
  // Im laufenden Zeitraum steht nur fest, was sich nicht mehr ändern kann.
  if (goal.mode === 'avg') return { ...base, value, status: 'open' };
  if (goal.cmp === 'max') return { ...base, value, status: ok ? 'open' : 'missed' };
  return { ...base, value, status: ok ? 'met' : 'open' };
}

/** Die letzten n Zeiträume, ältester zuerst, der laufende ist der letzte. */
export function goalHistory(field: Field, goal: Goal, entries: Entries, today: Day, n: number): GoalResult[] {
  return Array.from({ length: n }, (_, i) =>
    evaluateGoal(field, goal, entries, shiftSpan(today, goal.period, i - n + 1), today),
  );
}

export function goalStreak(history: GoalResult[]): number {
  let n = 0;
  for (let i = history.length - 1; i >= 0; i--) {
    const { status } = history[i];
    if (status === 'met') n++;
    else if (!(status === 'open' && i === history.length - 1)) break;
  }
  return n;
}

export function goalRate(history: GoalResult[]): { met: number; total: number } {
  const done = history.filter((r) => r.status === 'met' || r.status === 'missed');
  return { met: done.filter((r) => r.status === 'met').length, total: done.length };
}

const PER = { day: 'am Tag', week: 'pro Woche', month: 'pro Monat' };
const cmpWord = (c?: string) => (c === 'max' ? 'höchstens' : 'mindestens');

function describeCondition(field: Field, cond: DayCondition): string {
  if (field.type === 'boolean') return cond.value === false ? 'Nein' : 'Ja';
  if (cond.options) return cond.options.map((o) => optionLabel(field.config, o)).join(' oder ');
  const t = formatFor(field.type, field.config, cond.target ?? 0, 2);
  if (field.type === 'time') return cond.cmp === 'max' ? `bis ${t}` : `ab ${t}`;
  return `${cmpWord(cond.cmp)} ${t}`;
}

export function describeGoal(field: Field, goal: Goal): string {
  if (goal.mode === 'day') {
    const c = describeCondition(field, goal.cond!);
    return field.type === 'boolean' || goal.cond!.options || field.type === 'time' ? `jeden Tag ${c}` : `${c} am Tag`;
  }
  if (goal.mode === 'days') {
    const c = describeCondition(field, goal.cond!);
    const n = goal.target!;
    return `${cmpWord(goal.cmp)} ${n} ${n === 1 ? 'Tag' : 'Tage'} ${PER[goal.period]}: ${c}`;
  }
  const t = formatFor(field.type, field.config, goal.target!, 2);
  if (goal.mode === 'avg') {
    const word = field.type === 'time' ? (goal.cmp === 'max' ? 'spätestens' : 'frühestens') : cmpWord(goal.cmp);
    return `im Schnitt ${word} ${t} ${PER[goal.period]}`;
  }
  return `${cmpWord(goal.cmp)} ${t} ${PER[goal.period]}`;
}

/** Kurzer Stand, z. B. "2 von 3 Tagen diese Woche". */
export function describeProgress(field: Field, goal: Goal, r: GoalResult): string {
  const when = { day: 'heute', week: 'diese Woche', month: 'diesen Monat' }[goal.period];
  if (goal.mode === 'day') return { met: 'geschafft', missed: 'nicht erreicht', open: 'noch offen', none: 'keine Angabe' }[r.status];
  if (goal.mode === 'days') return `${r.value} von ${cmpWord(goal.cmp)} ${goal.target} Tagen ${when}`;
  if (!r.filled) return `${when} noch nichts eingetragen`;
  const f = (n: number) => formatFor(field.type, field.config, n, 1);
  if (goal.mode === 'avg') return `${when} im Schnitt ${f(r.value)}`;
  return `${f(r.value)} von ${cmpWord(goal.cmp)} ${f(goal.target!)} ${when}`;
}

/** Tage in Folge mit Eintrag. Ein noch leerer heutiger Tag unterbricht die Serie nicht. */
export function entryStreak(entries: Entries, today: Day): number {
  let day = entries.has(today) ? today : addDays(today, -1);
  let n = 0;
  while (entries.has(day)) {
    n++;
    day = addDays(day, -1);
  }
  return n;
}
