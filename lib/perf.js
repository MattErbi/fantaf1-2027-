// Modello di prestazioni: per ogni scuderia stima quanto va forte in base al tipo di pista.
// Dati: passo in qualifica (miglior giro) e in gara (mediana dei giri puliti) dalle gare OpenF1.
// Ogni pista ha un profilo: pow = motore e rettilinei, hs = curve veloci, ls = curve lente e trazione.
// Per ogni scuderia: distacco% = alfa + beta · (profilo − profilo medio), con regressione ridge pesata
// (solo seconda metà 2026, ultime gare più pesanti; le gare 2027 pesano il doppio). I piloti hanno uno scarto dal compagno.
'use strict';
const f1 = require('./f1');
const fs = require('fs');
const path = require('path');

// Profili stimati delle piste (somma ≈ 1). Chiavi: sigle del calendario e nomi brevi OpenF1.
const PROFILE = {
  BAH: [0.45, 0.20, 0.35], SAU: [0.55, 0.40, 0.05], AUS: [0.40, 0.35, 0.25], JAP: [0.25, 0.60, 0.15], CHN: [0.40, 0.25, 0.35],
  MIA: [0.45, 0.20, 0.35], CAN: [0.50, 0.05, 0.45], MON: [0.00, 0.05, 0.95], ESP: [0.25, 0.50, 0.25], AUT: [0.50, 0.20, 0.30],
  UK: [0.30, 0.65, 0.05], BEL: [0.50, 0.40, 0.10], HUN: [0.10, 0.25, 0.65], NED: [0.15, 0.55, 0.30], ITA: [0.80, 0.10, 0.10],
  AZE: [0.55, 0.05, 0.40], SGP: [0.10, 0.05, 0.85], TEX: [0.30, 0.45, 0.25], MEX: [0.55, 0.15, 0.30], BRA: [0.40, 0.30, 0.30],
  LAS: [0.75, 0.05, 0.20], QAT: [0.25, 0.65, 0.10], ABU: [0.40, 0.20, 0.40], MAD: [0.35, 0.25, 0.40], POR: [0.30, 0.45, 0.25],
  TUR: [0.30, 0.50, 0.20], EMI: [0.30, 0.40, 0.30]
};
const ALIAS = { sakhir: 'BAH', bahrain: 'BAH', jeddah: 'SAU', melbourne: 'AUS', 'albert park': 'AUS', suzuka: 'JAP', shanghai: 'CHN', miami: 'MIA', montreal: 'CAN', 'gilles': 'CAN', monaco: 'MON', 'monte carlo': 'MON', catalunya: 'ESP', barcelona: 'ESP', spielberg: 'AUT', 'red bull ring': 'AUT', silverstone: 'UK', spa: 'BEL', hungaroring: 'HUN', zandvoort: 'NED', monza: 'ITA', baku: 'AZE', singapore: 'SGP', 'marina bay': 'SGP', austin: 'TEX', americas: 'TEX', mexico: 'MEX', interlagos: 'BRA', 'sao paulo': 'BRA', 'las vegas': 'LAS', lusail: 'QAT', qatar: 'QAT', 'yas': 'ABU', 'abu dhabi': 'ABU', madrid: 'MAD', madring: 'MAD', portimao: 'POR', algarve: 'POR', istanbul: 'TUR', imola: 'EMI' };
const FEAT = ['pow', 'hs', 'ls'];
const FEAT_IT = { pow: 'motore e rettilinei', hs: 'curve veloci', ls: 'curve lente e trazione' };
function profileOf(name) {
  const n = String(name || '').toLowerCase();
  if (PROFILE[String(name).toUpperCase()]) return PROFILE[String(name).toUpperCase()];
  for (const k of Object.keys(ALIAS)) if (n.includes(k)) return PROFILE[ALIAS[k]];
  return null;
}
const MEAN = FEAT.map((_, i) => Object.values(PROFILE).reduce((s, p) => s + p[i], 0) / Object.keys(PROFILE).length);

function median(a) { if (!a.length) return null; const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; }
// risolve A x = b (Gauss con pivot)
function solve(A, b) {
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    [M[c], M[p]] = [M[p], M[c]]; if (Math.abs(M[c][c]) < 1e-12) continue;
    for (let r = 0; r < n; r++) if (r !== c) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  return M.map((r, i) => Math.abs(r[i]) < 1e-12 ? 0 : r[n] / r[i]);
}

// Passo di una sessione: distacco % di ogni pilota dal più veloce (richieste a bassa priorità)
async function sessionPace(L, s, kind, byNum) {
  const laps = await f1.q('laps', { session_key: s.session_key }, 7 * 864e5, 'lo');
  const per = {};
  for (const l of laps) { if (!l.lap_duration || l.is_pit_out_lap) continue; const d = byNum[l.driver_number]; if (!d) continue; (per[d.code] = per[d.code] || { team: d.team, t: [] }).t.push({ n: l.lap_number, v: l.lap_duration }); }
  const val = {};
  for (const c in per) {
    const ts = per[c].t;
    if (kind === 'Q') val[c] = Math.min(...ts.map(x => x.v));
    else { const clean = ts.filter(x => x.n > 1).map(x => x.v); const md = median(clean); const ok = clean.filter(v => v < md * 1.04); if (ok.length >= 8) val[c] = median(ok); }
  }
  const best = Math.min(...Object.values(val));
  const out = {}; for (const c in val) out[c] = { gap: (val[c] / best - 1) * 100, team: per[c].team };
  return out;
}

// Righe del modello per un anno: distacco di ogni pilota in ogni gara, con profilo pista e peso
async function rowsOf(L, y) {
  const ss = await f1.sessions(y);
  const rs = ss.filter(s => s.session_name === 'Race' && Date.parse(s.date_end) < Date.now()).sort((a, b) => Date.parse(a.date_start) - Date.parse(b.date_start));
  const rows = [];
  for (const [i, r] of rs.entries()) {
    if (y < L.season && i < Math.floor(rs.length / 2)) continue; // prima metà dell'anno prima: dati troppo vecchi, esclusi
    const prof = profileOf(r.circuit_short_name) || profileOf(r.location) || profileOf(r.country_name);
    const w = y >= L.season ? 2 : Math.pow(0.5, (rs.length - 1 - i) / 4); // anno prima: dimezza ogni 4 gare all'indietro, le ultime contano di più
    const q = ss.find(s => s.meeting_key === r.meeting_key && s.session_name === 'Qualifying');
    try {
      const { byNum } = f1.driverMap(L, await f1.drivers(r.session_key, r, 'lo'));
      const rp = await sessionPace(L, r, 'R', byNum), qp = q ? await sessionPace(L, q, 'Q', byNum) : {};
      for (const c of new Set([...Object.keys(rp), ...Object.keys(qp)])) {
        const g = rp[c] && qp[c] ? 0.5 * rp[c].gap + 0.5 * qp[c].gap : (rp[c] || qp[c]).gap;
        if (g > 6) continue; // giri anomali (problemi, pioggia)
        rows.push({ code: c, team: (rp[c] || qp[c]).team, gap: g, prof, w, race: `${r.country_name} ${y}` });
      }
    } catch (e) { lastErr = e.message; }
  }
  return { rows, races: rs.length };
}

// Statistiche sufficienti (si sommano tra anni): regressione per scuderia e scarto dei piloti
function statsOf(rows, races) {
  const byRT = {};
  for (const r of rows) { const k = r.race + '|' + r.team; (byRT[k] = byRT[k] || { team: r.team, prof: r.prof, w: r.w, g: [] }).g.push(r.gap); }
  const teams = {};
  for (const x of Object.values(byRT)) {
    if (!x.team) continue;
    const gap = x.g.reduce((a, b) => a + b) / x.g.length, f = [1, ...(x.prof ? x.prof.map((v, i) => v - MEAN[i]) : [0, 0, 0])];
    const T = teams[x.team] = teams[x.team] || { A: [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b: [0, 0, 0, 0], W: 0, n: 0 };
    for (let i = 0; i < 4; i++) { T.b[i] += x.w * f[i] * gap; for (let j = 0; j < 4; j++) T.A[i][j] += x.w * f[i] * f[j]; }
    T.W += x.w; T.n++;
  }
  const drivers = {};
  for (const r of rows) { const tm = byRT[r.race + '|' + r.team]; if (!tm || tm.g.length < 2) continue; const avg = tm.g.reduce((a, b) => a + b) / tm.g.length; const D = drivers[r.code] = drivers[r.code] || { sw: 0, sd: 0, n: 0 }; D.sw += r.w; D.sd += r.w * (r.gap - avg); D.n++; }
  return { teams, drivers, races };
}
function fit(L, parts) { // parts: [{st, k}] con fattore di peso k
  const teams = {}, drivers = {};
  for (const t of Object.keys(L.f1teams)) {
    const A = [[0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0], [0, 0, 0, 0]], b = [0, 0, 0, 0]; let W = 0, n = 0;
    for (const { st, k } of parts) { const T = st.teams[t]; if (!T) continue; for (let i = 0; i < 4; i++) { b[i] += k * T.b[i]; for (let j = 0; j < 4; j++) A[i][j] += k * T.A[i][j]; } W += k * T.W; n += T.n; }
    if (!n) { teams[t] = null; continue; }
    for (let i = 1; i < 4; i++) A[i][i] += 0.4;
    const x = solve(A, b);
    teams[t] = { alpha: x[0], beta: { pow: x[1], hs: x[2], ls: x[3] }, n, w: +W.toFixed(1) };
  }
  for (const c of Object.keys(L.drivers)) { let sw = 0, sd = 0, n = 0; for (const { st, k } of parts) { const D = st.drivers[c]; if (D) { sw += k * D.sw; sd += k * D.sd; n += D.n; } } drivers[c] = { delta: sd / (sw + 2), n }; }
  return { teams, drivers };
}

let MODEL = null, building = null, lastErr = null;
const PREV_FILE = process.env.PERF_PREV_FILE || path.join(__dirname, '..', 'data', 'perf-prev.json');
async function build(L, years) {
  const prevY = L.season - 1, parts = [];
  let prev = null;
  try { const j = JSON.parse(fs.readFileSync(PREV_FILE, 'utf8')); if (j.year === prevY && j.v === 3) prev = j.stats; } catch { /* da calcolare */ }
  if (!prev && years.includes(prevY)) {
    const { rows, races } = await rowsOf(L, prevY);
    prev = statsOf(rows, races);
    try { fs.writeFileSync(PREV_FILE, JSON.stringify({ year: prevY, v: 3, built: new Date().toISOString(), stats: prev })); } catch { /* disco in sola lettura */ }
    console.log('[perf-prev] ' + JSON.stringify({ year: prevY, v: 3, stats: prev }));
  }
  let cur = { teams: {}, drivers: {}, races: 0 };
  if (years.includes(L.season)) { const { rows, races } = await rowsOf(L, L.season); cur = statsOf(rows, races); }
  if (prev) parts.push({ st: prev, k: Math.max(0.25, 1 - cur.races / 10) }); // l'anno prima conta sempre meno
  parts.push({ st: cur, k: 1 });
  const m = fit(L, parts);
  return { ...m, races: (prev ? prev.races : 0) + cur.races, races27: cur.races, built: new Date().toISOString(), lastErr };
}

// Previsione per un GP del calendario
function predict(L, M, g) {
  const prof = PROFILE[g.code] || MEAN, dev = prof.map((v, i) => v - MEAN[i]);
  const tg = {}, notes = {};
  const alphas = Object.values(M.teams).filter(Boolean).map(x => x.alpha);
  const fallback = alphas.length ? Math.max(...alphas) + 0.3 : 1.5;
  for (const t of Object.keys(L.f1teams)) {
    const m = M.teams[t];
    if (!m) { tg[t] = fallback; continue; }
    const parts = FEAT.map((k, i) => m.beta[k] * dev[i]);
    const fit = parts.reduce((a, b) => a + b, 0);
    // giudizio a priori (es. motore Ferrari): +% di passo, si spegne man mano che arrivano gare 2027
    const prior = ((L.prior || {})[t] || 0) * Math.max(0, 1 - (+M.races27 || 0) / 8);
    tg[t] = m.alpha + fit + prior;
    if (Math.abs(fit) >= 0.08) {
      const PH = { pow: ['sui rettilinei', 'molti', 'pochi'], hs: ['sulle curve veloci', 'molte', 'poche'], ls: ['sulle curve lente', 'molte', 'poche'] };
      const why = FEAT.map((k, i) => ({ k, i, v: parts[i] })).filter(x => Math.sign(x.v) === Math.sign(fit) && Math.abs(x.v) >= 0.04).sort((a, b) => Math.abs(b.v) - Math.abs(a.v)).slice(0, 2)
        .map(x => `${m.beta[x.k] < 0 ? 'è forte' : 'soffre'} ${PH[x.k][0]}${dev[x.i] > 0 ? ` e qui ce ne sono ${PH[x.k][1]}` : `, ma qui ce ne sono ${PH[x.k][2]}`}`);
      notes[t] = { fit: +fit.toFixed(2), text: `${fit < 0 ? 'Pista adatta' : 'Pista poco adatta'} a ${L.f1teams[t].name} (${fit > 0 ? '+' : ''}${fit.toFixed(2).replace('.', ',')}% di passo): ${why.join('; ') || 'profilo sfavorevole'}` };
    }
  }
  const dg = {};
  for (const c of Object.keys(L.drivers)) dg[c] = tg[L.drivers[c].team] + ((M.drivers[c] && M.drivers[c].delta) || 0);
  return { profile: { pow: prof[0], hs: prof[1], ls: prof[2] }, teams: tg, drivers: dg, notes };
}

async function model(L, force) {
  if (MODEL && !force && Date.now() - Date.parse(MODEL.built) < 6 * 3600e3) return MODEL;
  if (!building) building = build(L, [L.season - 1, L.season]).then(m => { MODEL = m; building = null; return m; }).catch(e => { building = null; lastErr = e.message; throw e; });
  return MODEL && !force ? MODEL : building;
}
function forecast(L, M) { const gp = {}; for (const g of L.calendar) gp[g.n] = predict(L, M, g); return gp; }
const status = () => ({ ready: !!MODEL, building: !!building, built: MODEL && MODEL.built, races: MODEL && MODEL.races, lastErr });

module.exports = { model, predict, forecast, profileOf, PROFILE, FEAT_IT, status, _build: build };
