import { ArrowDown, ArrowUp, ChevronRight, Eye, Pencil, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { describeGoal } from '../../shared/goals.ts';
import { TEMPLATES } from '../../shared/templates.ts';
import type { Area, Compare, Field, FieldConfig, FieldType, Goal, Option } from '../../shared/types.ts';
import { FIELD_TYPES, canSum, isNumeric } from '../../shared/values.ts';
import { api } from '../api.ts';
import { FieldControl } from '../components/FieldInput.tsx';
import { AreaIcon, Chip, ConfirmButton, Empty, Labeled, MeasureInput, NumberInput, PageHead, Segmented } from '../components/ui.tsx';
import { COLORS, ICONS } from '../icons.ts';
import { back, go } from '../router.ts';
import { useStore } from '../store.tsx';

const newId = () => Math.random().toString(36).slice(2, 10);

function MoveButtons({ list, index, onMove, name }: { list: { id: number }[]; index: number; onMove: (ids: number[]) => void; name: string }) {
  const move = (to: number) => {
    const ids = list.map((x) => x.id);
    ids.splice(to, 0, ...ids.splice(index, 1));
    onMove(ids);
  };
  return (
    <span className="move">
      <button type="button" className="icon-btn small" disabled={index === 0} aria-label={`${name} nach oben`} onClick={() => move(index - 1)}>
        <ArrowUp size={16} />
      </button>
      <button type="button" className="icon-btn small" disabled={index === list.length - 1} aria-label={`${name} nach unten`} onClick={() => move(index + 1)}>
        <ArrowDown size={16} />
      </button>
    </span>
  );
}

export function AreasPage() {
  const { sections, data, act } = useStore();
  const order = (table: 'areas' | 'fields', ids: number[]) => void act(() => api('POST', `/${table}/order`, { ids }));
  const hidden = [
    ...data.areas.filter((a) => a.archived).map((a) => ({ table: 'areas', id: a.id, name: a.name, kind: 'Bereich' })),
    ...data.fields
      .filter((f) => f.archived && !data.areas.find((a) => a.id === f.areaId)?.archived)
      .map((f) => ({ table: 'fields', id: f.id, name: f.name, kind: data.areas.find((a) => a.id === f.areaId)?.name ?? '' })),
  ];

  return (
    <>
      <PageHead title="Bereiche" />
      {!sections.length && <Empty title="Noch keine Bereiche">Starte mit einer Vorlage oder lege einen eigenen Bereich an.</Empty>}
      {sections.map(({ area, fields }, i) => (
        <section className="card" key={area.id}>
          <div className="area-title">
            <AreaIcon icon={area.icon} color={area.color} />
            <h2>{area.name}</h2>
            <MoveButtons name={area.name} list={sections.map((s) => s.area)} index={i} onMove={(ids) => order('areas', ids)} />
            <button type="button" className="icon-btn small" aria-label={`${area.name} bearbeiten`} onClick={() => go(`bereiche/bereich/${area.id}`)}>
              <Pencil size={16} />
            </button>
          </div>
          {fields.map((f, j) => (
            <div className="list-row" key={f.id}>
              <button type="button" className="row-main" onClick={() => go(`bereiche/feld/${f.id}`)}>
                {f.name}
                <small>
                  {[FIELD_TYPES[f.type].label + (f.config.unit ? ` in ${f.config.unit}` : ''), ...f.goals.map((g) => `Ziel: ${describeGoal(f, g)}`)].join(' · ')}
                </small>
              </button>
              <MoveButtons name={f.name} list={fields} index={j} onMove={(ids) => order('fields', ids)} />
            </div>
          ))}
          <button type="button" className="add-row" onClick={() => go(`bereiche/feld/neu/${area.id}`)}>
            <Plus size={18} /> Feld hinzufügen
          </button>
        </section>
      ))}
      <div className="actions">
        <button type="button" className="btn primary" onClick={() => go('bereiche/bereich/neu')}>
          Bereich anlegen
        </button>
        <button type="button" className="btn" onClick={() => go('bereiche/vorlagen')}>
          Aus Vorlage
        </button>
      </div>
      {hidden.length > 0 && (
        <section className="card">
          <h2 className="card-title">Ausgeblendet</h2>
          {hidden.map((h) => (
            <div className="list-row" key={h.table + h.id}>
              <span className="row-main">
                {h.name}
                <small>{h.kind}</small>
              </span>
              <button type="button" className="btn small" onClick={() => void act(() => api('POST', `/${h.table}/${h.id}/archived`, { archived: false }), `„${h.name}“ ist wieder da`)}>
                <Eye size={15} /> Einblenden
              </button>
            </div>
          ))}
        </section>
      )}
    </>
  );
}

export function TemplatesPage() {
  const { act, data } = useStore();
  const [busy, setBusy] = useState(false);
  return (
    <>
      <PageHead title="Vorlagen" parent="bereiche" />
      <p className="lead">Eine Vorlage legt den Bereich mit passenden Feldern an. Danach kannst du alles anpassen.</p>
      <div className="template-list">
        {TEMPLATES.map((t) => {
          const exists = data.areas.some((a) => a.name === t.name);
          return (
            <button
              key={t.id}
              type="button"
              className="template"
              disabled={busy}
              onClick={async () => {
                setBusy(true);
                if (await act(() => api('POST', '/areas', t), `„${t.name}“ angelegt`)) back('bereiche');
                else setBusy(false);
              }}
            >
              <AreaIcon icon={t.icon} color={t.color} />
              <span>
                <strong>{t.name}</strong>
                <small>{exists ? 'Gibt es schon, wird zusätzlich angelegt' : t.fields.map((f) => f.name).join(', ')}</small>
              </span>
              <Plus size={18} />
            </button>
          );
        })}
      </div>
    </>
  );
}

/** Ausblenden behält alle Werte, Löschen nicht. */
function RemoveSection({ table, id, name, days }: { table: 'areas' | 'fields'; id: number; name: string; days: number }) {
  const { act } = useStore();
  const run = async (fn: () => Promise<unknown>, done: string) => {
    if (await act(fn, done)) back('bereiche');
  };
  return (
    <section className="card remove">
      <p>
        {days > 0
          ? `Hier sind Werte von ${days} ${days === 1 ? 'Tag' : 'Tagen'} gespeichert. Ausblenden behält sie, Löschen entfernt sie endgültig.`
          : 'Hier sind noch keine Werte gespeichert.'}
      </p>
      <div className="actions">
        <button type="button" className="btn" onClick={() => void run(() => api('POST', `/${table}/${id}/archived`, { archived: true }), `„${name}“ ausgeblendet`)}>
          Ausblenden
        </button>
        <ConfirmButton label="Löschen" confirm="Wirklich löschen?" onConfirm={() => void run(() => api('DELETE', `/${table}/${id}`), `„${name}“ gelöscht`)} />
      </div>
    </section>
  );
}

export function AreaEditPage({ id }: { id?: string }) {
  const { data, act } = useStore();
  const area = data.areas.find((a) => String(a.id) === id);
  const [draft, setDraft] = useState<Pick<Area, 'name' | 'icon' | 'color'>>(
    () => area ?? { name: '', icon: 'star', color: data.areas.length % COLORS.length },
  );
  const [busy, setBusy] = useState(false);
  if (id !== 'neu' && !area) return <Gone />;

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const body = { name: draft.name, icon: draft.icon, color: draft.color };
    if (await act(() => (area ? api('PUT', `/areas/${area.id}`, body) : api('POST', '/areas', body)))) back('bereiche');
    else setBusy(false);
  };
  const ids = new Set(data.fields.filter((f) => f.areaId === area?.id).map((f) => String(f.id)));
  const days = data.entries.filter((e) => Object.keys(e.values).some((k) => ids.has(k))).length;

  return (
    <>
      <PageHead title={area ? 'Bereich bearbeiten' : 'Neuer Bereich'} parent="bereiche" />
      <form onSubmit={save}>
        <section className="card form">
          <Labeled label="Name">
            {(x) => <input id={x} required maxLength={60} autoFocus={!area} value={draft.name} placeholder="z. B. Arbeit" onChange={(e) => setDraft({ ...draft, name: e.target.value })} />}
          </Labeled>
          <div className="labeled">
            <span className="label">Farbe</span>
            <div className="swatches" role="radiogroup" aria-label="Farbe">
              {COLORS.map((c, i) => (
                <button key={c} type="button" role="radio" aria-checked={draft.color === i} aria-label={`Farbe ${i + 1}`} style={{ background: c }} onClick={() => setDraft({ ...draft, color: i })} />
              ))}
            </div>
          </div>
          <div className="labeled">
            <span className="label">Symbol</span>
            <div className="icon-grid" role="radiogroup" aria-label="Symbol" style={{ '--tint': COLORS[draft.color] } as React.CSSProperties}>
              {Object.entries(ICONS).map(([name, Icon]) => (
                <button key={name} type="button" role="radio" aria-checked={draft.icon === name} aria-label={name} onClick={() => setDraft({ ...draft, icon: name })}>
                  <Icon size={20} />
                </button>
              ))}
            </div>
          </div>
        </section>
        <div className="actions">
          <button className="btn primary" disabled={busy || !draft.name.trim()}>
            Speichern
          </button>
        </div>
      </form>
      {area && <RemoveSection table="areas" id={area.id} name={area.name} days={days} />}
    </>
  );
}

const Gone = () => (
  <>
    <PageHead title="Nicht gefunden" parent="bereiche" />
    <Empty title="Das gibt es nicht mehr">Vielleicht wurde es auf einem anderen Gerät gelöscht.</Empty>
  </>
);

/** Liste von Auswahloptionen. Entfernte bleiben als archiviert erhalten, damit alte Tage lesbar sind. */
export function OptionsEditor({ options, onChange, placeholder }: { options: Option[]; onChange: (o: Option[]) => void; placeholder: string }) {
  const [text, setText] = useState('');
  const add = () => {
    let next = options;
    for (const label of text.split(',').map((s) => s.trim()).filter(Boolean)) {
      const old = next.find((o) => o.label.toLowerCase() === label.toLowerCase());
      next = old ? next.map((o) => (o === old ? { id: o.id, label } : o)) : [...next, { id: newId(), label }];
    }
    onChange(next);
    setText('');
  };
  const active = options.filter((o) => !o.archived);
  const move = (o: Option, by: number) => {
    const list = active.filter((x) => x !== o);
    list.splice(active.indexOf(o) + by, 0, o);
    onChange([...list, ...options.filter((x) => x.archived)]);
  };
  return (
    <div className="options">
      {active.map((o, i) => (
        <div className="option" key={o.id}>
          <input aria-label={`Option ${i + 1}`} maxLength={60} value={o.label} onChange={(e) => onChange(options.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)))} />
          <button type="button" className="icon-btn small" aria-label={`${o.label} nach oben`} disabled={i === 0} onClick={() => move(o, -1)}>
            <ArrowUp size={16} />
          </button>
          <button type="button" className="icon-btn small" aria-label={`${o.label} entfernen`} onClick={() => onChange(options.map((x) => (x.id === o.id ? { ...x, archived: true } : x)))}>
            <X size={16} />
          </button>
        </div>
      ))}
      <div className="option">
        <input
          aria-label="Neue Option"
          placeholder={placeholder}
          value={text}
          enterKeyHint="done"
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
          onBlur={() => text.trim() && add()}
        />
        <button type="button" className="icon-btn small" aria-label="Option hinzufügen" onClick={add}>
          <Plus size={18} />
        </button>
      </div>
    </div>
  );
}

const UNITS = ['Stück', 'Tassen', 'Gläser', 'l', 'ml', 'kg', 'g', 'km', 'Schritte', 'Seiten', 'kcal', '€', '%', '°C', 'bpm'];

type Draft = Pick<Field, 'name' | 'type' | 'config' | 'goals' | 'areaId'>;

const defaultConfig = (type: FieldType, old: FieldConfig): FieldConfig =>
  type === 'scale' ? { min: 1, max: 5, ...old } : type === 'choice' || type === 'multi' ? { options: [], ...old } : old;

function defaultGoal(type: FieldType): Goal {
  if (type === 'boolean') return { id: newId(), period: 'week', mode: 'days', cond: { value: true }, cmp: 'min', target: 3 };
  if (type === 'choice' || type === 'multi') return { id: newId(), period: 'week', mode: 'days', cond: { options: [] }, cmp: 'min', target: 2 };
  return { id: newId(), period: 'day', mode: 'day', cond: { cmp: 'min' }, cmp: 'min' };
}

function GoalEditor({ draft, goal, onChange, onRemove }: { draft: Draft; goal: Goal; onChange: (g: Goal) => void; onRemove: () => void }) {
  const { type, config } = draft;
  const per = goal.period === 'month' ? 'Monat' : 'Woche';
  const cond = goal.cond ?? {};
  const numeric = isNumeric(type);
  const cmpOptions: [Compare, string][] = type === 'time' ? [['max', 'spätestens'], ['min', 'frühestens']] : [['min', 'mindestens'], ['max', 'höchstens']];

  const setPeriod = (period: Goal['period']) => {
    if (period === 'day') return onChange({ ...goal, period, mode: 'day', cond: goal.cond ?? { cmp: goal.cmp, target: goal.target } });
    if (goal.period !== 'day') return onChange({ ...goal, period });
    onChange({ ...goal, period, mode: 'days', cond, cmp: 'min', target: 3 });
  };
  const setMode = (mode: Goal['mode']) => onChange({ ...goal, mode, target: undefined, cond: mode === 'days' ? (goal.cond ?? { cmp: 'min' }) : undefined });

  const condition = numeric ? (
    <>
      <Segmented label="Vergleich am Tag" value={cond.cmp ?? 'min'} options={cmpOptions} onChange={(cmp) => onChange({ ...goal, cond: { ...cond, cmp } })} />
      <MeasureInput label="Zielwert am Tag" type={type} unit={config.unit} value={cond.target} onChange={(target) => onChange({ ...goal, cond: { ...cond, target } })} />
    </>
  ) : type === 'boolean' ? (
    <Segmented label="Antwort" value={cond.value === false ? 'n' : 'y'} options={[['y', 'Ja'], ['n', 'Nein']]} onChange={(v) => onChange({ ...goal, cond: { value: v === 'y' } })} />
  ) : (
    <div className="chips">
      {(config.options ?? []).filter((o) => !o.archived).map((o) => {
        const on = cond.options?.includes(o.id) ?? false;
        return (
          <Chip key={o.id} on={on} onClick={() => onChange({ ...goal, cond: { options: on ? cond.options!.filter((x) => x !== o.id) : [...(cond.options ?? []), o.id] } })}>
            {o.label}
          </Chip>
        );
      })}
      {!config.options?.some((o) => !o.archived) && <small>Lege zuerst Optionen an.</small>}
    </div>
  );

  return (
    <div className="goal-editor">
      <div className="goal-line">
        <Segmented label="Zeitraum" value={goal.period} options={[['day', 'Tag'], ['week', 'Woche'], ['month', 'Monat']]} onChange={setPeriod} />
        <button type="button" className="icon-btn small" aria-label="Ziel entfernen" onClick={onRemove}>
          <X size={16} />
        </button>
      </div>
      {goal.period !== 'day' && numeric && (
        <Segmented
          label="Was zählt"
          value={goal.mode}
          options={[...(canSum(type) ? [['sum', 'Summe'] as [Goal['mode'], string]] : []), ['avg', 'Schnitt'], ['days', 'Anzahl Tage']]}
          onChange={setMode}
        />
      )}
      {(goal.mode === 'sum' || goal.mode === 'avg') && (
        <div className="goal-line">
          <Segmented label="Vergleich" value={goal.cmp ?? 'min'} options={cmpOptions} onChange={(cmp) => onChange({ ...goal, cmp })} />
          <MeasureInput label="Zielwert" type={type} unit={config.unit} value={goal.target} onChange={(target) => onChange({ ...goal, target })} />
        </div>
      )}
      {goal.mode === 'days' && (
        <>
          <div className="goal-line">
            <Segmented label="Vergleich der Tage" value={goal.cmp ?? 'min'} options={[['min', 'mindestens'], ['max', 'höchstens']]} onChange={(cmp) => onChange({ ...goal, cmp })} />
            <NumberInput label="Anzahl Tage" unit={`Tage pro ${per}`} value={goal.target} onChange={(n) => onChange({ ...goal, target: n ?? undefined })} />
          </div>
          <span className="label">mit</span>
        </>
      )}
      {(goal.mode === 'day' || goal.mode === 'days') && <div className="goal-line">{condition}</div>}
    </div>
  );
}

export function FieldEditPage({ id, areaId }: { id?: string; areaId?: string }) {
  const { data, act } = useStore();
  const field = data.fields.find((f) => String(f.id) === id);
  const [draft, setDraft] = useState<Draft>(() => field ?? { name: '', type: 'boolean', config: {}, goals: [], areaId: Number(areaId) });
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<any>(undefined);
  if ((id !== 'neu' && !field) || !data.areas.some((a) => a.id === draft.areaId)) return <Gone />;

  const days = field ? data.entries.filter((e) => e.values[field.id] !== undefined).length : 0;
  const { type, config } = draft;
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));
  const setConfig = (patch: FieldConfig) => setDraft((d) => ({ ...d, config: { ...d.config, ...patch } }));
  const setType = (t: FieldType) => {
    setPreview(undefined);
    set({ type: t, config: defaultConfig(t, config), goals: [] });
  };

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const body = { name: draft.name, type, config, goals: draft.goals, areaId: draft.areaId };
    if (await act(() => (field ? api('PUT', `/fields/${field.id}`, body) : api('POST', '/fields', body)))) back('bereiche');
    else setBusy(false);
  };

  return (
    <>
      <PageHead title={field ? 'Feld bearbeiten' : 'Neues Feld'} parent="bereiche" />
      <form onSubmit={save}>
        <section className="card form">
          <Labeled label="Name">
            {(x) => <input id={x} required maxLength={60} autoFocus={!field} value={draft.name} placeholder="z. B. Arbeitsort" onChange={(e) => set({ name: e.target.value })} />}
          </Labeled>
          <Labeled label="Bereich">
            {(x) => (
              <select id={x} value={draft.areaId} onChange={(e) => set({ areaId: Number(e.target.value) })}>
                {data.areas.filter((a) => !a.archived || a.id === draft.areaId).map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </select>
            )}
          </Labeled>
          <div className="labeled">
            <span className="label">Art</span>
            {days > 0 ? (
              <p className="fixed-type">
                {FIELD_TYPES[type].label}
                <small>Lässt sich nicht mehr ändern, weil schon Werte eingetragen sind.</small>
              </p>
            ) : (
              <div className="type-grid" role="radiogroup" aria-label="Art des Felds">
                {(Object.keys(FIELD_TYPES) as FieldType[]).map((t) => (
                  <button key={t} type="button" role="radio" aria-checked={type === t} onClick={() => setType(t)}>
                    {FIELD_TYPES[t].label}
                    <small>{FIELD_TYPES[t].hint}</small>
                  </button>
                ))}
              </div>
            )}
          </div>

          {(type === 'choice' || type === 'multi') && (
            <div className="labeled">
              <span className="label">Optionen</span>
              <OptionsEditor options={config.options ?? []} placeholder="Neue Option, auch mehrere mit Komma" onChange={(options) => setConfig({ options })} />
            </div>
          )}
          {(type === 'count' || type === 'number') && (
            <div className="two">
              <Labeled label="Einheit" hint="Frei wählbar, kann leer bleiben">
                {(x) => (
                  <>
                    <input id={x} list="units" maxLength={20} autoComplete="off" value={config.unit ?? ''} placeholder="z. B. kg" onChange={(e) => setConfig({ unit: e.target.value })} />
                    <datalist id="units">{UNITS.map((u) => <option key={u} value={u} />)}</datalist>
                  </>
                )}
              </Labeled>
              {type === 'count' && (
                <Labeled label="Schrittweite" hint="Pro Tippen auf Plus">
                  {(x) => <NumberInput id={x} value={config.step ?? 1} onChange={(n) => setConfig({ step: n ?? 1 })} />}
                </Labeled>
              )}
            </div>
          )}
          {type === 'scale' && (
            <>
              <div className="two">
                <Labeled label="Von">{(x) => <NumberInput id={x} value={config.min} onChange={(n) => n !== null && setConfig({ min: n })} />}</Labeled>
                <Labeled label="Bis">{(x) => <NumberInput id={x} value={config.max} onChange={(n) => n !== null && setConfig({ max: n })} />}</Labeled>
              </div>
              <div className="two">
                <Labeled label="Unteres Ende">{(x) => <input id={x} maxLength={30} value={config.minLabel ?? ''} placeholder="z. B. schlecht" onChange={(e) => setConfig({ minLabel: e.target.value })} />}</Labeled>
                <Labeled label="Oberes Ende">{(x) => <input id={x} maxLength={30} value={config.maxLabel ?? ''} placeholder="z. B. sehr gut" onChange={(e) => setConfig({ maxLabel: e.target.value })} />}</Labeled>
              </div>
            </>
          )}
        </section>

        {type !== 'text' && (
          <section className="card form">
            <h2 className="card-title">Ziele</h2>
            {draft.goals.map((g) => (
              <GoalEditor
                key={g.id}
                draft={draft}
                goal={g}
                onChange={(n) => set({ goals: draft.goals.map((x) => (x.id === g.id ? n : x)) })}
                onRemove={() => set({ goals: draft.goals.filter((x) => x.id !== g.id) })}
              />
            ))}
            <button type="button" className="add-row" onClick={() => set({ goals: [...draft.goals, defaultGoal(type)] })}>
              <Plus size={18} /> Ziel hinzufügen
            </button>
          </section>
        )}

        <section className="card preview">
          <span className="label">Vorschau</span>
          <div className="field">
            <div className="field-name">{draft.name || 'Name'}</div>
            <FieldControl
              key={type}
              field={{ ...draft, id: 0, sort: 0, archived: false, config: (config.max ?? 5) - (config.min ?? 1) > 10 ? { min: 1, max: 5 } : config }}
              value={preview}
              onChange={(v) => setPreview(v ?? undefined)}
            />
          </div>
        </section>

        <div className="actions">
          <button className="btn primary" disabled={busy || !draft.name.trim()}>
            Speichern
          </button>
          {field && (
            <button type="button" className="btn" onClick={() => go(`auswertung/felder/${field.id}`)}>
              Auswertung <ChevronRight size={16} />
            </button>
          )}
        </div>
      </form>
      {field && <RemoveSection table="fields" id={field.id} name={field.name} days={days} />}
    </>
  );
}
