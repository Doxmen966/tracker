import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addDays, dayRange, isDay, isoWeek, logicalDay, shiftSpan, spanEnd, spanStart } from '../shared/dates.ts';
import { describeGoal, entryStreak, evaluateGoal, goalHistory, goalRate, goalStreak } from '../shared/goals.ts';
import { MOOD, findConnections, rolling, spearman, tTestP, welchP } from '../shared/stats.ts';
import type { Entry, Field, FieldType, Goal, Value } from '../shared/types.ts';
import { checkConfig, checkGoals, checkValue, formatDuration, timeToMinutes } from '../shared/values.ts';

const field = (type: FieldType, config: Field['config'] = {}): Field => ({
  id: 1, areaId: 1, name: 'Feld', type, config, goals: [], sort: 1, archived: false,
});
const entries = (data: Record<string, Value>, mood: Record<string, number> = {}) =>
  new Map<string, Entry>(
    [...new Set([...Object.keys(data), ...Object.keys(mood)])].map((day) => [
      day,
      { day, mood: mood[day] ?? null, feelings: [], note: '', values: (day in data ? { 1: data[day] } : {}) as Entry['values'] },
    ]),
  );

test('Datum: Wochen, Monate, Jahreswechsel', () => {
  assert.equal(spanStart('2026-12-23', 'week'), '2026-12-21');
  assert.equal(spanEnd('2026-12-23', 'week'), '2026-12-27');
  assert.equal(spanEnd('2028-02-10', 'month'), '2028-02-29');
  assert.equal(shiftSpan('2026-01-31', 'month', -1), '2025-12-01');
  assert.equal(addDays('2026-03-28', 2), '2026-03-30');
  assert.equal(isoWeek('2027-01-01'), 53);
  assert.equal(isoWeek('2026-01-01'), 1);
  assert.equal(isDay('2026-02-30'), false);
  assert.equal(dayRange('2026-01-02', '2026-01-01').length, 0);
});

test('Nach Mitternacht zählt noch der Vortag', () => {
  assert.equal(logicalDay(new Date(2026, 11, 24, 0, 30), 4), '2026-12-23');
  assert.equal(logicalDay(new Date(2026, 11, 24, 4, 0), 4), '2026-12-24');
});

test('Ziel: 3 Tage pro Woche', () => {
  const f = field('boolean');
  const g: Goal = { id: 'g', period: 'week', mode: 'days', cond: { value: true }, cmp: 'min', target: 3 };
  const e = entries({ '2026-12-14': true, '2026-12-16': true, '2026-12-18': true, '2026-12-21': true, '2026-12-22': false });
  assert.equal(evaluateGoal(f, g, e, '2026-12-14', '2026-12-23').status, 'met');
  const now = evaluateGoal(f, g, e, '2026-12-23', '2026-12-23');
  assert.deepEqual([now.status, now.value], ['open', 1]);
  assert.equal(evaluateGoal(f, g, e, '2026-12-07', '2026-12-23').status, 'none');
  const h = goalHistory(f, g, e, '2026-12-23', 4);
  assert.deepEqual(h.map((r) => r.status), ['none', 'none', 'met', 'open']);
  assert.equal(goalStreak(h), 1);
  assert.deepEqual(goalRate(h), { met: 1, total: 1 });
  assert.equal(describeGoal(f, g), 'mindestens 3 Tage pro Woche: Ja');
});

test('Ziel: Höchstwerte stehen erst am Ende fest, eine Überschreitung sofort', () => {
  const f = field('count');
  const g: Goal = { id: 'g', period: 'week', mode: 'sum', cmp: 'max', target: 5 };
  assert.equal(evaluateGoal(f, g, entries({ '2026-12-21': 3 }), '2026-12-23', '2026-12-23').status, 'open');
  assert.equal(evaluateGoal(f, g, entries({ '2026-12-21': 6 }), '2026-12-23', '2026-12-23').status, 'missed');
  assert.equal(evaluateGoal(f, g, entries({ '2026-12-14': 3 }), '2026-12-14', '2026-12-23').status, 'met');
  const day: Goal = { id: 'd', period: 'day', mode: 'day', cond: { cmp: 'min', target: 2 } };
  assert.equal(evaluateGoal(f, day, entries({ '2026-12-23': 1 }), '2026-12-23', '2026-12-23').status, 'open');
  assert.equal(evaluateGoal(f, day, entries({ '2026-12-22': 1 }), '2026-12-22', '2026-12-23').status, 'missed');
});

test('Ziel: Uhrzeit nach Mitternacht ist später als 23 Uhr', () => {
  const f = field('time');
  const g: Goal = { id: 'g', period: 'day', mode: 'day', cond: { cmp: 'max', target: timeToMinutes('23:00') } };
  const e = entries({ '2026-12-21': '22:40', '2026-12-22': '00:15' });
  assert.equal(evaluateGoal(f, g, e, '2026-12-21', '2026-12-23').status, 'met');
  assert.equal(evaluateGoal(f, g, e, '2026-12-22', '2026-12-23').status, 'missed');
});

test('Serie bleibt erhalten, solange heute noch leer ist', () => {
  const e = entries({ '2026-12-20': true, '2026-12-21': true, '2026-12-22': true });
  assert.equal(entryStreak(e, '2026-12-23'), 3);
  assert.equal(entryStreak(e, '2026-12-24'), 0);
});

test('Werte werden je Feldtyp geprüft', () => {
  const f = field('choice', { options: [{ id: 'a', label: 'A' }] });
  assert.equal(checkValue(f, 'a'), 'a');
  assert.throws(() => checkValue(f, 'b'));
  assert.throws(() => checkValue(field('scale', { min: 1, max: 5 }), 6));
  assert.throws(() => checkValue(field('time'), '25:00'));
  assert.equal(checkValue(field('text'), '  '), null);
  assert.equal(checkValue(field('number'), -2.5), -2.5);
  assert.throws(() => checkConfig('choice', { options: [{ id: 'a', label: 'A', archived: true }] }));
  assert.throws(() => checkGoals('boolean', {}, [{ period: 'week', mode: 'sum', target: 3 }]));
  assert.throws(() => checkGoals('count', {}, [{ period: 'day', cond: { cmp: 'min' } }]));
  assert.equal(formatDuration(450), '7 h 30 min');
});

test('Statistik stimmt mit bekannten Werten überein', () => {
  assert.ok(Math.abs(tTestP(2.228, 10) - 0.05) < 1e-3);
  assert.ok(Math.abs(tTestP(1.96, 1e6) - 0.05) < 1e-3);
  assert.ok(Math.abs(spearman([1, 2, 3, 4, 5], [5, 6, 7, 8, 7]).rho - 0.8208) < 1e-3);
  assert.equal(welchP([1, 1, 1], [1, 1, 1]), 1);
  assert.deepEqual(rolling([1, null, 3], 3), [null, null, 2]);
});

test('Zusammenhänge: Wirkung am selben Tag und am Folgetag', () => {
  const data: Record<string, Value> = {};
  const mood: Record<string, number> = {};
  for (let i = 0; i < 60; i++) {
    const day = addDays('2026-10-01', i);
    data[day] = i % 3 === 0;
    mood[day] = i % 3 === 1 ? 5 : i % 2 ? 2 : 3; // gut am Tag nach dem Training
  }
  const days = dayRange('2026-10-01', '2026-11-29');
  const next = findConnections([field('boolean')], MOOD, entries(data, mood), days, 1).find((x) => x.key === '1')!;
  assert.equal(next.certainty, 'clear');
  assert.equal(next.withMean, 5);
  const same = findConnections([field('boolean')], MOOD, entries(data, mood), days, 0).find((x) => x.key === '1')!;
  assert.ok(same.withMean < same.withoutMean);
  assert.equal(findConnections([field('boolean')], MOOD, entries(data, mood), days.slice(0, 9), 0).length, 0);
});
