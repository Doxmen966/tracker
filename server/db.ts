import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { DEFAULT_FEELINGS } from '../shared/templates.ts';
import type { Area, AreaInput, Entry, EntryPatch, Field, FieldInput, Settings, Value } from '../shared/types.ts';
import { InvalidInput, checkValue, isEmptyEntry } from '../shared/values.ts';

/** Jeder Eintrag hebt PRAGMA user_version um eins. Bestehende Einträge nie ändern, nur anhängen. */
const MIGRATIONS = [
  `
  CREATE TABLE kv (key TEXT PRIMARY KEY, value TEXT NOT NULL);
  CREATE TABLE areas (
    id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, icon TEXT NOT NULL, color INTEGER NOT NULL,
    sort INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE fields (
    id INTEGER PRIMARY KEY AUTOINCREMENT, area_id INTEGER NOT NULL REFERENCES areas(id) ON DELETE CASCADE,
    name TEXT NOT NULL, type TEXT NOT NULL, config TEXT NOT NULL, goals TEXT NOT NULL,
    sort INTEGER NOT NULL, archived INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE entries (
    day TEXT PRIMARY KEY, mood INTEGER, feelings TEXT NOT NULL DEFAULT '[]', note TEXT NOT NULL DEFAULT ''
  );
  CREATE TABLE entry_values (
    day TEXT NOT NULL REFERENCES entries(day) ON DELETE CASCADE,
    field_id INTEGER NOT NULL REFERENCES fields(id) ON DELETE CASCADE,
    value TEXT NOT NULL, PRIMARY KEY (day, field_id)
  ) WITHOUT ROWID;
  CREATE INDEX entry_values_field ON entry_values(field_id);
  CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, expires INTEGER NOT NULL);
  CREATE TABLE push_subscriptions (endpoint TEXT PRIMARY KEY, subscription TEXT NOT NULL);
  `,
];

const DEFAULT_SETTINGS: Settings = {
  reminderEnabled: true,
  reminderTime: '21:30',
  ntfyUrl: '',
  dayStartHour: 4,
  feelings: DEFAULT_FEELINGS,
};

type Row = Record<string, any>;

export class Db {
  readonly sql: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.sql = new DatabaseSync(path);
    this.sql.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
    const { user_version } = this.sql.prepare('PRAGMA user_version').get() as { user_version: number };
    for (let v = user_version; v < MIGRATIONS.length; v++) {
      this.tx(() => this.sql.exec(`${MIGRATIONS[v]}; PRAGMA user_version = ${v + 1};`));
    }
  }

  close() {
    this.sql.close();
  }

  tx<T>(fn: () => T): T {
    this.sql.exec('BEGIN IMMEDIATE');
    try {
      const r = fn();
      this.sql.exec('COMMIT');
      return r;
    } catch (e) {
      this.sql.exec('ROLLBACK');
      throw e;
    }
  }

  private all(q: string, ...p: any[]) {
    return this.sql.prepare(q).all(...p) as Row[];
  }
  private run(q: string, ...p: any[]) {
    return this.sql.prepare(q).run(...p);
  }

  // --- Schlüssel/Wert -------------------------------------------------------

  get<T>(key: string): T | undefined {
    const row = this.all('SELECT value FROM kv WHERE key = ?', key)[0];
    return row && JSON.parse(row.value);
  }
  set(key: string, value: unknown) {
    this.run(
      'INSERT INTO kv VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
      key,
      JSON.stringify(value),
    );
  }

  settings(): Settings {
    return { ...DEFAULT_SETTINGS, ...this.get<Partial<Settings>>('settings') };
  }
  updateSettings(patch: Partial<Settings>) {
    this.set('settings', { ...this.settings(), ...patch });
  }

  // --- Bereiche und Felder --------------------------------------------------

  areas(): Area[] {
    return this.all('SELECT * FROM areas ORDER BY sort, id').map((r) => ({
      id: r.id, name: r.name, icon: r.icon, color: r.color, sort: r.sort, archived: !!r.archived,
    }));
  }

  fields(): Field[] {
    return this.all('SELECT * FROM fields ORDER BY sort, id').map((r) => ({
      id: r.id, areaId: r.area_id, name: r.name, type: r.type, config: JSON.parse(r.config),
      goals: JSON.parse(r.goals), sort: r.sort, archived: !!r.archived,
    }));
  }

  createArea(a: AreaInput, fields: FieldInput[] = []): number {
    return this.tx(() => {
      const { lastInsertRowid } = this.run(
        'INSERT INTO areas (name, icon, color, sort) SELECT ?, ?, ?, coalesce(max(sort), 0) + 1 FROM areas',
        a.name, a.icon, a.color,
      );
      const id = Number(lastInsertRowid);
      for (const f of fields) this.insertField(id, f);
      return id;
    });
  }

  updateArea(id: number, a: AreaInput) {
    return this.run('UPDATE areas SET name = ?, icon = ?, color = ? WHERE id = ?', a.name, a.icon, a.color, id).changes;
  }

  insertField(areaId: number, f: FieldInput): number {
    const { lastInsertRowid } = this.run(
      `INSERT INTO fields (area_id, name, type, config, goals, sort)
       SELECT ?, ?, ?, ?, ?, coalesce(max(sort), 0) + 1 FROM fields`,
      areaId, f.name, f.type, JSON.stringify(f.config), JSON.stringify(f.goals),
    );
    return Number(lastInsertRowid);
  }

  /** Der Typ bleibt fest, sobald Werte vorhanden sind: sie wären sonst nicht mehr lesbar. */
  updateField(id: number, areaId: number, f: FieldInput) {
    const old = this.fields().find((x) => x.id === id);
    if (!old) return 0;
    if (old.type !== f.type && this.all('SELECT 1 FROM entry_values WHERE field_id = ? LIMIT 1', id).length) {
      throw new InvalidInput('Der Feldtyp lässt sich nicht mehr ändern, weil schon Werte eingetragen sind.');
    }
    return this.run(
      'UPDATE fields SET area_id = ?, name = ?, type = ?, config = ?, goals = ? WHERE id = ?',
      areaId, f.name, f.type, JSON.stringify(f.config), JSON.stringify(f.goals), id,
    ).changes;
  }

  setArchived(table: 'areas' | 'fields', id: number, archived: boolean) {
    this.run(`UPDATE ${table} SET archived = ? WHERE id = ?`, archived ? 1 : 0, id);
  }

  setOrder(table: 'areas' | 'fields', ids: number[]) {
    this.tx(() => ids.forEach((id, i) => this.run(`UPDATE ${table} SET sort = ? WHERE id = ?`, i + 1, id)));
  }

  remove(table: 'areas' | 'fields', id: number) {
    this.tx(() => {
      this.run(`DELETE FROM ${table} WHERE id = ?`, id);
      this.run(`DELETE FROM entries WHERE mood IS NULL AND feelings = '[]' AND trim(note) = ''
                AND day NOT IN (SELECT day FROM entry_values)`);
    });
  }

  // --- Einträge -------------------------------------------------------------

  entries(): Entry[] {
    const map = new Map<string, Entry>();
    for (const r of this.all('SELECT * FROM entries ORDER BY day')) {
      map.set(r.day, { day: r.day, mood: r.mood, feelings: JSON.parse(r.feelings), note: r.note, values: {} });
    }
    for (const r of this.all('SELECT * FROM entry_values')) map.get(r.day)!.values[r.field_id] = JSON.parse(r.value);
    return [...map.values()];
  }

  entry(day: string): Entry | undefined {
    const r = this.all('SELECT * FROM entries WHERE day = ?', day)[0];
    if (!r) return undefined;
    const values: Record<string, Value> = {};
    for (const v of this.all('SELECT * FROM entry_values WHERE day = ?', day)) values[v.field_id] = JSON.parse(v.value);
    return { day, mood: r.mood, feelings: JSON.parse(r.feelings), note: r.note, values };
  }

  /** Übernimmt nur die genannten Teile, damit zwei Geräte sich nicht gegenseitig überschreiben. */
  patchEntry(day: string, patch: EntryPatch) {
    const fields = new Map(this.fields().map((f) => [String(f.id), f]));
    this.tx(() => {
      const e = this.entry(day) ?? { day, mood: null, feelings: [], note: '', values: {} };
      if (patch.mood !== undefined) {
        const m = patch.mood;
        if (m !== null && !(Number.isInteger(m) && m >= 1 && m <= 5)) throw new InvalidInput('Ungültige Stimmung');
        e.mood = m;
      }
      if (patch.feelings !== undefined) {
        const known = new Set(this.settings().feelings.map((x) => x.id));
        if (!Array.isArray(patch.feelings)) throw new InvalidInput('Ungültige Gefühle');
        e.feelings = [...new Set(patch.feelings)].filter((x) => known.has(x));
      }
      if (patch.note !== undefined) {
        if (typeof patch.note !== 'string' || patch.note.length > 20_000) throw new InvalidInput('Notiz ist zu lang');
        e.note = patch.note;
      }
      this.run(
        `INSERT INTO entries VALUES (?, ?, ?, ?) ON CONFLICT(day) DO UPDATE
         SET mood = excluded.mood, feelings = excluded.feelings, note = excluded.note`,
        day, e.mood, JSON.stringify(e.feelings), e.note,
      );
      for (const [id, raw] of Object.entries(patch.values ?? {})) {
        const field = fields.get(id);
        if (!field) continue; // Feld wurde inzwischen gelöscht
        const v = checkValue(field, raw);
        if (v === null) this.run('DELETE FROM entry_values WHERE day = ? AND field_id = ?', day, field.id);
        else {
          this.run(
            `INSERT INTO entry_values VALUES (?, ?, ?)
             ON CONFLICT(day, field_id) DO UPDATE SET value = excluded.value`,
            day, field.id, JSON.stringify(v),
          );
        }
      }
      if (isEmptyEntry(this.entry(day)!)) this.run('DELETE FROM entries WHERE day = ?', day);
    });
  }

  // --- Anmeldung und Push ---------------------------------------------------

  addSession(hash: string, expires: number) {
    this.run('DELETE FROM sessions WHERE expires < ?', Date.now());
    this.run('INSERT INTO sessions VALUES (?, ?)', hash, expires);
  }
  hasSession(hash: string) {
    return this.all('SELECT 1 FROM sessions WHERE token_hash = ? AND expires > ?', hash, Date.now()).length > 0;
  }
  removeSession(hash: string) {
    this.run('DELETE FROM sessions WHERE token_hash = ?', hash);
  }
  removeAllSessions() {
    this.run('DELETE FROM sessions');
  }

  subscriptions(): { endpoint: string; subscription: any }[] {
    return this.all('SELECT * FROM push_subscriptions').map((r) => ({
      endpoint: r.endpoint,
      subscription: JSON.parse(r.subscription),
    }));
  }
  addSubscription(sub: { endpoint: string }) {
    this.run('INSERT OR REPLACE INTO push_subscriptions VALUES (?, ?)', sub.endpoint, JSON.stringify(sub));
  }
  removeSubscription(endpoint: string) {
    this.run('DELETE FROM push_subscriptions WHERE endpoint = ?', endpoint);
  }
}
