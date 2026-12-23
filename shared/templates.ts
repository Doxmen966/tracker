import type { FieldConfig, FieldInput, Goal } from './types.ts';

export interface Template {
  id: string;
  name: string;
  icon: string;
  color: number;
  fields: FieldInput[];
}

const opts = (...labels: string[]): FieldConfig => ({
  options: labels.map((label, i) => ({ id: `o${i + 1}`, label })),
});
const f = (name: string, type: FieldInput['type'], config: FieldConfig = {}, goals: Goal[] = []): FieldInput => ({
  name,
  type,
  config,
  goals,
});
const scale = (minLabel: string, maxLabel: string): FieldConfig => ({ min: 1, max: 5, minLabel, maxLabel });

export const TEMPLATES: Template[] = [
  {
    id: 'day',
    name: 'Mein Tag',
    icon: 'calendar',
    color: 0,
    fields: [
      f('Tagestyp', 'choice', opts('Arbeit', 'Wochenende', 'Urlaub', 'Feiertag', 'Krank')),
      f('Highlight des Tages', 'text'),
    ],
  },
  {
    id: 'sleep',
    name: 'Schlaf',
    icon: 'moon',
    color: 6,
    fields: [
      f('Schlafqualität', 'scale', scale('schlecht', 'erholsam')),
      f('Schlafdauer', 'duration', {}, [{ id: 'g1', period: 'week', mode: 'avg', cmp: 'min', target: 420 }]),
      f('Eingeschlafen um', 'time'),
    ],
  },
  {
    id: 'food',
    name: 'Ernährung',
    icon: 'utensils',
    color: 3,
    fields: [
      f('Wie gesund gegessen?', 'scale', scale('ungesund', 'sehr gesund')),
      f('Was gab es?', 'text'),
      f('Wasser', 'count', { unit: 'l', step: 0.25 }, [
        { id: 'g1', period: 'day', mode: 'day', cond: { cmp: 'min', target: 2 } },
      ]),
      f('Kaffee', 'count', { unit: 'Tassen' }, [
        { id: 'g1', period: 'day', mode: 'day', cond: { cmp: 'max', target: 2 } },
      ]),
      f('Alkohol', 'boolean'),
    ],
  },
  {
    id: 'sport',
    name: 'Sport',
    icon: 'dumbbell',
    color: 1,
    fields: [
      f('Trainiert', 'boolean', {}, [
        { id: 'g1', period: 'week', mode: 'days', cond: { value: true }, cmp: 'min', target: 3 },
      ]),
      f('Art', 'multi', opts('Kraft', 'Laufen', 'Rad', 'Schwimmen', 'Yoga', 'Spaziergang')),
      f('Trainingsdauer', 'duration'),
    ],
  },
  {
    id: 'work',
    name: 'Arbeit',
    icon: 'briefcase',
    color: 2,
    fields: [
      f('Arbeitsort', 'choice', opts('Home-Office', 'Büro', 'Kunde')),
      f('Termine', 'choice', opts('Keine', 'Einige', 'Viele')),
      f('Arbeitszeit', 'duration'),
      f('Stress', 'scale', scale('entspannt', 'sehr stressig')),
    ],
  },
  {
    id: 'health',
    name: 'Gesundheit',
    icon: 'heart',
    color: 7,
    fields: [
      f('Energie', 'scale', scale('erschöpft', 'voller Energie')),
      f('Beschwerden', 'multi', opts('Kopfschmerzen', 'Rücken', 'Magen', 'Erkältung', 'Allergie')),
      f('Gewicht', 'number', { unit: 'kg' }),
    ],
  },
  {
    id: 'social',
    name: 'Menschen',
    icon: 'users',
    color: 4,
    fields: [f('Zeit verbracht mit', 'multi', opts('Partner', 'Familie', 'Freunde', 'Kollegen', 'Allein'))],
  },
  {
    id: 'free',
    name: 'Freizeit',
    icon: 'book',
    color: 5,
    fields: [
      f('Gelesen', 'boolean'),
      f('Draußen gewesen', 'boolean'),
      f('Bildschirmzeit', 'duration', {}, [{ id: 'g1', period: 'day', mode: 'day', cond: { cmp: 'max', target: 120 } }]),
    ],
  },
];

export const DEFAULT_FEELINGS = [
  'entspannt', 'dankbar', 'zufrieden', 'stolz', 'motiviert', 'verbunden',
  'müde', 'gestresst', 'gereizt', 'traurig', 'besorgt', 'überfordert',
].map((label, i) => ({ id: `f${i + 1}`, label }));
