// Logica della lega: punteggi, valori, utilizzi, contratti, sviluppi, moltiplicatori, Mondiale.
// Tutto deriva da data/league.json + risultati F1 (forniti da f1.js). Nessuna dipendenza esterna.
'use strict';

const DAY = 864e5;
const dParse = s => { const [y, m, d] = String(s).slice(0, 10).split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };

// ---------- punteggi ----------
// res: { quali:[codes], grid:[codes], race:[{c, st:'ok'|'dnf'|'dns'|'dsq'}] } in ordine di classifica
function basePoints(res, drivers) {
  const qp = {}, gp = {}, rp = {}, st = {};
  (res.quali || []).forEach((c, i) => { qp[c] = i + 1; });
  const grid = res.grid && res.grid.length ? res.grid : res.quali || [];
  grid.forEach((c, i) => { gp[c] = i + 1; });
  (res.race || []).forEach((x, i) => { rp[x.c] = i + 1; st[x.c] = x.st || 'ok'; });
  const pts = {}, detail = {};
  for (const c of Object.keys(drivers)) {
    const q = qp[c], f = rp[c], s = st[c];
    const qPts = q ? 52 - 2 * q : 0;
    let rPts = 0, ov = 0;
    if (f && s !== 'dns' && s !== 'dsq') { rPts = 103 - 3 * f; ov = 3 * Math.max(0, (gp[c] || q || f) - f); }
    pts[c] = qPts + rPts + ov;
    detail[c] = { q, f, grid: gp[c] || null, st: s || null, qPts, rPts, ov, tot: pts[c] };
  }
  return { pts, detail, qp, rp, st };
}
function teamPoints(res, carsByTeam) {
  const qp = {}, rp = {}, st = {};
  (res.quali || []).forEach((c, i) => { qp[c] = i + 1; });
  (res.race || []).forEach((x, i) => { rp[x.c] = i + 1; st[x.c] = x.st || 'ok'; });
  const tp = {};
  for (const t of Object.keys(carsByTeam)) {
    let p = 0;
    for (const c of carsByTeam[t]) {
      if (qp[c]) p += 31 - qp[c];
      if (rp[c] && st[c] !== 'dns' && st[c] !== 'dsq') p += 62 - 2 * rp[c];
    }
    tp[t] = p;
  }
  return tp;
}

// ---------- calendario e settimane ----------
function calendar(L) { return L.calendar.map(g => ({ ...g, d: dParse(g.date) })); }
function weekOf(L, d) { return Math.floor((d - dParse(L.devStart)) / (7 * DAY)) + 1; }
function gpOfDate(L, iso) {
  const t = dParse(iso);
  return calendar(L).find(g => Math.abs(g.d - t) <= 3 * DAY) || null;
}

// ---------- sviluppi ----------
// delivery: {team, date:'YYYY-MM-DD', singles:[{c:'M'|'A'|'T', lvl}], pack:0..3}
function devTimeline(L, teamId) {
  const R = L.rules, out = [];
  for (const d of (L.developments || []).filter(x => +x.team === +teamId)) {
    const start = weekOf(L, dParse(d.date)) + 1; // parte il lunedì dopo la consegna
    const singles = d.singles || [];
    const par = singles.length >= 2 ? 2 : 0;
    for (const s of singles) out.push({ c: s.c, lvl: +s.lvl, from: start + R.devWeeks[s.lvl - 1] + par });
    if (d.pack) out.push({ pack: +d.pack, from: start + R.packs[d.pack - 1].weeks });
  }
  return out;
}
function devLevels(L, teamId, week, withPlan) {
  const team = L.teams.find(t => +t.id === +teamId) || {};
  const lv = { M: 0, A: 0, T: 0 };
  if (team.startComp) lv[team.startComp] = 1;
  if (withPlan && L.me && +L.me.team === +teamId) for (const p of L.me.plan || []) if (p.status !== 'cancelled' && (withPlan === 'all' || p.status === 'sent' || p.status === 'done') && p.e <= week) for (const c in p.fx) lv[c] = Math.max(lv[c], p.fx[c]);
  const ev = devTimeline(L, teamId).filter(e => e.from <= week).sort((a, b) => a.from - b.from);
  for (const e of ev) {
    if (e.pack) { for (const c of 'MAT') lv[c] = Math.min(6, lv[c] + 1); }
    else lv[e.c] = Math.max(lv[e.c], e.lvl);
  }
  return lv;
}

// ---------- utilizzi, contratti, PU ----------
function lineupOf(L, n, teamId) { return ((L.lineups || {})[n] || {})[teamId] || null; }
function contracts(L, teamId, uptoN) {
  const act = {}, ended = {}, use = {}, viol = [], pu = {};
  for (const g of L.calendar) {
    if (g.n >= uptoN) break;
    const l = lineupOf(L, g.n, teamId);
    for (const k in act) if (!l || ![l.p1, l.p2, l.t].includes(k)) { if (act[k].done < act[k].len) viol.push({ n: g.n, c: k, why: 'contratto rotto' }); delete act[k]; }
    if (!l) continue;
    if (l.pu) pu[l.pu] = (pu[l.pu] || 0) + 1;
    const picks = [[l.p1, l.c1], [l.p2, l.c2], [l.t, l.ct]];
    for (const [c, len] of picks) {
      if (!c) continue;
      use[c] = (use[c] || 0) + 1;
      if (act[c]) act[c].done++;
      else { if (ended[c] === g.n - 1) viol.push({ n: g.n, c, why: 'ripetuto subito dopo fine contratto' }); act[c] = { len: +len || 1, done: 1, start: g.n, sign: l.vals && l.vals[c] != null ? +l.vals[c] : null }; }
      if (act[c].done >= act[c].len) { ended[c] = g.n; delete act[c]; }
    }
  }
  const blocked = Object.keys(ended).filter(c => ended[c] === uptoN - 1);
  const frozen = {}; for (const c in act) frozen[c] = act[c].sign;
  return { act, ended, use, viol, pu, blocked, frozen };
}
function multiplier(L, n, teamId, lineup) {
  const R = L.rules, g = L.calendar[n - 1];
  if (lineup && lineup.mult != null) return { mult: +lineup.mult, dev: null, deg: null, fixed: true };
  const C = contracts(L, teamId, n);
  const k = lineup && lineup.pu ? +lineup.pu : 1;
  const used = C.pu[k] || 0;
  const deg = R.deg[Math.min(used, 9)];
  let dev = 1, levels = null;
  if (g && g.comp !== '-') { levels = devLevels(L, teamId, weekOf(L, dParse(g.date)), 'all'); dev = R.val[levels[g.comp]]; }
  return { mult: +(dev - deg).toFixed(2), dev, deg, pu: k, use: used + 1, levels };
}

// ---------- valori ----------
function updateValues(vals, base, carsByTeam) {
  const out = { drivers: { ...vals.drivers }, teams: { ...vals.teams } };
  const step = (obj, score, ref, cap) => {
    const keys = Object.keys(obj).filter(k => score[k] != null).sort((a, b) => score[b] - score[a]);
    let i = 0;
    while (i < keys.length) {
      let j = i; while (j + 1 < keys.length && score[keys[j + 1]] === score[keys[i]]) j++;
      let rs = 0; for (let k = i; k <= j; k++) rs += ref(k + 1); rs /= (j - i + 1);
      for (let k = i; k <= j; k++) { const c = keys[k], old = +obj[c]; const d = Math.max(-cap, Math.min(cap, (rs - old) / 4)); obj[c] = Math.floor((old + d) * 10 + 1e-9) / 10; }
      i = j + 1;
    }
  };
  step(out.drivers, base.pts, k => 34 - 1.6 * (k - 1), 2);
  step(out.teams, base.tp, k => 30 - 2.6 * (k - 1), 3);
  return out;
}

// ---------- giornata e Mondiale ----------
// results: {n: {quali, grid, race}} da OpenF1 per i GP corsi
function scoreDay(L, n, res, opts = {}) {
  const drivers = L.drivers;
  const cars = carsByTeam(L, res.teamOf || {});
  const b = basePoints(res, drivers);
  const tp = teamPoints(res, cars);
  const lineups = opts.lineups || (L.lineups || {})[n] || {};
  const rows = [];
  for (const team of L.teams) {
    const l = lineups[team.id];
    if (!l || !l.p1) { rows.push({ team: team.id, name: team.name, score: null }); continue; }
    const C = opts.noContracts ? { blocked: [], use: {} } : contracts(L, team.id, n);
    const half = c => (C.blocked.includes(c) || (C.use[c] || 0) >= ((c in L.f1teams) ? L.rules.limT : L.rules.limD)) ? 0.5 : 1;
    const p1 = (b.pts[l.p1] || 0) * half(l.p1), p2 = (b.pts[l.p2] || 0) * half(l.p2), pt = (tp[l.t] || 0) * half(l.t);
    const base = Math.floor(p1 + p2 + pt);
    const mu = opts.mult ? opts.mult(team.id, l) : multiplier(L, n, team.id, l);
    rows.push({ team: team.id, name: team.name, lineup: { p1: l.p1, p2: l.p2, t: l.t, pu: l.pu || null }, parts: { p1, p2, t: pt }, base, mult: mu.mult, score: Math.floor(base * mu.mult + 1e-9) });
  }
  const scored = rows.filter(r => r.score != null).sort((a, c) => c.score - a.score);
  scored.forEach((r, i) => { r.pos = i + 1; r.mpts = L.rules.mpts[i] || 0; });
  const ov = (L.results || {})[n];
  if (ov && ov.scores) { // punteggi ufficiali inseriti a mano vincono sul calcolo
    for (const r of rows) if (ov.scores[r.team] != null) { r.score = +ov.scores[r.team]; r.official = true; }
    const s2 = rows.filter(r => r.score != null).sort((a, c) => c.score - a.score);
    s2.forEach((r, i) => { r.pos = i + 1; r.mpts = L.rules.mpts[i] || 0; });
  }
  return { rows: rows.sort((a, c) => (a.pos || 99) - (c.pos || 99)), base: b, tp };
}
function carsByTeam(L, teamOf) {
  const cars = {}; for (const t of Object.keys(L.f1teams)) cars[t] = [];
  for (const c of Object.keys(L.drivers)) { const t = teamOf[c] || L.drivers[c].team; if (cars[t]) cars[t].push(c); }
  return cars;
}
// Stagione completa: valori GP per GP, Mondiale, giornate
function season(L, results) {
  let vals = { drivers: { ...L.values.drivers }, teams: { ...L.values.teams } };
  const valuesAt = { 1: vals }, days = {}, mondiale = {}, points = {};
  for (const t of L.teams) mondiale[t.id] = 0;
  let last = 0;
  for (const g of L.calendar) {
    const res = results[g.n];
    const ov = (L.valuesOverride || {})[g.n];
    if (ov) vals = { drivers: { ...vals.drivers, ...(ov.drivers || {}) }, teams: { ...vals.teams, ...(ov.teams || {}) } };
    valuesAt[g.n] = vals;
    if (!res || !res.race || res.race.length < 10) continue;
    const day = scoreDay(L, g.n, res);
    days[g.n] = day.rows;
    points[g.n] = { drivers: day.base.pts, teams: day.tp, detail: day.base.detail };
    for (const r of day.rows) if (r.mpts) mondiale[r.team] += r.mpts;
    vals = updateValues(vals, { pts: day.base.pts, tp: day.tp }, null);
    last = g.n;
  }
  valuesAt[last + 1] = valuesAt[last + 1] || vals;
  return { valuesAt, days, mondiale, last, points };
}

module.exports = { basePoints, teamPoints, calendar, weekOf, gpOfDate, devLevels, devTimeline, contracts, multiplier, updateValues, scoreDay, season, carsByTeam, dParse, lineupOf };
