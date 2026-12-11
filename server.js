// FantaF1 2027: server leggero senza dipendenze. Serve il sito, fa da ponte verso OpenF1 con cache
// e calcola punteggi, valori, Mondiale e pitwall.
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const store = require('./lib/store');
const f1 = require('./lib/f1');
const lg = require('./lib/league');
const perf = require('./lib/perf');

const PUB = path.join(__dirname, 'public');
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webmanifest': 'application/manifest+json' };

// ---------- utilità ----------
const send = (res, code, obj, extra = {}) => { const b = JSON.stringify(obj); res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...extra }); res.end(b); };
const bad = (res, code, msg) => send(res, code, { error: msg });
const readBody = req => new Promise((ok, ko) => { let b = ''; req.on('data', c => { b += c; if (b.length > 2e5) { ko(new Error('troppo grande')); req.destroy(); } }); req.on('end', () => { try { ok(b ? JSON.parse(b) : {}); } catch (e) { ko(new Error('JSON non valido')); } }); });
const safeEq = (a, b) => { const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || '')); return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y); };
// Accesso: una sola password (SITE_PASSWORD). Il cookie è una firma HMAC, valida 180 giorni.
const PASS = () => process.env.SITE_PASSWORD || '';
const SECRET = () => process.env.SESSION_SECRET || crypto.createHash('sha256').update('ff1:' + PASS()).digest('hex');
const sign = exp => exp + '.' + crypto.createHmac('sha256', SECRET()).update(String(exp)).digest('hex');
const cookieOf = req => { const m = /(?:^|;\s*)ff1=([^;]+)/.exec(req.headers.cookie || ''); return m ? decodeURIComponent(m[1]) : ''; };
function authed(req) {
  if (!PASS()) return true; // in locale, senza password, tutto aperto
  const c = cookieOf(req), exp = +c.split('.')[0];
  return !!exp && exp > Date.now() && safeEq(c, sign(exp));
}
const tries = new Map(); // limite ai tentativi di accesso per indirizzo
function loginOk(req) { const ip = (req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0]; const t = tries.get(ip) || { n: 0, at: Date.now() }; if (Date.now() - t.at > 15 * 60e3) { t.n = 0; t.at = Date.now(); } t.n++; tries.set(ip, t); return t.n <= 10; }

// Orario di consegna: inizio delle qualifiche (sprint: venerdì) — da OpenF1 se disponibile
async function deadline(L, g) {
  try {
    const ss = await f1.sessions(+g.date.slice(0, 4));
    const day = Date.parse(g.date);
    const near = ss.filter(s => Math.abs(Date.parse(s.date_start) - day) < 4 * 864e5);
    const q = near.filter(s => /Qualifying|Shootout/i.test(s.session_name)).sort((a, b) => Date.parse(a.date_start) - Date.parse(b.date_start))[0];
    if (q) return Date.parse(q.date_start);
  } catch { /* uso la stima */ }
  return Date.parse(g.date) - (g.sprint ? 2 : 1) * 864e5 + 12 * 3600e3;
}

// ---------- stagione calcolata (cache 45 s) ----------
let SEASON = null;
async function seasonCalc() {
  const L = store.get();
  if (SEASON && SEASON.rev === store.rev() && Date.now() - SEASON.t < 45e3) return SEASON.v;
  const results = {};
  const now = Date.now();
  for (const g of L.calendar) {
    if (Date.parse(g.date) > now + 864e5) break;
    try { const r = await f1.gpResults(L, g.date); if (r && r.race && r.race.length) results[g.n] = r; } catch { /* GP non ancora disponibile */ }
  }
  const s = lg.season(L, results);
  const next = L.calendar.find(g => !results[g.n] || !results[g.n].done) || null;
  const v = { ...s, results, next: next ? next.n : null };
  SEASON = { t: Date.now(), rev: store.rev(), v };
  return v;
}

// Vista pubblica della lega: formazioni invisibili nascoste fino alla consegna
async function publicLeague() {
  const L = store.get();
  const S = await seasonCalc();
  const lineups = {};
  for (const n of Object.keys(L.lineups || {})) {
    const g = L.calendar[n - 1]; const open = Date.now() >= await deadline(L, g);
    lineups[n] = {};
    for (const t of Object.keys(L.lineups[n])) lineups[n][t] = L.lineups[n][t];
    void open;
  }
  const nextN = S.next || L.calendar.length;
  const teams = L.teams.map(t => {
    const C = lg.contracts(L, t.id, nextN);
    const g = L.calendar[nextN - 1];
    const wk = lg.weekOf(L, lg.dParse(g.date));
    const dl = lg.devLevels(L, t.id, wk, 'real');
    const history = Object.keys(S.days).map(n => { const r = S.days[n].find(x => x.team === t.id); return r ? { n: +n, score: r.score, pos: r.pos, mpts: r.mpts } : null; }).filter(Boolean);
    return { ...t, points: S.mondiale[t.id] || 0, dev: dl, pu: C.pu, use: C.use, blocked: C.blocked, frozen: C.frozen, history };
  });
  const { lineups: _l, developments, ...rest } = L;
  return { ...rest, lineups, developments: (developments || []).map(d => ({ team: d.team, date: d.date, singles: d.singles, pack: d.pack, cost: d.cost })), teams, computed: { mondiale: S.mondiale, days: S.days, last: S.last, next: S.next, values: S.valuesAt[nextN] || L.values, valuesAt: Object.fromEntries(Object.keys(S.valuesAt).filter(n => +n <= nextN).map(n => [n, S.valuesAt[n]])), points: Object.fromEntries(Object.keys(S.points).map(n => [n, { drivers: S.points[n].drivers, teams: S.points[n].teams, dnf: Object.keys(S.points[n].detail).filter(c => S.points[n].detail[c].st === 'dnf') }])), myProj: L.me ? L.calendar.map(g => lg.devLevels(L, L.me.team, lg.weekOf(L, lg.dParse(g.date)), 'all')) : null, myReal: L.me ? L.calendar.map(g => lg.devLevels(L, L.me.team, lg.weekOf(L, lg.dParse(g.date)), 'real')) : null, myViol: L.me ? lg.contracts(L, L.me.team, L.calendar.length + 1).viol : [], week: lg.weekOf(L, new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()))), deadline: new Date(await deadline(L, L.calendar[nextN - 1])).toISOString() } };
}

// ---------- pitwall: istantanea + Fanta live ----------
async function live(sessionKey, t) {
  const L = store.get();
  const snap = await f1.snapshot(L, sessionKey, t);
  const S = await seasonCalc();
  const gp = lg.gpOfDate(L, snap.session.start);
  const demo = !gp && L.demo && Math.abs(Date.parse(L.demo.date) - Date.parse(snap.session.start)) < 3 * 864e5 ? L.demo : null;
  const lineups = gp ? ((L.lineups || {})[gp.n] || {}) : demo ? demo.lineups : {};
  let fanta = null;
  const isRace = /^(Race|Sprint)$/i.test(snap.session.name);
  if (isRace && (gp || demo)) {
    let quali = [], grid = [];
    try { const r = await f1.gpResults(L, snap.session.start.slice(0, 10)); if (r) { quali = r.quali; grid = r.grid; } } catch { /* nessuna qualifica */ }
    const race = snap.cars.filter(c => c.pos && !c.out).map(c => ({ c: c.code, st: 'ok' })).concat(snap.cars.filter(c => c.out).map(c => ({ c: c.code, st: c.status === 'DNF' ? 'dnf' : c.status.toLowerCase() })));
    const res = { quali, grid, race, teamOf: snap.teamOf };
    const day = lg.scoreDay(L, gp ? gp.n : 0, res, { lineups, noContracts: !gp, mult: gp ? undefined : (id, l) => ({ mult: +(l.mult || 1) }) });
    const before = {}; for (const tm of L.teams) before[tm.id] = 0;
    for (const n of Object.keys(S.days)) if (!gp || +n < gp.n) for (const r of S.days[n]) if (r.mpts) before[r.team] += r.mpts;
    const mond = L.teams.map(tm => { const r = day.rows.find(x => x.team === tm.id); return { team: tm.id, name: tm.name, before: before[tm.id], add: r && r.mpts || 0, total: before[tm.id] + (r && r.mpts || 0) }; }).sort((a, b) => b.total - a.total);
    fanta = { gp: gp ? gp.n : null, demo: demo ? demo.label : null, day: day.rows, mondiale: mond, detail: day.base.detail, tp: day.tp, provisional: snap.session.live || !snap.session.end || Date.now() < Date.parse(snap.session.end) };
  }
  const vis = {};
  for (const tm of L.teams) { const l = lineups[tm.id]; if (l && l.p1) vis[tm.id] = l.hidden && gp && Date.now() < await deadline(L, gp) ? { hidden: true } : { p1: l.p1, p2: l.p2, t: l.t, pu: l.pu || null }; }
  return { ...snap, gp: gp ? { n: gp.n, name: gp.name, comp: gp.comp } : null, demo: demo ? demo.label : null, lineups: vis, fanta };
}

// ---------- passo dalle prove: ordine dei migliori giri nell'ultima sessione del weekend ----------
async function pace(n) {
  const L = store.get(), g = L.calendar[(n || 1) - 1];
  if (!g) return { order: [], source: null };
  try {
    const ss = await f1.sessions(+g.date.slice(0, 4));
    const day = Date.parse(g.date), now = Date.now();
    const done = ss.filter(s => Math.abs(Date.parse(s.date_start) - day) < 4 * 864e5 && Date.parse(s.date_end) < now && !/^Race$/i.test(s.session_name)).sort((a, b) => Date.parse(b.date_start) - Date.parse(a.date_start));
    for (const s of done) {
      const [laps, drv] = await Promise.all([f1.q('laps', { session_key: s.session_key }, 3600e3), f1.drivers(s.session_key, s)]);
      const { byNum } = f1.driverMap(L, drv); const best = {};
      for (const l of laps) if (l.lap_duration && !l.is_pit_out_lap) { const c = byNum[l.driver_number] && byNum[l.driver_number].code; if (c && (!best[c] || l.lap_duration < best[c])) best[c] = l.lap_duration; }
      const order = Object.keys(best).sort((a, b) => best[a] - best[b]);
      if (order.length >= 10) { const b0 = best[order[0]]; const gap = Object.fromEntries(order.map(c => [c, (best[c] / b0 - 1) * 100])); return { order, best, gap, source: `${s.session_name} · ${s.country_name}` }; }
    }
  } catch { /* nessun dato: si usa l'ordine dei valori */ }
  return { order: [], source: null };
}

// ---------- validazione formazione ----------
async function validateLineup(L, b) {
  const n = +b.gp, g = L.calendar[n - 1];
  if (!g) throw new Error('GP non valido');
  const team = L.teams.find(t => +t.id === +b.team); if (!team) throw new Error('Squadra non valida');
  for (const k of ['p1', 'p2']) if (!L.drivers[b[k]]) throw new Error('Pilota non valido');
  if (b.p1 === b.p2) throw new Error('Stesso pilota due volte');
  if (!L.f1teams[b.t]) throw new Error('Scuderia non valida');
  const pu = Math.round(+b.pu || 1); if (pu < 1 || pu > L.rules.puMax) throw new Error('Power unit non valida');
  const S = await seasonCalc();
  const vals = S.valuesAt[n] || L.values;
  const C = lg.contracts(L, team.id, n);
  const val = c => C.frozen[c] != null ? C.frozen[c] : (c in L.f1teams ? vals.teams[c] : vals.drivers[c]);
  const cred = +(val(b.p1) + val(b.p2) + val(b.t)).toFixed(1);
  const warn = [];
  if (cred > L.rules.cap) warn.push(`Oltre il tetto: ${cred} crediti su ${L.rules.cap}`);
  for (const c of [b.p1, b.p2, b.t]) {
    if (C.blocked.includes(c)) warn.push(`${c} bloccato dopo il contratto: punti dimezzati`);
    const lim = c in L.f1teams ? L.rules.limT : L.rules.limD;
    if ((C.use[c] || 0) >= lim) warn.push(`${c} ha finito gli utilizzi: punti dimezzati`);
  }
  if (pu > 3 && !C.pu[pu]) warn.push(`Prima volta della PU ${pu}: penalità di 5 posizioni in qualifica${pu > L.rules.puFree ? ` e ${L.rules.puCost} mln` : ''}`);
  const ci = x => Math.min(3, Math.max(1, Math.round(+x || 1)));
  const lineup = { p1: b.p1, p2: b.p2, t: b.t, c1: ci(b.c1), c2: ci(b.c2), ct: ci(b.ct), pu, hidden: !!b.hidden, vals: { [b.p1]: val(b.p1), [b.p2]: val(b.p2), [b.t]: val(b.t) }, cred, at: new Date().toISOString() };
  return { n, team, lineup, warn };
}

// ---------- router ----------
async function api(req, res, url) {
  const p = url.pathname, Q = url.searchParams;
  try {
    if (p === '/api/health') return send(res, 200, { ok: true, f1: f1.status(), store: store.status(), now: new Date().toISOString() });
    if (p === '/api/league') return send(res, 200, await publicLeague());
    if (p === '/api/sessions') {
      const y = new Date().getUTCFullYear();
      const list = await f1.recentSessions([y + 1, y, y - 1].filter(x => x >= 2023 && x <= y + 1));
      return send(res, 200, list.slice(0, 80).map(s => ({ key: s.session_key, name: s.session_name, type: s.session_type, circuit: s.circuit_short_name, country: s.country_name, start: s.date_start, end: s.date_end, year: s.year, live: f1.isLive(s) })));
    }
    if (p === '/api/live') { const k = +Q.get('session'); if (!k) return bad(res, 400, 'session mancante'); return send(res, 200, await live(k, Q.get('t'))); }
    if (p === '/api/track') return send(res, 200, await f1.track(+Q.get('session')), { 'Cache-Control': 'public, max-age=3600' });
    if (p === '/api/frames') return send(res, 200, await f1.frames(+Q.get('session'), Q.get('t') || new Date().toISOString()));
    if (p.startsWith('/api/gp/')) {
      const n = +p.split('/')[3]; const L = store.get(); const S = await seasonCalc();
      const r = S.results[n]; if (!r) return send(res, 200, { n, available: false });
      const day = lg.scoreDay(L, n, r);
      return send(res, 200, { n, available: true, provisional: !r.done, rows: day.rows, detail: day.base.detail, tp: day.tp, quali: r.quali, grid: r.grid, race: r.race, lineups: (L.lineups || {})[n] || {} });
    }
    if (p === '/api/lineup' && req.method === 'POST') {
      const b = await readBody(req); const L = store.get();
      if (b.remove) { const n = +b.gp; if (L.lineups[n]) delete L.lineups[n][+b.team]; const s = await store.save(`Formazione rimossa GP ${n}`); return send(res, 200, { ok: true, persisted: s.persisted }); }
      const v = await validateLineup(L, b);
      if (b.dryRun) return send(res, 200, { ok: true, dry: true, warn: v.warn, cred: v.lineup.cred });
      L.lineups = L.lineups || {}; L.lineups[v.n] = L.lineups[v.n] || {}; L.lineups[v.n][v.team.id] = v.lineup;
      const s = await store.save(`Formazione ${v.team.name} GP ${v.n}`);
      return send(res, 200, { ok: true, warn: v.warn, cred: v.lineup.cred, persisted: s.persisted });
    }
    if (p === '/api/dev' && req.method === 'POST') {
      const b = await readBody(req); const L = store.get();
      const singles = (b.singles || []).filter(s => 'MAT'.includes(s.c) && s.lvl >= 1 && s.lvl <= 6).slice(0, 2).map(s => ({ c: s.c, lvl: +s.lvl }));
      const pack = Math.max(0, Math.min(3, +b.pack || 0));
      if (!singles.length && !pack) return bad(res, 400, 'Scegli almeno uno sviluppo');
      if (singles.length && pack) return bad(res, 400, 'Il pacchetto completo occupa entrambi gli slot');
      const cost = singles.reduce((s, x) => s + L.rules.devCost[x.lvl - 1], 0) + (pack ? L.rules.packs[pack - 1].cost : 0);
      L.developments = L.developments || [];
      L.developments.push({ team: +b.team, date: /^\d{4}-\d{2}-\d{2}$/.test(b.date || '') ? b.date : new Date().toISOString().slice(0, 10), singles, pack, cost });
      const s = await store.save(`Sviluppo squadra ${b.team}`);
      return send(res, 200, { ok: true, cost, persisted: s.persisted });
    }
    if (p === '/api/admin' && req.method === 'POST') {
      const b = await readBody(req);
      const L = store.get();
      for (const k of ['results', 'valuesOverride', 'values', 'calendar', 'teams', 'drivers', 'demo', 'albo', 'downloads', 'lineups', 'developments']) if (b.patch && b.patch[k] !== undefined) L[k] = b.patch[k];
      const s = await store.save('Aggiornamento amministratore');
      return send(res, 200, { ok: true, persisted: s.persisted });
    }
    if (p === '/api/me' && req.method === 'POST') {
      const b = await readBody(req); const L = store.get(); L.me = L.me || {};
      if (b.puMax) L.me.puMax = Math.max(3, Math.min(5, +b.puMax));
      if (b.puPins) L.me.puPins = Object.fromEntries(Object.entries(b.puPins).filter(([k, v]) => +k >= 1 && +k <= 24 && +v >= 1 && +v <= 5).map(([k, v]) => [k, +v]));
      if (b.proj) L.me.proj = { pen: Math.max(0, +b.proj.pen || 0), fin: Math.max(1, +b.proj.fin || 1), alpha: Math.max(0, +b.proj.alpha || 0) };
      if (b.planStatus) for (const it of L.me.plan || []) if (b.planStatus[it.id]) it.status = ['planned', 'sent', 'done', 'cancelled'].includes(b.planStatus[it.id]) ? b.planStatus[it.id] : it.status;
      if (b.addLedger) { const x = b.addLedger; const a = +String(x.a).replace(',', '.'); if (!x.lab || !isFinite(a)) throw new Error('Voce non valida'); L.me.ledger = L.me.ledger || []; L.me.ledger.push({ id: crypto.randomBytes(4).toString('hex'), n: Math.max(0, Math.min(24, +x.n || 0)), lab: String(x.lab).slice(0, 80), a: Math.round(a * 100) / 100 }); }
      if (b.delLedger) L.me.ledger = (L.me.ledger || []).filter(x => x.id !== b.delLedger);
      if (b.gpExtra) { const n = +b.gpExtra.n; if (n >= 1 && n <= 24) { L.results = L.results || {}; L.results[n] = { ...(L.results[n] || {}), pole: 'pole' in b.gpExtra ? b.gpExtra.pole : (L.results[n] || {}).pole, repairs: 'repairs' in b.gpExtra ? b.gpExtra.repairs : (L.results[n] || {}).repairs }; } }
      const s = await store.save('Aggiornamento personale');
      return send(res, 200, { ok: true, persisted: s.persisted });
    }
    if (p === '/api/pace') return send(res, 200, await pace(+Q.get('gp')));
    if (p === '/api/perf') {
      const L = store.get();
      const M = await Promise.race([perf.model(L), new Promise(r => setTimeout(() => r(null), 20e3))]).catch(() => null);
      if (!M) return send(res, 200, { pending: true, status: perf.status() });
      return send(res, 200, { status: perf.status(), teams: M.teams, drivers: M.drivers, races: M.races, races27: M.races27, built: M.built, gp: perf.forecast(L, M), feat: perf.FEAT_IT });
    }
    if (p === '/api/export.csv') {
      const S = await seasonCalc(); const L = store.get();
      const lines = ['GP;Squadra;Piloti;Scuderia;Base;Moltiplicatore;Punti;Posizione;PuntiMondiale'];
      for (const n of Object.keys(S.days)) for (const r of S.days[n]) if (r.score != null) lines.push([n, r.name, r.lineup ? r.lineup.p1 + ' ' + r.lineup.p2 : '', r.lineup ? r.lineup.t : '', r.base ?? '', r.mult ?? '', r.score, r.pos, r.mpts].join(';'));
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="fantaf1-${L.season}-risultati.csv"` });
      return res.end('﻿' + lines.join('\n'));
    }
    return bad(res, 404, 'Non trovato');
  } catch (e) {
    const code = e.code === 'auth' ? 503 : e.code === 'rate' ? 429 : /non valid|mancante|due volte|Scegli/.test(e.message) ? 400 : 502;
    return bad(res, code, e.message || 'Errore');
  }
}

function serveStatic(req, res, url) {
  let f = decodeURIComponent(url.pathname);
  if (f === '/' || !path.extname(f)) f = '/index.html';
  res.setHeader('X-Robots-Tag', 'noindex');
  const full = path.normalize(path.join(PUB, f));
  if (!full.startsWith(PUB)) { res.writeHead(403); return res.end(); }
  fs.readFile(full, (err, buf) => {
    if (err) { res.writeHead(404); return res.end('Non trovato'); }
    const ext = path.extname(full);
    res.writeHead(200, { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-cache' : 'public, max-age=300', 'X-Content-Type-Options': 'nosniff' });
    res.end(buf);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://x');
  if (url.pathname === '/api/login' && req.method === 'POST') {
    if (!loginOk(req)) return bad(res, 429, 'Troppi tentativi: riprova tra 15 minuti');
    let b = {}; try { b = await readBody(req); } catch { /* vuoto */ }
    if (!PASS() || !safeEq(b.password, PASS())) return bad(res, 403, 'Password sbagliata');
    const exp = Date.now() + 180 * 864e5;
    return send(res, 200, { ok: true }, { 'Set-Cookie': `ff1=${encodeURIComponent(sign(exp))}; Path=/; Max-Age=${180 * 86400}; HttpOnly; SameSite=Lax${req.headers['x-forwarded-proto'] === 'https' ? '; Secure' : ''}` });
  }
  if (url.pathname === '/api/logout') return send(res, 200, { ok: true }, { 'Set-Cookie': 'ff1=; Path=/; Max-Age=0' });
  if (url.pathname === '/api/health') return api(req, res, url);
  const open = authed(req);
  if (url.pathname.startsWith('/api/')) return open ? api(req, res, url) : bad(res, 401, 'Serve la password');
  if (!open && !/^\/(app\.css|favicon\.svg|login\.html)$/.test(url.pathname)) { url.pathname = '/login.html'; }
  return serveStatic(req, res, url);
});

if (require.main === module) {
  const port = +process.env.PORT || 3000;
  store.init().finally(() => server.listen(port, () => {
    console.log(`FantaF1 2027 su :${port} · OpenF1 ${process.env.OPENF1_USERNAME ? 'con abbonamento' : 'gratis'} · salvataggio ${store.status().persistent ? 'GitHub' : 'solo locale'}`);
    // autoverifica: legge l'ultima gara disponibile e la scrive nei log
    (async () => {
      try {
        const list = await f1.recentSessions([new Date().getUTCFullYear()]);
        const race = list.find(s => s.session_name === 'Race' && Date.parse(s.date_end) < Date.now());
        if (!race) return console.log('[selftest] nessuna gara disponibile');
        const snap = await f1.snapshot(store.get(), race.session_key, race.date_end);
        const tr = await f1.track(race.session_key);
        console.log(`[selftest] ${race.country_name} ${race.year}: ${snap.cars.length} auto, giro ${snap.lap}, leader ${snap.cars[0] && snap.cars[0].code}, tracciato ${tr.points.length} punti, mescola leader ${snap.cars[0] && snap.cars[0].compound}`);
        const lv = await live(race.session_key, race.date_end);
        const fr = await f1.frames(race.session_key, new Date(Date.parse(race.date_start) + 20 * 60e3).toISOString());
        const me = lv.cars.find(c => c.code === 'LAW') || lv.cars[0];
        perf.model(store.get()).then(M => { const g = perf.predict(store.get(), M, store.get().calendar[1]); const top = Object.keys(g.teams).sort((a, b) => g.teams[a] - g.teams[b]); console.log(`[perf] ${M.races} gare · ${store.get().calendar[1].name}: ${top.map(t => t + ' ' + g.teams[t].toFixed(2)).join(', ')} · Ferrari beta ${JSON.stringify(M.teams.FER && M.teams.FER.beta)} · note ${Object.values(g.notes).map(n => n.text).slice(0, 3).join(' | ')}${M.lastErr ? ' · errore ' + M.lastErr : ''}`); }).catch(e => console.log('[perf] errore', e.message));
        console.log(`[selftest] fanta ${lv.fanta ? lv.fanta.day.filter(r => r.score != null).map(r => r.name + ' ' + r.score).join(', ') : 'assente'} · qualifica ${lv.fanta && lv.fanta.detail ? Object.values(lv.fanta.detail).filter(d => d.q).length : 0} piloti · ${me.code}: ${me.stops} soste, strategia ${me.plan}, passo ${me.pace && me.pace.toFixed(3)}, stint ${me.stints.map(s => s.c).join('>')} · fotogrammi ${Object.keys(fr.frames).length} auto · bandiera ${lv.flag} · meteo ${lv.weather ? lv.weather.track + '° pista, pioggia ' + lv.weather.rain : 'assente'} · radio ${lv.radios.length} · fuori: ${lv.cars.filter(c => c.out).map(c => c.code + ' ' + c.status + ' (' + c.note + ')').join(', ') || 'nessuno'}`);
      } catch (e) { console.log('[selftest] errore', e.message); }
    })();
  }));
}
module.exports = { server, live, publicLeague, validateLineup, seasonCalc, resetSeason: () => { SEASON = null; } };
