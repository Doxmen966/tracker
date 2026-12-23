import { useEffect, useRef, useState, type ReactNode } from 'react';
import { WEEKDAYS, WEEKDAYS_LONG, addDays, diffDays, formatDay, shiftSpan, weekday, type Day } from '../../shared/dates.ts';

export const LINE = '#8495f2';

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(ref.current!);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

export function niceTicks(lo: number, hi: number, unit: 'number' | 'minutes' = 'number', count = 4): number[] {
  if (lo === hi) [lo, hi] = [lo - 1, hi + 1];
  const raw = (hi - lo) / (count - 1);
  let step: number;
  if (unit === 'minutes') step = [5, 10, 15, 30, 60, 120, 180, 240, 360, 720].find((s) => s >= raw) ?? Math.ceil(raw / 1440) * 1440;
  else {
    const pow = 10 ** Math.floor(Math.log10(raw));
    step = [1, 2, 2.5, 5, 10].find((s) => s * pow >= raw - 1e-9)! * pow;
  }
  const start = Math.floor(lo / step + 1e-9) * step;
  const out: number[] = [];
  for (let t = start; ; t += step) {
    out.push(Math.round(t * 1e6) / 1e6);
    if (t >= hi - 1e-9) return out;
  }
}

/** Datentabelle zu jedem Diagramm. Die Zeilen entstehen erst beim Aufklappen. */
export function TableView({ head, rows }: { head: string[]; rows: () => ReactNode[][] }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="table-view" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Als Tabelle</summary>
      {open && (
        <div className="table-scroll">
          <table>
            <thead>
              <tr>{head.map((h) => <th key={h}>{h}</th>)}</tr>
            </thead>
            <tbody>
              {rows().map((r, i) => (
                <tr key={i}>{r.map((c, j) => <td key={j}>{c}</td>)}</tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </details>
  );
}

interface TrendProps {
  days: Day[];
  values: (number | null)[];
  smooth: (number | null)[];
  smoothLabel: string;
  ticks: number[];
  format: (n: number) => string;
  formatTick?: (n: number) => string;
  color?: string;
  dotColor?: (n: number) => string;
  label: string;
}

/** Punkte sind einzelne Tage, die Linie ist der gleitende Schnitt. */
export function TrendChart(p: TrendProps) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const color = p.color ?? LINE;
  const fmtTick = p.formatTick ?? p.format;
  const H = 190;
  const top = 10;
  const bottom = 24;
  const left = 10 + Math.max(...p.ticks.map((t) => fmtTick(t).length)) * 6.6;
  const right = 10;
  const n = p.days.length;
  const lo = p.ticks[0];
  const hi = p.ticks[p.ticks.length - 1];
  const x = (i: number) => left + (n > 1 ? (i / (n - 1)) * (width - left - right) : (width - left - right) / 2);
  const y = (v: number) => top + (1 - (v - lo) / (hi - lo)) * (H - top - bottom);

  let path = '';
  let pen = false;
  p.smooth.forEach((v, i) => {
    if (v === null) pen = false;
    else {
      path += `${pen ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`;
      pen = true;
    }
  });

  const labelCount = Math.min(n, Math.max(2, Math.floor((width - left) / 78)));
  const labels = Array.from({ length: labelCount }, (_, k) => Math.round((k / Math.max(1, labelCount - 1)) * (n - 1)));
  const longRange = n > 200;
  const dayLabel = (d: Day) => formatDay(d, longRange ? { month: 'short', year: '2-digit' } : { day: 'numeric', month: 'short' });
  const radius = n > 200 ? 1.6 : n > 60 ? 2.4 : 3.5;

  const locate = (e: React.PointerEvent) => {
    const px = e.clientX - e.currentTarget.getBoundingClientRect().left;
    let i = Math.round(((px - left) / (width - left - right)) * (n - 1));
    i = Math.max(0, Math.min(n - 1, i));
    // Zum nächsten Tag mit Wert springen, damit man Lücken nicht genau umfahren muss.
    for (let d = 0; d < 8; d++) {
      if (p.values[i - d] != null) return setHover(i - d);
      if (p.values[i + d] != null) return setHover(i + d);
    }
    setHover(null);
  };
  const step = (e: React.KeyboardEvent) => {
    const dir = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (!dir) return;
    e.preventDefault();
    let i = hover === null ? (dir > 0 ? 0 : n - 1) : hover + dir;
    while (i >= 0 && i < n && p.values[i] === null) i += dir;
    if (i >= 0 && i < n) setHover(i);
  };

  return (
    <div ref={ref} className="chart">
      {width > 0 && (
        <svg
          width={width}
          height={H}
          role="img"
          aria-label={p.label}
          tabIndex={0}
          onPointerMove={locate}
          onPointerDown={locate}
          onPointerLeave={() => setHover(null)}
          onKeyDown={step}
          onBlur={() => setHover(null)}
        >
          {p.ticks.map((t) => (
            <g key={t}>
              <line x1={left} x2={width - right} y1={y(t)} y2={y(t)} className="grid" />
              <text x={left - 8} y={y(t) + 4} textAnchor="end">{fmtTick(t)}</text>
            </g>
          ))}
          {labels.map((i, k) => (
            <text key={i} x={x(i)} y={H - 5} textAnchor={k === 0 ? 'start' : k === labels.length - 1 ? 'end' : 'middle'}>
              {dayLabel(p.days[i])}
            </text>
          ))}
          {p.values.map((v, i) => v !== null && <circle key={i} cx={x(i)} cy={y(v)} r={radius} fill={p.dotColor?.(v) ?? color} opacity={0.5} />)}
          <path d={path} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {hover !== null && p.values[hover] !== null && (
            <>
              <line x1={x(hover)} x2={x(hover)} y1={top} y2={H - bottom} className="crosshair" />
              <circle cx={x(hover)} cy={y(p.values[hover]!)} r="5" fill={p.dotColor?.(p.values[hover]!) ?? color} className="ring" />
            </>
          )}
        </svg>
      )}
      {hover !== null && p.values[hover] !== null && (
        <div className="tooltip" style={{ left: Math.max(70, Math.min(width - 70, x(hover))) }}>
          <strong>{p.format(p.values[hover]!)}</strong>
          <span>{formatDay(p.days[hover], { weekday: 'short', day: 'numeric', month: 'long' })}</span>
          {p.smooth[hover] !== null && <span>{p.smoothLabel}: {p.format(p.smooth[hover]!)}</span>}
        </div>
      )}
      <p className="chart-key">
        <span><i className="key-dot" style={{ background: color }} /> einzelner Tag</span>
        <span><i className="key-line" style={{ background: color }} /> {p.smoothLabel}</span>
      </p>
      <TableView
        head={['Tag', 'Wert', p.smoothLabel]}
        rows={() =>
          p.days
            .map((d, i) => [formatDay(d, { day: '2-digit', month: '2-digit', year: 'numeric' }), p.values[i], p.smooth[i]] as const)
            .filter((r) => r[1] !== null)
            .reverse()
            .map((r) => [r[0], p.format(r[1]!), r[2] === null ? '' : p.format(r[2])])
        }
      />
    </div>
  );
}

export interface BarItem {
  key: string;
  label: string;
  count: number;
  color?: string;
  icon?: ReactNode;
}

export function BarList({ items, total, unit = 'Tage' }: { items: BarItem[]; total: number; unit?: string }) {
  const max = Math.max(1, ...items.map((i) => i.count));
  return (
    <ul className="bar-list">
      {items.map((i) => {
        const pct = total ? Math.round((i.count / total) * 100) : 0;
        return (
          <li key={i.key} title={`${i.label}: ${i.count} ${unit} (${pct} %)`}>
            <span className="bar-label">
              {i.icon}
              {i.label}
            </span>
            <span className="bar-track">{i.count > 0 && <i style={{ width: `${(i.count / max) * 100}%`, background: i.color ?? LINE }} />}</span>
            <span className="bar-value">{pct} %</span>
          </li>
        );
      })}
    </ul>
  );
}

/** Schnitt je Wochentag. Punkte statt Balken, weil die Skala nicht bei null beginnen muss. */
export function WeekdayChart(p: { means: (number | null)[]; counts: number[]; format: (n: number) => string; formatShort?: (n: number) => string; color?: (n: number) => string; domain?: [number, number]; overall: number }) {
  const known = p.means.filter((m) => m !== null);
  if (!known.length) return null;
  let [lo, hi] = p.domain ?? [Math.min(...known), Math.max(...known)];
  if (!p.domain) {
    const pad = (hi - lo || Math.abs(hi) || 1) * 0.25;
    lo -= pad;
    hi += pad;
  }
  const pos = (v: number) => `${((v - lo) / (hi - lo)) * 100}%`;
  return (
    <div className="weekday-chart">
      <div className="weekday-plot">
        <i className="weekday-mean" style={{ bottom: pos(p.overall) }} />
        {p.means.map((m, i) => (
          <div key={i} title={m === null ? undefined : `${WEEKDAYS_LONG[i]}: ${p.format(m)} (${p.counts[i]} Tage)`}>
            {m !== null && (
              <>
                <i className="stem" style={{ bottom: pos(Math.min(m, p.overall)), height: `calc(${pos(Math.max(m, p.overall))} - ${pos(Math.min(m, p.overall))})` }} />
                <b style={{ bottom: pos(m), background: p.color?.(m) ?? LINE }} />
              </>
            )}
          </div>
        ))}
      </div>
      <div className="weekday-labels">
        {p.means.map((m, i) => (
          <span key={i}>
            {WEEKDAYS[i]}
            <small>{m === null ? '–' : (p.formatShort ?? p.format)(m)}</small>
          </span>
        ))}
      </div>
      <p className="chart-key"><span><i className="key-dash" /> Schnitt {p.format(p.overall)}</span></p>
    </div>
  );
}

/** Zwölf kleine Monatskalender, jeder Tag eingefärbt */
export function YearCalendar(p: { year: number; today: Day; color: (day: Day) => string | null; describe: (day: Day) => string; onPick: (day: Day) => void }) {
  return (
    <div className="year">
      {Array.from({ length: 12 }, (_, m) => {
        const first = `${p.year}-${String(m + 1).padStart(2, '0')}-01`;
        const count = diffDays(shiftSpan(first, 'month', 1), first);
        return (
          <div key={m}>
            <h3>{formatDay(first, { month: 'short' }).replace('.', '')}</h3>
            <div className="month" role="group" aria-label={formatDay(first, { month: 'long', year: 'numeric' })}>
              {Array.from({ length: count }, (_, i) => {
                const day = addDays(first, i);
                const color = p.color(day);
                return (
                  <button
                    key={day}
                    type="button"
                    tabIndex={-1}
                    disabled={day > p.today}
                    className={day === p.today ? 'today' : ''}
                    title={p.describe(day)}
                    aria-label={p.describe(day)}
                    style={{ gridColumnStart: i === 0 ? weekday(day) + 1 : undefined, background: color ?? undefined }}
                    onClick={() => p.onPick(day)}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/** Zwei Gruppenmittel auf einer gemeinsamen Achse */
export function Dumbbell(p: { a: number; b: number; lo: number; hi: number; color: string }) {
  const pos = (v: number) => ((v - p.lo) / (p.hi - p.lo || 1)) * 100;
  const l = Math.min(pos(p.a), pos(p.b));
  return (
    <div className="dumbbell" aria-hidden="true">
      <i className="track" />
      <i className="span" style={{ left: `${l}%`, width: `${Math.abs(pos(p.a) - pos(p.b))}%`, background: p.color }} />
      <b className="hollow" style={{ left: `${pos(p.b)}%` }} />
      <b style={{ left: `${pos(p.a)}%`, background: p.color }} />
    </div>
  );
}
