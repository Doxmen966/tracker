export type FieldType =
  | 'boolean'
  | 'choice'
  | 'multi'
  | 'count'
  | 'scale'
  | 'number'
  | 'time'
  | 'duration'
  | 'text';

export interface Option {
  id: string;
  label: string;
  /** Entfernte Optionen bleiben erhalten, damit alte Einträge lesbar sind. */
  archived?: boolean;
}

export interface FieldConfig {
  options?: Option[];
  unit?: string;
  step?: number;
  min?: number;
  max?: number;
  minLabel?: string;
  maxLabel?: string;
}

export type Compare = 'min' | 'max';
export type Period = 'day' | 'week' | 'month';

/** Bedingung, die ein einzelner Tag erfüllt oder nicht. */
export interface DayCondition {
  value?: boolean;
  options?: string[];
  cmp?: Compare;
  target?: number;
}

export interface Goal {
  id: string;
  period: Period;
  /**
   * day:  die Bedingung gilt für jeden Tag (nur bei period = day)
   * days: Anzahl der Tage im Zeitraum, an denen die Bedingung gilt
   * sum / avg: Summe oder Durchschnitt der Werte im Zeitraum
   */
  mode: 'day' | 'days' | 'sum' | 'avg';
  cond?: DayCondition;
  cmp?: Compare;
  target?: number;
}

export interface Area {
  id: number;
  name: string;
  icon: string;
  color: number;
  sort: number;
  archived: boolean;
}

export interface Field {
  id: number;
  areaId: number;
  name: string;
  type: FieldType;
  config: FieldConfig;
  goals: Goal[];
  sort: number;
  archived: boolean;
}

export type FieldInput = Pick<Field, 'name' | 'type' | 'config' | 'goals'>;
export type AreaInput = Pick<Area, 'name' | 'icon' | 'color'>;

export type Value = boolean | number | string | string[];

export interface Entry {
  day: string;
  mood: number | null;
  feelings: string[];
  note: string;
  values: Record<string, Value>;
}

export interface EntryPatch {
  mood?: number | null;
  feelings?: string[];
  note?: string;
  values?: Record<string, Value | null>;
}

export interface Settings {
  reminderEnabled: boolean;
  /** HH:MM in der Zeitzone des Servers */
  reminderTime: string;
  ntfyUrl: string;
  /** Bis zu dieser Stunde zählt die Nacht noch zum Vortag. */
  dayStartHour: number;
  feelings: Option[];
}

/** Ergebnis der letzten abendlichen Erinnerung */
export interface ReminderLog {
  at: string;
  sent: number;
  errors: string[];
}

export interface AppData {
  /** Zahl der Geräte, die Nachrichten bekommen */
  devices: number;
  reminderLog: ReminderLog | null;
  areas: Area[];
  fields: Field[];
  entries: Entry[];
  settings: Settings;
  vapidPublicKey: string;
  serverTime: string;
  timeZone: string;
  passwordFromEnv: boolean;
}
