import * as L from './logic.js';

const KEY = 'fussballapp.v1';
const $ = (s, r = document) => r.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---------- Daten ----------
const blank = () => ({
  v: 1, seq: 1, trainer: '', players: [], games: [],
  team: { name: '', age: 'E-Jugend', season: '', color: '#1d4ed8', crest: '', format: 7, periods: 2, periodMin: 25 },
});
const num = (v, min, max, d) => (Number.isFinite(+v) && +v >= min && +v <= max ? +v : d);
const img = v => (/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(v) ? v : '');

// Bringt gespeicherte oder importierte Daten in eine sichere Form; wirft bei fremden Dateien.
function clean(raw) {
  if (!raw || raw.v !== 1 || !raw.team || !Array.isArray(raw.players) || !Array.isArray(raw.games)) throw new Error('format');
  const b = blank();
  const t = { ...b.team, ...raw.team };
  t.format = L.FORMATIONS[t.format] ? +t.format : 7;
  t.periods = num(t.periods, 1, 4, 2);
  t.periodMin = num(t.periodMin, 1, 60, 25);
  t.color = /^#[0-9a-f]{6}$/i.test(t.color) ? t.color : b.team.color;
  t.crest = img(t.crest);
  const players = raw.players.map(p => ({ ...p, id: String(p.id), photo: img(p.photo) }));
  const games = raw.games.map(g => {
    if (!L.FORMATIONS[g.format]?.includes(g.formation) || !Array.isArray(g.events) || !Array.isArray(g.lineup)
      || g.lineup.length !== +g.format || !Array.isArray(g.squad) || !Array.isArray(g.clock?.lens)) throw new Error('format');
    const pr = g.proposal;
    const proposal = pr && L.FORMATIONS[g.format].includes(pr.formation) && Array.isArray(pr.lineup) && pr.lineup.length === +g.format && Array.isArray(pr.squad) ? pr : null;
    return { ...g, proposal, format: +g.format, periods: num(g.periods, 1, 4, 2), periodMin: num(g.periodMin, 1, 60, 25) };
  });
  return { v: 1, seq: num(raw.seq, 1, 1e12, 1), trainer: String(raw.trainer || '').slice(0, 30), team: t, players, games };
}

let db = blank();
let loadError = false;
function load() {
  const s = localStorage.getItem(KEY);
  if (!s) { db = blank(); return; }
  try { db = clean(JSON.parse(s)); } catch {
    localStorage.setItem(`${KEY}.defekt`, s); // nie stillschweigend überschreiben
    loadError = true;
  }
}
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(db)); } catch {
    toast('Speichern fehlgeschlagen: Der Speicher ist voll. Bitte Fotos entfernen.');
  }
}
const commit = () => { save(); render(); };

const player = id => db.players.find(p => p.id === id);
const nameOf = id => player(id)?.name ?? 'Unbekannt';
const active = () => db.players.filter(p => !p.archived).sort((a, b) => (a.num || 999) - (b.num || 999) || a.name.localeCompare(b.name, 'de'));
const byNum = ids => ids.map(player).filter(Boolean).sort((a, b) => (a.num || 999) - (b.num || 999) || a.name.localeCompare(b.name, 'de'));
const game = id => db.games.find(g => g.id === id);
const teamName = () => db.team.name || 'Meine Mannschaft';
const STATUS = { fit: 'Fit', verletzt: 'Verletzt', abwesend: 'Abwesend' };

// ---------- Darstellung ----------
const shirt = (p, keeper) => `<span class="shirt${keeper ? ' keeper' : ''}"${p?.photo ? ` style="background-image:url(${p.photo})"` : ''}>${p?.photo ? '' : esc(p?.num || p?.name?.[0] || '')}</span>`;
const mins = s => Math.floor((s || 0) / 60);
const mmss = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const fmtDate = s => {
  const d = new Date(s);
  return isNaN(d) ? '' : d.toLocaleString('de-DE', { weekday: 'short', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const localIso = (d = new Date()) => new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
const periodName = (g, i = g.clock.period) => (g.periods === 1 ? 'Spielzeit' : `${i + 1}. ${g.periods === 2 ? 'Halbzeit' : g.periods === 4 ? 'Viertel' : 'Drittel'}`);
const sides = (g, a, b) => (g.home ? [a, b] : [b, a]);
const result = g => { const s = L.score(g); return sides(g, s.us, s.them).join(':'); };

function pitch(g, field, { drag = false, info = () => '', mark = [] } = {}) {
  const slots = L.makeSlots(g.format, g.formation);
  return `<div class="pitch"><svg viewBox="0 0 100 140" aria-hidden="true"><path d="M3 3H97V137H3ZM3 70H97M25 137V118H75V137M25 3V22H75V3M39 137V130H61V137M39 3V10H61V3"/><circle cx="50" cy="70" r="12"/></svg>
  ${slots.map((s, i) => {
    const p = player(field[i]);
    const on = mark.includes(i) || (drag && sel && sel.slot === i);
    return `<button class="tok${p ? '' : ' free'}${on ? ' sel' : ''}${drag ? ' drag' : ''}" style="left:${s.x}%;top:${s.y}%" data-slot="${i}" data-act="${drag ? 'pick' : 'fieldTap'}"${p && drag ? ` data-drag="${esc(p.id)}"` : ''} aria-label="${esc(s.role)}: ${esc(p?.name || 'frei')}">
      ${p ? shirt(p, s.role === 'Tor') : '<span class="shirt">+</span>'}<span class="nm">${esc(p?.name || s.role)}</span>${p && info(p.id) ? `<span class="nm" data-play="${esc(p.id)}">${info(p.id)}</span>` : ''}</button>`;
  }).join('')}</div>`;
}

function eventText(e) {
  if (e.type === 'sub') return `<strong>${e.in ? `${esc(nameOf(e.in))} kommt` : 'Kein Ersatz'}</strong><span class="soft">${e.out ? `${esc(nameOf(e.out))} geht` : 'auf freien Platz'}</span>`;
  if (e.type === 'against') return `<strong>Gegentor</strong>${e.og ? '<span class="soft">Eigentor</span>' : ''}`;
  return `<strong>Tor${e.pid ? `: ${esc(nameOf(e.pid))}` : ''}</strong><span class="soft">${e.og ? 'Eigentor des Gegners' : e.assist ? `Vorlage: ${esc(nameOf(e.assist))}` : e.pid ? '' : 'Torschütze offen'}</span>`;
}
function eventLog(g) {
  let us = 0, them = 0;
  const rows = L.sorted(g).map(e => {
    if (e.type === 'goal') us++;
    if (e.type === 'against') them++;
    return `<button class="row" data-act="editEvent" data-id="${esc(e.id)}"><span class="min">${L.minuteLabel(g, e.period, e.sec)}.</span><span class="grow">${eventText(e)}</span>${e.type === 'sub' ? '' : `<span class="res">${sides(g, us, them).join(':')}</span>`}</button>`;
  });
  if (g.status === 'live') rows.reverse();
  return rows.length ? `<div class="list">${rows.join('')}</div><p class="soft">Eintrag antippen, um ihn zu ändern oder zu löschen.</p>` : '<p class="soft">Noch keine Tore oder Wechsel.</p>';
}

const views = {
  spiele() {
    const setup = !db.team.name || !active().length;
    const row = g => `<a class="row" href="#spiel/${esc(g.id)}"><span class="grow"><strong>${g.home ? 'gegen' : 'bei'} ${esc(g.opp)}</strong><span class="soft">${esc(fmtDate(g.date))}</span></span>${g.status === 'plan' ? '' : `${g.status === 'live' ? '<span class="tag">Läuft</span>' : ''}<span class="res">${result(g)}</span>`}</a>`;
    const desc = (a, b) => (a.date < b.date ? 1 : -1);
    const live = db.games.filter(g => g.status === 'live');
    const plan = db.games.filter(g => g.status === 'plan').sort(desc).reverse();
    const done = db.games.filter(g => g.status === 'done').sort(desc);
    const sec = (t, l) => (l.length ? `<h2>${t}</h2><div class="list">${l.map(row).join('')}</div>` : '');
    return `<div class="head">${db.team.crest ? `<img class="crest" src="${db.team.crest}" alt="">` : ''}<div><h1>${esc(teamName())}</h1>${db.team.name ? `<span class="soft">${esc([db.team.age, db.team.season].filter(Boolean).join(', '))}</span>` : ''}</div></div>
      ${setup ? `<div class="empty"><strong>So geht es los</strong><p>Lege zuerst deine Mannschaft und die Spieler an. Danach kannst du ein Spiel planen und aufstellen.</p>
        <div class="btns">${db.team.name ? '<a href="#mannschaft"><button class="btn main" tabindex="-1">Spieler anlegen</button></a>' : '<button class="btn main" data-act="editTeam">Mannschaft erstellen</button>'}</div></div>`
      : '<button class="btn main wide" data-act="newGame">Spiel anlegen</button>'}
      <button class="link" data-act="paste">Spiel oder Aufstellung vom Co-Trainer einfügen</button>
      ${sec('Läuft gerade', live)}${sec('Geplant', plan)}${sec('Beendet', done)}`;
  },

  mannschaft() {
    const list = active();
    const old = db.players.filter(p => p.archived);
    return `<div class="head">${db.team.crest ? `<img class="crest" src="${db.team.crest}" alt="">` : ''}<div><h1>${esc(teamName())}</h1><span class="soft">${list.length} Spieler</span></div><button class="btn" data-act="editTeam">Bearbeiten</button></div>
      <button class="btn main wide" data-act="editPlayer">Spieler hinzufügen</button><h2>Kader</h2>
      ${list.length ? `<div class="list">${list.map(p => `<button class="row" data-act="editPlayer" data-id="${esc(p.id)}">${shirt(p, p.pos === 'Tor')}<span class="grow"><strong>${esc(p.name)}</strong><span class="soft">${esc([p.photo && p.num ? `Nr. ${p.num}` : '', p.pos].filter(Boolean).join(', '))}</span></span>${p.status !== 'fit' ? `<span class="tag">${esc(STATUS[p.status])}</span>` : ''}</button>`).join('')}</div>` : '<div class="empty">Noch keine Spieler. Name und Nummer genügen für den Anfang.</div>'}
      ${old.length ? `<h2>Ehemalige</h2><div class="list">${old.map(p => `<div class="row"><span class="grow">${esc(p.name)}</span><button class="link" data-act="restore" data-id="${esc(p.id)}">Zurückholen</button></div>`).join('')}</div>` : ''}`;
  },

  statistik() {
    const { team: t, rows } = L.teamStats(db);
    if (!t.games) return '<h1>Statistik</h1><div class="empty" style="margin-top:16px">Nach dem ersten beendeten Spiel siehst du hier Tore, Vorlagen und Spielminuten.</div>';
    const share = r => (r.possible ? Math.round((r.sec / r.possible) * 100) : 0);
    const cols = [['sec', 'Minuten', r => mins(r.sec)], ['share', 'Anteil', r => `${share(r)} %`], ['goals', 'Tore', r => r.goals], ['assists', 'Vorlagen', r => r.assists], ['games', 'Spiele', r => r.games]];
    const val = r => (sort === 'share' ? share(r) : r[sort]);
    const empty = { games: 0, goals: 0, assists: 0, sec: 0, possible: 0 };
    const list = db.players.filter(p => !p.archived || rows[p.id]).map(p => [p, rows[p.id] || empty]).sort((a, b) => val(b[1]) - val(a[1]) || a[0].name.localeCompare(b[0].name, 'de'));
    return `<div class="head"><h1>Statistik</h1></div>
      <div class="sums"><span><b>${t.games}</b>Spiele</span><span><b>${t.w}/${t.d}/${t.l}</b>Siege/Remis/Niederlagen</span><span><b>${t.us}:${t.them}</b>Tore</span></div>
      <div class="scroll"><table><thead><tr><th scope="col">Spieler</th>${cols.map(([k, l]) => `<th scope="col"${sort === k ? ' aria-sort="descending"' : ''}><button data-act="sort" data-id="${k}">${l}</button></th>`).join('')}</tr></thead>
      <tbody>${list.map(([p, r]) => `<tr><td>${esc(p.name)}</td>${cols.map(c => `<td>${c[2](r)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
      <p class="soft">Anteil: gespielte Zeit im Verhältnis zur Gesamtzeit aller Spiele, in denen der Spieler im Kader stand.</p>${playtime(list)}`;
  },

  einstellungen() {
    const t = db.team;
    return `<h1>Einstellungen</h1><h2>Mannschaft und Spielform</h2><p>${esc(teamName())}: ${t.format} gegen ${t.format}, ${t.periods} × ${t.periodMin} Minuten</p>
      <button class="btn" data-act="editTeam">Ändern</button>
      <h2>Daten sichern</h2><p>Alle Daten liegen nur in diesem Browser auf diesem Gerät. Löschst du die Browserdaten, sind sie weg. Sichere sie deshalb regelmäßig als Datei.</p>
      <div class="btns">${canSend() ? '<button class="btn main" data-act="sendBackup">Sicherung senden</button>' : ''}<button class="btn${canSend() ? '' : ' main'}" data-act="backup">Sicherung speichern</button><button class="btn" data-act="importPick">Sicherung laden</button></div>
      <input type="file" id="importFile" accept=".json,.txt,application/json,text/plain" hidden>
      <p class="soft">Die Sicherung enthält Namen und Fotos der Kinder. Schicke sie nur direkt an dich selbst oder deinen Co-Trainer. Wer sie lädt, ersetzt damit alle Daten in seiner App.</p>
      <h2>Alles löschen</h2><button class="btn bad" data-act="wipe">Alle Daten löschen</button>`;
  },

  vergleich(id) {
    const g = game(id);
    return g?.status === 'plan' && g.proposal ? compareView(g) : '<h1>Kein Vergleich verfügbar</h1><p><a href="#spiele">Zu den Spielen</a></p>';
  },

  spiel(id) {
    const g = game(id);
    if (!g) return '<h1>Spiel nicht gefunden</h1><p><a href="#spiele">Zu den Spielen</a></p>';
    return g.status === 'plan' ? planView(g) : g.status === 'live' ? liveView(g) : reportView(g);
  },
};

// Spielminuten je Spieler: gesamt und für jedes beendete Spiel, das neueste zuerst
function playtime(list) {
  const games = db.games.filter(g => g.status === 'done').sort((a, b) => (a.date < b.date ? 1 : -1));
  const times = games.map(g => L.playedSeconds(g));
  const day = g => { const d = new Date(g.date); return isNaN(d) ? '' : d.toLocaleDateString('de-DE', { day: '2-digit', month: '2-digit' }); };
  return `<h2>Spielminuten pro Spiel</h2><div class="scroll"><table class="pt"><thead><tr><th scope="col">Spieler</th><th scope="col">Gesamt</th>${games.map(g => `<th scope="col"><a href="#spiel/${esc(g.id)}">${esc(day(g))}<small>${esc(g.opp)}</small></a></th>`).join('')}</tr></thead>
    <tbody>${list.map(([p, r]) => `<tr><td>${esc(p.name)}</td><td><strong>${mins(r.sec)}</strong></td>${games.map((g, i) => `<td>${g.squad.includes(p.id) ? mins(times[i][p.id]) : '–'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <p class="soft">Ein Strich heißt: nicht im Kader. Angefangene Minuten werden abgerundet, die Summe kann deshalb leicht abweichen.</p>`;
}

let cmpSide = 'own';
function compareView(g) {
  const p = g.proposal, by = esc(p.by);
  const c = L.compareLineups(g, p);
  const slots = L.makeSlots(g.format, g.formation);
  const names = ids => byNum(ids).map(x => esc(x.name)).join(', ') || '–';
  const total = Math.max(g.lineup.filter(Boolean).length, p.lineup.filter(Boolean).length);
  const same = c.sameFormation && !c.diff.length;
  const theirs = cmpSide === 'other';
  return `<a class="link" href="#spiel/${esc(g.id)}">Zurück zur Aufstellung</a><div class="head"><div><h1>Vergleich mit ${by}</h1><span class="soft">${g.home ? 'gegen' : 'bei'} ${esc(g.opp)}, erhalten ${esc(fmtDate(p.at))}</span></div></div>
    <div class="empty note"><strong>${same ? 'Eure Aufstellungen sind gleich.' : `${c.both.length} von ${total} Spielern habt ihr beide in der Startelf.`}</strong>
      ${same ? '' : `<p>${c.sameFormation ? `Gleiche Formation (${esc(g.formation)}), ${c.diff.length === 1 ? 'eine Position ist' : `${c.diff.length} Positionen sind`} unterschiedlich besetzt.` : `Unterschiedliche Formation: du ${esc(g.formation)}, ${by} ${esc(p.formation)}.`}</p>`}</div>
    ${c.onlyA.length || c.onlyB.length ? `<dl class="who"><dt>Nur bei dir</dt><dd>${names(c.onlyA)}</dd><dt>Nur bei ${by}</dt><dd>${names(c.onlyB)}</dd></dl>` : ''}
    <div class="seg" role="group" aria-label="Angezeigte Aufstellung"><button data-act="side" data-id="own" aria-pressed="${!theirs}">Deine (${esc(g.formation)})</button><button data-act="side" data-id="other" aria-pressed="${theirs}">${by} (${esc(p.formation)})</button></div>
    ${pitch(theirs ? { ...g, formation: p.formation } : g, theirs ? p.lineup : g.lineup, { mark: c.sameFormation ? c.diff : (theirs ? p : g).lineup.flatMap((x, i) => (x && !c.both.includes(x) ? [i] : [])) })}
    ${same ? '' : '<p class="soft">Unterschiede sind gelb umrandet.</p>'}
    ${c.diff.length ? `<h2>Einzeln entscheiden</h2><div class="list">${c.diff.map(i => `<div class="row"><span class="grow"><strong>${esc(L.slotName(slots, i))}</strong><span class="soft">Du: ${esc(g.lineup[i] ? nameOf(g.lineup[i]) : 'frei')}<br>${by}: ${esc(p.lineup[i] ? nameOf(p.lineup[i]) : 'frei')}</span></span><button class="btn" data-act="takeSlot" data-id="${i}">Übernehmen</button></div>`).join('')}</div><p class="soft">Übernehmen setzt den Spieler von ${by} auf diese Position. Steht er bei dir woanders, tauschen die beiden.</p>` : ''}
    <div class="btns">${same ? '' : `<button class="btn" data-act="takeAll">Alles von ${by} übernehmen</button>`}<button class="btn main" data-act="share">${same ? 'Aufstellung zurücksenden' : 'Meine Aufstellung senden'}</button></div>
    <p class="soft">Seid ihr euch einig, schicke die fertige Aufstellung zurück, damit ihr beide denselben Stand habt.</p>`;
}

const gameHead = g => `<a class="link" href="#spiele">Zurück zu den Spielen</a>
  <div class="head"><div><h1>${g.home ? 'Gegen' : 'Bei'} ${esc(g.opp)}</h1><span class="soft">${esc(fmtDate(g.date))}, ${g.periods} × ${g.periodMin} Minuten</span></div><button class="btn" data-act="editGame">Bearbeiten</button></div>`;

function planView(g) {
  const bench = byNum(g.squad.filter(p => !g.lineup.includes(p)));
  const n = g.lineup.filter(Boolean).length;
  return `${gameHead(g)}
    <div class="two"><label class="f">Formation<select data-change="formation">${L.FORMATIONS[g.format].map(f => `<option${f === g.formation ? ' selected' : ''}>${f}</option>`).join('')}</select></label>
    <div style="padding-top:26px"><button class="btn wide" data-act="squad">Kader (${g.squad.length})</button></div></div>
    ${g.proposal ? `<div class="empty note"><strong>Aufstellung von ${esc(g.proposal.by)} ist da</strong><p>${n < g.format ? 'Stelle erst selbst fertig auf, wenn du unbeeinflusst bleiben möchtest.' : `Erhalten: ${esc(fmtDate(g.proposal.at))}`}</p><a class="link" href="#vergleich/${esc(g.id)}">Vergleichen</a></div>` : ''}
    ${pitch(g, g.lineup, { drag: true })}
    <h2>Bank</h2><div class="bench" data-bench data-act="toBench">${bench.map(p => `<button class="chip drag${sel?.pid === p.id ? ' sel' : ''}" data-act="pick" data-drag="${esc(p.id)}" data-pid="${esc(p.id)}">${shirt(p)}<span>${esc(p.name)}<small>${esc(p.pos)}</small></span></button>`).join('') || '<span class="soft">Alle Spieler im Kader sind aufgestellt.</span>'}</div>
    <p class="soft">Spieler auf das Feld ziehen oder erst Spieler, dann Platz antippen.</p>
    <div class="btns"><button class="btn" data-act="auto"${bench.length && n < g.format ? '' : ' disabled'}>Freie Plätze füllen</button><button class="btn" data-act="clearLineup"${n ? '' : ' disabled'}>Feld leeren</button></div>
    <h2>Mit Co-Trainer abgleichen</h2><p class="soft">Jeder stellt für sich auf. Dann schickt ihr euch die Aufstellungen und vergleicht sie hier.</p>
    <div class="btns"><button class="btn" data-act="share">An Co-Trainer senden</button><button class="btn" data-act="paste">Vom Co-Trainer einfügen</button></div>
    <div class="btns"><button class="btn main wide" data-act="kickoff"${n ? '' : ' disabled'}>Spiel starten (${n} von ${g.format} aufgestellt)</button></div>`;
}

function liveView(g) {
  const { field } = L.replay(g);
  const t = L.playedSeconds(g);
  const c = g.clock, run = !!c.startedAt, fresh = !run && c.acc === 0;
  const last = c.period === g.periods - 1;
  const s = L.score(g);
  const [a, b] = sides(g, teamName(), g.opp);
  const bench = byNum(g.squad.filter(p => !field.includes(p))).sort((x, y) => (t[x.id] || 0) - (t[y.id] || 0));
  const back = fresh && c.period > 0 && !g.events.some(e => e.period === c.period);
  return `<div class="board"><div class="top"><a class="link" href="#spiele">Verlassen</a><span>${periodName(g)}</span><span class="clock${run ? '' : ' off'}" id="clock">${mmss(L.elapsed(g))}</span></div>
    <div class="mid"><span>${esc(a)}</span><b class="big">${sides(g, s.us, s.them).join(':')}</b><span>${esc(b)}</span></div></div>
    <div class="ctrl"><button class="btn${run ? '' : ' main'}" data-act="toggle">${run ? 'Uhr anhalten' : fresh ? `${periodName(g)} anpfeifen` : 'Weiterspielen'}</button>
      ${fresh ? '' : `<button class="btn" data-act="endPeriod">${last ? 'Abpfiff' : `${periodName(g)} beenden`}</button><button class="btn" data-act="minus" aria-label="Uhr eine Minute zurück">−1 min</button><button class="btn" data-act="plus" aria-label="Uhr eine Minute vor">+1 min</button>`}
      ${back ? `<button class="btn" data-act="backPeriod">Zurück zur ${periodName(g, c.period - 1)}</button>` : ''}</div>
    ${g.events.length ? `<button class="btn wide undo" data-act="undo">Rückgängig<small>${esc(shortText(g, L.lastAdded(g)))}</small></button>` : ''}
    ${pitch(g, field, { info: pid => `${mins(t[pid])} min` })}
    <h2>Bank</h2><div class="bench">${bench.map(p => `<button class="chip" data-act="benchTap" data-id="${esc(p.id)}">${shirt(p)}<span>${esc(p.name)}<small>${mins(t[p.id])} min</small></span></button>`).join('') || '<span class="soft">Keine Spieler auf der Bank.</span>'}</div>
    <button class="link" data-act="squad">Kader ergänzen</button>
    <h2>Spielverlauf</h2>${eventLog(g)}
    <div class="bar"><div><button class="btn main" data-act="goal">Tor</button><button class="btn" data-act="against">Gegentor</button><button class="btn" data-act="sub">Wechsel</button></div></div>`;
}

function reportView(g) {
  const t = L.playedSeconds(g);
  const s = L.score(g);
  const list = byNum(g.squad).sort((a, b) => (t[b.id] || 0) - (t[a.id] || 0));
  const count = (id, k) => g.events.filter(e => e.type === 'goal' && e[k] === id).length;
  return `${gameHead(g)}<div class="board" style="position:static;margin:0 0 8px;border-radius:12px;padding:18px 16px"><div class="mid"><span>${esc(sides(g, teamName(), g.opp)[0])}</span><b class="big">${sides(g, s.us, s.them).join(':')}</b><span>${esc(sides(g, teamName(), g.opp)[1])}</span></div></div>
    <h2>Spielverlauf</h2>${eventLog(g)}
    <div class="btns"><button class="btn" data-act="goal">Tor nachtragen</button><button class="btn" data-act="against">Gegentor nachtragen</button><button class="btn" data-act="sub">Wechsel nachtragen</button></div>
    <h2>Startaufstellung (${esc(g.formation)})</h2>${pitch(g, g.lineup)}
    <h2>Einsatzzeiten</h2><div class="scroll"><table><thead><tr><th>Spieler</th><th>Minuten</th><th>Tore</th><th>Vorlagen</th></tr></thead><tbody>${list.map(p => `<tr><td>${esc(p.name)}</td><td>${mins(t[p.id])}</td><td>${count(p.id, 'pid')}</td><td>${count(p.id, 'assist')}</td></tr>`).join('')}</tbody></table></div>
    <div class="btns"><button class="btn" data-act="reopen">Spiel fortsetzen</button></div><p class="soft">Falls du versehentlich abgepfiffen hast.</p>`;
}

// ---------- Rendern ----------
let sel = null, sort = 'sec', route = [], wake = null;
const TABS = [['spiele', 'Spiele'], ['mannschaft', 'Mannschaft'], ['statistik', 'Statistik'], ['einstellungen', 'Einstellungen']];
const current = () => game(route[1]);

function theme() {
  const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(db.team.color.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
  const st = document.documentElement.style;
  st.setProperty('--team', db.team.color);
  st.setProperty('--on-team', 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.2 ? '#14231a' : '#fff');
}
function render() {
  route = location.hash.slice(1).split('/');
  if (!Object.hasOwn(views, route[0])) route = ['spiele'];
  theme();
  $('#app').innerHTML = (loadError ? '<p class="err">Die gespeicherten Daten konnten nicht gelesen werden. Eine Kopie wurde aufgehoben. Lade in den Einstellungen deine letzte Sicherung.</p>' : '') + views[route[0]](route[1]);
  const live = route[0] === 'spiel' && current()?.status === 'live';
  $('#nav').hidden = live;
  $('#nav').innerHTML = TABS.map(([k, l]) => `<a href="#${k}"${(['spiel', 'vergleich'].includes(route[0]) ? 'spiele' : route[0]) === k ? ' aria-current="page"' : ''}>${l}</a>`).join('');
  keepAwake(live && !!current().clock.startedAt);
}
async function keepAwake(on) {
  if (!on) { wake?.release().catch(() => {}); wake = null; return; }
  if ((wake && !wake.released) || document.visibilityState !== 'visible' || !navigator.wakeLock) return;
  try { wake = await navigator.wakeLock.request('screen'); } catch { /* z. B. Energiesparmodus */ }
}
setInterval(() => {
  const g = current();
  if (route[0] !== 'spiel' || g?.status !== 'live' || !g.clock.startedAt || !$('#clock')) return;
  $('#clock').textContent = mmss(L.elapsed(g));
  const t = L.playedSeconds(g);
  document.querySelectorAll('[data-play]').forEach(el => { el.textContent = `${mins(t[el.dataset.play])} min`; });
}, 500);

let toastTimer;
function toast(text, undo, label = 'Rückgängig') {
  const el = $('#toast');
  el.innerHTML = `<span>${esc(text)}</span>${undo ? `<button class="link">${label}</button>` : ''}`;
  if (undo) $('button', el).onclick = () => { el.className = ''; undo(); };
  el.className = 'on';
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, undo ? 7000 : 4000);
}

// ---------- Dialoge ----------
const dlg = $('#dlg');
let onDo = null;
// handler(aktion, wert, formulardaten) – gibt es einen Text zurück, wird er als Fehler gezeigt.
function sheet(html, handler) {
  onDo = handler;
  dlg.innerHTML = `<form novalidate>${html}</form>`;
  if (!dlg.open) dlg.showModal();
  dlg.scrollTop = 0;
}
const closeSheet = () => dlg.close();
async function runDo(what, val) {
  if (what === 'cancel') return closeSheet();
  const err = await onDo?.(what, val, Object.fromEntries(new FormData($('form', dlg))));
  if (typeof err === 'string') { const e = $('.err', dlg); if (e) { e.textContent = err; e.scrollIntoView({ block: 'nearest' }); } }
}
dlg.addEventListener('click', e => {
  if (e.target === dlg) {
    const r = dlg.getBoundingClientRect();
    if (e.clientY < r.top || e.clientY > r.bottom || e.clientX < r.left || e.clientX > r.right) closeSheet();
    return;
  }
  const b = e.target.closest('[data-do]');
  if (b) { e.preventDefault(); runDo(b.dataset.do, b.dataset.val); }
});
dlg.addEventListener('submit', e => { e.preventDefault(); runDo('ok'); });

const foot = (label = 'Speichern', extra = '') => `<p class="err" role="alert"></p><div class="btns"><button class="btn main" type="submit">${label}</button><button class="btn" type="button" data-do="cancel">Abbrechen</button>${extra}</div>`;
const field = (label, name, value, attrs = '') => `<label class="f">${label}<input name="${name}" value="${esc(value)}" autocomplete="off" ${attrs}></label>`;
const select = (label, name, opts, value) => `<label class="f">${label}<select name="${name}">${opts.map(([v, l]) => `<option value="${esc(v)}"${String(v) === String(value ?? '') ? ' selected' : ''}>${esc(l)}</option>`).join('')}</select></label>`;
const chip = (p, what, small = '') => `<button type="button" class="chip" data-do="${what}" data-val="${esc(p.id)}">${shirt(p)}<span>${esc(p.name)}${small ? `<small>${esc(small)}</small>` : ''}</span></button>`;
const ask = (title, text, label, yes) => sheet(`<h2>${esc(title)}</h2><p>${esc(text)}</p><div class="btns"><button class="btn main" type="submit">${esc(label)}</button><button class="btn" type="button" data-do="cancel">Abbrechen</button></div>`, () => { closeSheet(); yes(); });

async function readImage(input, size, type) {
  const file = input?.files?.[0];
  if (!file) return null;
  const bmp = await createImageBitmap(file);
  const c = document.createElement('canvas');
  if (type === 'image/jpeg') { // Foto: quadratisch zuschneiden
    const s = Math.min(bmp.width, bmp.height);
    c.width = c.height = size;
    c.getContext('2d').drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, size, size);
  } else {
    const k = Math.min(1, size / Math.max(bmp.width, bmp.height));
    c.width = Math.max(1, Math.round(bmp.width * k)); c.height = Math.max(1, Math.round(bmp.height * k));
    c.getContext('2d').drawImage(bmp, 0, 0, c.width, c.height);
  }
  return c.toDataURL(type, 0.8);
}

const formatOpts = Object.keys(L.FORMATIONS).map(f => [f, `${f} gegen ${f}`]);
const periodOpts = [[1, 'Durchgehend'], [2, '2 Halbzeiten'], [3, '3 Drittel'], [4, '4 Viertel']];
const badTime = f => !(Number.isInteger(+f.periodMin) && +f.periodMin >= 1 && +f.periodMin <= 60);

function teamSheet() {
  const t = db.team;
  sheet(`<h2>Mannschaft</h2>${field('Name', 'name', t.name, 'maxlength="40" placeholder="z. B. SV Musterstadt E1"')}
    <div class="two">${select('Altersklasse', 'age', ['Bambini', 'F-Jugend', 'E-Jugend', 'D-Jugend', 'C-Jugend', 'B-Jugend', 'A-Jugend'].map(x => [x, x]), t.age)}${field('Saison', 'season', t.season, 'maxlength="12" placeholder="z. B. 2026/27"')}
    ${select('Spielform', 'format', formatOpts, t.format)}${select('Spielabschnitte', 'periods', periodOpts, t.periods)}
    ${field('Minuten je Abschnitt', 'periodMin', t.periodMin, 'type="number" inputmode="numeric" min="1" max="60"')}${field('Trikotfarbe', 'color', t.color, 'type="color"')}</div>
    <label class="f">Wappen (optional)<input type="file" name="crest" accept="image/*"></label>${t.crest ? '<label><input type="checkbox" name="noCrest"> Wappen entfernen</label>' : ''}
    <p class="soft">Spielform und Spielzeit gelten für neue Spiele.</p>${foot()}`, async (_, __, f) => {
    if (!f.name.trim()) return 'Bitte gib einen Namen ein.';
    if (badTime(f)) return 'Die Spielzeit muss zwischen 1 und 60 Minuten liegen.';
    let crest;
    try { crest = await readImage($('[name=crest]', dlg), 200, 'image/png'); } catch { return 'Dieses Bild kann nicht gelesen werden.'; }
    Object.assign(t, { name: f.name.trim(), age: f.age, season: f.season.trim(), format: +f.format, periods: +f.periods, periodMin: +f.periodMin, color: f.color, crest: crest || (f.noCrest ? '' : t.crest) });
    closeSheet(); commit();
  });
}

function playerSheet(id) {
  const p = player(id);
  sheet(`<h2>${p ? 'Spieler bearbeiten' : 'Neuer Spieler'}</h2>${field('Name', 'name', p?.name, 'maxlength="30"')}
    <div class="two">${field('Rückennummer', 'num', p?.num, 'type="number" inputmode="numeric" min="1" max="99"')}${select('Position', 'pos', L.POSITIONS.map(x => [x, x]), p?.pos || 'Mittelfeld')}</div>
    ${select('Status', 'status', Object.entries(STATUS), p?.status || 'fit')}
    <label class="f">Foto (optional)<input type="file" name="photo" accept="image/*"></label>${p?.photo ? '<label><input type="checkbox" name="noPhoto"> Foto entfernen</label>' : ''}
    ${foot(p ? 'Speichern' : 'Hinzufügen', p ? '<button class="btn bad" type="button" data-do="del">Entfernen</button>' : '<button class="btn" type="button" data-do="more">Hinzufügen und nächster</button>')}`, async (what, _, f) => {
    if (what === 'del') {
      const used = db.games.some(g => g.squad.includes(id) || g.proposal?.squad.includes(id));
      return ask(`${p.name} entfernen?`, used ? 'Der Spieler verschwindet aus dem Kader. Seine bisherigen Spiele bleiben erhalten, und du kannst ihn später zurückholen.' : 'Der Spieler wird gelöscht.', 'Entfernen', () => {
        if (used) {
          p.archived = true;
          db.games.filter(g => g.status === 'plan').forEach(g => { g.squad = g.squad.filter(x => x !== id); g.lineup = g.lineup.map(x => (x === id ? null : x)); });
        } else db.players = db.players.filter(x => x !== p);
        commit();
      });
    }
    const name = f.name.trim(), n = f.num ? +f.num : null;
    if (!name) return 'Bitte gib einen Namen ein.';
    if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= 99)) return 'Die Rückennummer muss zwischen 1 und 99 liegen.';
    const twin = n && active().find(x => x.num === n && x.id !== id);
    if (twin) return `Die Nummer ${n} hat schon ${twin.name}.`;
    let photo;
    try { photo = await readImage($('[name=photo]', dlg), 160, 'image/jpeg'); } catch { return 'Dieses Bild kann nicht gelesen werden.'; }
    const data = { name, num: n, pos: f.pos, status: f.status, photo: photo || (f.noPhoto ? '' : p?.photo || '') };
    if (p) Object.assign(p, data); else db.players.push({ id: uid(), ...data });
    commit();
    if (what === 'more') { playerSheet(); $('[name=name]', dlg).focus(); } else closeSheet();
  });
}

function gameSheet(g) {
  const t = g || db.team;
  const plan = !g || g.status === 'plan';
  sheet(`<h2>${g ? 'Spiel bearbeiten' : 'Neues Spiel'}</h2>${field('Gegner', 'opp', g?.opp, 'maxlength="40"')}${field('Datum und Uhrzeit', 'date', g?.date || localIso(), 'type="datetime-local"')}
    ${select('Spielort', 'home', [[1, 'Heim'], [0, 'Auswärts']], g && !g.home ? 0 : 1)}
    ${plan ? `<div class="two">${select('Spielform', 'format', formatOpts, t.format)}${select('Spielabschnitte', 'periods', periodOpts, t.periods)}</div>${field('Minuten je Abschnitt', 'periodMin', t.periodMin, 'type="number" inputmode="numeric" min="1" max="60"')}` : ''}
    ${foot(g ? 'Speichern' : 'Weiter zur Aufstellung', g ? '<button class="btn bad" type="button" data-do="del">Spiel löschen</button>' : '')}`, (what, _, f) => {
    if (what === 'del') return ask('Spiel löschen?', `Das Spiel ${g.home ? 'gegen' : 'bei'} ${g.opp} wird mit allen Toren und Wechseln endgültig gelöscht.`, 'Endgültig löschen', () => { db.games = db.games.filter(x => x !== g); save(); location.hash = 'spiele'; });
    if (!f.opp.trim()) return 'Bitte gib den Gegner ein.';
    if (!f.date) return 'Bitte gib Datum und Uhrzeit ein.';
    if (plan && badTime(f)) return 'Die Spielzeit muss zwischen 1 und 60 Minuten liegen.';
    const data = { opp: f.opp.trim(), date: f.date, home: f.home === '1' };
    if (plan) {
      Object.assign(data, { format: +f.format, periods: +f.periods, periodMin: +f.periodMin });
      if (!g || g.format !== data.format) Object.assign(data, { formation: L.FORMATIONS[data.format][0], lineup: Array(data.format).fill(null), proposal: null });
    }
    closeSheet(); sel = null;
    if (g) { Object.assign(g, data); commit(); return; }
    const squad = L.nextSquad(db);
    const n = { id: uid(), status: 'plan', ...data, squad: squad.ids, events: [], clock: { period: 0, acc: 0, startedAt: null, lens: [] } };
    db.games.push(n); save(); location.hash = `spiel/${n.id}`;
    if (squad.from) toast(`Kader vom Spiel gegen ${squad.from.opp} übernommen`);
  });
}

function squadSheet(g) {
  const lock = g.status === 'plan' ? new Set() : L.involved(g);
  const list = byNum([...new Set([...active().map(p => p.id), ...g.squad])]);
  sheet(`<h2>Kader für dieses Spiel</h2><div class="pick">${list.map(p => `<label class="chip"><input type="checkbox" name="p" value="${esc(p.id)}"${g.squad.includes(p.id) ? ' checked' : ''}${lock.has(p.id) ? ' disabled' : ''}><span>${esc(p.name)}<small>${p.status === 'fit' ? esc(p.num ? `Nr. ${p.num}` : p.pos) : esc(STATUS[p.status])}</small></span></label>`).join('')}</div>${foot('Übernehmen')}`, () => {
    const ids = [...dlg.querySelectorAll('[name=p]')].filter(x => x.checked).map(x => x.value);
    g.squad = ids;
    if (g.status === 'plan') g.lineup = g.lineup.map(p => (ids.includes(p) ? p : null));
    sel = null; closeSheet(); commit();
  });
}

// ---------- Ereignisse im Spiel ----------
const nowPos = g => ({ period: g.clock.period, sec: Math.floor(L.elapsed(g)) });
function addEvent(g, e, text) {
  g.events.push({ id: uid(), seq: db.seq++, ...e });
  commit();
  toast(text, () => undoLast(g));
}
const shortText = (g, e) => `${L.minuteLabel(g, e.period, e.sec)}. Minute, ${e.type === 'goal' ? `Tor${e.pid ? ` ${nameOf(e.pid)}` : ''}` : e.type === 'against' ? 'Gegentor' : `Wechsel ${nameOf(e.in || e.out)}`}`;
// Nimmt den zuletzt eingegebenen Eintrag zurück; mehrfach nacheinander möglich.
function undoLast(g) {
  const e = L.lastAdded(g);
  if (!e) return;
  const rest = g.events.filter(x => x !== e);
  if (!L.replay({ ...g, events: rest }).ok) return toast('Ein anderer Wechsel baut darauf auf. Ändere zuerst diesen.');
  g.events = rest;
  commit();
  toast(`Zurückgenommen: ${shortText(g, e)}`, () => {
    if (!L.replay({ ...g, events: [...g.events, e] }).ok) return toast('Das passt nicht mehr zu den anderen Wechseln.');
    g.events.push(e); commit();
  }, 'Doch behalten');
}

function goalSheet(g) {
  const at = nowPos(g); // Minute zählt ab dem Antippen, nicht ab der Auswahl
  const f = byNum(L.replay(g).field.filter(Boolean));
  sheet(`<h2>Tor: Wer hat getroffen?</h2><div class="pick">${f.map(p => chip(p, 'who')).join('')}</div><div class="btns"><button class="btn" type="button" data-do="none">Torschütze offen</button><button class="btn" type="button" data-do="og">Eigentor Gegner</button><button class="btn" type="button" data-do="cancel">Abbrechen</button></div>`, (what, pid) => {
    if (what !== 'who') {
      if (what === 'ok') return;
      closeSheet();
      return addEvent(g, { type: 'goal', ...at, pid: null, assist: null, og: what === 'og' }, 'Tor gespeichert');
    }
    sheet(`<h2>Tor von ${esc(nameOf(pid))}: Wer hat vorgelegt?</h2><button class="btn main wide" type="button" data-do="none" style="margin-bottom:12px">Ohne Vorlage</button><div class="pick">${f.filter(p => p.id !== pid).map(p => chip(p, 'who')).join('')}</div><button class="btn" type="button" data-do="cancel">Abbrechen</button>`, (w, assist) => {
      if (w === 'ok') return;
      closeSheet();
      addEvent(g, { type: 'goal', ...at, pid, assist: w === 'who' ? assist : null, og: false }, `Tor von ${nameOf(pid)} gespeichert`);
    });
  });
}

function subSheet(g, preOut, preIn) {
  const at = nowPos(g);
  const { field: fl } = L.replay(g);
  const t = L.playedSeconds(g);
  const slots = L.makeSlots(g.format, g.formation);
  const least = (a, b) => (t[a.id] || 0) - (t[b.id] || 0);
  const played = p => `${mins(t[p.id])} min`;
  const save2 = (slot, inn) => {
    const out = fl[slot];
    closeSheet();
    addEvent(g, { type: 'sub', ...at, slot, out, in: inn }, inn ? `${nameOf(inn)} kommt${out ? ` für ${nameOf(out)}` : ''}` : `${nameOf(out)} geht ohne Ersatz`);
  };
  const stepIn = slot => {
    if (preIn) return save2(slot, preIn);
    const bench = byNum(g.squad.filter(p => !fl.includes(p))).sort(least);
    sheet(`<h2>${fl[slot] ? `Wer kommt für ${esc(nameOf(fl[slot]))}?` : 'Wer kommt dazu?'}</h2><div class="pick">${bench.map(p => chip(p, 'who', played(p))).join('') || '<p>Keine Spieler auf der Bank.</p>'}</div><div class="btns">${fl[slot] ? '<button class="btn" type="button" data-do="none">Geht ohne Ersatz</button>' : ''}<button class="btn" type="button" data-do="cancel">Abbrechen</button></div>`, (w, pid) => { if (w === 'who') save2(slot, pid); if (w === 'none') save2(slot, null); });
  };
  if (preOut != null) return stepIn(preOut);
  const on = byNum(fl.filter(Boolean)).sort((a, b) => -least(a, b));
  sheet(`<h2>${preIn ? `Für wen kommt ${esc(nameOf(preIn))}?` : 'Wer geht raus?'}</h2><div class="pick">${on.map(p => chip(p, 'who', played(p))).join('')}</div><div class="btns">${fl.map((p, i) => (p ? '' : `<button class="btn" type="button" data-do="slot" data-val="${i}">Freier Platz: ${slots[i].role}</button>`)).join('')}<button class="btn" type="button" data-do="cancel">Abbrechen</button></div>`, (w, v) => { if (w === 'who') stepIn(fl.indexOf(v)); if (w === 'slot') stepIn(+v); });
}

// Bearbeiten und Nachtragen mit frei wählbarer Minute
function eventSheet(g, type, e) {
  const label = e ? L.minuteLabel(g, e.period, e.sec) : '';
  const all = byNum(g.squad).map(p => [p.id, p.name]);
  const open = [['', 'Offen']];
  const title = { goal: 'Tor', against: 'Gegentor', sub: 'Wechsel' }[type];
  sheet(`<h2>${title} ${e ? 'bearbeiten' : 'nachtragen'}</h2>${field('Spielminute', 'min', label, 'maxlength="6" placeholder="z. B. 38 oder 25+2"')}
    ${type === 'goal' ? select('Torschütze', 'pid', [...open, ['og', 'Eigentor des Gegners'], ...all], e?.og ? 'og' : e?.pid) + select('Vorlage', 'assist', [['', 'Keine'], ...all], e?.assist) : ''}
    ${type === 'against' ? select('Art', 'og', [['', 'Tor des Gegners'], ['1', 'Eigentor']], e?.og ? '1' : '') : ''}
    ${type === 'sub' ? select('Raus', 'out', [['', 'Niemand (freier Platz)'], ...all], e?.out) + select('Rein', 'in', [['', 'Niemand (ohne Ersatz)'], ...all], e?.in) : ''}
    ${foot('Speichern', e ? '<button class="btn bad" type="button" data-do="del">Löschen</button>' : '')}`, (what, _, f) => {
    const others = g.events.filter(x => x !== e);
    if (what === 'del') {
      if (!L.replay({ ...g, events: others }).ok) return 'Ein späterer Wechsel baut darauf auf. Lösche oder ändere zuerst diesen.';
      g.events = others; closeSheet(); commit(); return;
    }
    const at = e && f.min.trim() === label ? { period: e.period, sec: e.sec } : L.parseMinute(g, f.min);
    if (!at) return 'Bitte gib die Minute als Zahl ein, z. B. 38 oder 25+2.';
    if (at.period > g.clock.period || at.sec > L.periodLen(g, at.period)) return 'So lange wurde in diesem Abschnitt nicht gespielt.';
    const ev = { ...(e || { id: uid(), seq: db.seq, type }), ...at };
    if (type === 'goal') {
      ev.og = f.pid === 'og'; ev.pid = ev.og ? null : f.pid || null; ev.assist = ev.pid ? f.assist || null : null;
      if (ev.pid && ev.pid === ev.assist) return 'Torschütze und Vorlage können nicht derselbe Spieler sein.';
    }
    if (type === 'against') ev.og = !!f.og;
    if (type === 'sub') {
      if (f.out === f.in) return 'Bitte wähle zwei verschiedene Spieler.';
      const before = L.replay({ ...g, events: others }, { until: ev }).field;
      ev.out = f.out || null; ev.in = f.in || null;
      ev.slot = e && before[e.slot] === ev.out ? e.slot : before.indexOf(ev.out);
      if (ev.slot < 0) return ev.out ? `${nameOf(ev.out)} war in dieser Minute nicht auf dem Feld.` : 'In dieser Minute war kein Platz frei.';
      if (ev.in && before.includes(ev.in)) return `${nameOf(ev.in)} war in dieser Minute schon auf dem Feld.`;
    }
    const next = [...others, ev];
    if (type === 'sub' && !L.replay({ ...g, events: next }).ok) return 'Das passt nicht zu einem späteren Wechsel. Ändere zuerst diesen.';
    if (!e) db.seq++;
    g.events = next; closeSheet(); commit();
  });
}

// ---------- Abgleich mit dem Co-Trainer ----------
// Gerätekennung liegt außerhalb der Sicherung, damit zwei Geräte nie dieselbe haben.
function deviceId() {
  let d = localStorage.getItem(`${KEY}.geraet`);
  if (!d) localStorage.setItem(`${KEY}.geraet`, d = uid());
  return d;
}

function shareText(g, withLineup) {
  const t = db.team;
  const list = byNum([...new Set([...active().map(p => p.id), ...g.squad])]);
  const code = L.encodeShare({
    v: 1, device: deviceId(), by: db.trainer, team: { name: t.name, age: t.age, season: t.season, color: t.color },
    game: { id: g.sharedId || g.id, opp: g.opp, date: g.date, home: g.home, format: g.format, periods: g.periods, periodMin: g.periodMin },
    formation: g.formation, lineup: withLineup ? g.lineup : null, squad: list.map(p => p.id).filter(id => g.squad.includes(id)), players: list.map(p => [p.id, p.name, p.num || null, p.pos]),
  });
  return `${withLineup ? 'Meine Aufstellung' : 'Unser Spiel'} ${g.home ? 'gegen' : 'bei'} ${g.opp}, ${fmtDate(g.date)}\nDiese ganze Nachricht kopieren und in der Mannschafts-App unter „Spiele“ einfügen.\n\n${code}`;
}

function shareSheet(g) {
  const n = g.lineup.filter(Boolean).length;
  sheet(`<h2>An Co-Trainer senden</h2>${field('Dein Name', 'by', db.trainer, 'maxlength="30"')}
    ${select('Was möchtest du senden?', 'what', [...(n ? [['lineup', `Meine Aufstellung (${n} von ${g.format})`]] : []), ['game', 'Nur das Spiel, ohne Aufstellung']], n ? 'lineup' : 'game')}
    <p class="soft">„Nur das Spiel“ passt für den Anfang: Dein Co-Trainer bekommt Spiel und Kader und stellt unbeeinflusst auf.</p>
    <p class="soft">Die Nachricht enthält Namen und Rückennummern der Kinder, keine Fotos. Schicke sie nur direkt an deinen Co-Trainer.</p>
    <p class="err" role="alert"></p><div class="btns">${navigator.share ? '<button class="btn main" type="submit">Senden</button>' : ''}<button class="btn${navigator.share ? '' : ' main'}" type="${navigator.share ? 'button' : 'submit'}" data-do="copy">Text kopieren</button><button class="btn" type="button" data-do="cancel">Abbrechen</button></div>`, async (what, _, f) => {
    if (!f.by.trim()) return 'Bitte gib deinen Namen ein, damit dein Co-Trainer weiß, von wem die Aufstellung ist.';
    db.trainer = f.by.trim(); save();
    const text = shareText(g, f.what === 'lineup');
    try {
      if (what === 'ok' && navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); toast('Kopiert. Jetzt in eine Nachricht einfügen.'); }
      closeSheet();
    } catch (e) {
      if (e.name === 'AbortError') return;
      sheet(`<h2>Text von Hand kopieren</h2><label class="f">Alles markieren und kopieren<textarea readonly rows="8">${esc(text)}</textarea></label><button class="btn" type="button" data-do="cancel">Schließen</button>`, () => {});
      $('textarea', dlg).select();
    }
  });
}

function pasteSheet() {
  sheet(`<h2>Vom Co-Trainer einfügen</h2><label class="f">Erhaltene Nachricht<textarea name="text" rows="6" placeholder="Die ganze Nachricht hier einfügen"></textarea></label>
    ${navigator.clipboard?.readText ? '<button class="btn" type="button" data-do="clip">Aus Zwischenablage holen</button>' : ''}${foot('Weiter')}`, async (what, _, f) => {
    if (what === 'clip') {
      try { $('textarea', dlg).value = await navigator.clipboard.readText(); return ''; } catch { return 'Das hat nicht geklappt. Bitte tippe lange in das Feld und wähle „Einsetzen“.'; }
    }
    const pkg = L.decodeShare(f.text);
    if (!pkg) return 'Darin steckt kein vollständiger Code. Bitte kopiere die ganze Nachricht, von „FA1:“ bis zum „#“ am Ende.';
    if (pkg.device === deviceId()) return 'Diese Nachricht stammt von diesem Gerät. Füge die Nachricht deines Co-Trainers ein.';
    return receiveSheet(pkg);
  });
}

function receiveSheet(pkg) {
  const r = pkg.game;
  const known = db.games.find(g => g.id === r.id || g.sharedId === r.id);
  if (known && known.status !== 'plan') return 'Dieses Spiel hat bei dir schon begonnen.';
  if (known && known.format !== r.format) return `Die Spielform passt nicht: bei dir ${known.format} gegen ${known.format}, in der Nachricht ${r.format} gegen ${r.format}.`;
  const options = db.games.filter(g => g.status === 'plan' && g.format === r.format && !g.sharedId);
  const guess = options.find(g => g.date.slice(0, 10) === r.date.slice(0, 10) && g.opp.trim().toLowerCase() === r.opp.trim().toLowerCase());
  const { map, missing } = L.matchPlayers(db.players, pkg.players);
  const other = db.team.name && pkg.team.name && db.team.name !== pkg.team.name;
  const by = pkg.by || 'Co-Trainer';
  sheet(`<h2>${pkg.lineup ? 'Aufstellung' : 'Spiel'} von ${esc(by)}</h2><p><strong>${esc(pkg.team.name)} ${r.home ? 'gegen' : 'bei'} ${esc(r.opp)}</strong><br>${esc(fmtDate(r.date))}, ${r.format} gegen ${r.format}</p>
    ${other ? `<p class="err">Achtung: Deine Mannschaft heißt „${esc(db.team.name)}“.</p>` : ''}
    ${!known && options.length ? select('Zu welchem Spiel gehört das?', 'game', [['', 'Als neues Spiel anlegen'], ...options.map(g => [g.id, `${g.home ? 'gegen' : 'bei'} ${g.opp}, ${fmtDate(g.date)}`])], guess?.id || '') : ''}
    ${missing.length ? `<p>Neu in deinen Kader kommen: ${missing.map(p => esc(p.name)).join(', ')}.</p>` : ''}
    ${known && !pkg.lineup ? '<p>Du hast dieses Spiel schon. Es ändert sich nichts an deiner Aufstellung.</p>' : ''}
    ${foot('Übernehmen')}`, (_, __, f) => {
    missing.forEach(p => {
      const id = db.players.some(x => x.id === p.id) ? uid() : p.id;
      map[p.id] = id;
      db.players.push({ ...p, id, num: active().some(x => x.num === p.num) ? null : p.num, status: 'fit', photo: '' });
    });
    if (!db.team.name) Object.assign(db.team, pkg.team, { name: pkg.team.name || 'Meine Mannschaft', format: r.format, periods: r.periods, periodMin: r.periodMin });
    const squad = pkg.squad.map(id => map[id]);
    let g = known || game(f.game);
    if (!g) {
      const taken = db.games.some(x => x.id === r.id);
      g = { ...r, id: taken ? uid() : r.id, status: 'plan', formation: L.FORMATIONS[r.format][0], lineup: Array(r.format).fill(null), squad: [...squad], events: [], clock: { period: 0, acc: 0, startedAt: null, lens: [] } };
      db.games.push(g);
    }
    if (g.id !== r.id) g.sharedId = r.id;
    if (pkg.lineup) g.proposal = { by, at: localIso(), formation: pkg.formation, lineup: pkg.lineup.map(id => (id ? map[id] : null)), squad };
    closeSheet(); save();
    const to = `#spiel/${g.id}`;
    if (location.hash === to) render(); else location.hash = to;
    toast(pkg.lineup ? `Aufstellung von ${by} gespeichert` : 'Spiel gespeichert. Jetzt kannst du aufstellen.');
  });
}
const joinSquad = (g, ids) => { g.squad = [...new Set([...g.squad, ...ids.filter(Boolean)])]; };

// ---------- Aufstellung ----------
function place(g, pid, slot) {
  const from = g.lineup.indexOf(pid);
  const old = g.lineup[slot];
  if (from >= 0) g.lineup[from] = old;
  g.lineup[slot] = pid;
}

// ---------- Sicherung ----------
// Als .txt, weil Chrome .json-Dateien nicht teilen darf. Der Inhalt ist derselbe wie beim Speichern.
const backupFile = () => new File([JSON.stringify(db)], `mannschaft-${localIso().slice(0, 10)}.txt`, { type: 'text/plain' });
const canSend = () => { try { return !!navigator.canShare?.({ files: [backupFile()] }); } catch { return false; } };

// ---------- Aktionen ----------
const actions = {
  editTeam: teamSheet,
  editPlayer: el => playerSheet(el.dataset.id),
  restore: el => { player(el.dataset.id).archived = false; commit(); },
  newGame: () => gameSheet(),
  editGame: () => gameSheet(current()),
  squad: () => squadSheet(current()),
  sort: el => { sort = el.dataset.id; render(); },
  pick(el) {
    const g = current();
    const slot = el.dataset.slot === undefined ? null : +el.dataset.slot;
    const pid = el.dataset.pid;
    if (!sel) sel = slot !== null ? { slot } : { pid };
    else if (slot !== null) {
      if (sel.pid) place(g, sel.pid, slot);
      else if (sel.slot !== slot) [g.lineup[sel.slot], g.lineup[slot]] = [g.lineup[slot], g.lineup[sel.slot]];
      sel = null;
    } else if (sel.slot !== undefined) { place(g, pid, sel.slot); sel = null; } else sel = sel.pid === pid ? null : { pid };
    commit();
  },
  share: () => shareSheet(current()),
  paste: pasteSheet,
  side: el => { cmpSide = el.dataset.id; render(); },
  takeSlot(el) {
    const g = current(), i = +el.dataset.id, pid = g.proposal.lineup[i];
    if (pid) { joinSquad(g, [pid]); place(g, pid, i); } else g.lineup[i] = null;
    commit();
  },
  takeAll() {
    const g = current(), before = { formation: g.formation, lineup: g.lineup, squad: g.squad };
    joinSquad(g, g.proposal.lineup);
    g.formation = g.proposal.formation; g.lineup = [...g.proposal.lineup];
    commit();
    toast(`Aufstellung von ${g.proposal.by} übernommen`, () => { Object.assign(g, before); commit(); });
  },
  toBench() { const g = current(); if (sel?.slot === undefined) return; g.lineup[sel.slot] = null; sel = null; commit(); },
  auto() { const g = current(); g.lineup = L.autoFill(g.lineup, L.makeSlots(g.format, g.formation), byNum(g.squad)); sel = null; commit(); },
  clearLineup() { const g = current(); g.lineup = g.lineup.map(() => null); sel = null; commit(); },
  kickoff() {
    const g = current();
    const go = () => { sel = null; g.status = 'live'; g.clock = { period: 0, acc: 0, startedAt: null, lens: [] }; commit(); scrollTo(0, 0); };
    const n = g.lineup.filter(Boolean).length;
    if (n < g.format) ask('Mit weniger Spielern starten?', `Es sind ${n} von ${g.format} Plätzen besetzt. Du kannst später Spieler auf freie Plätze einwechseln.`, 'Trotzdem starten', go); else go();
  },
  toggle() {
    const g = current(), c = g.clock;
    if (c.startedAt) { c.acc = L.elapsed(g); c.startedAt = null; } else c.startedAt = Date.now();
    commit();
  },
  endPeriod() {
    const g = current(), last = g.clock.period === g.periods - 1;
    ask(last ? 'Spiel abpfeifen?' : `${periodName(g)} beenden?`, `Gespielt sind ${mmss(L.elapsed(g))} von ${g.periodMin} Minuten.`, last ? 'Abpfiff' : 'Beenden', () => { L.endPeriod(g); commit(); scrollTo(0, 0); });
  },
  backPeriod() { const c = current().clock; c.period--; c.acc = c.lens.pop(); commit(); },
  plus() { current().clock.acc += 60; commit(); },
  minus() {
    const g = current(), c = g.clock;
    const min = Math.max(0, ...g.events.filter(e => e.period === c.period).map(e => e.sec));
    if (L.elapsed(g) - 60 < min) return toast(min ? 'Weiter zurück geht es nicht, dort liegt schon ein Eintrag.' : 'Es ist noch keine Minute gespielt.');
    c.acc -= 60; commit();
  },
  reopen() { ask('Spiel fortsetzen?', 'Die Uhr steht dann wieder auf der Zeit des Abpfiffs.', 'Fortsetzen', () => { current().status = 'live'; commit(); scrollTo(0, 0); }); },
  undo: () => undoLast(current()),
  goal() { const g = current(); if (g.status === 'done') eventSheet(g, 'goal'); else goalSheet(g); },
  against() {
    const g = current();
    if (g.status === 'done') return eventSheet(g, 'against');
    addEvent(g, { type: 'against', ...nowPos(g), og: false }, 'Gegentor gespeichert');
  },
  sub() { const g = current(); if (g.status === 'done') eventSheet(g, 'sub'); else subSheet(g); },
  fieldTap(el) { const g = current(); if (g.status === 'live') subSheet(g, +el.dataset.slot); },
  benchTap: el => subSheet(current(), null, el.dataset.id),
  editEvent(el) { const g = current(), e = g.events.find(x => x.id === el.dataset.id); eventSheet(g, e.type, e); },
  async sendBackup() {
    try { await navigator.share({ files: [backupFile()] }); } catch (e) {
      if (e.name !== 'AbortError') toast('Senden hat nicht geklappt. Nutze „Sicherung speichern“ und verschicke die Datei von Hand.');
    }
  },
  backup() {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify(db)], { type: 'application/json' }));
    a.download = `mannschaft-${localIso().slice(0, 10)}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  },
  importPick: () => $('#importFile').click(),
  wipe: () => ask('Alle Daten löschen?', 'Mannschaft, Spieler, Spiele und Statistik werden endgültig gelöscht. Das lässt sich nur mit einer Sicherung rückgängig machen.', 'Endgültig löschen', () => { db = blank(); loadError = false; localStorage.removeItem(`${KEY}.defekt`); commit(); toast('Alle Daten gelöscht'); }),
};

let dragged = false;
document.addEventListener('click', e => {
  if (dragged) { dragged = false; e.preventDefault(); return; }
  const el = e.target.closest('#app [data-act]');
  if (el && !el.disabled) actions[el.dataset.act](el);
});
document.addEventListener('change', async e => {
  if (e.target.dataset.change === 'formation') { current().formation = e.target.value; sel = null; commit(); }
  if (e.target.id === 'importFile' && e.target.files[0]) {
    let next;
    try { next = clean(JSON.parse(await e.target.files[0].text())); } catch { return toast('Diese Datei ist keine gültige Sicherung.'); }
    e.target.value = '';
    ask('Sicherung laden?', `Inhalt der Datei: Spieler: ${next.players.length}, Spiele: ${next.games.length}. Die jetzigen Daten werden ersetzt.`, 'Ersetzen', () => { db = { ...next, trainer: db.trainer || next.trainer }; loadError = false; commit(); toast('Sicherung geladen'); });
  }
});

let drag = null;
document.addEventListener('pointerdown', e => {
  dragged = false;
  const el = e.target.closest('[data-drag]');
  if (el && e.button === 0) drag = { el, pid: el.dataset.drag, x: e.clientX, y: e.clientY, id: e.pointerId };
});
document.addEventListener('pointermove', e => {
  if (!drag || e.pointerId !== drag.id) return;
  if (!drag.ghost) {
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 8) return;
    drag.ghost = $('.shirt', drag.el).cloneNode(true);
    drag.ghost.classList.add('ghost');
    document.body.append(drag.ghost);
    drag.el.style.opacity = '.35';
  }
  drag.ghost.style.left = `${e.clientX}px`;
  drag.ghost.style.top = `${e.clientY}px`;
});
const endDrag = e => {
  if (!drag || e.pointerId !== drag.id) return;
  const d = drag; drag = null;
  if (!d.ghost) return;
  d.ghost.remove();
  d.el.style.opacity = '';
  dragged = true;
  setTimeout(() => { dragged = false; }, 60);
  if (e.type === 'pointercancel') return;
  const g = current();
  const to = document.elementFromPoint(e.clientX, e.clientY);
  const slot = to?.closest('[data-slot]');
  if (slot) place(g, d.pid, +slot.dataset.slot);
  else if (to?.closest('[data-bench]')) g.lineup = g.lineup.map(p => (p === d.pid ? null : p));
  else return;
  sel = null; commit();
};
document.addEventListener('pointerup', endDrag);
document.addEventListener('pointercancel', endDrag);
document.addEventListener('dragstart', e => e.preventDefault());

addEventListener('hashchange', () => { sel = null; cmpSide = 'own'; if (dlg.open) closeSheet(); render(); scrollTo(0, 0); });
addEventListener('storage', e => { if (e.key === KEY) { load(); if (dlg.open) closeSheet(); render(); } });
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && !dlg.open) render(); });

load();
render();
navigator.storage?.persist?.();

// Neue Version: beim Öffnen und beim Zurückkehren suchen, dann neu laden. Alle Eingaben sind da schon gespeichert.
if ('serviceWorker' in navigator && isSecureContext) {
  const sw = navigator.serviceWorker;
  let hadVersion = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (!hadVersion) { hadVersion = true; return; } // erste Installation
    if (dlg.open) dlg.addEventListener('close', () => location.reload(), { once: true });
    else location.reload();
  });
  sw.register('sw.js', { updateViaCache: 'none' }).then(reg => {
    const check = () => { if (document.visibilityState === 'visible') reg.update().catch(() => {}); };
    check();
    document.addEventListener('visibilitychange', check);
  }).catch(() => {});
}
