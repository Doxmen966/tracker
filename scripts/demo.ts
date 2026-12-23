/**
 * Startet die App mit erfundenen Beispieldaten, ohne die echten Daten anzufassen.
 *   npm run build && npm run demo      Passwort: demo1234
 */
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { addDays, dayRange, logicalDay, weekday } from '../shared/dates.ts';
import { TEMPLATES } from '../shared/templates.ts';
import type { Value } from '../shared/types.ts';
import { minutesToTime } from '../shared/values.ts';
import { Db } from '../server/db.ts';

const dir = mkdtempSync(join(tmpdir(), 'tracker-demo-'));
const db = new Db(join(dir, 'tracker.db'));

let seed = 7;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return seed / 2147483647;
};
const noise = (s: number) => (rnd() + rnd() + rnd() - 1.5) * s;
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, Math.round(n)));

for (const t of TEMPLATES.filter((t) => ['day', 'sleep', 'food', 'sport', 'work'].includes(t.id))) db.createArea(t, t.fields);
const fields = new Map(db.fields().map((f) => [f.name, f]));
const id = (name: string) => fields.get(name)!.id;
const opt = (name: string, label: string) => fields.get(name)!.config.options!.find((o) => o.label === label)!.id;

const today = logicalDay(new Date(), 4);
const highlights = ['Langes Gespräch mit Anna', 'Endlich das Regal gebaut', 'Spaziergang im Schnee', 'Pizza selbst gemacht', 'Projekt abgeschlossen', 'Früh Feierabend gemacht'];
const notes = ['Kopf war voll, aber der Abend war ruhig.', 'Morgens schwer in Gang gekommen.', 'Viel gelacht heute.', 'Zu lange am Handy gewesen.'];
let trainedYesterday = false;

for (const day of dayRange(addDays(today, -400), today)) {
  if (rnd() < 0.06 && day !== today) continue;
  const wd = weekday(day);
  const month = Number(day.slice(5, 7));
  const vacation = month === 8 && Number(day.slice(8)) < 17;
  const work = wd < 5 && !vacation;
  const office = work ? (wd === 1 || wd === 3 ? 'Büro' : rnd() < 0.15 ? 'Kunde' : 'Home-Office') : null;
  const meetings = work ? (office === 'Kunde' || rnd() < 0.3 ? 'Viele' : rnd() < 0.6 ? 'Einige' : 'Keine') : null;
  const stress = work ? clamp(2.4 + (meetings === 'Viele' ? 1.4 : 0) + noise(1.6), 1, 5) : 1;
  const trained = rnd() < (wd === 0 || wd === 2 || wd === 5 ? 0.75 : 0.18);
  const alcohol = rnd() < (wd === 4 || wd === 5 ? 0.45 : 0.08);
  const coffee = clamp((work ? 2.2 : 1.2) + noise(1.6), 0, 5);
  const sleep = Math.round((440 + (work ? -15 : 45) + (trainedYesterday ? 18 : 0) + noise(70)) / 5) * 5;
  const quality = clamp(3 + (sleep - 430) / 45 + (trainedYesterday ? 0.5 : 0) + noise(1.3), 1, 5);
  const mood = clamp(
    3 + (quality - 3) * 0.32 + (trained ? 0.55 : 0) - (stress - 2.2) * 0.38 + (vacation ? 0.7 : 0) + (work ? 0 : 0.25) + Math.cos(((month - 7) / 6) * Math.PI) * 0.3 + noise(1.3),
    1, 5,
  );

  const values: Record<string, Value> = {
    [id('Tagestyp')]: opt('Tagestyp', vacation ? 'Urlaub' : work ? 'Arbeit' : 'Wochenende'),
    [id('Schlafqualität')]: quality,
    [id('Schlafdauer')]: sleep,
    [id('Eingeschlafen um')]: minutesToTime(Math.round((23 * 60 + (work ? 0 : 40) + noise(60)) / 5) * 5),
    [id('Wie gesund gegessen?')]: clamp(3.2 - (alcohol ? 0.8 : 0) + noise(1.6), 1, 5),
    [id('Wasser')]: clamp(7.5 + (trained ? 1.5 : 0) + noise(4), 2, 14) * 0.25,
    [id('Kaffee')]: coffee,
    [id('Alkohol')]: alcohol,
    [id('Trainiert')]: trained,
  };
  if (rnd() < 0.3) values[id('Highlight des Tages')] = highlights[Math.floor(rnd() * highlights.length)];
  if (trained) {
    values[id('Art')] = [opt('Art', ['Kraft', 'Laufen', 'Rad'][Math.floor(rnd() * 3)])];
    values[id('Trainingsdauer')] = clamp(9 + noise(6), 4, 18) * 5;
  }
  if (work) {
    values[id('Arbeitsort')] = opt('Arbeitsort', office!);
    values[id('Termine')] = opt('Termine', meetings!);
    values[id('Arbeitszeit')] = Math.round((480 + noise(90)) / 15) * 15;
    values[id('Stress')] = stress;
  }
  const feelings: string[] = [];
  if (mood >= 4) feelings.push(['f1', 'f2', 'f3', 'f5'][Math.floor(rnd() * 4)]);
  if (mood <= 2) feelings.push(['f9', 'f10', 'f12'][Math.floor(rnd() * 3)]);
  if (stress >= 4) feelings.push('f8');
  if (quality <= 2) feelings.push('f7');
  db.patchEntry(day, { mood, feelings, note: rnd() < 0.12 ? notes[Math.floor(rnd() * notes.length)] : '', values });
  trainedYesterday = trained;
}
db.close();

process.env.DATA_DIR = dir;
process.env.APP_PASSWORD ??= 'demo1234';
await import('../server/index.ts');
