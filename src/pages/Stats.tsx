import { ChevronLeft, ChevronRight, Minus, Check, X } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { WEEKDAYS_LONG, addDays, dayRange, diffDays, formatDay, isoWeek, shiftSpan, spanEnd, spanStart, weekday, type Day, type Span } from '../../shared/dates.ts';
import { describeGoal, describeProgress, entryStreak, evaluateGoal, goalHistory, goalRate, goalStreak, type GoalStatus } from '../../shared/goals.ts';
import { MOOD, findConnections, formatDelta, formatMeasure, mean, measureOf, rolling, type Finding, type Measure } from '../../shared/stats.ts';
import type { Area, Entry, Field } from '../../shared/types.ts';
import { FIELD_TYPES, MOODS, canSum, formatFor, formatValue, isNumeric, toNumber } from '../../shared/values.ts';
import { BarList, Dumbbell, LINE, TableView, TrendChart, WeekdayChart, YearCalendar, niceTicks } from '../components/charts.tsx';
import { MOOD_COLORS, MoodFace, moodColor } from '../components/Mood.tsx';
import { AreaIcon, Empty, PageHead, Segmented } from '../components/ui.tsx';
import { go } from '../router.ts';
import { useStore } from '../store.tsx';

const TABS = [
  ['ueberblick', 'Überblick'],
  ['rueckblick', 'Rückblick'],
  ['ziele', 'Ziele'],
  ['felder', 'Felder'],
  ['zusammenhaenge', 'Zusammenhänge'],
] as const;

type Range = '30' | '90' | '365' | 'all';

interface Slice {
  /** Tage im gewählten Zeitraum, auf die der Filter passt */
  days: Day[];
  /** Alle Tage im Zeitraum, für Zeitachsen */
  axis: Day[];
  previous: Day[] | null;
  range: Range;
  filtered: boolean;
}

/** Filter wie "3:o1" (Feld 3 hat Option o1) oder "5:ja" */
function matches(e: Entry | undefined, filter: string): boolean {
  if (!filter) return true;
  const [id, want] = filter.split(':');
  const v = e?.values[id];
  if (v === undefined) return false;
  if (typeof v === 'boolean') return v === (want === 'ja');
  return Array.isArray(v) ? v.includes(want) : v === want;
}

export function StatsPage({ tab = 'ueberblick', arg }: { tab?: string; arg?: string }) {
  const { entries, today, sections } = useStore();
  const [range, setRange] = useState<Range>('90');
  const [filter, setFilter] = useState('');
  const tabs = useRef<HTMLElement>(null);
  useEffect(() => {
    tabs.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [tab]);

  const slice = useMemo<Slice>(() => {
    const first = [...entries.keys()].sort()[0] ?? today;
    const from = range === 'all' ? first : addDays(today, 1 - Number(range));
    // Vor dem ersten Eintrag gibt es nichts zu zeigen, die Achse beginnt dann dort.
    const axis = dayRange(from < first ? first : from, today);
    const pick = (days: Day[]) => days.filter((d) => matches(entries.get(d), filter));
    const previous = range === 'all' ? null : pick(dayRange(addDays(from, -Number(range)), addDays(from, -1)));
    return { axis, days: pick(axis), previous, range, filtered: !!filter };
  }, [entries, today, range, filter]);

  const filterFields = sections.flatMap((s) => s.fields).filter((f) => ['boolean', 'choice', 'multi'].includes(f.type));
  const showFilter = tab === 'ueberblick' || tab === 'felder' || tab === 'zusammenhaenge';

  return (
    <>
      <PageHead title="Auswertung" />
      <nav ref={tabs} className="subtabs" aria-label="Auswertungen">
        {TABS.map(([id, label]) => (
          <a key={id} href={`#/auswertung/${id}`} aria-current={tab === id ? 'page' : undefined}>{label}</a>
        ))}
      </nav>
      {showFilter && entries.size > 0 && (
        <div className="filters">
          <Segmented label="Zeitraum" value={range} options={[['30', '30 T'], ['90', '90 T'], ['365', '1 Jahr'], ['all', 'Alles']]} onChange={setRange} />
          {filterFields.length > 0 && (
            <select aria-label="Nur bestimmte Tage" className={filter ? 'active' : ''} value={filter} onChange={(e) => setFilter(e.target.value)}>
              <option value="">Alle Tage</option>
              {filterFields.map((f) => (
                <optgroup key={f.id} label={f.name}>
                  {f.type === 'boolean' ? (
                    <>
                      <option value={`${f.id}:ja`}>{f.name}: Ja</option>
                      <option value={`${f.id}:nein`}>{f.name}: Nein</option>
                    </>
                  ) : (
                    f.config.options?.map((o) => <option key={o.id} value={`${f.id}:${o.id}`}>{o.label}</option>)
                  )}
                </optgroup>
              ))}
            </select>
          )}
        </div>
      )}
      {!entries.size ? (
        <Empty title="Noch nichts auszuwerten">Nach den ersten Einträgen siehst du hier Verläufe, Muster und Zusammenhänge.</Empty>
      ) : tab === 'felder' ? (
        arg ? <FieldDetail id={arg} slice={slice} /> : <FieldList slice={slice} />
      ) : tab === 'zusammenhaenge' ? (
        <Connections slice={slice} />
      ) : tab === 'ziele' ? (
        <Goals />
      ) : tab === 'rueckblick' ? (
        <Review />
      ) : (
        <Overview slice={slice} />
      )}
    </>
  );
}

function Card({ title, sub, children }: { title: string; sub?: string; children: ReactNode }) {
  return (
    <section className="card">
      <h2 className="card-title">{title}</h2>
      {sub && <p className="card-sub">{sub}</p>}
      {children}
    </section>
  );
}

function Tile({ label, value, delta, children }: { label: string; value: string; delta?: string | null; children?: ReactNode }) {
  return (
    <div className="tile">
      <span>{label}</span>
      <strong>{value}</strong>
      {delta && <small>{delta}</small>}
      {children}
    </div>
  );
}

const collect = (m: Measure, days: Day[], entries: Map<Day, Entry>) =>
  days.map((d) => (entries.has(d) ? m.get(entries.get(d)!) : null));
const known = (xs: (number | null)[]) => xs.filter((x) => x !== null);

const MOOD_TICKS = [1, 2, 3, 4, 5];

function Trend({ m, slice }: { m: Measure; slice: Slice }) {
  const { entries } = useStore();
  const allowed = new Set(slice.days);
  const values = slice.axis.map((d) => (allowed.has(d) ? m.get(entries.get(d) ?? ({ values: {}, mood: null } as unknown as Entry)) : null));
  const xs = known(values);
  if (xs.length < 2) return <p className="note">Ab zwei Tagen mit Werten erscheint hier der Verlauf.</p>;
  const window = slice.axis.length > 100 ? 30 : 7;
  const type = m.field?.type;
  const cfg = m.field?.config;
  const ticks = !m.field
    ? MOOD_TICKS
    : type === 'scale'
      ? niceTicks(cfg!.min!, cfg!.max!, 'number', Math.min(6, cfg!.max! - cfg!.min! + 1))
      : niceTicks(type === 'count' ? 0 : Math.min(...xs), Math.max(...xs), type === 'time' || type === 'duration' ? 'minutes' : 'number');
  const plain = (n: number) => (m.field && (type === 'count' || type === 'number') ? formatFor(type, {}, n, 2) : !m.field ? String(n) : formatMeasure(m, n));
  return (
    <TrendChart
      days={slice.axis}
      values={values}
      smooth={rolling(values, window)}
      smoothLabel={`Schnitt über ${window} Tage`}
      ticks={ticks}
      format={(n) => (m.field ? formatMeasure(m, n, 2) : formatMeasure(m, n))}
      formatTick={plain}
      color={m.field ? LINE : '#c9c4ba'}
      dotColor={m.field ? undefined : moodColor}
      label={`Verlauf: ${m.label}`}
    />
  );
}

function Weekdays({ m, days }: { m: Measure; days: Day[] }) {
  const { entries } = useStore();
  const groups: number[][] = Array.from({ length: 7 }, () => []);
  for (const d of days) {
    const v = entries.has(d) ? m.get(entries.get(d)!) : null;
    if (v !== null) groups[weekday(d)].push(v);
  }
  const all = groups.flat();
  const means = groups.map((g) => (g.length ? mean(g) : null));
  if (all.length < 7) return <p className="note">Dafür braucht es etwas mehr Einträge.</p>;
  return (
    <>
      <WeekdayChart means={means} counts={groups.map((g) => g.length)} overall={mean(all)} format={(n) => formatMeasure(m, n)} formatShort={m.field?.type === 'duration' ? (n) => `${Math.floor(Math.round(n) / 60)}:${String(Math.round(n) % 60).padStart(2, '0')}` : undefined} color={m.field ? undefined : moodColor} />
      <TableView head={['Wochentag', 'Schnitt', 'Tage']} rows={() => means.map((x, i) => [WEEKDAYS_LONG[i], x === null ? '–' : formatMeasure(m, x), groups[i].length])} />
    </>
  );
}

// --- Überblick ----------------------------------------------------------------

function Overview({ slice }: { slice: Slice }) {
  const { data, entries, today, sections } = useStore();
  const moods = known(collect(MOOD, slice.days, entries));
  const before = slice.previous ? known(collect(MOOD, slice.previous, entries)) : [];
  const avg = mean(moods);
  const filled = slice.axis.filter((d) => entries.has(d)).length;
  const fields = sections.flatMap((s) => s.fields);
  const top = useMemo(
    () =>
      ([0, 1] as const)
        .flatMap((lag) => findConnections(fields, MOOD, entries, slice.days, lag).map((f) => ({ f, lag })))
        .filter((x) => x.f.certainty === 'clear' && x.f.field)
        .sort((a, b) => Math.abs(b.f.withMean - b.f.withoutMean) - Math.abs(a.f.withMean - a.f.withoutMean))
        // Pro Feld nur der stärkste Treffer, sonst füllt eines die ganze Liste.
        .filter((x, i, all) => all.findIndex((y) => y.f.field === x.f.field) === i)
        .slice(0, 3),
    [data, entries, slice],
  );
  const feelings = data.settings.feelings
    .map((f) => ({ key: f.id, label: f.label, count: slice.days.filter((d) => entries.get(d)?.feelings.includes(f.id)).length }))
    .filter((f) => f.count)
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  return (
    <>
      <div className="hero">
        {moods.length > 0 ? (
          <>
            <MoodFace mood={avg} size={72} />
            <div>
              <span>Stimmung im Schnitt</span>
              <strong>{formatMeasure(MOOD, avg)}</strong>
              <small>
                {before.length >= 5
                  ? `${formatDelta(MOOD, avg - mean(before))} gegenüber den ${slice.range === '365' ? '12 Monaten' : `${slice.range} Tagen`} davor`
                  : `aus ${moods.length} ${moods.length === 1 ? 'Tag' : 'Tagen'}`}
              </small>
            </div>
          </>
        ) : (
          <p className="note">Für diese Auswahl gibt es keine Stimmung.</p>
        )}
      </div>
      <div className="tiles">
        <Tile label="Ausgefüllt" value={`${Math.round((filled / slice.axis.length) * 100)} %`} delta={`${filled} von ${slice.axis.length} Tagen`} />
        <Tile label="Serie" value={String(entryStreak(entries, today))} delta="Tage in Folge" />
      </div>

      {top.length > 0 && (
        <Card title="Was dir auffallen könnte" sub="Die stärksten Zusammenhänge mit deiner Stimmung">
          {top.map(({ f, lag }) => (
            <FindingRow key={f.key + lag} finding={f} target={MOOD} lag={lag} lo={1} hi={5} />
          ))}
          <a className="more" href="#/auswertung/zusammenhaenge">Alle Zusammenhänge <ChevronRight size={16} /></a>
        </Card>
      )}

      <Card title="Stimmung im Verlauf">
        <Trend m={MOOD} slice={slice} />
      </Card>
      <YearCard />
      <Card title="Stimmung nach Wochentag">
        <Weekdays m={MOOD} days={slice.days} />
      </Card>
      {moods.length > 0 && (
        <Card title="Verteilung" sub={`Anteil an ${moods.length} Tagen mit Stimmung`}>
          <BarList
            total={moods.length}
            items={[5, 4, 3, 2, 1].map((m) => ({ key: String(m), label: MOODS[m - 1], count: moods.filter((x) => x === m).length, color: MOOD_COLORS[m - 1], icon: <MoodFace mood={m} size={20} /> }))}
          />
        </Card>
      )}
      {feelings.length > 0 && (
        <Card title="Häufigste Gefühle" sub="Anteil der ausgefüllten Tage">
          <BarList total={slice.days.filter((d) => entries.has(d)).length} items={feelings} />
        </Card>
      )}
    </>
  );
}

const HEAT = ['#2e3558', '#46508a', '#6472bd', '#8a99ec', '#c3ccff'];

function YearCard() {
  const { entries, today, sections } = useStore();
  const [year, setYear] = useState(Number(today.slice(0, 4)));
  const [key, setKey] = useState('mood');
  const measures = [MOOD, ...sections.flatMap((s) => s.fields).filter((f) => isNumeric(f.type) || f.type === 'boolean').map(measureOf)];
  const m = measures.find((x) => x.key === key) ?? MOOD;
  const years = [...entries.keys()].map((d) => Number(d.slice(0, 4)));
  const firstYear = Math.min(...years, year);

  const xs = known(collect(m, dayRange(`${year}-01-01`, `${year}-12-31`), entries)).sort((a, b) => a - b);
  const at = (q: number) => xs[Math.round(q * (xs.length - 1))];
  // Ausreißer sollen die Farbskala nicht stauchen.
  const [lo, hi] = m.field?.type === 'scale' ? [m.field.config.min!, m.field.config.max!] : m.field?.type === 'boolean' ? [0, 1] : [at(0.05), at(0.95)];
  const heat = (v: number) => HEAT[Math.max(0, Math.min(4, Math.round(((v - lo) / (hi - lo || 1)) * 4)))];
  const value = (day: Day) => {
    const e = entries.get(day);
    return e ? m.get(e) : null;
  };

  return (
    <section className="card">
      <div className="card-row">
        <h2 className="card-title">Dein Jahr</h2>
        <div className="pager">
          <button type="button" className="icon-btn small" aria-label="Jahr davor" disabled={year <= firstYear} onClick={() => setYear(year - 1)}><ChevronLeft size={18} /></button>
          <b>{year}</b>
          <button type="button" className="icon-btn small" aria-label="Jahr danach" disabled={year >= Number(today.slice(0, 4))} onClick={() => setYear(year + 1)}><ChevronRight size={18} /></button>
        </div>
      </div>
      <select aria-label="Was wird gezeigt" value={m.key} onChange={(e) => setKey(e.target.value)}>
        {measures.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
      </select>
      <YearCalendar
        year={year}
        today={today}
        color={(d) => {
          const v = value(d);
          return v === null ? null : m.field ? heat(v) : moodColor(v);
        }}
        describe={(d) => {
          const v = value(d);
          const text = v === null ? 'kein Wert' : m.field ? formatValue(m.field, entries.get(d)!.values[m.field.id]) : MOODS[v - 1];
          return `${formatDay(d, { day: 'numeric', month: 'long' })}: ${text}`;
        }}
        onPick={(d) => go(`heute/${d}`)}
      />
      <p className="legend">
        {m.field?.type === 'boolean' ? (
          <>
            <i style={{ background: HEAT[0] }} /> Nein <i style={{ background: HEAT[4] }} /> Ja
          </>
        ) : (
          <>
            {m.field ? (xs.length ? formatMeasure(m, lo) : '') : MOODS[0]}
            {(m.field ? HEAT : MOOD_COLORS).map((c) => <i key={c} style={{ background: c }} />)}
            {m.field ? (xs.length ? formatMeasure(m, hi) : '') : MOODS[4]}
          </>
        )}
        <span>Tippe auf einen Tag, um ihn zu öffnen.</span>
      </p>
    </section>
  );
}

// --- Zusammenhänge ------------------------------------------------------------

function FindingRow({ finding: f, target, lag, lo, hi }: { finding: Finding; target: Measure; lag: 0 | 1; lo: number; hi: number }) {
  const d = f.withMean - f.withoutMean;
  const color = target.key === 'mood' ? moodColor(f.withMean) : LINE;
  const body = (
    <>
      <div className="finding-head">
        <strong>{f.label}</strong>
        <b>{formatDelta(target, d)}</b>
      </div>
      <Dumbbell a={f.withMean} b={f.withoutMean} lo={lo} hi={hi} color={color} />
      <p>
        <i className="key-dot" style={{ background: color }} /> {f.withLabel}: {formatMeasure(target, f.withMean)}
        <i className="key-dot hollow" /> {f.withoutLabel}: {formatMeasure(target, f.withoutMean)}
        <span>{lag ? 'am Folgetag' : `${f.withDays} und ${f.withoutDays} Tage`}</span>
      </p>
    </>
  );
  return f.field ? <a className="finding" href={`#/auswertung/felder/${f.field.id}`}>{body}</a> : <div className="finding">{body}</div>;
}

function domainOf(target: Measure, list: Finding[]): [number, number] {
  if (!target.field) return [1, 5];
  if (target.field.type === 'scale') return [target.field.config.min!, target.field.config.max!];
  if (target.field.type === 'boolean') return [0, 1];
  const xs = list.flatMap((f) => [f.withMean, f.withoutMean]);
  const pad = (Math.max(...xs) - Math.min(...xs)) * 0.1;
  return [Math.min(...xs) - pad, Math.max(...xs) + pad];
}

function Connections({ slice }: { slice: Slice }) {
  const { entries, sections } = useStore();
  const [key, setKey] = useState('mood');
  const [lag, setLag] = useState<'0' | '1'>('0');
  const fields = useMemo(() => sections.flatMap((s) => s.fields), [sections]);
  const targets = [MOOD, ...fields.filter((f) => isNumeric(f.type) || f.type === 'boolean').map(measureOf)];
  const target = targets.find((t) => t.key === key) ?? MOOD;
  const list = useMemo(
    () => findConnections(fields, target, entries, slice.days, lag === '1' ? 1 : 0),
    [fields, target.key, entries, slice.days, lag],
  );
  const [lo, hi] = domainOf(target, list);
  const groups = [
    ['clear', 'Deutlich', 'Mit hoher Wahrscheinlichkeit kein Zufall'],
    ['likely', 'Tendenz', 'Könnte etwas dran sein, mehr Tage bringen Klarheit'],
  ] as const;
  const unclear = list.filter((f) => f.certainty === 'unclear');
  const row = (f: Finding) => <FindingRow key={f.key} finding={f} target={target} lag={lag === '1' ? 1 : 0} lo={lo} hi={hi} />;

  return (
    <>
      <div className="question">
        <label>
          Was hängt zusammen mit
          <select value={target.key} onChange={(e) => setKey(e.target.value)}>
            {targets.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}
          </select>
        </label>
        <Segmented label="Zeitpunkt" value={lag} options={[['0', 'am selben Tag'], ['1', 'am Folgetag']]} onChange={setLag} />
      </div>
      {!list.length && (
        <Empty title="Noch zu wenig Tage">Für einen Vergleich braucht es auf beiden Seiten mindestens 5 Tage, zum Beispiel 5 Tage mit und 5 ohne Training.</Empty>
      )}
      {groups.map(([c, title, sub]) => {
        const rows = list
          .filter((f) => f.certainty === c)
          .sort((a, b) => Math.abs(b.withMean - b.withoutMean) - Math.abs(a.withMean - a.withoutMean));
        return rows.length > 0 && <Card key={c} title={title} sub={sub}>{rows.map(row)}</Card>;
      })}
      {list.length > 0 && unclear.length === list.length && <p className="note">Im gewählten Zeitraum hebt sich nichts klar vom Zufall ab.</p>}
      {unclear.length > 0 && (
        <details className="card">
          <summary>Kein klarer Zusammenhang ({unclear.length})</summary>
          {unclear.map(row)}
        </details>
      )}
      {list.length > 0 && <p className="note">Ein Zusammenhang ist noch keine Ursache: Vielleicht trainierst du an guten Tagen eher, statt dass Training den Tag gut macht.</p>}
    </>
  );
}

// --- Felder -------------------------------------------------------------------

function Spark({ values }: { values: (number | null)[] }) {
  const xs = known(values);
  if (xs.length < 2) return null;
  const lo = Math.min(...xs);
  const hi = Math.max(...xs);
  let pen = false;
  const d = values
    .map((v, i) => {
      if (v === null) {
        pen = false;
        return '';
      }
      const s = `${pen ? 'L' : 'M'}${((i / (values.length - 1)) * 70 + 1).toFixed(1)} ${(23 - ((v - lo) / (hi - lo || 1)) * 20).toFixed(1)}`;
      pen = true;
      return s;
    })
    .join('');
  return (
    <svg width="72" height="26" aria-hidden="true">
      <path d={d} fill="none" stroke={LINE} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

/** Eine Zeile, die ein Feld für einen Zeitraum zusammenfasst */
function summarize(f: Field, days: Day[], entries: Map<Day, Entry>): string {
  const vs = days.map((d) => entries.get(d)?.values[f.id]).filter((v) => v !== undefined);
  if (!vs.length) return 'keine Angaben';
  if (f.type === 'boolean') return `an ${vs.filter(Boolean).length} von ${vs.length} Tagen`;
  if (f.type === 'text') return `${vs.length} ${vs.length === 1 ? 'Eintrag' : 'Einträge'}`;
  if (f.type === 'choice' || f.type === 'multi') {
    const n = new Map<string, number>();
    for (const id of vs.flat() as string[]) n.set(id, (n.get(id) ?? 0) + 1);
    const names = [...n].sort((a, b) => b[1] - a[1]).slice(0, 2);
    return names.map(([id, c]) => `${f.config.options?.find((o) => o.id === id)?.label} ${c}×`).join(', ');
  }
  const xs = vs.map((v) => toNumber(f.type, v)!);
  const avg = `Ø ${formatFor(f.type, f.config, mean(xs))}`;
  return canSum(f.type) && f.type !== 'number' ? `${avg}, gesamt ${formatFor(f.type, f.config, xs.reduce((a, b) => a + b, 0))}` : avg;
}

function FieldList({ slice }: { slice: Slice }) {
  const { sections, entries } = useStore();
  return (
    <>
      {sections.filter((s) => s.fields.length).map(({ area, fields }) => (
        <section className="card" key={area.id}>
          <h2 className="area-title"><AreaIcon icon={area.icon} color={area.color} />{area.name}</h2>
          {fields.map((f) => {
            const allowed = new Set(slice.days);
            const values = slice.axis.map((d) => (allowed.has(d) ? toNumber(f.type, entries.get(d)?.values[f.id]) : null));
            return (
              <a className="list-row link" key={f.id} href={`#/auswertung/felder/${f.id}`}>
                <span className="row-main">{f.name}<small>{summarize(f, slice.days, entries)}</small></span>
                <Spark values={rolling(values, slice.axis.length > 100 ? 30 : 7)} />
                <ChevronRight size={18} />
              </a>
            );
          })}
        </section>
      ))}
    </>
  );
}

function FieldDetail({ id, slice }: { id: string; slice: Slice }) {
  const { data, entries, sections } = useStore();
  const field = data.fields.find((f) => String(f.id) === id);
  const connections = useMemo(() => {
    if (!field || field.type === 'text') return [];
    // Alle Felder prüfen und danach auswählen, damit die Einstufung zur großen Liste passt.
    const all = sections.flatMap((s) => s.fields);
    return ([0, 1] as const).flatMap((lag) =>
      findConnections(all.includes(field) ? all : [...all, field], MOOD, entries, slice.days, lag)
        .filter((f) => f.field?.id === field.id)
        .map((f) => ({ f, lag })),
    );
  }, [field, sections, entries, slice.days]);
  if (!field) return <Empty title="Dieses Feld gibt es nicht mehr" />;

  const area = data.areas.find((a) => a.id === field.areaId) as Area;
  const days = slice.days.filter((d) => entries.get(d)?.values[field.id] !== undefined);
  const m = measureOf(field);
  const xs = known(collect(m, slice.days, entries));
  const fmt = (n: number) => formatMeasure(m, n);

  const items =
    field.type === 'choice' || field.type === 'multi'
      ? (field.config.options ?? []).map((o) => ({ key: o.id, label: o.label, count: days.filter((d) => [entries.get(d)!.values[field.id]].flat().includes(o.id)).length }))
          .filter((o) => o.count).sort((a, b) => b.count - a.count)
      : field.type === 'scale'
        ? Array.from({ length: field.config.max! - field.config.min! + 1 }, (_, i) => field.config.max! - i).map((n) => ({ key: String(n), label: String(n), count: xs.filter((x) => x === n).length }))
        : [];

  return (
    <>
      <div className="detail-head">
        <a className="icon-btn" href="#/auswertung/felder" aria-label="Alle Felder"><ChevronLeft size={22} /></a>
        <AreaIcon icon={area.icon} color={area.color} />
        <div>
          <h2>{field.name}</h2>
          <small>{area.name} · {FIELD_TYPES[field.type].label} · {days.length} {days.length === 1 ? 'Tag' : 'Tage'}</small>
        </div>
      </div>
      {!days.length && <Empty title="Keine Angaben im Zeitraum">Wähle oben einen längeren Zeitraum.</Empty>}

      {isNumeric(field.type) && xs.length > 0 && (
        <div className="tiles three">
          <Tile label="Schnitt" value={fmt(mean(xs))} />
          <Tile label={field.type === 'time' ? 'Früheste' : 'Kleinster'} value={fmt(Math.min(...xs))} />
          <Tile label={field.type === 'time' ? 'Späteste' : 'Größter'} value={fmt(Math.max(...xs))} />
          {canSum(field.type) && field.type !== 'number' && <Tile label="Gesamt" value={fmt(xs.reduce((a, b) => a + b, 0))} />}
        </div>
      )}
      {field.type === 'boolean' && xs.length > 0 && (
        <div className="tiles">
          <Tile label="Ja" value={`${Math.round(mean(xs) * 100)} %`} delta={`${xs.filter(Boolean).length} von ${xs.length} Tagen`} />
          <Tile label="Pro Woche" value={formatFor('count', {}, mean(xs) * 7)} delta="Tage im Schnitt" />
        </div>
      )}
      {isNumeric(field.type) && xs.length > 0 && <Card title="Verlauf"><Trend m={m} slice={slice} /></Card>}
      {items.length > 0 && <Card title="Verteilung" sub={`Anteil an ${days.length} Tagen`}><BarList items={items} total={days.length} /></Card>}
      {(isNumeric(field.type) || field.type === 'boolean') && days.length > 0 && <Card title="Nach Wochentag"><Weekdays m={m} days={slice.days} /></Card>}
      {connections.length > 0 && (
        <Card title="Zusammenhang mit deiner Stimmung">
          {([0, 1] as const).map((lag) => {
            const rows = connections.filter((c) => c.lag === lag);
            return rows.length > 0 && (
              <div key={lag}>
                <h3 className="group-title">{lag ? 'Am Folgetag' : 'Am selben Tag'}</h3>
                {rows.map(({ f }) => (
                  <div key={f.key} className={`certainty ${f.certainty}`}>
                    <FindingRow finding={{ ...f, field: null }} target={MOOD} lag={lag} lo={1} hi={5} />
                    <small>{{ clear: 'Deutlich', likely: 'Tendenz', unclear: 'Kein klarer Zusammenhang' }[f.certainty]}</small>
                  </div>
                ))}
              </div>
            );
          })}
        </Card>
      )}
      {field.type === 'text' && days.length > 0 && (
        <section className="card">
          {[...days].reverse().slice(0, 100).map((d) => (
            <a className="quote" key={d} href={`#/heute/${d}`}>
              <small>{formatDay(d, { weekday: 'short', day: 'numeric', month: 'long' })}</small>
              {entries.get(d)!.values[field.id] as string}
            </a>
          ))}
        </section>
      )}
    </>
  );
}

// --- Ziele --------------------------------------------------------------------

const STATUS: Record<GoalStatus, [string, ReactNode]> = {
  met: ['erreicht', <Check size={13} strokeWidth={3.5} />],
  missed: ['verfehlt', <X size={13} strokeWidth={3} />],
  open: ['läuft noch', null],
  none: ['keine Angabe', <Minus size={11} />],
};

const periodLabel = (start: Day, period: 'day' | 'week' | 'month') =>
  period === 'day' ? formatDay(start, { weekday: 'short', day: 'numeric', month: 'short' }) : period === 'week' ? `KW ${isoWeek(start)}` : formatDay(start, { month: 'long', year: 'numeric' });

function Goals() {
  const { sections, entries, today } = useStore();
  const list = sections.flatMap(({ area, fields }) => fields.flatMap((field) => field.goals.map((goal) => ({ area, field, goal }))));
  if (!list.length) {
    return <Empty title="Noch keine Ziele">Ziele setzt du bei jedem Feld unter <a href="#/bereiche">Bereiche</a>, zum Beispiel „mindestens 3 Tage pro Woche“.</Empty>;
  }
  return (
    <>
      {list.map(({ area, field, goal }) => {
        const all = goalHistory(field, goal, entries, today, { day: 90, week: 26, month: 12 }[goal.period]);
        const rate = goalRate(all);
        const streak = goalStreak(all);
        const now = all[all.length - 1];
        const shown = all.slice({ day: -14, week: -12, month: -12 }[goal.period]);
        const share = goal.target ? Math.min(1, now.value / goal.target) : 0;
        const names = { day: ['Tag', 'Tage'], week: ['Woche', 'Wochen'], month: ['Monat', 'Monate'] }[goal.period];
        return (
          <section className="card goal" key={`${field.id}-${goal.id}`}>
            <a className="area-title" href={`#/auswertung/felder/${field.id}`}>
              <AreaIcon icon={area.icon} color={area.color} />
              <h2>{field.name}<small>{describeGoal(field, goal)}</small></h2>
            </a>
            {(goal.mode === 'sum' || goal.mode === 'days') && (
              <div className={`meter ${now.status}`} aria-hidden="true"><i style={{ width: `${share * 100}%` }} /></div>
            )}
            <p className={`goal-now ${now.status}`}>
              {now.status === 'met' && STATUS.met[1]}
              {describeProgress(field, goal, now)}
            </p>
            <ol className="history" aria-label="Letzte Zeiträume">
              {shown.map((r) => (
                <li key={r.start} className={r.status} title={`${periodLabel(r.start, goal.period)}: ${STATUS[r.status][0]}`} aria-label={`${periodLabel(r.start, goal.period)}: ${STATUS[r.status][0]}`}>
                  {STATUS[r.status][1]}
                </li>
              ))}
            </ol>
            <p className="goal-foot">
              {rate.total > 0 ? `${rate.met} von ${rate.total} ${rate.total === 1 ? names[0] : goal.period === 'day' ? 'Tagen' : goal.period === 'week' ? 'Wochen' : 'Monaten'} erreicht` : 'Noch kein abgeschlossener Zeitraum'}
              {streak > 1 && ` · ${streak} ${names[1]} in Folge`}
            </p>
          </section>
        );
      })}
    </>
  );
}

// --- Rückblick ----------------------------------------------------------------

function Review() {
  const { data, entries, today, sections } = useStore();
  const [span, setSpan] = useState<Exclude<Span, 'day'>>('week');
  const [anchor, setAnchor] = useState(today);
  const start = spanStart(anchor, span);
  const end = spanEnd(anchor, span);
  const days = dayRange(start, end < today ? end : today);
  const prevStart = shiftSpan(anchor, span, -1);
  // Ein laufender Zeitraum wird mit gleich vielen Tagen davor verglichen.
  const prevEnd = end < today ? addDays(start, -1) : addDays(prevStart, Math.min(diffDays(today, start), diffDays(start, prevStart) - 1));
  const prevDays = dayRange(prevStart, prevEnd);
  const first = [...entries.keys()].sort()[0];

  const withMood = days.filter((d) => entries.get(d)?.mood != null);
  const avg = mean(withMood.map((d) => entries.get(d)!.mood!));
  const prev = known(collect(MOOD, prevDays, entries));
  const sorted = [...withMood].sort((a, b) => entries.get(b)!.mood! - entries.get(a)!.mood!);
  const best = sorted[0];
  const worst = sorted[sorted.length - 1];
  const differs = best && entries.get(best)!.mood !== entries.get(worst)!.mood;
  const title =
    span === 'week'
      ? `KW ${isoWeek(start)}, ${formatDay(start, { day: 'numeric', month: 'short' })} bis ${formatDay(end, { day: 'numeric', month: 'short' })}`
      : formatDay(start, span === 'month' ? { month: 'long', year: 'numeric' } : { year: 'numeric' });

  const goals = sections.flatMap((s) => s.fields).flatMap((field) => field.goals.map((goal) => ({ field, goal })));
  const goalRows = goals
    .filter(({ goal }) => !(span === 'week' && goal.period === 'month'))
    .map(({ field, goal }) => {
      const starts = [...new Set(days.map((d) => spanStart(d, goal.period)))].filter((s) => s >= start);
      const { met, total } = goalRate(starts.map((s) => evaluateGoal(field, goal, entries, s, today)));
      return { key: `${field.id}-${goal.id}`, field, goal, met, total };
    })
    .filter((r) => r.total);
  const feelings = data.settings.feelings
    .map((f) => ({ key: f.id, label: f.label, count: days.filter((d) => entries.get(d)?.feelings.includes(f.id)).length }))
    .filter((f) => f.count).sort((a, b) => b.count - a.count).slice(0, 4);
  const notes = days.filter((d) => entries.get(d)?.note.trim());
  const dayLink = (label: string, d: Day) => (
    <a className="list-row link" href={`#/heute/${d}`}>
      <MoodFace mood={entries.get(d)!.mood!} size={34} />
      <span className="row-main">
        {label}
        <small>{formatDay(d, { weekday: 'long', day: 'numeric', month: 'long' })}</small>
      </span>
      <ChevronRight size={18} />
    </a>
  );

  return (
    <>
      <div className="filters">
        <Segmented label="Zeitraum" value={span} options={[['week', 'Woche'], ['month', 'Monat'], ['year', 'Jahr']]} onChange={(s) => { setSpan(s); setAnchor(today); }} />
      </div>
      <div className="review-nav">
        <button type="button" className="icon-btn" aria-label="Davor" disabled={start <= first} onClick={() => setAnchor(prevStart)}><ChevronLeft size={22} /></button>
        <h2>{title}</h2>
        <button type="button" className="icon-btn" aria-label="Danach" disabled={end >= today} onClick={() => setAnchor(shiftSpan(anchor, span, 1))}><ChevronRight size={22} /></button>
      </div>
      {!days.some((d) => entries.has(d)) ? (
        <Empty title="In diesem Zeitraum hast du nichts eingetragen" />
      ) : (
        <>
          {withMood.length > 0 && (
            <div className="hero">
              <MoodFace mood={avg} size={72} />
              <div>
                <span>Stimmung im Schnitt</span>
                <strong>{formatMeasure(MOOD, avg)}</strong>
                <small>{prev.length ? `${formatDelta(MOOD, avg - mean(prev))} gegenüber ${{ week: 'der Woche', month: 'dem Monat', year: 'dem Jahr' }[span]} davor` : `aus ${withMood.length} Tagen`}</small>
              </div>
            </div>
          )}
          {span !== 'year' && (
            <div className={`mood-days ${span}`}>
              {dayRange(start, end).map((d) => {
                const mood = entries.get(d)?.mood;
                return <i key={d} title={formatDay(d, { weekday: 'short', day: 'numeric', month: 'short' })} style={mood ? { background: moodColor(mood), height: `${mood * 20}%` } : undefined} className={mood ? '' : 'none'} />;
              })}
            </div>
          )}
          {differs && (
            <section className="card">
              {dayLink('Bester Tag', best)}
              {dayLink('Schwerster Tag', worst)}
            </section>
          )}
          {goalRows.length > 0 && (
            <Card title="Ziele">
              {goalRows.map((r) => (
                <div className="list-row" key={r.key}>
                  <span className="row-main">{r.field.name}<small>{describeGoal(r.field, r.goal)}</small></span>
                  <b className={`score ${r.met === r.total ? 'full' : ''}`}>{r.met} / {r.total}</b>
                </div>
              ))}
            </Card>
          )}
          {sections.map(({ area, fields }) => {
            const rows = fields.filter((f) => f.type !== 'text' && days.some((d) => entries.get(d)?.values[f.id] !== undefined));
            return rows.length > 0 && (
              <section className="card" key={area.id}>
                <h2 className="area-title"><AreaIcon icon={area.icon} color={area.color} />{area.name}</h2>
                {rows.map((f) => (
                  <a className="list-row link" key={f.id} href={`#/auswertung/felder/${f.id}`}>
                    <span className="row-main">
                      {f.name}
                      <small>davor: {summarize(f, prevDays, entries).split(', gesamt')[0]}</small>
                    </span>
                    <span className="row-value">{summarize(f, days, entries).split(', gesamt')[0]}</span>
                  </a>
                ))}
              </section>
            );
          })}
          {feelings.length > 0 && <Card title="Gefühle"><BarList total={days.filter((d) => entries.has(d)).length} items={feelings} /></Card>}
          {notes.length > 0 && (
            <Card title="Notizen">
              {notes.map((d) => (
                <a className="quote" key={d} href={`#/heute/${d}`}>
                  <small>{formatDay(d, { weekday: 'short', day: 'numeric', month: 'long' })}</small>
                  {entries.get(d)!.note}
                </a>
              ))}
            </Card>
          )}
        </>
      )}
    </>
  );
}
