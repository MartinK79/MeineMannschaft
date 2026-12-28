// Reine Spiellogik ohne Oberfläche – dadurch einzeln testbar (tests/logic.test.mjs).

export const FORMATIONS = {
  3: ['1-2', '2-1'],
  5: ['1-2-1', '2-2', '2-1-1'],
  7: ['2-3-1', '3-2-1', '2-2-2', '3-1-2'],
  8: ['3-3-1', '2-3-2', '3-2-2'],
  9: ['3-3-2', '3-2-3', '2-4-2', '3-4-1'],
  11: ['4-4-2', '4-3-3', '4-2-3-1', '3-5-2', '3-4-3'],
};
export const POSITIONS = ['Tor', 'Abwehr', 'Mittelfeld', 'Sturm'];

// Plätze auf dem Feld in Prozent; das eigene Tor ist unten. 3 gegen 3 wird ohne Torwart gespielt.
export function makeSlots(format, formation) {
  const lines = formation.split('-').map(Number);
  const slots = format === 3 ? [] : [{ x: 50, y: 88, role: 'Tor' }];
  lines.forEach((n, li) => {
    const y = 68 - (li * 54) / (lines.length - 1);
    const role = li === 0 ? 'Abwehr' : li === lines.length - 1 ? 'Sturm' : 'Mittelfeld';
    const gap = Math.min(30, 88 / n);
    for (let i = 0; i < n; i++) slots.push({ x: 50 + (i - (n - 1) / 2) * gap, y, role });
  });
  return slots;
}

export function autoFill(lineup, slots, squadPlayers) {
  const next = [...lineup];
  const free = squadPlayers.filter(p => !next.includes(p.id));
  const take = test => {
    next.forEach((pid, i) => {
      if (pid) return;
      const k = free.findIndex(p => test(p, slots[i]));
      if (k >= 0) next[i] = free.splice(k, 1)[0].id;
    });
  };
  take((p, s) => p.pos === s.role);
  take(() => true);
  return next;
}

// --- Uhr: läuft über Zeitstempel und stimmt daher auch nach Bildschirmsperre oder Neuladen ---
export const elapsed = (g, now = Date.now()) =>
  g.clock.acc + (g.clock.startedAt ? Math.max(0, (now - g.clock.startedAt) / 1000) : 0);

export const periodLen = (g, p, now) =>
  p < g.clock.period ? g.clock.lens[p] : p === g.clock.period ? elapsed(g, now) : 0;

const offset = (g, p) => g.clock.lens.slice(0, p).reduce((a, b) => a + b, 0);
export const totalTime = (g, now) => offset(g, g.clock.period) + elapsed(g, now);

export function endPeriod(g, now = Date.now()) {
  const c = g.clock;
  const len = elapsed(g, now);
  c.startedAt = null;
  if (c.period < g.periods - 1) {
    c.lens[c.period] = len;
    c.period++;
    c.acc = 0;
  } else {
    c.acc = len;
    g.status = 'done';
  }
}

export function minuteLabel(g, period, sec) {
  const m = Math.floor(sec / 60) + 1;
  const base = period * g.periodMin;
  return m > g.periodMin ? `${base + g.periodMin}+${m - g.periodMin}` : String(base + m);
}

// "38" oder "25+2" -> { period, sec }
export function parseMinute(g, text) {
  const m = /^\s*(\d{1,3})\s*(?:\+\s*(\d{1,2}))?\s*$/.exec(text);
  if (!m || +m[1] < 1) return null;
  const n = +m[1];
  const period = Math.min(g.periods - 1, Math.floor((n - 1) / g.periodMin));
  return { period, sec: (n - period * g.periodMin - 1 + (m[2] ? +m[2] : 0)) * 60 };
}

export const byTime = (a, b) => a.period - b.period || a.sec - b.sec || a.seq - b.seq;
export const sorted = g => [...g.events].sort(byTime);

// Spielt alle Wechsel nach. ok=false heißt: ein Wechsel passt nicht zur Belegung.
export function replay(g, { until = null, exclude = null } = {}) {
  const field = [...g.lineup];
  let ok = true;
  for (const e of sorted(g)) {
    if (e.type !== 'sub' || e.id === exclude) continue;
    if (until && byTime(e, until) > 0) break;
    if (field[e.slot] !== e.out || (e.in && field.includes(e.in))) ok = false;
    field[e.slot] = e.in;
  }
  return { field, ok };
}

export function playedSeconds(g, now) {
  const res = {};
  const since = {};
  const add = (pid, t) => { res[pid] = (res[pid] || 0) + t - since[pid]; delete since[pid]; };
  g.lineup.forEach(pid => { if (pid) since[pid] = 0; });
  for (const e of sorted(g)) {
    if (e.type !== 'sub') continue;
    const t = offset(g, e.period) + e.sec;
    if (e.out && e.out in since) add(e.out, t);
    if (e.in) since[e.in] = t;
  }
  const end = totalTime(g, now);
  Object.keys(since).forEach(pid => add(pid, end));
  return res;
}

export const score = g => ({
  us: g.events.filter(e => e.type === 'goal').length,
  them: g.events.filter(e => e.type === 'against').length,
});

export function involved(g) {
  const s = new Set(g.lineup.filter(Boolean));
  g.events.forEach(e => [e.out, e.in, e.pid, e.assist].forEach(p => p && s.add(p)));
  return s;
}

export function teamStats(db) {
  const games = db.games.filter(g => g.status === 'done');
  const team = { games: games.length, w: 0, d: 0, l: 0, us: 0, them: 0 };
  const rows = {};
  const row = pid => (rows[pid] ||= { games: 0, starts: 0, goals: 0, assists: 0, sec: 0, possible: 0 });
  for (const g of games) {
    const s = score(g);
    team.us += s.us; team.them += s.them;
    team[s.us > s.them ? 'w' : s.us < s.them ? 'l' : 'd']++;
    const total = totalTime(g);
    g.squad.forEach(pid => { row(pid).possible += total; });
    Object.entries(playedSeconds(g)).forEach(([pid, sec]) => { row(pid).games++; row(pid).sec += sec; });
    g.lineup.forEach(pid => { if (pid) row(pid).starts++; });
    g.events.forEach(e => {
      if (e.type !== 'goal') return;
      if (e.pid) row(e.pid).goals++;
      if (e.assist) row(e.assist).assists++;
    });
  }
  return { team, rows };
}

// Zuletzt eingegebener Eintrag (nicht: spätester im Spiel) – Grundlage für „Rückgängig“.
export const lastAdded = g => g.events.reduce((a, e) => (!a || e.seq > a.seq ? e : a), null);

// Kader für ein neues Spiel: wie beim letzten Spiel, ohne Verletzte, Abwesende und Ehemalige.
export function nextSquad(db) {
  const fit = db.players.filter(p => !p.archived && p.status === 'fit').map(p => p.id);
  const last = db.games.reduce((a, g) => (!a || g.date >= a.date ? g : a), null);
  const kept = last ? fit.filter(id => last.squad.includes(id)) : [];
  return kept.length ? { ids: kept, from: last } : { ids: fit, from: null };
}

// ---------- Abgleich mit dem Co-Trainer ----------
// Der Code besteht nur aus Zeichen, die Messenger nicht als Formatierung oder Link deuten.
export function encodeShare(pkg) {
  let bin = '';
  new TextEncoder().encode(JSON.stringify(pkg)).forEach(b => { bin += String.fromCharCode(b); });
  return `FA1:${btoa(bin).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '=')}#`;
}

// Liest einen Code aus beliebigem Text. Der Inhalt kommt von außen und wird deshalb vollständig geprüft.
export function decodeShare(text) {
  const m = /FA1:([A-Za-z0-9=\-\s]+)#/.exec(String(text));
  if (!m) return null;
  try {
    const bin = atob(m[1].replace(/\s/g, '').replace(/=/g, '/').replace(/-/g, '+'));
    const p = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
    const str = (v, max) => { if (typeof v !== 'string' || v.length > max) throw 0; return v; };
    const int = (v, a, b) => { if (!Number.isInteger(v) || v < a || v > b) throw 0; return v; };
    const g = p.game;
    const format = int(g.format, 1, 11);
    if (p.v !== 1 || !FORMATIONS[format]?.includes(p.formation) || !g.opp || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(g.date)) throw 0;
    if (!Array.isArray(p.players) || p.players.length > 60) throw 0;
    const players = p.players.map(([id, name, num, pos]) => {
      if (!name || !POSITIONS.includes(pos)) throw 0;
      return { id: str(id, 40), name: str(name, 30), num: num === null ? null : int(num, 1, 99), pos };
    });
    const ids = new Set(players.map(x => x.id));
    const known = (list, max) => {
      if (!Array.isArray(list) || list.length > max) throw 0;
      const real = list.filter(x => x !== null);
      if (new Set(real).size !== real.length || real.some(x => !ids.has(x))) throw 0;
      return list;
    };
    const lineup = p.lineup === null ? null : known(p.lineup, format);
    if (ids.size !== players.length || (lineup && lineup.length !== format)) throw 0;
    return {
      device: str(p.device, 40), by: str(p.by, 30), team: { name: str(p.team.name, 40), age: str(p.team.age, 20), season: str(p.team.season, 12), color: /^#[0-9a-f]{6}$/i.test(p.team.color) ? p.team.color : '#1d4ed8' },
      game: { id: str(g.id, 40), opp: str(g.opp, 40), date: g.date, home: !!g.home, format, periods: int(g.periods, 1, 4), periodMin: int(g.periodMin, 1, 60) },
      formation: p.formation, lineup, squad: known(p.squad, 60).filter(x => x !== null), players,
    };
  } catch { return null; }
}

// Ordnet fremde Spieler den eigenen zu: gleiche ID, sonst gleicher Name (bei mehreren entscheidet die Nummer).
export function matchPlayers(own, foreign) {
  const map = {}, missing = [], used = new Set();
  const norm = s => s.trim().toLowerCase();
  const hit = (f, p) => { map[f.id] = p.id; used.add(p.id); };
  foreign.forEach(f => { const p = own.find(x => x.id === f.id); if (p) hit(f, p); });
  foreign.filter(f => !map[f.id]).forEach(f => {
    const same = own.filter(x => !used.has(x.id) && norm(x.name) === norm(f.name));
    const p = same.find(x => x.num === f.num) || (same.length === 1 ? same[0] : null);
    if (p) hit(f, p); else missing.push(f);
  });
  return { map, missing };
}

export function compareLineups(a, b) {
  const A = a.lineup.filter(Boolean), B = b.lineup.filter(Boolean);
  const sameFormation = a.formation === b.formation;
  return {
    sameFormation,
    onlyA: A.filter(p => !B.includes(p)), onlyB: B.filter(p => !A.includes(p)), both: A.filter(p => B.includes(p)),
    diff: sameFormation ? a.lineup.map((p, i) => i).filter(i => (a.lineup[i] || null) !== (b.lineup[i] || null)) : [],
  };
}

// "Abwehr links", "Offensives Mittelfeld Mitte" usw.
export function slotName(slots, i) {
  const s = slots[i];
  const row = slots.filter(x => x.y === s.y).sort((a, b) => a.x - b.x);
  const side = [[], [''], ['links', 'rechts'], ['links', 'Mitte', 'rechts'], ['links', 'halblinks', 'halbrechts', 'rechts'], ['links', 'halblinks', 'Mitte', 'halbrechts', 'rechts']][row.length][row.indexOf(s)];
  const ys = [...new Set(slots.filter(x => x.role === 'Mittelfeld').map(x => x.y))];
  const role = s.role === 'Mittelfeld' && ys.length > 1 ? `${s.y === Math.max(...ys) ? 'Defensives' : 'Offensives'} Mittelfeld` : s.role;
  return `${role} ${side}`.trim();
}
