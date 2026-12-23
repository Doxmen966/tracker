import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { createApp } from '../server/app.ts';
import { Db } from '../server/db.ts';
import { Notifier, reminderDue } from '../server/reminder.ts';
import type { AppData } from '../shared/types.ts';

function client(db = new Db(':memory:'), envPassword?: string) {
  const app = createApp(db, new Notifier(db), envPassword);
  let cookie = '';
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await app.request(path, {
      method,
      headers: { cookie, ...(body ? { 'content-type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
    });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    return res;
  };
  const data = async () => (await (await call('GET', '/api/data')).json()) as AppData;
  return { db, call, data };
}

async function ready() {
  const c = client();
  await c.call('POST', '/api/setup', { password: 'geheim123' });
  return c;
}

test('Anmeldung schützt alle Daten', async () => {
  const c = client();
  assert.equal((await c.call('GET', '/api/data')).status, 401);
  assert.equal((await c.call('GET', '/api/export.csv')).status, 401);
  assert.equal((await c.call('POST', '/api/setup', { password: 'kurz' })).status, 400);
  assert.equal((await c.call('POST', '/api/setup', { password: 'geheim123' })).status, 200);
  assert.equal((await c.call('GET', '/api/data')).status, 200);
  assert.equal((await c.call('POST', '/api/setup', { password: 'anderes123' })).status, 409);
  await c.call('POST', '/api/logout');
  assert.equal((await c.call('GET', '/api/data')).status, 401);
  assert.equal((await c.call('POST', '/api/login', { password: 'falsch' })).status, 403);
  assert.equal((await c.call('POST', '/api/login', { password: 'geheim123' })).status, 200);
  for (let i = 0; i < 10; i++) await c.call('POST', '/api/login', { password: 'falsch' });
  assert.equal((await c.call('POST', '/api/login', { password: 'geheim123' })).status, 429);
});

test('APP_PASSWORD hat Vorrang und meldet bei Änderung ab', async () => {
  const c = await ready();
  const env = client(c.db, 'aus-unraid');
  assert.equal((await c.call('GET', '/api/data')).status, 401);
  assert.equal((await env.call('POST', '/api/login', { password: 'geheim123' })).status, 403);
  assert.equal((await env.call('POST', '/api/login', { password: 'aus-unraid' })).status, 200);
});

test('Einträge: Teile werden zusammengeführt, leere Tage verschwinden', async () => {
  const c = await ready();
  await c.call('POST', '/api/areas', {
    name: 'Arbeit', icon: 'briefcase', color: 2,
    fields: [
      { name: 'Ort', type: 'choice', config: { options: [{ id: 'a', label: 'Büro; 3. OG' }] }, goals: [] },
      { name: 'Gewicht', type: 'number', config: { unit: 'kg' }, goals: [] },
    ],
  });
  const [ort, gewicht] = (await c.data()).fields;
  const day = '/api/entries/2026-01-05';
  await c.call('PATCH', day, { mood: 4 });
  await c.call('PATCH', day, { values: { [ort.id]: 'a', [gewicht.id]: 71.5 } });
  assert.deepEqual((await c.data()).entries[0], {
    day: '2026-01-05', mood: 4, feelings: [], note: '', values: { [ort.id]: 'a', [gewicht.id]: 71.5 },
  });
  assert.equal((await c.call('PATCH', day, { values: { [ort.id]: 'x' } })).status, 400);
  assert.equal((await c.call('PATCH', '/api/entries/2099-01-01', { mood: 3 })).status, 400);

  const csv = await (await c.call('GET', '/api/export.csv')).text();
  assert.match(csv, /Arbeit: Gewicht \(kg\)/);
  assert.match(csv, /2026-01-05;Montag;4;Gut;;;"Büro; 3. OG";71,5/);

  assert.equal((await c.call('PUT', `/api/fields/${gewicht.id}`, { ...gewicht, type: 'text' })).status, 400);
  await c.call('PATCH', day, { mood: null, values: { [ort.id]: null } });
  await c.call('DELETE', `/api/fields/${gewicht.id}`);
  assert.equal((await c.data()).entries.length, 0);
});

test('Daten überstehen einen Neustart', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tracker-'));
  const a = new Db(join(dir, 'tracker.db'));
  a.patchEntry('2026-01-01', { mood: 5, note: 'Hallo' });
  a.close();
  const b = new Db(join(dir, 'tracker.db'));
  assert.equal(b.entry('2026-01-01')?.note, 'Hallo');
  b.close();
  rmSync(dir, { recursive: true });
});

test('Erinnerung: pünktlich, nur einmal, nicht wenn schon ausgefüllt', () => {
  const s = { ...new Db(':memory:').settings(), reminderTime: '21:30' };
  const at = (h: number, m: number, d = 23) => new Date(2026, 11, d, h, m);
  const empty = () => false;
  assert.equal(reminderDue(at(21, 29), s, undefined, empty), null);
  assert.equal(reminderDue(at(21, 30), s, undefined, empty), '2026-12-23');
  assert.equal(reminderDue(at(21, 31), s, '2026-12-23', empty), null);
  assert.equal(reminderDue(at(21, 31), s, undefined, () => true), null);
  assert.equal(reminderDue(at(9, 0), s, '2026-12-22', empty), null);
  assert.equal(reminderDue(at(21, 30), { ...s, reminderEnabled: false }, undefined, empty), null);
  assert.equal(reminderDue(at(0, 31, 24), { ...s, reminderTime: '00:30' }, undefined, empty), '2026-12-23');
  assert.equal(reminderDue(at(23, 0), { ...s, reminderTime: '00:30' }, undefined, empty), null);
});

test('Erinnerung bleibt offen, bis sie irgendwo angekommen ist', async () => {
  const db = new Db(':memory:');
  const n = new Notifier(db);
  let sent = 0;
  let calls = 0;
  n.send = async () => {
    calls++;
    return { sent, errors: sent ? [] : ['Push: 500'] };
  };
  const at = (m: number) => new Date(2026, 11, 23, 21, m);
  await n.tick(at(31));
  assert.equal(calls, 0); // noch kein Gerät
  db.addSubscription({ endpoint: 'https://example.org/x' });
  await n.tick(at(32));
  await n.tick(at(33)); // Pause nach dem Fehlversuch
  assert.equal(calls, 1);
  assert.equal(db.get<{ sent: number }>('reminderLog')?.sent, 0);
  sent = 1;
  await n.tick(at(38));
  await n.tick(at(45));
  assert.equal(calls, 2);
  assert.equal(db.get('lastReminder'), '2026-12-23');
});
