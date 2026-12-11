// Client OpenF1 con cache in memoria, coda a bassa frequenza e token opzionale (abbonamento).
// Fornisce: sessioni, risultati di un GP, istantanea live/replay, tracciato, posizioni delle auto,
// stima di strategia e passo gara.
'use strict';

const API = 'https://api.openf1.org/v1';
const cache = new Map(); // key -> {t, ttl, v | p}
let token = null, tokenExp = 0, lastErr = null;
const stats = { calls: 0, hits: 0, errors: 0 };

// ---------- trasporto ----------
let fetchImpl = (...a) => fetch(...a);
function setFetch(f) { fetchImpl = f; }
function clearCache() { cache.clear(); }

async function getToken() {
  const u = process.env.OPENF1_USERNAME, p = process.env.OPENF1_PASSWORD;
  if (!u || !p) return null;
  if (token && Date.now() < tokenExp - 60e3) return token;
  const r = await fetchImpl('https://api.openf1.org/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ username: u, password: p }).toString() });
  if (!r.ok) throw new Error('token OpenF1 ' + r.status);
  const j = await r.json(); token = j.access_token; tokenExp = Date.now() + (+j.expires_in || 3600) * 1000;
  return token;
}

// coda: al massimo ~3 richieste al secondo verso OpenF1
// Limite del piano gratuito OpenF1: 3 richieste al secondo e 30 al minuto.
// Coda con due priorità: le richieste del sito (alta) passano prima dei calcoli in sottofondo (bassa).
const PER_MIN = +process.env.OPENF1_PER_MIN || (process.env.OPENF1_USERNAME ? 300 : 28), GAP = 360;
const waiting = { hi: [], lo: [] }; let stamps = [], lastAt = 0, pumping = null, pauseUntil = 0;
function pump() {
  pumping = null;
  const now = Date.now(); stamps = stamps.filter(t => now - t < 60e3);
  if (!waiting.hi.length && !waiting.lo.length) return;
  const wait = Math.max(0, pauseUntil - now, lastAt + GAP - now, stamps.length >= PER_MIN ? stamps[0] + 60e3 - now + 50 : 0);
  if (wait > 0) { pumping = setTimeout(pump, wait); return; }
  const next = waiting.hi.shift() || waiting.lo.shift();
  lastAt = now; stamps.push(now); next();
  if (waiting.hi.length || waiting.lo.length) pumping = setTimeout(pump, GAP);
}
function slot(prio) { return new Promise(r => { waiting[prio === 'lo' ? 'lo' : 'hi'].push(r); if (!pumping) pump(); }); }
const queueInfo = () => ({ hi: waiting.hi.length, lo: waiting.lo.length, lastMin: stamps.filter(t => Date.now() - t < 60e3).length, perMin: PER_MIN });
async function raw(path, params, prio, tries = 0) {
  const qs = Object.entries(params || {}).map(([k, v]) => {
    const m = /^(.*?)(>=|<=|>|<)$/.exec(k); // chiavi tipo "date>" per i filtri
    return m ? `${encodeURIComponent(m[1])}${m[2]}${encodeURIComponent(v)}` : `${encodeURIComponent(k)}=${encodeURIComponent(v)}`;
  }).join('&');
  const url = `${API}/${path}${qs ? '?' + qs : ''}`;
  await slot(prio); stats.calls++;
  const headers = { Accept: 'application/json' };
  try { const t = await getToken(); if (t) headers.Authorization = 'Bearer ' + t; } catch (e) { lastErr = String(e.message || e); }
  const r = await fetchImpl(url, { headers });
  if (r.status === 404) return [];
  if (r.status === 401 || r.status === 403) { const e = new Error('Dati in tempo reale non disponibili senza abbonamento OpenF1'); e.code = 'auth'; throw e; }
  if (r.status === 429) {
    const ra = +(r.headers && r.headers.get && r.headers.get('retry-after')) || 20;
    pauseUntil = Math.max(pauseUntil, Date.now() + ra * 1000);
    if (tries < 2) return raw(path, params, prio, tries + 1);
    const e = new Error('Troppe richieste a OpenF1, riprovo tra poco'); e.code = 'rate'; throw e;
  }
  if (!r.ok) throw new Error(`OpenF1 ${r.status}`);
  const j = await r.json();
  return Array.isArray(j) ? j : (j && j.detail ? [] : j);
}

async function q(path, params, ttl, prio) {
  const key = path + '?' + JSON.stringify(params || {});
  const hit = cache.get(key);
  if (hit && (hit.p || Date.now() - hit.t < hit.ttl)) { stats.hits++; return hit.p || hit.v; }
  const p = raw(path, params, prio).then(v => { cache.set(key, { t: Date.now(), ttl, v }); return v; })
    .catch(e => { stats.errors++; lastErr = String(e.message || e); if (hit) { cache.set(key, hit); hit.p = null; return hit.v; } cache.delete(key); throw e; });
  cache.set(key, { ...(hit || {}), t: hit ? hit.t : 0, ttl, p });
  return p;
}
// limita la memoria: tiene le ultime ~600 chiavi
setInterval(() => { if (cache.size > 600) { const ks = [...cache.keys()].slice(0, cache.size - 600); for (const k of ks) cache.delete(k); } }, 60e3).unref();

// ---------- sessioni ----------
const isLive = s => { const now = Date.now(); return s && now >= Date.parse(s.date_start) - 15 * 60e3 && now <= Date.parse(s.date_end) + 30 * 60e3; };
const ttlFor = s => isLive(s) ? 6e3 : (Date.now() - Date.parse(s.date_end) < 6 * 3600e3 ? 120e3 : 12 * 3600e3);

async function sessions(year) { return q('sessions', { year }, 10 * 60e3); }
async function session(key) { const r = await q('sessions', { session_key: key }, 10 * 60e3); return r[0] || null; }
async function meetingSessions(meeting_key) { return q('sessions', { meeting_key }, 10 * 60e3); }
async function drivers(session_key, s, prio) { return q('drivers', { session_key }, s && isLive(s) ? 60e3 : 12 * 3600e3, prio); }

// Sessioni utili più recenti (per il selettore del pitwall)
async function recentSessions(years) {
  const all = [];
  for (const y of years) { try { all.push(...await sessions(y)); } catch (e) { lastErr = String(e.message || e); } }
  const now = Date.now();
  return all.filter(s => !s.is_cancelled && Date.parse(s.date_start) <= now + 3600e3)
    .sort((a, b) => Date.parse(b.date_start) - Date.parse(a.date_start));
}

// ---------- mappatura piloti ----------
function teamCode(L, team_name) {
  const n = String(team_name || '').toLowerCase();
  const order = ['RBU', 'RBR', 'MCL', 'MER', 'FER', 'WIL', 'AST', 'HAA', 'AUD', 'ALP', 'CAD'];
  for (const k of order) if ((L.f1teams[k].keys || []).some(x => n.includes(x))) return k;
  return null;
}
function driverMap(L, drv) {
  const byNum = {}, teamOf = {};
  for (const d of drv || []) {
    const code = d.name_acronym; if (!code) continue;
    byNum[d.driver_number] = { num: d.driver_number, code, name: d.full_name || d.broadcast_name || code, last: d.last_name || code, team: teamCode(L, d.team_name) || (L.drivers[code] && L.drivers[code].team) || null, teamName: d.team_name, color: d.team_colour ? '#' + d.team_colour : null, head: d.headshot_url || null };
    teamOf[code] = byNum[d.driver_number].team;
  }
  return { byNum, teamOf };
}

// ---------- classifica da session_result ----------
function orderFromResult(rows, byNum) {
  const r = (rows || []).map(x => ({ c: byNum[x.driver_number] && byNum[x.driver_number].code, pos: x.position, laps: +x.number_of_laps || 0, st: x.dsq ? 'dsq' : x.dns ? 'dns' : x.dnf ? 'dnf' : 'ok' })).filter(x => x.c);
  const cls = r.filter(x => x.st === 'ok' && x.pos != null).sort((a, b) => a.pos - b.pos);
  const dnf = r.filter(x => x.st === 'dnf' || (x.st === 'ok' && x.pos == null)).sort((a, b) => (a.pos || 99) - (b.pos || 99) || b.laps - a.laps).map(x => ({ ...x, st: 'dnf' }));
  const out = r.filter(x => x.st === 'dns' || x.st === 'dsq');
  return cls.concat(dnf, out).map(x => ({ c: x.c, st: x.st }));
}

// Risultati di un GP (qualifica, griglia, gara) a partire dalla data della gara
async function gpResults(L, dateISO) {
  const y = +dateISO.slice(0, 4);
  const ss = await sessions(y);
  const day = Date.parse(dateISO);
  const race = ss.find(s => s.session_name === 'Race' && Math.abs(Date.parse(s.date_start) - day) < 2.5 * 864e5);
  if (!race) return null;
  const ms = await meetingSessions(race.meeting_key);
  const quali = ms.find(s => s.session_name === 'Qualifying');
  const drv = await drivers(race.session_key, race);
  const { byNum, teamOf } = driverMap(L, drv);
  const ttl = ttlFor(race);
  const [rr, qr, grid] = await Promise.all([
    q('session_result', { session_key: race.session_key }, ttl).catch(() => []),
    quali ? q('session_result', { session_key: quali.session_key }, ttlFor(quali)).catch(() => []) : [],
    q('starting_grid', { session_key: race.session_key }, ttl).catch(() => [])
  ]);
  const qOrder = orderFromResult(qr, byNum).map(x => x.c);
  const gOrder = (grid || []).filter(x => x.position).sort((a, b) => a.position - b.position).map(x => byNum[x.driver_number] && byNum[x.driver_number].code).filter(Boolean);
  return { session_key: race.session_key, meeting_key: race.meeting_key, quali: qOrder, grid: gOrder.length >= 10 ? gOrder : qOrder, race: orderFromResult(rr, byNum), teamOf, live: isLive(race), done: !isLive(race) && Date.now() > Date.parse(race.date_end) };
}

// ---------- analisi gara: gomme, soste, strategia, passo ----------
const LIFE = { SOFT: 20, MEDIUM: 30, HARD: 40, INTERMEDIATE: 30, WET: 40 };
function median(a) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
function analyse(num, { laps, stints, pits, result }, curLap, totalLaps, isRace = totalLaps != null) {
  const myLaps = laps.filter(l => l.driver_number === num && l.lap_duration).sort((a, b) => a.lap_number - b.lap_number);
  const myStints = stints.filter(s => s.driver_number === num).sort((a, b) => a.stint_number - b.stint_number);
  const myPits = pits.filter(p => p.driver_number === num).sort((a, b) => a.lap_number - b.lap_number);
  const pitLaps = new Set(myPits.flatMap(p => [p.lap_number, p.lap_number + 1]));
  const clean = myLaps.filter(l => !l.is_pit_out_lap && !pitLaps.has(l.lap_number) && l.lap_number > 1);
  const ref = median(clean.map(l => l.lap_duration));
  const good = clean.filter(l => !ref || l.lap_duration < ref * 1.07); // via safety car e traffico pesante
  const last5 = good.slice(-5).map(l => l.lap_duration);
  const allMine = laps.filter(l => l.driver_number === num);
  const ownLap = allMine.reduce((m, l) => Math.max(m, l.lap_number || 0), 0);
  // ritiro: dal risultato ufficiale (dopo il giro del ritiro) oppure perché non inizia giri da 3 tornate
  let status = null;
  if (isRace) {
    if (result && (result.dns || result.dsq) && curLap >= 1) status = result.dsq ? 'DSQ' : 'DNS';
    else if (result && result.dnf && curLap > (+result.number_of_laps || 0) + 1) status = 'DNF';
    else if (!allMine.length && curLap >= 3) status = 'DNS';
    else if (allMine.length && curLap - ownLap >= 3) status = 'DNF';
  }
  const out = !!status;
  const lap = out ? ownLap : Math.max(curLap || 0, ownLap);
  const cur = myStints[myStints.length - 1] || null;
  const age = cur ? (+cur.tyre_age_at_start || 0) + Math.max(0, lap - (+cur.lap_start || lap)) : null;
  const stops = Math.max(myPits.length, myStints.length ? myStints.length - 1 : 0);
  const comps = new Set(myStints.map(s => s.compound).filter(Boolean));
  const wet = [...comps].some(c => c === 'INTERMEDIATE' || c === 'WET');
  let plan = null, extra = 0, note = '';
  if (out) { plan = null; note = status === 'DNS' ? 'non partito' : status === 'DSQ' ? 'squalificato' : `ritirato al giro ${Math.max(1, ownLap)}`; }
  else if (cur && totalLaps) {
    const rem = Math.max(0, totalLaps - lap);
    const life = Math.max(LIFE[cur.compound] || 30, age * 1.15); // se la gomma dura già di più, la vita reale è più lunga
    if (rem > 3 && age + rem > life * 1.1) extra = Math.max(1, Math.ceil((age + rem - life) / 38));
    if (!wet && extra === 0 && comps.size < 2 && rem > 3) { extra = 1; note = 'deve ancora montare la seconda mescola'; }
    plan = stops + extra;
    if (!note) note = extra ? `ancora ${extra} ${extra > 1 ? 'soste' : 'sosta'} probabili` : 'può arrivare in fondo con queste gomme';
  }
  // degrado: pendenza dei tempi nello stint attuale (s/giro)
  let slope = null;
  if (cur) {
    const st = good.filter(l => l.lap_number >= (+cur.lap_start || 0)).slice(-8);
    if (st.length >= 4) {
      const xs = st.map(l => l.lap_number), ys = st.map(l => l.lap_duration);
      const mx = xs.reduce((a, b) => a + b) / xs.length, my = ys.reduce((a, b) => a + b) / ys.length;
      let n = 0, d = 0; for (let i = 0; i < xs.length; i++) { n += (xs[i] - mx) * (ys[i] - my); d += (xs[i] - mx) ** 2; }
      slope = d ? n / d : null;
    }
  }
  return {
    lap, out, status, compound: cur ? cur.compound : null, tyreAge: age, stops, plan, note,
    stints: myStints.map(s => ({ n: s.stint_number, c: s.compound, from: s.lap_start, to: s.lap_end, age0: s.tyre_age_at_start })),
    pits: myPits.map(p => ({ lap: p.lap_number, lane: p.lane_duration ?? p.pit_duration ?? null, stop: p.stop_duration ?? null })),
    pace: last5.length ? last5.reduce((a, b) => a + b) / last5.length : null,
    best: good.length ? Math.min(...good.map(l => l.lap_duration)) : null,
    last: myLaps.length ? myLaps[myLaps.length - 1].lap_duration : null,
    slope
  };
}

// ---------- istantanea live / replay ----------
async function snapshot(L, session_key, tISO) {
  const s = await session(session_key);
  if (!s) throw new Error('Sessione non trovata');
  const live = isLive(s);
  const ttl = ttlFor(s);
  const t = tISO ? Date.parse(tISO) : Date.now();
  const drv = await drivers(session_key, s);
  const { byNum, teamOf } = driverMap(L, drv);
  const [pos, laps, stints, pits, rc, sres, wx, radio] = await Promise.all([
    q('position', { session_key }, ttl), q('laps', { session_key }, ttl), q('stints', { session_key }, ttl),
    q('pit', { session_key }, ttl), q('race_control', { session_key }, ttl).catch(() => []), q('session_result', { session_key }, ttl).catch(() => []),
    q('weather', { session_key }, live ? 30e3 : ttl).catch(() => []), q('team_radio', { session_key }, live ? 15e3 : ttl).catch(() => [])
  ]);
  // distacchi: finestra di 20 s attorno all'istante richiesto
  const bucket = Math.floor(t / 10e3) * 10e3;
  const iv = await q('intervals', { session_key, 'date>': new Date(bucket - 20e3).toISOString(), 'date<': new Date(bucket + 1e3).toISOString() }, live ? 6e3 : 12 * 3600e3).catch(() => []);
  const upto = arr => arr.filter(x => !x.date || Date.parse(x.date) <= t);
  const latest = (arr, f) => { const m = {}; for (const x of upto(arr)) { const k = x.driver_number; if (!m[k] || Date.parse(x.date) >= Date.parse(m[k].date)) m[k] = x; } return m; };
  const P = latest(pos), I = latest(iv);
  const lapsT = laps.filter(l => !l.date_start || Date.parse(l.date_start) <= t);
  const pitsT = upto(pits);
  const stintsT = stints.filter(st => { const first = lapsT.find(l => l.driver_number === st.driver_number && l.lap_number === st.lap_start); return !!first || st.stint_number === 1; });
  const curLap = lapsT.reduce((m, l) => Math.max(m, l.lap_number || 0), 0);
  const isRace = /race|sprint/i.test(s.session_name) && !/qual|shootout/i.test(s.session_name);
  const gp = (require('./league').gpOfDate)(L, s.date_start);
  const totalLaps = (isRace && gp && gp.laps) || (isRace && L.demo && Math.abs(Date.parse(L.demo.date) - Date.parse(s.date_start)) < 3 * 864e5 ? L.demo.laps : null);
  const lapStart = {}; for (const l of lapsT) if (l.date_start && (!lapStart[l.driver_number] || l.lap_number >= lapStart[l.driver_number].n)) lapStart[l.driver_number] = { n: l.lap_number, at: l.date_start };
  const cars = Object.values(byNum).map(d => {
    const result = (sres || []).find(r => r.driver_number === d.num) || null;
    const a = analyse(d.num, { laps: lapsT, stints: stintsT, pits: pitsT, result }, curLap, isRace ? totalLaps : null, isRace);
    return { ...d, lapStart: lapStart[d.num] ? lapStart[d.num].at : null, pos: P[d.num] ? P[d.num].position : null, gap: I[d.num] ? I[d.num].gap_to_leader : null, int: I[d.num] ? I[d.num].interval : null, ...a };
  }).sort((a, b) => (a.out ? 1 : 0) - (b.out ? 1 : 0) || (a.pos || 99) - (b.pos || 99));
  const msgs = upto(rc).slice(-6).reverse().map(m => ({ t: m.date, lap: m.lap_number, flag: m.flag, cat: m.category, msg: m.message }));
  const flag = (() => { const f = upto(rc).filter(m => (m.flag && (!m.scope || m.scope === 'Track') && !/BLUE|BLACK/i.test(m.flag)) || /SAFETY CAR/i.test(m.message || '')).slice(-1)[0]; if (!f) return null; const m = f.message || ''; if (/ENDING|IN THIS LAP|WITHDRAWN|CLEAR/i.test(m) && !f.flag) return 'GREEN'; if (/VIRTUAL SAFETY CAR DEPLOYED/i.test(m)) return 'VSC'; if (/SAFETY CAR DEPLOYED/i.test(m)) return 'SC'; return f.flag || null; })();
  // meteo: ultima lettura, pioggia negli ultimi 15 minuti, tendenza della pista
  const wxT = upto(wx).sort((a, b) => Date.parse(a.date) - Date.parse(b.date));
  const w0 = wxT[wxT.length - 1] || null;
  const wAgo = wxT.filter(x => Date.parse(x.date) <= t - 15 * 60e3).slice(-1)[0] || wxT[0] || null;
  const weather = w0 ? { air: w0.air_temperature, track: w0.track_temperature, hum: w0.humidity, wind: w0.wind_speed, windDir: w0.wind_direction, rain: !!w0.rainfall, rainRecent: wxT.some(x => x.rainfall && Date.parse(x.date) > t - 15 * 60e3), trackTrend: wAgo && w0.track_temperature != null && wAgo.track_temperature != null ? +(w0.track_temperature - wAgo.track_temperature).toFixed(1) : null, at: w0.date } : null;
  const radios = upto(radio).filter(r => r.recording_url && /^https:\/\//.test(r.recording_url)).map(r => ({ t: r.date, num: r.driver_number, code: byNum[r.driver_number] ? byNum[r.driver_number].code : null, url: r.recording_url })).slice(-120);
  return { weather, radios, session: { key: s.session_key, name: s.session_name, type: s.session_type, circuit: s.circuit_short_name, country: s.country_name, start: s.date_start, end: s.date_end, live, year: s.year, meeting_key: s.meeting_key }, t: new Date(t).toISOString(), lap: curLap, totalLaps, flag, cars, teamOf, msgs };
}

// ---------- tracciato e auto ----------
async function track(session_key) {
  const s = await session(session_key);
  const laps = await q('laps', { session_key }, ttlFor(s));
  const ok = laps.filter(l => l.lap_duration && l.date_start && !l.is_pit_out_lap && l.lap_number > 2).sort((a, b) => a.lap_duration - b.lap_duration);
  for (const l of ok.slice(0, 3)) {
    const a = new Date(Date.parse(l.date_start)).toISOString();
    const b = new Date(Date.parse(l.date_start) + l.lap_duration * 1000).toISOString();
    const pts = await q('location', { session_key, driver_number: l.driver_number, 'date>': a, 'date<': b }, 7 * 864e5).catch(() => []);
    const xy = pts.filter(p => p.x || p.y).map(p => [p.x, p.y]);
    if (xy.length > 60) {
      const step = Math.max(1, Math.floor(xy.length / 400));
      return { points: xy.filter((_, i) => i % step === 0), lap: l.lap_number, driver: l.driver_number, lapTime: l.lap_duration };
    }
  }
  return { points: [], lapTime: ok[0] ? ok[0].lap_duration : null };
}
// Fotogrammi di un minuto (1 al secondo per pilota) per animare le auto
async function frames(session_key, tISO) {
  const t = Date.parse(tISO);
  const m0 = Math.floor(t / 60e3) * 60e3;
  const s = await session(session_key);
  const rows = await q('location', { session_key, 'date>': new Date(m0).toISOString(), 'date<': new Date(m0 + 60e3).toISOString() }, isLive(s) ? 5e3 : 7 * 864e5);
  const out = {};
  for (const p of rows) {
    if (!p.x && !p.y) continue;
    const sec = Math.floor((Date.parse(p.date) - m0) / 1000);
    const k = p.driver_number; out[k] = out[k] || {};
    if (out[k][sec] == null) out[k][sec] = [p.x, p.y];
  }
  return { from: new Date(m0).toISOString(), frames: out };
}

function status() { return { ...stats, queue: queueInfo(), cached: cache.size, auth: !!(process.env.OPENF1_USERNAME && process.env.OPENF1_PASSWORD), lastErr }; }

module.exports = { q, sessions, session, recentSessions, drivers, driverMap, gpResults, snapshot, track, frames, analyse, orderFromResult, teamCode, isLive, setFetch, clearCache, status };
