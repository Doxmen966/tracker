import { WEEKDAYS_LONG, weekday } from '../shared/dates.ts';
import { MOODS, formatValue } from '../shared/values.ts';
import type { Db } from './db.ts';

const quote = (s: string) => (/[;"\r\n]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s);

/** CSV für deutsches Excel: Semikolon als Trenner, Dezimalkomma, UTF-8 mit BOM. */
export function toCsv(db: Db): string {
  const areas = db.areas();
  const fields = db.fields();
  const ordered = areas.flatMap((a) => fields.filter((f) => f.areaId === a.id).map((f) => ({ a, f })));
  const feelings = new Map(db.settings().feelings.map((x) => [x.id, x.label]));

  const head = ['Datum', 'Wochentag', 'Stimmung (1-5)', 'Stimmung', 'Gefühle', 'Notiz'];
  for (const { a, f } of ordered) {
    const unit = f.type === 'duration' ? 'min' : f.config.unit;
    head.push(`${a.name}: ${f.name}${unit ? ` (${unit})` : ''}`);
  }
  const rows = db.entries().map((e) => [
    e.day,
    WEEKDAYS_LONG[weekday(e.day)],
    e.mood === null ? '' : String(e.mood),
    e.mood === null ? '' : MOODS[e.mood - 1],
    e.feelings.map((id) => feelings.get(id) ?? '').filter(Boolean).join(', '),
    e.note,
    ...ordered.map(({ f }) => {
      const v = e.values[f.id];
      return typeof v === 'number' ? String(v).replace('.', ',') : formatValue(f, v);
    }),
  ]);
  return '\uFEFF' + [head, ...rows].map((r) => r.map(quote).join(';')).join('\r\n') + '\r\n';
}
