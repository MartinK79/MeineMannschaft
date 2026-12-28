import { test, assert } from './mini.js';
import * as L from '../logic.js';

const game = () => ({
  status: 'live', format: 3, periods: 2, periodMin: 25, squad: ['a', 'b', 'c', 'd'], lineup: ['a', 'b', 'c'],
  clock: { period: 1, acc: 1500, startedAt: null, lens: [1560] }, events: [],
});
const sub = (id, period, sec, slot, out, inn) => ({ id, seq: +id, type: 'sub', period, sec, slot, out, in: inn });

test('jede Formation ergibt die richtige Spielerzahl auf dem Feld', () => {
  for (const [f, list] of Object.entries(L.FORMATIONS)) for (const x of list) {
    const s = L.makeSlots(+f, x);
    assert.equal(s.length, +f, `${f}: ${x}`);
    s.forEach(p => assert.ok(p.x > 5 && p.x < 95 && p.y > 5 && p.y < 95));
  }
});
test('Minuten: Anzeige und Eingabe passen zusammen', () => {
  const g = game();
  for (const [p, s, l] of [[0, 0, '1'], [0, 1499, '25'], [0, 1500, '25+1'], [1, 0, '26'], [1, 1560, '50+2']]) {
    assert.equal(L.minuteLabel(g, p, s), l);
    assert.deepEqual(L.parseMinute(g, l), { period: p, sec: Math.floor(s / 60) * 60 });
  }
  assert.equal(L.parseMinute(g, '0'), null);
  assert.equal(L.parseMinute(g, 'abc'), null);
});
test('Spielzeit mit Wiedereinwechslung und Nachspielzeit', () => {
  const g = game();
  g.events = [sub('1', 0, 600, 0, 'a', 'd'), sub('2', 1, 0, 1, 'b', 'a')];
  const t = L.playedSeconds(g);
  assert.deepEqual(t, { a: 600 + 1500, b: 1560, c: 3060, d: 2460 });
  assert.equal(Object.values(t).reduce((x, y) => x + y), 3 * 3060);
  assert.deepEqual(L.replay(g).field, ['d', 'a', 'c']);
});
test('widersprüchliche Wechsel werden erkannt', () => {
  const g = game();
  g.events = [sub('1', 0, 600, 0, 'a', 'd'), sub('2', 1, 0, 1, 'b', 'a')];
  assert.ok(L.replay(g).ok);
  assert.ok(!L.replay(g, { exclude: '1' }).ok);
});
test('Uhr, Halbzeit und Abpfiff', () => {
  const g = game();
  g.clock = { period: 0, acc: 10, startedAt: 1000, lens: [] };
  assert.equal(L.elapsed(g, 61000), 70);
  L.endPeriod(g, 61000);
  assert.deepEqual(g.clock, { period: 1, acc: 0, startedAt: null, lens: [70] });
  g.clock.startedAt = 100000;
  L.endPeriod(g, 130000);
  assert.equal(g.status, 'done');
  assert.equal(L.totalTime(g), 100);
});
test('Statistik zählt Tore, Vorlagen und Bilanz', () => {
  const g = game();
  g.events = [{ id: '1', seq: 1, type: 'goal', period: 0, sec: 5, pid: 'a', assist: 'b' },
    { id: '2', seq: 2, type: 'goal', period: 0, sec: 9, pid: null, assist: null }, { id: '3', seq: 3, type: 'against', period: 1, sec: 9 }];
  g.status = 'done';
  const s = L.teamStats({ games: [g, { ...game(), status: 'plan' }] });
  assert.deepEqual(s.team, { games: 1, w: 1, d: 0, l: 0, us: 2, them: 1 });
  assert.equal(s.rows.a.goals, 1); assert.equal(s.rows.b.assists, 1);
  assert.equal(s.rows.d.games, 0); assert.equal(s.rows.d.possible, 3060);
});
test('Rückgängig nimmt die zuletzt eingegebenen Einträge nacheinander', () => {
  const g = game();
  g.events = [{ id: '1', seq: 1, type: 'goal', period: 1, sec: 9 }, { id: '3', seq: 3, type: 'against', period: 0, sec: 1 }, { id: '2', seq: 2, type: 'goal', period: 1, sec: 20 }];
  for (const id of ['3', '2', '1']) { const e = L.lastAdded(g); assert.equal(e.id, id); g.events = g.events.filter(x => x !== e); }
  assert.equal(L.lastAdded(g), null);
});
test('neuer Kader kommt vom letzten Spiel, ohne Verletzte und Ehemalige', () => {
  const P = (id, status = 'fit', archived = false) => ({ id, status, archived });
  const players = [P('a'), P('b', 'verletzt'), P('c', 'fit', true), P('d'), P('e')];
  const old = { date: '2026-01-01T10:00', squad: ['e'] }, last = { date: '2026-02-01T10:00', squad: ['a', 'b', 'c', 'd'] };
  assert.deepEqual(L.nextSquad({ players, games: [last, old] }).ids, ['a', 'd']);
  assert.deepEqual(L.nextSquad({ players, games: [] }).ids, ['a', 'd', 'e']);
});

const pkg = () => ({ v: 1, device: 'x', by: 'Jörg', team: { name: 'SV Süd', age: 'E-Jugend', season: '', color: '#112233' },
  game: { id: 'g', opp: 'TSV Groß', date: '2026-12-28T10:00', home: true, format: 3, periods: 2, periodMin: 25 },
  formation: '1-2', lineup: ['a', null, 'b'], squad: ['a', 'b'], players: [['a', 'Zoë 😀', 7, 'Sturm'], ['b', 'Ben', null, 'Tor']] });
test('Austausch-Code: hin und zurück, auch mit Text und Zeilenumbrüchen', () => {
  const code = L.encodeShare(pkg());
  assert.ok(/^FA1:[A-Za-z0-9=-]+#$/.test(code));
  const got = L.decodeShare(`Hallo!\n${code.slice(0, 40)}\n${code.slice(40)}\nGruß`);
  assert.equal(got.players[0].name, 'Zoë 😀'); assert.equal(got.by, 'Jörg');
  assert.deepEqual(got.lineup, ['a', null, 'b']);
  assert.equal(L.decodeShare(L.encodeShare({ ...pkg(), lineup: null })).lineup, null);
});
test('Austausch-Code: Unvollständiges und Manipuliertes wird abgelehnt', () => {
  const code = L.encodeShare(pkg());
  for (const x of ['', 'hallo', code.slice(0, -20), code.slice(0, 60) + '#']) assert.equal(L.decodeShare(x), null);
  for (const c of [{ lineup: ['a', 'a', 'b'] }, { lineup: ['a', 'z', 'b'] }, { lineup: ['a'] }, { formation: '9-9' }, { players: 5 }, { game: { ...pkg().game, format: 4 } }, { game: { ...pkg().game, date: '<b>' } }])
    assert.equal(L.decodeShare(L.encodeShare({ ...pkg(), ...c })), null);
});
test('Spieler werden über ID, dann über Namen zugeordnet', () => {
  const own = [{ id: '1', name: 'Ben', num: 1 }, { id: '2', name: 'Leon', num: 5 }, { id: '3', name: 'Leon', num: 6 }];
  const r = L.matchPlayers(own, [{ id: '1', name: 'Benni', num: 1 }, { id: 'x', name: ' leon', num: 6 }, { id: 'y', name: 'Neu', num: 9 }]);
  assert.deepEqual(r.map, { 1: '1', x: '3' }); assert.equal(r.missing.length, 1);
});
test('Vergleich findet Unterschiede; jeder Platz hat einen eindeutigen Namen', () => {
  const c = L.compareLineups({ formation: '1-2', lineup: ['a', 'b', 'c'] }, { formation: '1-2', lineup: ['a', 'c', 'd'] });
  assert.deepEqual([c.onlyA, c.onlyB, c.both, c.diff], [['b'], ['d'], ['a', 'c'], [1, 2]]);
  for (const [f, list] of Object.entries(L.FORMATIONS)) for (const x of list) {
    const s = L.makeSlots(+f, x);
    assert.equal(new Set(s.map((_, i) => L.slotName(s, i))).size, s.length, x);
  }
});
