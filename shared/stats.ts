import { addDays, weekday, type Day } from './dates.ts';
import type { Entries } from './goals.ts';
import type { Entry, Field, Value } from './types.ts';
import { formatFor, isNumeric, optionLabel, toNumber } from './values.ts';

export const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);
export function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}
const variance = (xs: number[]) => {
  const m = mean(xs);
  return xs.reduce((a, x) => a + (x - m) ** 2, 0) / (xs.length - 1);
};

/** Gleitender Schnitt über `window` Tage. Lücken bleiben Lücken, wenn im Fenster zu wenig Werte liegen. */
export function rolling(values: (number | null)[], window: number): (number | null)[] {
  const need = Math.max(2, Math.ceil(window / 4));
  return values.map((_, i) => {
    const xs = values.slice(Math.max(0, i - window + 1), i + 1).filter((v) => v !== null);
    return xs.length >= need ? mean(xs) : null;
  });
}

// --- Signifikanz ------------------------------------------------------------

function logGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.001208650973866179, -0.000005395239384953];
  let y = x;
  const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let s = 1.000000000190015;
  for (const k of c) s += k / ++y;
  return -t + Math.log((2.5066282746310005 * s) / x);
}

/** Regularisierte unvollständige Betafunktion (Kettenbruch nach Lentz) */
function incompleteBeta(a: number, b: number, x: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const front = Math.exp(logGamma(a + b) - logGamma(a) - logGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  if (x > (a + 1) / (a + b + 2)) return 1 - incompleteBeta(b, a, 1 - x);
  const tiny = 1e-30;
  const guard = (v: number) => (Math.abs(v) < tiny ? tiny : v);
  let c = 1;
  let d = 1 / guard(1 - ((a + b) * x) / (a + 1));
  let h = d;
  for (let m = 1; m <= 200; m++) {
    const m2 = 2 * m;
    let k = (m * (b - m) * x) / ((a + m2 - 1) * (a + m2));
    d = 1 / guard(1 + k * d);
    c = guard(1 + k / c);
    h *= d * c;
    k = (-(a + m) * (a + b + m) * x) / ((a + m2) * (a + m2 + 1));
    d = 1 / guard(1 + k * d);
    c = guard(1 + k / c);
    const step = d * c;
    h *= step;
    if (Math.abs(step - 1) < 1e-10) break;
  }
  return (front * h) / a;
}

/** Zweiseitiger p-Wert der t-Verteilung */
export const tTestP = (t: number, df: number) => incompleteBeta(df / 2, 0.5, df / (df + t * t));

export function welchP(a: number[], b: number[]): number {
  const va = variance(a) / a.length;
  const vb = variance(b) / b.length;
  if (va + vb === 0) return mean(a) === mean(b) ? 1 : 0;
  const t = (mean(a) - mean(b)) / Math.sqrt(va + vb);
  const df = (va + vb) ** 2 / (va ** 2 / (a.length - 1) + vb ** 2 / (b.length - 1));
  return tTestP(t, df);
}

function ranks(xs: number[]): number[] {
  const order = xs.map((x, i) => [x, i]).sort((a, b) => a[0] - b[0]);
  const out = new Array<number>(xs.length);
  for (let i = 0; i < order.length; ) {
    let j = i;
    while (j + 1 < order.length && order[j + 1][0] === order[i][0]) j++;
    for (let k = i; k <= j; k++) out[order[k][1]] = (i + j) / 2 + 1;
    i = j + 1;
  }
  return out;
}

export function spearman(xs: number[], ys: number[]): { rho: number; p: number } {
  const a = ranks(xs);
  const b = ranks(ys);
  const ma = mean(a);
  const mb = mean(b);
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += (a[i] - ma) * (b[i] - mb);
    aa += (a[i] - ma) ** 2;
    bb += (b[i] - mb) ** 2;
  }
  if (!aa || !bb) return { rho: 0, p: 1 };
  const rho = ab / Math.sqrt(aa * bb);
  const df = a.length - 2;
  return { rho, p: Math.abs(rho) > 0.999999 ? 0 : tTestP(rho * Math.sqrt(df / (1 - rho * rho)), df) };
}

// --- Zusammenhänge ----------------------------------------------------------

/** Was man messen kann: die Stimmung oder ein Feld mit Zahlenwert. */
export interface Measure {
  key: string;
  label: string;
  field: Field | null;
  get: (e: Entry) => number | null;
}

export const MOOD: Measure = { key: 'mood', label: 'Stimmung', field: null, get: (e) => e.mood };

export const measureOf = (field: Field): Measure => ({
  key: String(field.id),
  label: field.name,
  field,
  get: (e) => toNumber(field.type, e.values[field.id]),
});

export const formatMeasure = (m: Measure, n: number, digits = 1): string =>
  m.field
    ? formatFor(m.field.type, m.field.config, n, digits)
    : new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(n);

/** Unterschied zweier Werte mit Vorzeichen, bei Uhrzeiten als Dauer */
export function formatDelta(m: Measure, d: number): string {
  const sign = d >= 0 ? '+' : '−';
  const abs = Math.abs(d);
  if (m.field?.type === 'time') return sign + formatFor('duration', {}, abs);
  if (m.field?.type === 'boolean') return `${sign}${Math.round(abs * 100)} Punkte`;
  return sign + formatMeasure(m, abs);
}

export type Certainty = 'clear' | 'likely' | 'unclear';

export interface Finding {
  key: string;
  field: Field | null;
  /** z. B. "Trainiert" oder "Arbeitsort: Kunde" */
  label: string;
  /** Beschreibung der beiden Gruppen */
  withLabel: string;
  withoutLabel: string;
  withMean: number;
  withoutMean: number;
  withDays: number;
  withoutDays: number;
  p: number;
  certainty: Certainty;
}

const MIN_GROUP = 5;

interface Pair {
  v: Value;
  y: number;
}

/**
 * Sucht, welche Angaben mit dem Zielwert zusammenhängen.
 * lag = 1 vergleicht die Angabe eines Tages mit dem Zielwert am Folgetag.
 */
export function findConnections(
  fields: Field[],
  target: Measure,
  entries: Entries,
  days: Day[],
  lag: 0 | 1,
): Finding[] {
  const out: Omit<Finding, 'certainty'>[] = [];

  const pairs = (get: (e: Entry) => Value | null | undefined): Pair[] => {
    const res: Pair[] = [];
    for (const day of days) {
      const e = entries.get(day);
      const f = lag ? entries.get(addDays(day, lag)) : e;
      if (!e || !f) continue;
      const v = get(e);
      const y = target.get(f);
      if (v !== undefined && v !== null && y !== null) res.push({ v, y });
    }
    return res;
  };

  const compare = (
    head: Pick<Finding, 'key' | 'field' | 'label' | 'withLabel' | 'withoutLabel'>,
    data: Pair[],
    inGroup: (v: Value) => boolean,
    p?: number,
  ) => {
    const a = data.filter((d) => inGroup(d.v)).map((d) => d.y);
    const b = data.filter((d) => !inGroup(d.v)).map((d) => d.y);
    if (a.length < MIN_GROUP || b.length < MIN_GROUP) return;
    out.push({
      ...head,
      withMean: mean(a),
      withoutMean: mean(b),
      withDays: a.length,
      withoutDays: b.length,
      p: p ?? welchP(a, b),
    });
  };

  const numeric = (key: string, field: Field | null, label: string, data: Pair[], fmt: (n: number) => string) => {
    const xs = data.map((d) => d.v as number);
    if (new Set(xs).size < 2) return;
    const { p } = spearman(xs, data.map((d) => d.y));
    // Am Median teilen. Liegen zu viele Werte genau darauf, zählt er zur unteren Hälfte.
    const m = median(xs);
    const strict = xs.filter((x) => x > m).length >= MIN_GROUP;
    const time = field?.type === 'time';
    const [over, under] = strict
      ? [time ? `nach ${fmt(m)}` : `über ${fmt(m)}`, time ? `bis ${fmt(m)}` : `höchstens ${fmt(m)}`]
      : [time ? `ab ${fmt(m)}` : `mindestens ${fmt(m)}`, time ? `vor ${fmt(m)}` : `unter ${fmt(m)}`];
    compare({ key, field, label, withLabel: over, withoutLabel: under }, data, (v) =>
      strict ? (v as number) > m : (v as number) >= m, p);
  };

  for (const field of fields) {
    if (String(field.id) === target.key && lag === 0) continue;
    const data = pairs((e) => e.values[field.id]);
    const key = String(field.id);
    if (field.type === 'boolean') {
      compare({ key, field, label: field.name, withLabel: 'Ja', withoutLabel: 'Nein' }, data, (v) => v === true);
    } else if (field.type === 'choice' || field.type === 'multi') {
      const used = new Set(data.flatMap((d) => d.v as string | string[]));
      // Bei nur zwei Möglichkeiten sagt der zweite Vergleich dasselbe wie der erste.
      const ids = field.type === 'choice' && used.size === 2 ? [...used].slice(0, 1) : [...used];
      for (const id of ids) {
        const name = optionLabel(field.config, id);
        compare({ key: `${key}:${id}`, field, label: `${field.name}: ${name}`, withLabel: name, withoutLabel: 'sonst' }, data, (v) =>
          Array.isArray(v) ? v.includes(id) : v === id);
      }
    } else if (isNumeric(field.type)) {
      const nums = data.map((d) => ({ v: toNumber(field.type, d.v)!, y: d.y }));
      numeric(key, field, field.name, nums, (n) => formatFor(field.type, field.config, n, 2));
    }
  }

  if (target.key !== 'mood' || lag === 1) {
    numeric('mood', null, 'Stimmung', pairs((e) => e.mood), (n) => formatMeasure(MOOD, n));
  }
  const weekend = pairs((e) => weekday(e.day) >= 5);
  compare(
    { key: 'weekend', field: null, label: 'Wochenende', withLabel: 'Sa und So', withoutLabel: 'Mo bis Fr' },
    weekend,
    (v) => v === true,
  );

  return rate(out);
}

/**
 * Bei vielen Vergleichen sind einige zufällig auffällig. Die Schwellen gelten deshalb
 * für die nach Benjamini und Hochberg korrigierten p-Werte.
 */
function rate(list: Omit<Finding, 'certainty'>[]): Finding[] {
  const sorted = [...list].sort((a, b) => a.p - b.p);
  const q = new Array<number>(sorted.length);
  let last = 1;
  for (let i = sorted.length - 1; i >= 0; i--) {
    last = Math.min(last, (sorted[i].p * sorted.length) / (i + 1));
    q[i] = last;
  }
  return sorted.map((f, i) => ({ ...f, certainty: q[i] < 0.05 ? 'clear' : q[i] < 0.2 ? 'likely' : 'unclear' }));
}
