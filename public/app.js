/* FantaF1 2027 — sito della lega. Nessuna libreria: hash router, dati da /api. */
'use strict';
(() => {
const $ = s => document.querySelector(s);
const app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const nf = (x, d = 1) => x == null || isNaN(x) ? '–' : Number(x).toLocaleString('it-IT', { minimumFractionDigits: d, maximumFractionDigits: d });
const fmtD = (iso, o = { day: 'numeric', month: 'short' }) => new Date(iso.length <= 10 ? iso + 'T12:00:00Z' : iso).toLocaleDateString('it-IT', o);
const fmtT = iso => new Date(iso).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
const lapT = s => { if (s == null) return '–'; const m = Math.floor(s / 60), r = s - m * 60; return (m ? m + ':' + (r < 10 ? '0' : '') : '') + r.toFixed(3); };
const COMP = { M: 'Motore', A: 'Aerodinamica', T: 'Telaio', '-': 'Senza bonus' };
const compChip = (c, assumed) => c === '-' ? '<span class="chip N">Senza bonus</span>' : `<span class="chip ${c}">${COMP[c]}${assumed ? '*' : ''}</span>`;
const ME = 9; // Imperium F1 Team

async function api(path, opts) {
  const r = await fetch(path, opts);
  const j = await r.json().catch(() => ({}));
  if (r.status === 401) { location.href = '/login.html'; throw new Error('Serve la password'); }
  if (!r.ok) { const e = new Error(j.error || 'Errore ' + r.status); e.status = r.status; throw e; }
  return j;
}
function toast(msg, ms = 4200) { const t = document.createElement('div'); t.className = 'toast'; t.setAttribute('role', 'status'); t.innerHTML = msg; document.body.append(t); setTimeout(() => t.remove(), ms); }

// ---------- dati della lega ----------
let LG = null, LGt = 0;
async function league(force) { if (!LG || force || Date.now() - LGt > 60e3) { LG = await api('/api/league'); LGt = Date.now(); } return LG; }
const team = id => LG.teams.find(t => +t.id === +id);
const drvName = c => (LG.drivers[c] && LG.drivers[c].name) || c;
const lastName = c => drvName(c).split(' ').slice(-1)[0];
const f1t = c => LG.f1teams[c] || { name: c, color: '#888' };
const nm = c => LG.f1teams[c] ? f1t(c).name : drvName(c);
const valOf = c => { const v = LG.computed.values; return c in LG.f1teams ? v.teams[c] : v.drivers[c]; };
const nextGP = () => LG.calendar[(LG.computed.next || LG.calendar.length) - 1];
const multVal = lvl => LG.rules.val[lvl || 0];

// ---------- router ----------
let cleanup = null;
const routes = { '': dashboard, prestazioni, squadre, squadra, piloti, pilota, classifica, sviluppi, 'ultimo-gp': ultimo, gp: ultimo, formazione, pitwall, utilizzi, motori, finanze, gestione: sviluppi };
// Gestione: una sola voce di menu con le schede delle pagine di lavoro
const TABS = [['sviluppi', 'Sviluppi'], ['motori', 'Motori'], ['finanze', 'Finanze'], ['utilizzi', 'Utilizzi'], ['piloti', 'Mercato'], ['prestazioni', 'Prestazioni'], ['squadre', 'Avversari']];
const NAV_OF = { gestione: 'gestione', sviluppi: 'gestione', motori: 'gestione', finanze: 'gestione', utilizzi: 'gestione', piloti: 'gestione', pilota: 'gestione', prestazioni: 'gestione', squadre: 'gestione', squadra: 'classifica', gp: 'classifica', 'ultimo-gp': 'classifica' };
async function route() {
  if (cleanup) { cleanup(); cleanup = null; }
  const h = location.hash.replace(/^#\/?/, '');
  const [p, q] = h.split('?');
  const [name, arg] = p.split('/');
  const fn = routes[name] || home;
  const navName = NAV_OF[name] || name;
  for (const a of document.querySelectorAll('#nav a')) a.getAttribute('href') === '#/' + navName ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  app.innerHTML = '<div class="empty"><span class="spin"></span> Caricamento…</div>';
  try { await league(); await fn(arg, new URLSearchParams(q || ''));
    if (navName === 'gestione') { const cur = name === 'gestione' ? 'sviluppi' : name === 'pilota' ? 'piloti' : name; app.insertAdjacentHTML('afterbegin', `<nav class="tabs" aria-label="Gestione">${TABS.map(([k, l]) => `<a href="#/${k}" ${k === cur ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`); } }
  catch (e) { app.innerHTML = `<div class="empty">Qualcosa non va: ${esc(e.message)}. <button class="btn" onclick="location.reload()">Riprova</button></div>`; }
  window.scrollTo(0, 0);
}
addEventListener('hashchange', route);
const burger = $('#burger'), nav = $('#nav');
const menu = open => { nav.classList.toggle('open', open); burger.setAttribute('aria-expanded', open); burger.setAttribute('aria-label', open ? 'Chiudi il menu' : 'Apri il menu'); };
burger.onclick = e => { e.stopPropagation(); menu(!nav.classList.contains('open')); };
nav.onclick = e => { if (e.target.closest('a')) menu(false); };
document.addEventListener('click', e => { if (nav.classList.contains('open') && !e.target.closest('#nav')) menu(false); });
document.addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { menu(false); burger.focus(); } });
$('#logout').onclick = async e => { e.preventDefault(); await fetch('/api/logout'); location.href = '/login.html'; };

// ---------- HOME ----------
function countdownHTML(target) { return `<div class="count" data-cd="${esc(target)}">${['g', 'o', 'm', 's'].map(k => `<div><b data-k="${k}">--</b><span>${{ g: 'giorni', o: 'ore', m: 'min', s: 'sec' }[k]}</span></div>`).join('')}</div>`; }
function tickCountdowns() {
  for (const el of document.querySelectorAll('[data-cd]')) {
    let d = Math.max(0, Date.parse(el.dataset.cd) - Date.now()) / 1000;
    const v = { g: Math.floor(d / 86400), o: Math.floor(d % 86400 / 3600), m: Math.floor(d % 3600 / 60), s: Math.floor(d % 60) };
    for (const k in v) { const b = el.querySelector(`[data-k="${k}"]`); if (b) b.textContent = String(v[k]).padStart(2, '0'); }
  }
}
setInterval(tickCountdowns, 1000);

// ---------- CLASSIFICA ----------
function standings() { return [...LG.teams].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name)); }
async function classifica() {
  const st = standings(), days = LG.computed.days, gps = Object.keys(days).map(Number).sort((a, b) => a - b), last = gps[gps.length - 1];
  const lastRows = last ? days[last].filter(r => r.score != null) : [];
  app.innerHTML = `<div class="head"><div><div class="kick">Mondiale ${LG.season}</div><h2>Classifica</h2></div><span class="mute">${last ? `Dopo il GP ${last} · ${esc(LG.calendar[last - 1].name)}` : 'La stagione non è ancora iniziata'}</span></div>
  <div class="card" style="padding:0;overflow:hidden"><div class="head" style="padding:16px 18px 0;margin:0"><div><h3>La corsa al Mondiale</h3><div class="small mute" id="s3note">Una linea per squadra, un puntino per ogni GP · la tua squadra è più spessa</div></div><div style="display:flex;gap:6px" id="yrs">${[LG.season, ...Object.keys(LG.history || {}).map(Number).filter(y => y !== LG.season).sort((a, b) => b - a)].map(y => `<button class="chipbtn" data-year="${y}" aria-pressed="${y === LG.season}">${y}</button>`).join('')}</div></div><div class="race3d" id="s3d"></div></div>
  <div class="grid g2 sec" style="align-items:start">
    <div class="card scroll"><h3>Mondiale</h3><table style="margin-top:8px"><thead><tr><th>Pos.</th><th>Squadra</th><th class="r">Punti</th><th class="r">Distacco</th><th class="r">Ultimo GP</th></tr></thead>
    <tbody>${st.map((t, i) => { const r = last && days[last].find(x => x.team === t.id); return `<tr class="${t.id === myId() ? 'me' : ''}"><td class="mono">${i + 1}</td><td><span class="dot" style="background:${t.color}"></span> <a href="#/squadra/${t.id}" style="font-weight:700;text-decoration:none">${esc(t.name)}</a></td><td class="r mono"><b>${t.points}</b></td><td class="r mono dim">${i ? t.points - st[0].points : '–'}</td><td class="r mono small">${r && r.pos ? `${r.pos}º · +${r.mpts}` : '–'}</td></tr>`; }).join('')}</tbody></table>
    <p class="note">Punti per piazzamento di giornata: ${LG.rules.mpts.join(' · ')}.</p></div>
    <div class="card scroll"><div class="head" style="margin-bottom:6px"><h3>${last ? `Ultimo GP · ${esc(LG.calendar[last - 1].name)}` : 'Ultimo GP'}</h3>${last ? `<a class="small mute" href="#/gp/${last}">Dettaglio →</a>` : ''}</div>
    ${lastRows.length ? `<table><tbody>${lastRows.map(r => `<tr class="${r.team === myId() ? 'me' : ''}"><td class="mono">${r.pos}</td><td>${esc(team(r.team).short)}</td><td class="small dim">${r.lineup ? `${esc(lastName(r.lineup.p1))} · ${esc(lastName(r.lineup.p2))} · ${esc(f1t(r.lineup.t).name)}` : ''}</td><td class="r mono small dim">×${nf(r.mult, 2)}</td><td class="r mono"><b>${r.score}</b></td></tr>`).join('')}</tbody></table>` : `<div class="empty">Si parte il ${fmtD(LG.calendar[0].date, { day: 'numeric', month: 'long' })} in ${esc(LG.calendar[0].name)}</div>`}</div>
  </div>`;
  let stop = () => {};
  const here = () => (location.hash.replace(/^#\/?/, '').split(/[/?]/)[0]) === 'classifica';
  const show = async y => { stop(); for (const b of document.querySelectorAll('#yrs [data-year]')) b.setAttribute('aria-pressed', +b.dataset.year === +y); const RD = raceData(y); $('#s3note').textContent = 'Una linea per squadra, un puntino per ogni GP · la tua squadra è più spessa' + (RD && RD.note ? ' · ' + RD.note : ''); stop = await scene3d($('#s3d'), RD); if (!here()) stop(); };
  const def = gps.length || !LG.history ? LG.season : Math.max(...Object.keys(LG.history).map(Number));
  await show(def);
  $('#yrs').onclick = e => { const b = e.target.closest('[data-year]'); if (b) show(+b.dataset.year); };
  cleanup = () => stop();
}
// ---------- SQUADRE ----------
const lvBar = (c, l) => `<div class="lv ${c}">${[1, 2, 3, 4, 5, 6].map(i => `<i class="${i <= l ? 'f' : ''}"></i>`).join('')}</div>`;
async function squadre() {
  const st = standings();
  app.innerHTML = `<div class="head"><div><div class="kick">${LG.teams.length} squadre</div><h2>Squadre</h2></div></div>
  <div class="grid g3">${LG.teams.map(t => { const pos = st.indexOf(t) + 1; return `<a class="card team" href="#/squadra/${t.id}" style="--tc:${t.color}">
    <div class="head" style="margin-bottom:8px"><h3>${esc(t.name)}</h3><span class="chip">${pos}º</span></div>
    <div class="p">${t.points} <span class="small mute">pt</span></div>
    <div class="grid g3" style="gap:8px;margin-top:12px">${['M', 'A', 'T'].map(c => `<div><div class="small mute">${COMP[c]} ${nf(multVal(t.dev[c]), 2)}</div>${lvBar(c, t.dev[c])}</div>`).join('')}</div></a>`; }).join('')}</div>`;
}
async function squadra(id) {
  const t = team(id); if (!t) return squadre();
  const st = standings(), pos = st.indexOf(t) + 1;
  const hist = Object.keys(LG.lineups).map(Number).sort((a, b) => b - a).map(n => ({ n, l: LG.lineups[n][t.id] })).filter(x => x.l);
  const trophies = LG.albo.filter(a => a.winner === t.name);
  const puRows = Object.keys(t.pu || {}).map(k => `PU ${k}: ${t.pu[k]} usi`).join(' · ') || 'nessun utilizzo';
  app.innerHTML = `<div class="card" style="border-left:6px solid ${t.color}"><div class="kick">Squadra</div><h1 style="font-size:clamp(30px,5vw,48px);margin-top:6px">${esc(t.name)}</h1>
    <div class="grid g4 sec" style="margin-top:18px">
      <div class="kpi"><div class="l">Classifica</div><div class="n">${pos}º</div></div>
      <div class="kpi"><div class="l">Punti</div><div class="n">${t.points}</div></div>
      <div class="kpi"><div class="l">Trofei</div><div class="n">${trophies.length ? '🏆'.repeat(trophies.length) : '–'}</div><div class="small mute">${trophies.map(a => a.year).join(', ')}</div></div>
      <div class="kpi"><div class="l">Power unit</div><div class="small" style="margin-top:8px">${esc(puRows)}</div></div>
    </div>
    <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap"><a class="btn pri" href="#/pitwall?team=${t.id}">Pitwall di ${esc(t.short)}</a>${t.id !== myId() ? `<a class="btn" href="#/formazione?team=${t.id}">Inserisci formazione</a>` : '<a class="btn" href="#/formazione">La tua formazione</a>'}</div></div>
  <div class="grid g3 sec">${['M', 'A', 'T'].map(c => `<div class="card"><div class="head" style="margin-bottom:6px"><h3>${COMP[c]}</h3><span class="chip ${c}">liv. ${t.dev[c]} · ${nf(multVal(t.dev[c]), 2)}</span></div>${lvBar(c, t.dev[c])}</div>`).join('')}</div>
  <div class="grid g2 sec">
    <div class="card"><h3>Ultimi risultati</h3><div class="scroll" style="margin-top:10px">${t.history.length ? `<table><thead><tr><th>GP</th><th class="r">Punti</th><th class="r">Pos.</th><th class="r">Mondiale</th></tr></thead><tbody>${t.history.slice().reverse().map(h => `<tr><td><a href="#/gp/${h.n}">${h.n}. ${esc(LG.calendar[h.n - 1].name)}</a></td><td class="r mono">${h.score}</td><td class="r mono">${h.pos}º</td><td class="r mono">+${h.mpts}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Nessun GP corso</div>'}</div></div>
    <div class="card"><h3>Formazioni consegnate</h3><div class="scroll" style="margin-top:10px">${hist.length ? `<table><thead><tr><th>GP</th><th>Piloti</th><th>Scuderia</th><th class="r">PU</th></tr></thead><tbody>${hist.map(h => `<tr><td>${h.n}. ${esc(LG.calendar[h.n - 1].code)}</td><td>${h.l.hidden ? '🔒 invisibile' : esc(lastName(h.l.p1) + ' · ' + lastName(h.l.p2))}</td><td>${h.l.hidden ? '' : esc(f1t(h.l.t).name)}</td><td class="r mono">${h.l.pu || ''}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Nessuna formazione</div>'}</div></div>
  </div>
  <div class="card sec"><h3>Utilizzi</h3><div class="small mute" style="margin:4px 0 10px">Piloti massimo ${LG.rules.limD} gare, scuderie massimo ${LG.rules.limT}${t.blocked.length ? ` · bloccati al prossimo GP: ${t.blocked.map(nm).join(', ')}` : ''}</div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">${Object.keys(t.use).length ? Object.entries(t.use).sort((a, b) => b[1] - a[1]).map(([c, u]) => `<a class="chip" href="#/pilota/${esc(c)}" style="text-decoration:none">${esc(nm(c))} ${u}/${c in LG.f1teams ? LG.rules.limT : LG.rules.limD}</a>`).join('') : '<span class="mute">Ancora nessuno</span>'}</div></div>`;
}

// ---------- PILOTI E SCUDERIE ----------
const isTeamC = c => c in LG.f1teams;
const limOf = c => isTeamC(c) ? LG.rules.limT : LG.rules.limD;
function valSeries(c) { const V = LG.computed.valuesAt || {}; return Object.keys(V).map(Number).sort((a, b) => a - b).map(n => ({ n, v: isTeamC(c) ? V[n].teams[c] : V[n].drivers[c] })).filter(x => x.v != null); }
function ptsSeries(c) { const P = LG.computed.points || {}; return Object.keys(P).map(Number).sort((a, b) => a - b).map(n => ({ n, v: (isTeamC(c) ? P[n].teams : P[n].drivers)[c] ?? 0 })); }
function lineChart(arr, color) {
  if (arr.length < 2) return `<div class="empty small">Il grafico compare dopo il primo GP</div>`;
  const W = 600, H = 180, p = 28, vs = arr.map(x => x.v), lo = Math.min(...vs) - 1, hi = Math.max(...vs) + 1;
  const X = i => p + i * (W - 2 * p) / (arr.length - 1), Y = v => H - p - (v - lo) / (hi - lo || 1) * (H - 2 * p);
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Andamento del valore"><polyline fill="none" stroke="${color}" stroke-width="3" stroke-linejoin="round" points="${arr.map((x, i) => X(i).toFixed(1) + ',' + Y(x.v).toFixed(1)).join(' ')}"/>${arr.map((x, i) => `<circle cx="${X(i).toFixed(1)}" cy="${Y(x.v).toFixed(1)}" r="4" fill="${color}"><title>GP ${x.n}: ${nf(x.v)}</title></circle>`).join('')}<text x="${p}" y="16" fill="#8a93a6" font-size="12">${nf(hi - 1)}</text><text x="${p}" y="${H - 6}" fill="#8a93a6" font-size="12">${nf(lo + 1)}</text></svg>`;
}
function barChart(arr, color) {
  if (!arr.length) return `<div class="empty small">Nessun GP corso</div>`;
  const W = 600, H = 180, p = 22, mx = Math.max(1, ...arr.map(x => x.v)), bw = Math.min(46, (W - 2 * p) / arr.length);
  return `<svg viewBox="0 0 ${W} ${H}" style="width:100%;height:auto" role="img" aria-label="Punti per GP">${arr.map((x, i) => { const h = x.v / mx * (H - 2 * p); return `<rect x="${(p + i * bw + 2).toFixed(1)}" y="${(H - p - h).toFixed(1)}" width="${Math.max(2, bw - 4).toFixed(1)}" height="${h.toFixed(1)}" rx="3" fill="${color}"><title>${esc(LG.calendar[x.n - 1].name)}: ${x.v} punti</title></rect><text x="${(p + i * bw + bw / 2).toFixed(1)}" y="${H - 6}" fill="#8a93a6" font-size="11" text-anchor="middle">${esc(LG.calendar[x.n - 1].code)}</text>`; }).join('')}</svg>`;
}
async function piloti() {
  const row = c => { const vs = valSeries(c), ps = ptsSeries(c), now = valOf(c), d0 = vs.length ? now - vs[0].v : 0, tot = ps.reduce((a, x) => a + x.v, 0), color = isTeamC(c) ? f1t(c).color : f1t(LG.drivers[c].team).color;
    return `<tr><td><span class="dot" style="background:${color}"></span> <a href="#/pilota/${esc(c)}" style="font-weight:700;text-decoration:none">${esc(nm(c))}</a>${isTeamC(c) ? '' : ` <span class="small dim">${esc(f1t(LG.drivers[c].team).name)}</span>`}</td><td class="r mono"><b>${nf(now)}</b></td><td class="r mono small ${d0 > 0 ? 'up' : d0 < 0 ? 'down' : 'dim'}">${d0 ? (d0 > 0 ? '▲' : '▼') + nf(Math.abs(d0)) : '–'}</td><td class="r mono">${ps.length ? tot : '–'}</td><td class="r mono dim">${ps.length ? nf(tot / ps.length, 0) : '–'}</td></tr>`; };
  const head = `<thead><tr><th>Nome</th><th class="r">Valore</th><th class="r">Dall'inizio</th><th class="r">Punti</th><th class="r">Media</th></tr></thead>`;
  app.innerHTML = `<div class="head"><div><div class="kick">Mercato</div><h2>Piloti e scuderie</h2></div><span class="mute small">${esc(LG.values.note || '')}</span></div>
  <div class="grid g2"><div class="card scroll"><h3>Piloti</h3><table style="margin-top:8px">${head}<tbody>${Object.keys(LG.drivers).sort((a, b) => valOf(b) - valOf(a)).map(row).join('')}</tbody></table></div>
  <div class="card scroll"><h3>Scuderie</h3><table style="margin-top:8px">${head}<tbody>${Object.keys(LG.f1teams).sort((a, b) => valOf(b) - valOf(a)).map(row).join('')}</tbody></table></div></div>`;
}
async function pilota(code) {
  code = String(code || '').toUpperCase();
  if (!LG.drivers[code] && !isTeamC(code)) return piloti();
  const tm = isTeamC(code), color = tm ? f1t(code).color : f1t(LG.drivers[code].team).color;
  const vs = valSeries(code), ps = ptsSeries(code), tot = ps.reduce((a, x) => a + x.v, 0), lim = limOf(code);
  const used = Object.keys(LG.lineups).map(Number).sort((a, b) => b - a).flatMap(n => Object.entries(LG.lineups[n]).filter(([, l]) => !l.hidden && [l.p1, l.p2, l.t].includes(code)).map(([tid]) => ({ n, team: team(tid) })));
  const best = ps.length ? ps.reduce((a, b) => b.v > a.v ? b : a) : null;
  app.innerHTML = `<div class="card" style="border-left:6px solid ${color}"><div class="kick">${tm ? 'Scuderia' : esc(f1t(LG.drivers[code].team).name)}</div><h1 style="font-size:clamp(30px,5vw,48px);margin-top:6px">${esc(nm(code))}</h1>
    <div class="grid g4" style="margin-top:18px"><div class="kpi"><div class="l">Valore</div><div class="n">${nf(valOf(code))}</div><div class="small mute">crediti al prossimo GP</div></div>
    <div class="kpi"><div class="l">Punti stagione</div><div class="n">${ps.length ? tot : '–'}</div><div class="small mute">${ps.length ? `media ${nf(tot / ps.length, 0)} a GP` : 'nessun GP corso'}</div></div>
    <div class="kpi"><div class="l">GP migliore</div><div class="n">${best ? best.v : '–'}</div><div class="small mute">${best ? esc(LG.calendar[best.n - 1].name) : ''}</div></div>
    <div class="kpi"><div class="l">Schierato</div><div class="n">${used.length}</div><div class="small mute">volte nella lega</div></div></div></div>
  <div class="grid g2 sec"><div class="card"><h3>Valore GP per GP</h3>${lineChart(vs, color)}</div><div class="card"><h3>Punti base GP per GP</h3>${barChart(ps, color)}</div></div>
  <div class="grid g2 sec">
    <div class="card"><h3>Utilizzi per squadra</h3><div class="small mute" style="margin:4px 0 10px">Limite ${lim} gare a stagione</div><table><tbody>${LG.teams.map(t => { const u = t.use[code] || 0, bl = t.blocked.includes(code), fr = t.frozen[code] != null; return `<tr class="${t.id === ME ? 'me' : ''}"><td><span class="dot" style="background:${t.color}"></span> ${esc(t.name)}</td><td style="width:38%"><div class="bar"><i style="width:${u / lim * 100}%;background:${u >= lim ? 'var(--bad)' : t.color}"></i></div></td><td class="r mono">${u}/${lim}</td><td class="small">${u >= lim ? '<span class="bad">esaurito</span>' : bl ? '<span class="warn">bloccato al prossimo GP</span>' : fr ? '<span class="ok">in contratto</span>' : `<span class="dim">ne restano ${lim - u}</span>`}</td></tr>`; }).join('')}</tbody></table></div>
    <div class="card"><h3>Chi l'ha schierato</h3><div class="scroll" style="margin-top:10px">${used.length ? `<table><tbody>${used.map(x => `<tr><td class="mono dim">${x.n}</td><td>${esc(LG.calendar[x.n - 1].name)}</td><td><span class="dot" style="background:${x.team.color}"></span> ${esc(x.team.name)}</td><td class="r mono">${LG.computed.points[x.n] ? (tm ? LG.computed.points[x.n].teams : LG.computed.points[x.n].drivers)[code] ?? '' : ''}</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Nessuno ancora</div>'}</div><p class="note">Le formazioni invisibili compaiono dopo l'inizio delle qualifiche.</p></div>
  </div>`;
}

// ---------- ULTIMO GP ----------
async function ultimo(arg) {
  const last = LG.computed.last;
  const n = +arg || last;
  if (!n) { app.innerHTML = `<div class="head"><div><div class="kick">Ultimo GP</div><h2>Nessun GP corso</h2></div></div><div class="empty">La stagione ${LG.season} parte il ${fmtD(LG.calendar[0].date, { day: 'numeric', month: 'long' })} in ${esc(LG.calendar[0].name)}. Intanto puoi provare il <a href="#/pitwall">pitwall</a> sull'ultima gara 2026.</div>`; return; }
  const d = await api('/api/gp/' + n), g = LG.calendar[n - 1];
  const gpSel = `<select id="gpPick" style="width:auto">${Object.keys(LG.computed.days).map(k => `<option value="${k}" ${+k === n ? 'selected' : ''}>${k}. ${esc(LG.calendar[k - 1].name)}</option>`).join('')}</select>`;
  if (!d.available) { app.innerHTML = `<div class="head"><h2>${esc(g.name)}</h2>${gpSel}</div><div class="empty">Risultati non ancora disponibili</div>`; }
  else {
    const pts = c => d.detail[c] ? d.detail[c].tot : 0;
    app.innerHTML = `<div class="head"><div><div class="kick">GP ${n} · ${fmtD(g.date, { day: 'numeric', month: 'long' })}${d.provisional ? ' · provvisorio' : ''}</div><h2>${esc(g.name)}</h2></div>${gpSel}</div>
    <div class="card scroll"><table><thead><tr><th>Pos.</th><th>Squadra</th><th>Pilota 1</th><th>Pilota 2</th><th>Scuderia</th><th class="r">Base</th><th class="r">Molt.</th><th class="r">Punti</th><th class="r">Mondiale</th></tr></thead>
    <tbody>${d.rows.filter(r => r.score != null).map(r => `<tr class="${r.team === ME ? 'me' : ''}"><td class="mono">${r.pos}</td><td><span class="dot" style="background:${team(r.team).color}"></span> <b>${esc(r.name)}</b>${r.official ? ' <span class="chip">ufficiale</span>' : ''}</td>
      <td>${r.lineup ? `<a href="#/pilota/${esc(r.lineup.p1)}">${esc(lastName(r.lineup.p1))}</a> <span class="dim mono small">${pts(r.lineup.p1)}</span>` : ''}</td><td>${r.lineup ? `<a href="#/pilota/${esc(r.lineup.p2)}">${esc(lastName(r.lineup.p2))}</a> <span class="dim mono small">${pts(r.lineup.p2)}</span>` : ''}</td><td>${r.lineup ? `${esc(f1t(r.lineup.t).name)} <span class="dim mono small">${d.tp[r.lineup.t] ?? ''}</span>` : ''}</td>
      <td class="r mono">${r.base ?? ''}</td><td class="r mono">${nf(r.mult, 2)}</td><td class="r mono"><b>${r.score}</b></td><td class="r mono">+${r.mpts}</td></tr>`).join('')}</tbody></table></div>
    <div class="grid g3 sec">${[['Qualifica', d.quali.map(c => ({ c }))], ['Griglia', d.grid.map(c => ({ c }))], ['Gara', d.race]].map(([h, arr]) => `<div class="card"><h3>${h}</h3><ol class="small" style="margin:10px 0 0;padding-left:22px;columns:2">${arr.map(x => `<li>${esc(x.c)}${x.st && x.st !== 'ok' ? ` <span class="bad">${x.st.toUpperCase()}</span>` : ''}</li>`).join('')}</ol></div>`).join('')}</div>`;
  }
  const s = $('#gpPick'); if (s) s.onchange = () => { location.hash = '#/gp/' + s.value; };
}

// ---------- SVILUPPI ----------
// ---------- SCHIERA FORMAZIONE ----------
// =====================================================================
// IMPERIUM: calcoli personali (proiezione PU, moltiplicatori, finanze, ottimizzatore)
// =====================================================================
const myId = () => (LG.me && LG.me.team) || ME;
const myTeam = () => team(myId());
const myLineup = n => (LG.lineups[n] || {})[myId()] || null;
const isDone = n => !!LG.computed.days[n];
const devLv = n => (LG.computed.myProj || [])[n - 1] || { M: 0, A: 0, T: 0 };
const devAt = n => { const g = LG.calendar[n - 1]; return !g || g.comp === '-' ? 1 : LG.rules.val[devLv(n)[g.comp]]; };
const weekMon = w => new Date(Date.parse(LG.devStart + 'T00:00:00Z') + (w - 1) * 7 * 864e5);
const fmtW = w => weekMon(w).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' });
const friBefore = w => new Date(weekMon(w).getTime() - 3 * 864e5);
const credit = c => { const t = myTeam(); return t.frozen[c] != null ? t.frozen[c] : valOf(c); };
const salary = (c, v) => c in LG.f1teams ? Math.floor(v / 24 * 100) / 100 : 0.5 + Math.floor(v / 24 * 10) / 10;
const PRIZE = [3, 2, 1, 0.5, 0.25];
function myBase() { let s = 340 * 3, c = 3, real = 0; for (const n in LG.computed.days) { const r = LG.computed.days[n].find(x => x.team === myId()); if (r && r.base) { s += r.base; c++; real++; } } return { B: s / c, real }; }
async function saveMe(body, msg) { try { await api('/api/me', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (msg) toast(msg); await league(true); PJ = null; route(); } catch (e) { toast('⚠ ' + esc(e.message)); } }

// --- proiezione delle power unit: programmazione dinamica su tutta la stagione ---
let PJ = null, PJkey = '';
function puProj() {
  const key = JSON.stringify([LG.me, LG.lineups, LG.computed.myProj, Object.keys(LG.computed.days)]);
  if (PJ && PJkey === key) return PJ;
  const C = LG.calendar, N = C.length, K = (LG.me && LG.me.puMax) || LG.rules.puMax, pins = (LG.me && LG.me.puPins) || {}, P = { pen: 18, fin: 2, alpha: 2, ...((LG.me && LG.me.proj) || {}) }, ab = myBase(), DEG = LG.rules.deg;
  const fixed = C.map(g => { const l = myLineup(g.n); return l && l.pu ? +l.pu : 0; });
  const m = C.map(g => devAt(g.n));
  const rel = C.map((g, i) => { if (g.comp === '-') return 1; const lv = devLv(g.n); const avg = ['A', 'M', 'T'].reduce((a, c) => a + LG.rules.val[lv[c]], 0) / 3; return m[i] / avg; });
  const w = C.map((g, i) => Math.pow(rel[i], P.alpha) * (i >= N - 4 ? P.fin : 1));
  const PW = [1, 11, 121, 1331, 14641];
  const solve = usePins => { const memo = new Map();
    const f = (i, code) => { if (i === N) return { c: 0, raw: 0, deg: 0, pen: 0, k: 0 }; const key = i * 161051 + code, hit = memo.get(key); if (hit) return hit;
      const forced = fixed[i] || (usePins ? +pins[C[i].n] || 0 : 0); let best = { c: Infinity };
      for (let k = 1; k <= K; k++) { if (forced && k !== forced) continue; const x = Math.floor(code / PW[k - 1]) % 11; if (x >= 10) continue;
        if (!fixed[i] && x === 0 && k > 1 && Math.floor(code / PW[k - 2]) % 11 === 0) continue;
        const r = f(i + 1, code + PW[k - 1]); if (!isFinite(r.c)) continue;
        const dl = ab.B * DEG[x], pn = x === 0 && k >= 4 ? P.pen : 0, c = (dl + pn) * w[i] + r.c, raw = dl + pn + r.raw;
        if (c < best.c - 1e-9 || (Math.abs(c - best.c) < 1e-9 && raw < best.raw - 1e-9)) best = { c, raw, deg: dl + r.deg, pen: pn + r.pen, k }; }
      memo.set(key, best); return best; };
    const root = f(0, 0); if (!isFinite(root.c)) return null;
    const plan = []; let code = 0; for (let i = 0; i < N; i++) { const b = f(i, code); plan.push(b.k); code += PW[b.k - 1]; }
    return { plan, cost: root.raw, deg: root.deg, pen: root.pen }; };
  let res = solve(true), pinErr = false;
  if (!res && Object.keys(pins).length) { res = solve(false); pinErr = true; }
  if (!res) res = { plan: C.map((g, i) => fixed[i] || 1), cost: NaN, deg: NaN, pen: NaN };
  PJ = { ...res, w, m, rel, B: ab.B, real: ab.real, pinErr, fixed, P, K }; PJkey = key; return PJ;
}
const puFor = n => { const l = myLineup(n); return l && l.pu ? +l.pu : puProj().plan[n - 1] || 1; };
function puUsesBefore(n) { const u = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }; for (const g of LG.calendar) { if (g.n >= n) break; u[puFor(g.n)]++; } return u; }
function multFor(n, pu) { const k = pu || puFor(n), used = puUsesBefore(n)[k], deg = LG.rules.deg[Math.min(used, 9)], dev = devAt(n); return { dev, deg, k, use: used + 1, mult: +(dev - deg).toFixed(2) }; }

// --- finanze di Imperium ---
function myLedger() {
  const rows = [], me = myId(), L = LG.rules;
  const puSeen = new Set();
  for (const g of LG.calendar) {
    const l = myLineup(g.n);
    if (l && l.pu) { if (+l.pu > L.puFree && !puSeen.has(+l.pu)) rows.push({ n: g.n, lab: `Acquisto power unit ${l.pu}`, a: -L.puCost, auto: 1 }); puSeen.add(+l.pu); }
    if (!l || !isDone(g.n)) continue;
    let cr = 0, sal = 0; for (const c of [l.p1, l.p2, l.t]) { const v = l.vals && l.vals[c] != null ? +l.vals[c] : valOf(c); cr += v; sal += salary(c, v); }
    rows.push({ n: g.n, lab: 'Stipendi', a: -+sal.toFixed(2), auto: 1 });
    const sav = Math.min(5, Math.max(0, (L.cap - cr) / 2)); if (sav > 0) rows.push({ n: g.n, lab: 'Risparmio crediti', a: +sav.toFixed(2), auto: 1 });
    if (cr > L.cap + 1e-9) { const x = cr - L.cap; rows.push({ n: g.n, lab: 'Multa sforamento tetto', a: -(x <= 0.5 ? 2 : x <= 1 ? 5 : 10), auto: 1 }); }
    const day = LG.computed.days[g.n].find(r => r.team === me); if (day && day.pos <= 5) rows.push({ n: g.n, lab: `Premio ${day.pos}º di giornata`, a: PRIZE[day.pos - 1], auto: 1 });
    const ex = (LG.results || {})[g.n] || {};
    if (+ex.pole === me) rows.push({ n: g.n, lab: 'Pole della lega', a: 1, auto: 1 });
    const dnf = (LG.computed.points[g.n] || {}).dnf || [];
    for (const [k, c] of [['dnf1', l.p1], ['dnf2', l.p2]]) if (dnf.includes(c)) { const v = ex.repairs && ex.repairs[k] != null ? +ex.repairs[k] : 0.25; rows.push({ n: g.n, lab: `Riparazione ${lastName(c)} (${v >= 0.75 ? 'incidente' : 'affidabilità'})`, a: -v, auto: 1, rep: k }); }
  }
  for (const v of LG.computed.myViol || []) if (v.why === 'contratto rotto') rows.push({ n: v.n, lab: `Penale rottura contratto ${nm(v.c)}`, a: -4, auto: 1 });
  for (const p of (LG.me && LG.me.plan) || []) if (p.status === 'sent' || p.status === 'done') { const g = LG.calendar.find(x => weekOf(x) >= p.s) || LG.calendar[LG.calendar.length - 1]; rows.push({ n: g.n, lab: `Sviluppo: ${p.lab}`, a: -p.cost, auto: 1 }); }
  for (const d of LG.developments) if (+d.team === myId()) rows.push({ n: 0, lab: `Sviluppo consegnato il ${fmtD(d.date)}`, a: -d.cost, auto: 1 });
  for (const x of (LG.me && LG.me.ledger) || []) rows.push({ n: x.n, lab: x.lab, a: x.a, id: x.id });
  return rows.sort((a, b) => a.n - b.n || (a.auto ? 0 : 1) - (b.auto ? 0 : 1));
}
const weekOf = g => Math.floor((Date.parse(g.date + 'T12:00:00Z') - Date.parse(LG.devStart + 'T00:00:00Z')) / (7 * 864e5)) + 1;
function finance() {
  const rows = myLedger(), bal = LG.rules.budget + rows.reduce((s, r) => s + r.a, 0);
  const left = LG.calendar.filter(g => !isDone(g.n)).length;
  const doneSal = rows.filter(r => r.lab === 'Stipendi'); const avgSal = doneSal.length ? -doneSal.reduce((s, r) => s + r.a, 0) / doneSal.length : 3.3;
  const doneSav = rows.filter(r => r.lab === 'Risparmio crediti'); const avgSav = doneSav.length ? doneSav.reduce((s, r) => s + r.a, 0) / Math.max(1, doneSal.length) : 0.5;
  const planLeft = ((LG.me && LG.me.plan) || []).filter(p => p.status === 'planned').reduce((s, p) => s + p.cost, 0);
  const pj = puProj(), bought = new Set(LG.calendar.map(g => myLineup(g.n)).filter(Boolean).map(l => +l.pu));
  const puLeft = [...new Set(pj.plan)].filter(k => k > LG.rules.puFree && !bought.has(k)).length * LG.rules.puCost;
  const end = bal - left * (avgSal - avgSav) - planLeft - puLeft;
  return { rows, bal, end, left, avgSal, avgSav, planLeft, puLeft };
}

// --- ottimizzatore: simulazione Monte Carlo sull'ordine di passo ---
let PERF = null, PERFt = 0;
async function perfData(wait) { if (!PERF || PERF.pending || Date.now() - PERFt > 600e3) { try { PERF = await api('/api/perf'); PERFt = Date.now(); } catch { PERF = { pending: true }; } } return PERF; }
const perfReady = () => PERF && !PERF.pending && PERF.gp;
let PACE = {};
async function paceFor(n) { if (!PACE[n] || Date.now() - PACE[n].t > 300e3) { try { PACE[n] = { t: Date.now(), ...(await api('/api/pace?gp=' + n)) }; } catch { PACE[n] = { t: Date.now(), order: [] }; } } return PACE[n]; }
function paceOrder(pc) { const codes = Object.keys(LG.drivers); const o = (pc.order || []).filter(c => codes.includes(c)); return o.concat(codes.filter(c => !o.includes(c)).sort((a, b) => valOf(b) - valOf(a))); }
function rng(seed) { return () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
let OPT = null;
// valore atteso di ogni pilota/scuderia in ogni GP rimasto (per il costo opportunità degli utilizzi)
function seasonValues(n) {
  const out = { d: {}, t: {} }, codes = Object.keys(LG.drivers), teams = Object.keys(LG.f1teams);
  for (const g of LG.calendar) {
    if (g.n < n) continue;
    const gap = perfReady() ? PERF.gp[g.n].drivers : Object.fromEntries(codes.map(c => [c, -valOf(c) / 10]));
    const order = codes.slice().sort((a, b) => gap[a] - gap[b]), r = {}; order.forEach((c, i) => { r[c] = i + 1; });
    const mu = multFor(g.n).mult;
    const dv = {}; for (const c of codes) dv[c] = (155 - 5 * r[c]) * 0.94 * mu;
    const tv = {}; for (const t of teams) tv[t] = codes.filter(c => LG.drivers[c].team === t).reduce((s, c) => s + (93 - 3 * r[c]) * 0.94 * mu, 0);
    const base = (obj, k) => Object.values(obj).sort((a, b) => b - a)[k - 1] || 0, bd = base(dv, 8), bt = base(tv, 4);
    for (const c of codes) (out.d[c] = out.d[c] || {})[g.n] = dv[c] - bd;
    for (const t of teams) (out.t[t] = out.t[t] || {})[g.n] = tv[t] - bt;
  }
  return out;
}
const futConf = k => 0.45 + 0.55 * Math.exp(-k / 7); // 1 a breve, scende verso 0,45 oltre ~20 gare
// quanto "costa" usare c adesso: il valore del suo utilizzo futuro che si perde
function shadowOf(c, n, SV) {
  const isT = c in LG.f1teams, lim = isT ? LG.rules.limT : LG.rules.limD, used = myTeam().use[c] || 0, U = lim - used - 1;
  const row = (isT ? SV.t : SV.d)[c] || {}, now = row[n] || 0;
  // più la gara è lontana, meno ci fidiamo di chi andrà forte (aggiornamenti, salti di qualità): il valore futuro di un utilizzo si sconta
  const fut = Object.keys(row).map(Number).filter(g => g > n).map(g => ({ g, v: row[g] * futConf(g - n) })).filter(x => x.v > 0).sort((a, b) => b.v - a.v);
  if (U < 0) return { cost: 0, now, fut };
  const lost = fut[U];
  return { cost: lost ? lost.v : 0, at: lost ? lost.g : null, now, best: fut.slice(0, U + 1), fut };
}
const KAPPA = 0.8;
function optimize(n, pc, pu) {
  const codes = Object.keys(LG.drivers), model = perfReady() ? PERF.gp[n].drivers : null;
  const fp = pc.gap || null;
  const m = {};
  if (model) for (const c of codes) m[c] = fp && fp[c] != null ? 0.6 * model[c] + 0.4 * Math.min(fp[c], 4) : model[c];
  else { paceOrder(pc).forEach((c, i) => { m[c] = i * 0.15; }); }
  const all = codes.slice().sort((a, b) => m[a] - m[b]);
  const mode = localStorage.getItem('ff1mode') || 'season';
  const key = JSON.stringify([n, m, pu, mode, LG.computed.values, myTeam().use, myTeam().frozen, PJkey]);
  if (OPT && OPT.key === key) return OPT;
  const N = 3000, R = rng(1234 + n);
  const g = () => { let u = 0; while (!u) u = R(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * R()); };
  const P = {}, T = {}; for (const c of codes) P[c] = new Float32Array(N); for (const t in LG.f1teams) T[t] = new Float32Array(N);
  for (let s = 0; s < N; s++) {
    const Q = {}; codes.map(c => [c, m[c] + g() * 0.30]).sort((a, b) => a[1] - b[1]).forEach((x, i) => { Q[x[0]] = i + 1; });
    const F = {}; codes.map(c => [c, (R() < 0.06 ? 100 : 0) + m[c] + g() * 0.55]).sort((a, b) => a[1] - b[1]).forEach((x, i) => { F[x[0]] = i + 1; });
    for (const c of codes) { const q = Q[c], f = F[c]; P[c][s] = 52 - 2 * q + 103 - 3 * f + 3 * Math.max(0, q - f); const t = LG.drivers[c].team; if (T[t]) T[t][s] += 31 - q + 62 - 2 * f; }
  }
  const me = myTeam(), mu = multFor(n, pu), SV = seasonValues(n), sh = {};
  for (const c of [...codes, ...Object.keys(LG.f1teams)]) sh[c] = shadowOf(c, n, SV);
  const okD = codes.filter(c => !me.blocked.includes(c) && (me.use[c] || 0) < LG.rules.limD), okT = Object.keys(LG.f1teams).filter(t => !me.blocked.includes(t) && (me.use[t] || 0) < LG.rules.limT);
  const res = [];
  for (let i = 0; i < okD.length; i++) for (let j = i + 1; j < okD.length; j++) for (const t of okT) {
    const a = okD[i], b = okD[j], cr = credit(a) + credit(b) + credit(t); if (cr > LG.rules.cap + 1e-9) continue;
    let sum = 0; for (let s = 0; s < N; s++) sum += P[a][s] + P[b][s] + T[t][s];
    const mean = sum / N * mu.mult, cost = KAPPA * (sh[a].cost + sh[b].cost + sh[t].cost);
    res.push({ a, b, t, cr, mean, cost, season: mean - cost });
  }
  res.sort((x, y) => mode === 'season' ? y.season - x.season : y.mean - x.mean);
  const buf = new Float32Array(N);
  for (const r of res.slice(0, 40)) { for (let s = 0; s < N; s++) buf[s] = (P[r.a][s] + P[r.b][s] + T[r.t][s]) * mu.mult; const srt = Array.from(buf).sort((x, y) => x - y); r.p10 = srt[Math.floor(N * .1)]; r.p90 = srt[Math.floor(N * .9)]; }
  OPT = { key, n, res, mu, P, T, N, all, sh, mode, model: !!model, fp: !!fp, bestP10: res.length ? Math.max(...res.slice(0, 40).map(r => r.p10)) : 0 };
  return OPT;
}
function comboStats(a, b, t, mult) { const O = OPT; if (!O || !O.P[a] || !O.P[b] || !O.T[t]) return null; const buf = new Float32Array(O.N); let s = 0; for (let k = 0; k < O.N; k++) { const v = (O.P[a][k] + O.P[b][k] + O.T[t][k]) * mult; buf[k] = v; s += v; } const srt = Array.from(buf).sort((x, y) => x - y); return { mean: s / O.N, p10: srt[Math.floor(O.N * .1)], p90: srt[Math.floor(O.N * .9)] }; }
function prosCons(r, i) {
  const O = OPT, me = myTeam(), pro = [], con = [], pr = c => O.all.indexOf(c) + 1, top = O.res[0];
  const ss = O.mode === 'season' && r.season != null;
  if (i === 0) pro.push(ss ? 'La migliore per la stagione: tanti punti senza sprecare utilizzi' : 'Media più alta di tutte le combinazioni legali'); else if (top) { const d = Math.round(ss ? top.season - r.season : top.mean - r.mean); if (d > 0) con.push(`${d} ${d === 1 ? 'punto' : 'punti'}${ss ? ' di stagione' : ''} sotto la migliore${ss ? '' : ' in media'}`); }
  if (r.p10 != null) { if (r.p10 >= O.bestP10 - 3) pro.push('Tra le più solide nello scenario peggiore'); else if (r.p10 < O.bestP10 - 15) con.push('Più esposta a una giornata storta'); }
  const left = LG.rules.cap - r.cr; if (left >= 2) pro.push(`Avanzano ${nf(left)} crediti: +${nf(Math.min(5, left / 2), 2)} mln`); else if (left < 0.3 && left >= 0) con.push('Margine crediti quasi nullo');
  const ta = LG.drivers[r.a].team, tb = LG.drivers[r.b].team;
  if (ta === tb) con.push(`Stessa macchina (${f1t(ta).name}): un problema le colpisce entrambe`); else pro.push('Piloti di squadre diverse: rischio diviso');
  if (ta === r.t || tb === r.t) con.push(`Pilota e scuderia ${f1t(r.t).name} legati: un guasto pesa doppio`);
  for (const c of [r.a, r.b]) { if (pr(c) <= 4) pro.push(`${lastName(c)} tra i più veloci (${pr(c)}º nel passo)`); if (pr(c) >= 17) con.push(`${lastName(c)} di coda (${pr(c)}º nel passo)`); if ((me.use[c] || 0) === LG.rules.limD - 1) con.push(`Ultimo utilizzo di ${lastName(c)}`); }
  if ((me.use[r.t] || 0) === LG.rules.limT - 1) con.push(`Ultimo utilizzo di ${f1t(r.t).name}`);
  for (const c of [r.a, r.b, r.t]) if (me.frozen[c] != null && me.frozen[c] < valOf(c) - 0.05) pro.push(`${nm(c)} a valore congelato (${nf(me.frozen[c])} invece di ${nf(valOf(c))})`);
  const brk = Object.keys(me.frozen).filter(c => ![r.a, r.b, r.t].includes(c)); if (brk.length) con.push(`Rompe il contratto di ${brk.map(nm).join(', ')}: 4 mln ciascuno`);
  // pista: punti forti e deboli delle macchine scelte
  const notes = perfReady() ? PERF.gp[O.n].notes : {};
  for (const t of new Set([LG.drivers[r.a].team, LG.drivers[r.b].team, r.t])) { const x = notes[t]; if (x) (x.fit < 0 ? pro : con).unshift(x.text); }
  // utilizzi: conviene usarlo adesso o tenerlo per dopo?
  for (const c of [r.a, r.b, r.t]) { const s = O.sh[c]; if (!s) continue;
    if (s.cost * KAPPA >= 3 && s.at) con.push(`Usare ${nm(c)} qui costa ≈${nf(s.cost * KAPPA, 0)} punti di stagione: il suo utilizzo rende di più in ${LG.calendar[s.at - 1].name} (stima scontata: più è lontana, meno è sicura)`);
    else if (s.now > 5 && s.cost === 0 && s.fut.length) pro.push(`${nm(c)}: questo è tra i suoi GP migliori rimasti, l'utilizzo è ben speso`); }
  return { pro: pro.slice(0, 5), con: con.slice(0, 6) };
}

// =====================================================================
// DASHBOARD
// =====================================================================
async function dashboard() {
  const g = nextGP(), n = g.n, me = myTeam(), st = standings(), pos = st.indexOf(me) + 1, lead = st[0];
  const mu = multFor(n), l = myLineup(n), fin = finance(), pj = puProj();
  const plan = ((LG.me && LG.me.plan) || []).filter(p => p.status === 'planned').sort((a, b) => a.s - b.s)[0];
  const alerts = [];
  if (!l) alerts.push(['warn', `Formazione del GP ${n} non ancora salvata`]);
  for (const c of me.blocked) alerts.push(['warn', `${nm(c)} è bloccato al prossimo GP (fine contratto)`]);
  for (const [c, u] of Object.entries(me.use)) { const lim = c in LG.f1teams ? LG.rules.limT : LG.rules.limD; if (u === lim - 1) alerts.push(['', `Ultimo utilizzo rimasto per ${nm(c)}`]); if (u >= lim) alerts.push(['bad', `${nm(c)} ha finito gli utilizzi`]); }
  for (const c of Object.keys(me.frozen)) alerts.push(['ok', `${nm(c)} in contratto a ${nf(me.frozen[c])} crediti`]);
  if (plan) { const dl = friBefore(plan.s); const days = Math.ceil((dl - Date.now()) / 864e5); if (days <= 7) alerts.push([days < 0 ? 'bad' : 'warn', `Sviluppo «${plan.lab}» da comunicare entro venerdì ${dl.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}${days < 0 ? ' (scaduto)' : ''}`]); }
  if (mu.use === 1 && mu.k >= 4) alerts.push(['warn', `Al GP ${n} monti la PU ${mu.k}: 5 posizioni di penalità in qualifica${mu.k > LG.rules.puFree ? ` e ${LG.rules.puCost} mln` : ''}`]);
  if (LG.values.note) alerts.push(['', LG.values.note]);
  // mercato: chi è salito o sceso di più nell'ultimo aggiornamento
  const V = LG.computed.valuesAt || {}, ks = Object.keys(V).map(Number).sort((a, b) => a - b), prev = ks.length > 1 ? V[ks[ks.length - 2]] : null;
  const moves = prev ? [...Object.keys(LG.drivers), ...Object.keys(LG.f1teams)].map(c => [c, valOf(c) - ((c in LG.f1teams ? prev.teams : prev.drivers)[c] ?? valOf(c))]).filter(x => Math.abs(x[1]) > 0.04).sort((a, b) => Math.abs(b[1]) - Math.abs(a[1])).slice(0, 8) : [];
  const topVal = [...Object.keys(LG.drivers)].sort((a, b) => valOf(b) - valOf(a)).slice(0, 6);
  const rivals = LG.lineups[n] || {}, lastN = LG.computed.last, lastRows = lastN ? LG.computed.days[lastN] : null;
  app.innerHTML = `
  <section class="hero">
    <div class="card next">
      <div class="kick">Prossimo GP · round ${n}/${LG.calendar.length}</div>
      <h1 style="margin:8px 0 10px">${esc(g.name)}</h1>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${compChip(g.comp, g.assumed)}${g.sprint ? '<span class="chip">Sprint</span>' : ''}<span class="mute">${fmtD(g.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
      <div class="grid g3" style="margin-top:18px;gap:10px">
        <div class="kpi"><div class="l">Moltiplicatore</div><div class="n">${nf(mu.mult, 2)}</div><div class="small mute">sviluppo ${nf(mu.dev, 2)} · PU ${mu.k} ${mu.use}º uso</div></div>
        <div class="kpi" style="grid-column:span 2"><div class="l">La tua formazione</div><div style="font:900 22px/1.2 var(--font);margin-top:4px">${l ? `${esc(lastName(l.p1))} · ${esc(lastName(l.p2))} · ${esc(f1t(l.t).name)}` : '<span class="warn">da scegliere</span>'}</div><div class="small mute">${l ? `${nf(l.cred)} crediti · PU ${l.pu}` : 'apri Formazione per la migliore combinazione'}</div></div>
      </div>
      <div class="small mute" style="margin-top:14px">Consegna entro</div>${countdownHTML(LG.computed.deadline)}
      <div style="display:flex;gap:10px;margin-top:18px;flex-wrap:wrap"><a class="btn pri" href="#/formazione">${l ? 'Rivedi la formazione' : 'Scegli la formazione'}</a><a class="btn" href="#/pitwall">Pitwall</a></div>
    </div>
    <div class="card">
      <div class="head"><h3>Mondiale</h3><a class="small mute" href="#/classifica">Completo →</a></div>
      <table><tbody>${st.map((t, i) => `<tr class="${t.id === me.id ? 'me' : ''}"><td class="mono dim">${i + 1}</td><td><span class="dot" style="background:${t.color}"></span> <a href="#/squadra/${t.id}" style="text-decoration:none;font-weight:700">${esc(t.name)}</a></td><td class="r mono"><b>${t.points}</b></td><td class="r mono small dim">${i ? t.points - lead.points : ''}</td></tr>`).join('')}</tbody></table>
    </div>
  </section>
  <section class="grid g4 sec">
    <a class="card kpi" href="#/classifica" style="text-decoration:none"><div class="l">Classifica</div><div class="n">${pos}º</div><div class="small mute">${me.points} punti${pos > 1 ? ` · ${lead.points - me.points} dal primo` : ' · in testa'}</div></a>
    <a class="card kpi" href="#/finanze" style="text-decoration:none"><div class="l">Budget</div><div class="n">${nf(fin.bal, 1)}<span class="small mute"> mln</span></div><div class="small mute">a fine stagione ≈ ${nf(fin.end, 1)} mln</div></a>
    <a class="card kpi" href="#/sviluppi" style="text-decoration:none"><div class="l">Prossimo sviluppo</div><div style="font:900 20px/1.15 var(--font);margin-top:6px">${plan ? esc(plan.lab) : 'piano completato'}</div><div class="small mute">${plan ? `comunicare entro ${friBefore(plan.s).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })} · ${nf(plan.cost, 1)} mln` : ''}</div></a>
    <a class="card kpi" href="#/motori" style="text-decoration:none"><div class="l">Power unit</div><div class="n">PU ${mu.k}</div><div class="small mute">${mu.use}º utilizzo · degrado −${nf(mu.deg, 2)} · stagione −${isFinite(pj.cost) ? nf(pj.cost, 0) : '–'} pt</div></a>
  </section>
  <section class="grid g2 sec">
    <div class="card"><div class="head"><h3>Avvisi</h3></div><ul style="margin:0;padding-left:18px">${alerts.length ? alerts.map(a => `<li style="margin:6px 0" class="${a[0]}">${esc(a[1])}</li>`).join('') : '<li class="mute">Tutto in ordine</li>'}</ul></div>
    <div class="card"><div class="head"><h3>Avversari · GP ${n}</h3><a class="small mute" href="#/formazione">Inserisci formazioni →</a></div>
      <table><tbody>${LG.teams.filter(t => t.id !== me.id).map(t => { const x = rivals[t.id]; const lr = lastRows && lastRows.find(r => r.team === t.id); return `<tr><td><span class="dot" style="background:${t.color}"></span> <a href="#/squadra/${t.id}" style="text-decoration:none">${esc(t.short)}</a></td><td>${x ? `${esc(lastName(x.p1))} · ${esc(lastName(x.p2))} · ${esc(f1t(x.t).name)}` : '<span class="dim">–</span>'}</td><td class="r small dim">${lr && lr.lineup ? `ultimo: ${esc(lr.lineup.p1)} ${esc(lr.lineup.p2)} ${esc(lr.lineup.t)}` : ''}</td></tr>`; }).join('')}</tbody></table></div>
  </section>
  <section class="grid g2 sec">
    <div class="card"><div class="head"><h3>Mercato · valori più alti</h3><a class="small mute" href="#/piloti">Tutti →</a></div><table><tbody>${topVal.map(c => `<tr><td><span class="dot" style="background:${f1t(LG.drivers[c].team).color}"></span> <a href="#/pilota/${c}" style="text-decoration:none;font-weight:700">${esc(drvName(c))}</a></td><td class="r mono"><b>${nf(valOf(c))}</b></td><td class="r small dim">${(myTeam().use[c] || 0)}/${LG.rules.limD} tuoi usi</td></tr>`).join('')}</tbody></table></div>
    <div class="card"><div class="head"><h3>Mercato · ultime variazioni</h3></div>${moves.length ? `<table><tbody>${moves.map(([c, d]) => `<tr><td><a href="#/pilota/${c}" style="text-decoration:none">${esc(nm(c))}</a></td><td class="r mono">${nf(valOf(c))}</td><td class="r mono ${d > 0 ? 'up' : 'down'}">${d > 0 ? '▲' : '▼'}${nf(Math.abs(d))}</td></tr>`).join('')}</tbody></table>` : '<div class="empty small">Le variazioni compaiono dopo il primo GP</div>'}</div>
  </section>`;
  tickCountdowns();
}

// =====================================================================
// FORMAZIONE: costruttore, ottimizzatore, formazioni degli avversari
// =====================================================================
const BLD = { n: null, p: [], t: null, c: {}, pu: 0 };
async function formazione(_, q) {
  const g = nextGP(), n = g.n, me = myTeam();
  if (BLD.n !== n) { const l = myLineup(n); BLD.n = n; BLD.p = l ? [l.p1, l.p2] : []; BLD.t = l ? l.t : null; BLD.c = l ? { [l.p1]: l.c1 || 1, [l.p2]: l.c2 || 1, [l.t]: l.ct || 1 } : {}; BLD.pu = l ? +l.pu : 0; }
  app.innerHTML = '<div class="empty"><span class="spin"></span> Simulo le combinazioni e leggo le prestazioni delle macchine…</div>';
  const [pc] = await Promise.all([paceFor(n), perfData()]);
  const pu = BLD.pu || puFor(n);
  const O = optimize(n, pc, pu);
  const sel = +(q.get('team') || 0);
  app.innerHTML = `<div class="head"><div><div class="kick">GP ${n} · ${esc(g.name)} · ${fmtD(g.date, { day: 'numeric', month: 'long' })}</div><h2>Formazione</h2></div><div style="display:flex;gap:8px;flex-wrap:wrap">${compChip(g.comp, g.assumed)}<span class="chip">Passo: ${O.model ? `modello su ${PERF.races} gare${O.fp ? ' + ' + esc(pc.source) : ''}` : pc.source ? esc(pc.source) : 'ordine dei valori'}</span></div></div>
  <div class="card" style="padding:12px 14px;margin-bottom:14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><span class="small mute">Ordina i consigli</span><button class="chipbtn" data-mode="season" aria-pressed="${O.mode === 'season'}">Per la stagione</button><button class="chipbtn" data-mode="gp" aria-pressed="${O.mode !== 'season'}">Solo questo GP</button><span class="small mute">${O.mode === 'season' ? 'Toglie ai punti attesi il valore degli utilizzi che sprechi: un pilota forte usato dove rende poco costa i punti che farebbe più avanti.' : 'Massimizza solo i punti di questo GP.'}${O.model ? '' : ' Il modello di prestazioni è ancora in calcolo: per ora uso i valori.'}</span><a class="small" href="#/prestazioni" style="margin-left:auto">Come vanno le macchine →</a></div>
  <div class="card" id="bld"><div class="head"><div><h3>La tua formazione</h3><div class="small mute" id="bSub"></div></div><div style="display:flex;gap:8px"><button class="btn" id="bClear">Svuota</button><button class="btn pri" id="bSave">Salva formazione</button></div></div>
    <div class="slots" id="bSlots"></div><div class="grid g4" id="bStats" style="margin-top:12px"></div><div class="pc" id="bPc"></div>
    <div class="sec" style="margin-top:18px"><div class="small mute" style="margin-bottom:6px">Piloti dal più veloce · il numero è il valore in crediti</div><div class="pick" id="pickD"></div><div class="small mute" style="margin:14px 0 6px">Scuderie</div><div class="pick" id="pickT"></div></div></div>
  <h3 class="sec" style="margin-bottom:12px">Le migliori combinazioni legali <span class="small mute">· ${O.res.length} possibili · simulazione di 3000 gare</span></h3>
  <div class="grid g2" id="fList">${O.res.slice(0, 8).map((r, i) => { const pcn = prosCons(r, i); return `<div class="card"><div class="head" style="margin-bottom:6px"><div><div class="small mute">${i + 1}ª</div><div style="font:900 20px/1.2 var(--font)">${esc(lastName(r.a))} · ${esc(lastName(r.b))} · ${esc(f1t(r.t).name)}</div><div class="small mute">${nf(r.cr)} crediti · 10% peggiore ${nf(r.p10, 0)} · utilizzi −${nf(r.cost, 0)}</div></div><div class="r"><div class="mono" style="font-size:26px;font-weight:700" title="punti attesi in questo GP">${nf(r.mean, 0)}</div><div class="small mute">stagione ${nf(r.season, 0)}</div><button class="btn" data-use="${r.a},${r.b},${r.t}" style="min-height:36px">Prova</button></div></div><div class="pc"><div><b class="ok">Pro</b><ul>${pcn.pro.map(x => `<li>${esc(x)}</li>`).join('')}</ul></div><div><b class="bad">Contro</b><ul>${pcn.con.map(x => `<li>${esc(x)}</li>`).join('') || '<li>–</li>'}</ul></div></div></div>`; }).join('') || '<div class="empty">Nessuna combinazione legale sotto i 62 crediti</div>'}</div>
  <div class="card sec"><div class="head"><h3>Formazioni degli avversari</h3><span class="small mute">Inseriscile quando le vedi: utilizzi, contratti, motori e classifiche si aggiornano da soli</span></div>
    <div class="grid g4" style="gap:8px;align-items:end"><div><label for="oTeam">Squadra</label><select id="oTeam">${LG.teams.filter(t => t.id !== me.id).map(t => `<option value="${t.id}" ${t.id === sel ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div>
    <div><label for="oGp">GP</label><select id="oGp">${LG.calendar.map(x => `<option value="${x.n}" ${x.n === n ? 'selected' : ''}>${x.n}. ${esc(x.name)}</option>`).join('')}</select></div>
    <div><label for="oPu">Power unit</label><select id="oPu">${[1, 2, 3, 4, 5].map(k => `<option>${k}</option>`).join('')}</select></div><div></div>
    ${['o1', 'o2'].map((id, i) => `<div><label for="${id}">Pilota ${i + 1}</label><select id="${id}">${Object.keys(LG.drivers).map(c => `<option value="${c}" ${i === 1 && c === Object.keys(LG.drivers)[1] ? 'selected' : ''}>${esc(drvName(c))}</option>`).join('')}</select></div>`).join('')}
    <div><label for="oT">Scuderia</label><select id="oT">${Object.keys(LG.f1teams).map(c => `<option value="${c}">${esc(f1t(c).name)}</option>`).join('')}</select></div>
    <div><label for="oC">Contratti (p1/p2/scud.)</label><div style="display:flex;gap:4px">${['oc1', 'oc2', 'oct'].map(id => `<select id="${id}" aria-label="Contratto">${[1, 2, 3].map(x => `<option>${x}</option>`).join('')}</select>`).join('')}</div></div></div>
    <div style="margin-top:12px"><button class="btn pri" id="oSave">Salva formazione avversaria</button></div>
    <div class="scroll sec"><table><thead><tr><th>Squadra</th><th>GP ${n}</th><th></th></tr></thead><tbody>${LG.teams.filter(t => t.id !== me.id).map(t => { const x = (LG.lineups[n] || {})[t.id]; return `<tr><td><span class="dot" style="background:${t.color}"></span> ${esc(t.name)}</td><td>${x ? `${esc(lastName(x.p1))} · ${esc(lastName(x.p2))} · ${esc(f1t(x.t).name)} <span class="small dim">PU ${x.pu} · ${nf(x.cred)} cr.</span>` : '<span class="dim">–</span>'}</td><td class="r">${x ? `<button class="btn" data-del="${t.id}" style="min-height:34px">Togli</button>` : ''}</td></tr>`; }).join('')}</tbody></table></div></div>`;
  const draw = () => {
    const [a, b] = BLD.p, t = BLD.t, pu2 = BLD.pu || puFor(n), m2 = multFor(n, pu2), pj = puProj();
    const slot = (lab, c) => c ? `<div class="slot f"><div class="small mute">${lab}</div><div class="who">${esc(nm(c))}</div><div style="display:flex;gap:6px;align-items:center;justify-content:space-between;flex-wrap:wrap;margin-top:auto"><span class="small">${nf(credit(c))} cr.${me.frozen[c] != null ? ' · congelato' : ''}</span><span style="display:flex;gap:6px"><select data-bc="${c}" aria-label="Contratto">${[1, 2, 3].map(x => `<option value="${x}" ${(BLD.c[c] || 1) === x ? 'selected' : ''}>${x} ${x > 1 ? 'gare' : 'gara'}</option>`).join('')}</select><button class="btn" data-bx="${c}" aria-label="Togli" style="min-height:34px;padding:0 11px">×</button></span></div></div>` : `<div class="slot"><div class="small mute">${lab}</div><div class="who dim">—</div><div class="small mute">tocca qui sotto</div></div>`;
    $('#bSlots').innerHTML = slot('Pilota 1', a) + slot('Pilota 2', b) + slot('Scuderia', t) + `<div class="slot f"><div class="small mute">Power unit</div><select id="bPu">${Array.from({ length: pj.K }, (_, i) => i + 1).map(k => `<option value="${k}" ${pu2 === k ? 'selected' : ''}>PU ${k}${k === pj.plan[n - 1] ? ' · consigliata' : ''}</option>`).join('')}</select><div class="small" style="margin-top:auto">${m2.use}º utilizzo · moltiplicatore <b>${nf(m2.mult, 2)}</b>${m2.use === 1 && m2.k >= 4 ? ' · <span class="warn">−5 pos.</span>' : ''}</div></div>`;
    const sel2 = [a, b, t].filter(Boolean), full = !!(a && b && t), cr = sel2.reduce((s, c) => s + credit(c), 0), sal = sel2.reduce((s, c) => s + salary(c, credit(c)), 0);
    const stt = full ? comboStats(a, b, t, m2.mult) : null, rank = full ? O.res.findIndex(r => ((r.a === a && r.b === b) || (r.a === b && r.b === a)) && r.t === t) : -1, best = O.res[0];
    $('#bStats').innerHTML = [['Crediti', `${nf(cr)}<span class="mute" style="font-size:18px"> / ${LG.rules.cap}</span>`, `<div class="bar" style="margin-top:6px"><i style="width:${Math.min(100, cr / LG.rules.cap * 100).toFixed(1)}%;background:${cr > LG.rules.cap + 1e-9 ? 'var(--bad)' : 'var(--red)'}"></i></div><div style="margin-top:4px">${cr <= LG.rules.cap + 1e-9 ? `avanzano ${nf(LG.rules.cap - cr)} · +${nf(Math.min(5, (LG.rules.cap - cr) / 2), 2)} mln` : 'sforamento: multa'}</div>`], ['Punti attesi', stt ? nf(stt.mean, 0) : '–', stt ? `10% peggiore ${nf(stt.p10, 0)} · migliore ${nf(stt.p90, 0)}<br>costo utilizzi −${nf(KAPPA * ((O.sh[a] || {}).cost + (O.sh[b] || {}).cost + (O.sh[t] || {}).cost), 0)}` : 'completa la formazione'], ['Tra le legali', rank >= 0 ? `${rank + 1}ª` : '–', rank >= 0 ? `su ${O.res.length}${rank && best ? ` · ${nf(best.mean - stt.mean, 0)} sotto la migliore` : ' · la migliore'}` : full ? 'non legale o fuori tetto' : ''], ['Stipendi', nf(sal, 2) + '<span class="mute" style="font-size:18px"> mln</span>', 'per questo GP']].map(k => `<div class="card kpi" style="padding:12px 14px"><div class="l">${k[0]}</div><div class="n" style="font-size:30px">${k[1]}</div><div class="small mute">${k[2]}</div></div>`).join('');
    const probs = []; for (const c of sel2) { if (me.blocked.includes(c)) probs.push(`${nm(c)} bloccato dopo il contratto: punti dimezzati`); if ((me.use[c] || 0) >= (c in LG.f1teams ? LG.rules.limT : LG.rules.limD)) probs.push(`${nm(c)} ha finito gli utilizzi: punti dimezzati`); }
    let pcn = { pro: [], con: [] }; if (full && stt) { pcn = prosCons({ a, b, t, cr, mean: stt.mean, p10: stt.p10 }, rank >= 0 ? rank : 1); if (rank < 0) { pcn.pro = pcn.pro.filter(x => !x.startsWith('Media')); pcn.con = pcn.con.filter(x => !/sotto la migliore/.test(x)); } }
    pcn.con = probs.concat(pcn.con);
    $('#bPc').innerHTML = full ? `<div><b class="ok">Pro</b><ul>${pcn.pro.map(x => `<li>${esc(x)}</li>`).join('') || '<li>–</li>'}</ul></div><div><b class="bad">Contro</b><ul>${pcn.con.slice(0, 6).map(x => `<li>${esc(x)}</li>`).join('') || '<li>–</li>'}</ul></div>` : '';
    const btn = (c, attr, lim) => { const on = c === t || BLD.p.includes(c), u = me.use[c] || 0, bl = me.blocked.includes(c) || u >= lim; return `<button type="button" ${attr}="${c}" aria-pressed="${on}" class="${!on && bl ? 'no' : ''}" title="${esc(nm(c))} · ${u}/${lim} utilizzi">${esc(nm(c))}${bl ? ' ⚠' : ''} <small>${nf(credit(c))}</small></button>`; };
    $('#pickD').innerHTML = O.all.map(c => btn(c, 'data-bd', LG.rules.limD)).join('');
    $('#pickT').innerHTML = Object.keys(LG.f1teams).sort((x, y) => valOf(y) - valOf(x)).map(c => btn(c, 'data-bt', LG.rules.limT)).join('');
    const sv = myLineup(n), same = !!(sv && full && [sv.p1, sv.p2].sort().join() === [a, b].sort().join() && sv.t === t && +sv.pu === pu2 && (+sv.c1 || 1) === (BLD.c[sv.p1] || 1) && (+sv.c2 || 1) === (BLD.c[sv.p2] || 1) && (+sv.ct || 1) === (BLD.c[t] || 1));
    $('#bSub').innerHTML = same ? '<span class="ok">✓ Salvata per questo GP</span>' : sv ? '<span class="warn">Modificata: premi Salva</span>' : 'Tocca due piloti e una scuderia: tutto si aggiorna subito';
    $('#bSave').disabled = !full || same;
  };
  app.onclick = e => {
    const t = e.target, bd = t.closest('[data-bd]'), bt = t.closest('[data-bt]'), bx = t.closest('[data-bx]'), us = t.closest('[data-use]'), dl = t.closest('[data-del]');
    if (bd) { const c = bd.dataset.bd, i = BLD.p.indexOf(c); if (i >= 0) BLD.p.splice(i, 1); else if (BLD.p.length < 2) BLD.p.push(c); else BLD.p[1] = c; draw(); }
    if (bt) { BLD.t = BLD.t === bt.dataset.bt ? null : bt.dataset.bt; draw(); }
    if (bx) { const c = bx.dataset.bx; if (BLD.t === c) BLD.t = null; else BLD.p = BLD.p.filter(y => y !== c); draw(); }
    if (us) { const [a, b, tt] = us.dataset.use.split(','); BLD.p = [a, b]; BLD.t = tt; draw(); $('#bld').scrollIntoView({ behavior: 'smooth' }); }
    if (dl) saveLineup({ gp: n, team: +dl.dataset.del, remove: true }, 'Formazione tolta');
    const md = t.closest('[data-mode]'); if (md) { localStorage.setItem('ff1mode', md.dataset.mode); OPT = null; formazione(_, q); }
  };
  app.onchange = e => { const t = e.target; if (t.dataset.bc) { BLD.c[t.dataset.bc] = +t.value; draw(); } if (t.id === 'bPu') { BLD.pu = +t.value; draw(); } };
  cleanup = () => { app.onclick = null; app.onchange = null; };
  $('#bClear').onclick = () => { BLD.p = []; BLD.t = null; draw(); };
  $('#bSave').onclick = () => { const [a, b] = BLD.p; saveLineup({ gp: n, team: me.id, p1: a, p2: b, t: BLD.t, c1: BLD.c[a] || 1, c2: BLD.c[b] || 1, ct: BLD.c[BLD.t] || 1, pu: BLD.pu || puFor(n) }, 'Formazione salvata'); };
  $('#oSave').onclick = () => saveLineup({ gp: +$('#oGp').value, team: +$('#oTeam').value, p1: $('#o1').value, p2: $('#o2').value, t: $('#oT').value, pu: +$('#oPu').value, c1: +$('#oc1').value, c2: +$('#oc2').value, ct: +$('#oct').value }, 'Formazione avversaria salvata');
  draw();
}
async function saveLineup(b, msg) {
  try { const r = await api('/api/lineup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); toast(`✓ ${msg}${r.warn && r.warn.length ? '<br>' + r.warn.map(esc).join('<br>') : ''}${r.persisted === false ? '<br><span class="warn">Salvata solo sul server: si perde al prossimo riavvio finché manca il token GitHub</span>' : ''}`, 6000); await league(true); PJ = null; OPT = null; route(); }
  catch (e) { toast('⚠ ' + esc(e.message)); }
}

// =====================================================================
// PRESTAZIONI: come vanno le macchine per tipo di pista
// =====================================================================
async function prestazioni(arg) {
  app.innerHTML = '<div class="empty"><span class="spin"></span> Analizzo le gare: la prima volta può servire mezzo minuto…</div>';
  const P = await perfData();
  if (!perfReady()) { app.innerHTML = `<div class="head"><div><div class="kick">Prestazioni</div><h2>Modello in calcolo</h2></div></div><div class="empty">Sto leggendo le gare da OpenF1. Riprova tra un minuto. <button class="btn" onclick="location.reload()">Ricarica</button></div>`; return; }
  const n = +arg || LG.computed.next || 1, g = LG.calendar[n - 1], F = P.gp[n], FT = { pow: 'Motore e rettilinei', hs: 'Curve veloci', ls: 'Curve lente e trazione' };
  const teams = Object.keys(LG.f1teams).filter(t => P.teams[t]).sort((a, b) => P.teams[a].alpha - P.teams[b].alpha);
  const bar = v => { const w = Math.min(50, Math.abs(v) * 40); return `<div style="position:relative;height:10px;background:var(--card2);border-radius:5px"><i style="position:absolute;top:0;bottom:0;${v < 0 ? `right:50%;width:${w}%;background:var(--ok)` : `left:50%;width:${w}%;background:var(--bad)`};border-radius:5px"></i><i style="position:absolute;left:50%;top:-2px;bottom:-2px;width:1px;background:var(--dim)"></i></div>`; };
  const order = Object.keys(F.drivers).sort((a, b) => F.drivers[a] - F.drivers[b]);
  app.innerHTML = `<div class="head"><div><div class="kick">Modello su ${P.races} gare${P.races27 ? ` (${P.races27} del ${LG.season})` : ` del ${LG.season - 1}`}</div><h2>Prestazioni</h2></div><select id="prGp" style="width:auto">${LG.calendar.map(x => `<option value="${x.n}" ${x.n === n ? 'selected' : ''}>${x.n}. ${esc(x.name)}</option>`).join('')}</select></div>
  <div class="grid g2" style="align-items:start">
    <div class="card"><div class="head" style="margin-bottom:8px"><h3>${esc(g.name)}: com'è la pista</h3>${compChip(g.comp, g.assumed)}</div>
      ${Object.entries(F.profile).map(([k, v]) => `<div style="margin:8px 0"><div class="small mute" style="display:flex;justify-content:space-between"><span>${FT[k]}</span><span>${Math.round(v * 100)}%</span></div><div class="bar"><i style="width:${v * 100}%"></i></div></div>`).join('')}
      <h3 style="margin-top:16px">Chi è favorito, chi no</h3><ul style="margin:8px 0 0;padding-left:18px">${Object.values(F.notes).sort((a, b) => a.fit - b.fit).map(x => `<li style="margin:5px 0" class="${x.fit < 0 ? 'ok' : 'warn'}">${esc(x.text)}</li>`).join('') || '<li class="mute">Pista nella media: nessuna macchina particolarmente avvantaggiata</li>'}</ul></div>
    <div class="card scroll"><h3>Ordine previsto</h3><table style="margin-top:8px"><tbody>${order.map((c, i) => `<tr class="${myLineup(n) && [myLineup(n).p1, myLineup(n).p2].includes(c) ? 'me' : ''}"><td class="mono dim">${i + 1}</td><td><span class="dot" style="background:${f1t(LG.drivers[c].team).color}"></span> <a href="#/pilota/${c}" style="text-decoration:none;font-weight:700">${esc(drvName(c))}</a></td><td class="small dim">${esc(f1t(LG.drivers[c].team).name)}</td><td class="r mono small">${i ? '+' + nf(F.drivers[c] - F.drivers[order[0]], 2) + '%' : 'riferimento'}</td></tr>`).join('')}</tbody></table></div>
  </div>
  <div class="card scroll sec"><h3>Punti forti e deboli delle macchine</h3><div class="small mute" style="margin:4px 0 10px">Distacco medio dal più veloce e quanto cambia sui tre tipi di pista: verde = va più forte dove quella caratteristica conta di più, rosso = va più piano</div>
    <table><thead><tr><th>Scuderia</th><th class="r">Distacco medio</th>${Object.values(FT).map(f => `<th style="min-width:130px">${f}</th>`).join('')}<th class="r">A ${esc(g.code)}</th></tr></thead><tbody>${teams.map(t => { const m = P.teams[t]; return `<tr><td><span class="dot" style="background:${f1t(t).color}"></span> <a href="#/pilota/${t}" style="text-decoration:none;font-weight:700">${esc(f1t(t).name)}</a></td><td class="r mono">${nf(m.alpha, 2)}%</td>${['pow', 'hs', 'ls'].map(k => `<td>${bar(m.beta[k])}</td>`).join('')}<td class="r mono">${nf(F.teams[t], 2)}%</td></tr>`; }).join('')}</tbody></table>
    <p class="note">Calcolato dal passo in qualifica (miglior giro) e in gara (mediana dei giri puliti). Del ${LG.season - 1} conta solo la seconda metà (la prima è troppo vecchia), gara per gara: il peso si dimezza ogni 4 gare all'indietro, quindi le ultime contano di più; niente punti fanta, che includono penalità e ritiri e non dicono il passo vero; ogni gara ${LG.season} pesa il doppio e fa contare sempre meno l'anno prima. I profili delle piste sono stime e si possono correggere.</p></div>`;
  $('#prGp').onchange = () => { location.hash = '#/prestazioni/' + $('#prGp').value; };
}

// =====================================================================
// UTILIZZI
// =====================================================================
async function utilizzi() {
  const T = LG.teams, row = (c, lim) => `<tr><td class="nw"><a href="#/pilota/${c}" style="text-decoration:none;font-weight:700">${esc(c in LG.f1teams ? f1t(c).name : lastName(c))}</a></td>${T.map(t => { const u = t.use[c] || 0, bl = t.blocked.includes(c), fr = t.frozen[c] != null; return `<td class="c mono" style="${u >= lim ? 'background:rgba(255,77,94,.22)' : bl ? 'background:rgba(255,176,32,.18)' : fr ? 'background:rgba(46,224,138,.14)' : ''}" title="${esc(t.name)}: ${u}/${lim}${bl ? ' · bloccato' : ''}${fr ? ' · in contratto' : ''}">${u || '<span class="dim">·</span>'}</td>`; }).join('')}</tr>`;
  const head = `<thead><tr><th></th>${T.map(t => `<th class="c" title="${esc(t.name)}"><span class="dot" style="background:${t.color}"></span><br>${esc(t.short)}</th>`).join('')}</tr></thead>`;
  app.innerHTML = `<div class="head"><div><div class="kick">Tutta la lega · al GP ${LG.computed.next || '–'}</div><h2>Utilizzi</h2></div><div style="display:flex;gap:6px;flex-wrap:wrap;font-size:13px"><span class="chip" style="background:rgba(46,224,138,.14)">in contratto</span><span class="chip" style="background:rgba(255,176,32,.18)">bloccato</span><span class="chip" style="background:rgba(255,77,94,.22)">esaurito</span></div></div>
  <div class="card scroll"><h3>Piloti <span class="small mute">· massimo ${LG.rules.limD}</span></h3><table style="margin-top:8px">${head}<tbody>${Object.keys(LG.drivers).sort((a, b) => valOf(b) - valOf(a)).map(c => row(c, LG.rules.limD)).join('')}</tbody></table></div>
  <div class="card scroll sec"><h3>Scuderie <span class="small mute">· massimo ${LG.rules.limT}</span></h3><table style="margin-top:8px">${head}<tbody>${Object.keys(LG.f1teams).sort((a, b) => valOf(b) - valOf(a)).map(c => row(c, LG.rules.limT)).join('')}</tbody></table></div>
  <div class="card scroll sec"><h3>Power unit</h3><table style="margin-top:8px">${head}<tbody>${[1, 2, 3, 4, 5].map(k => `<tr><td><b>PU ${k}</b></td>${T.map(t => { const u = (t.pu || {})[k] || 0; return `<td class="c mono">${u ? `${u}<div class="small dim">−${nf(LG.rules.deg[Math.min(u, 9)], 2)}</div>` : '<span class="dim">·</span>'}</td>`; }).join('')}</tr>`).join('')}</tbody></table><p class="note">Sotto il numero di utilizzi: il degrado al prossimo uso di quella PU.</p></div>`;
}

// =====================================================================
// MOTORI (proiezione PU di Imperium)
// =====================================================================
async function motori() {
  const pj = puProj(), C = LG.calendar, pins = (LG.me && LG.me.puPins) || {}, N = C.length;
  let tot = 0; const intro = [], fin = [];
  for (const g of C) { const m = multFor(g.n); tot += m.deg; if (g.n > N - 4) fin.push(m.deg ? '−' + nf(m.deg, 2) : '0'); if (m.use === 1 && m.k >= 4) intro.push(`PU ${m.k} → ${g.name}`); }
  const wMax = Math.max(...pj.w);
  app.innerHTML = `<div class="head"><div><div class="kick">Imperium · ${pj.K} power unit</div><h2>Motori</h2></div><div style="display:flex;gap:8px"><select id="mMax" style="width:auto"><option value="4" ${pj.K === 4 ? 'selected' : ''}>Regolamento: 4 PU</option><option value="5" ${pj.K === 5 ? 'selected' : ''}>Regolamento: 5 PU</option></select><button class="btn" id="mReset" ${Object.keys(pins).length ? '' : 'disabled'}>Tutto automatico</button></div></div>
  <div class="grid g4"><div class="card kpi"><div class="l">Punti persi stimati</div><div class="n">${isFinite(pj.cost) ? '−' + nf(pj.cost, 0) : '–'}</div><div class="small mute">degrado ${nf(pj.deg, 0)} · penalità ${nf(pj.pen, 0)}</div></div><div class="card kpi"><div class="l">Degrado stagionale</div><div class="n">${Math.round(tot * 100)}%</div><div class="small mute">1% ≈ ${nf(pj.B / 100, 1)} punti a GP</div></div><div class="card kpi"><div class="l">Ultime 4 gare</div><div class="n" style="font-size:24px">${fin.join(' · ')}</div><div class="small mute">San Paolo → Abu Dhabi</div></div><div class="card kpi"><div class="l">Penalità</div><div style="font:900 20px/1.2 var(--font);margin-top:6px">${esc(intro.join(', ') || 'nessuna')}</div></div></div>
  ${pj.pinErr ? '<div class="card sec bad">Le PU fissate a mano non rispettano le regole: le ignoro.</div>' : ''}
  <div class="card scroll sec"><table><thead><tr><th>GP</th><th>Pista</th><th>Comp.</th><th class="r">Sviluppo</th><th>Importanza</th><th>PU</th><th class="r">Uso</th><th class="r">Degrado</th><th class="r">Moltiplicatore</th></tr></thead><tbody>${C.map((g, i) => { const m = multFor(g.n), fx = !!pj.fixed[i], pin = +pins[g.n] || 0;
    return `<tr class="${g.n === LG.computed.next ? 'me' : ''}" style="${isDone(g.n) ? 'opacity:.55' : ''}"><td class="mono">${g.n}</td><td>${esc(g.name)}</td><td>${compChip(g.comp, g.assumed)}</td><td class="r mono">${nf(pj.m[i], 2)}</td><td class="nw"><span style="display:inline-block;height:8px;width:${Math.round(56 * pj.w[i] / wMax)}px;background:var(--red);border-radius:4px;opacity:.75;vertical-align:middle"></span> <span class="small dim">×${nf(pj.w[i], 2)}</span></td>
    <td>${fx ? `PU ${m.k} <span class="small dim">(salvata)</span>` : `<select data-pin="${g.n}" style="min-height:36px;width:auto"><option value="" ${pin ? '' : 'selected'}>Auto · PU ${pj.plan[i]}</option>${Array.from({ length: pj.K }, (_, k) => k + 1).map(k => `<option value="${k}" ${pin === k ? 'selected' : ''}>Fissa PU ${k}</option>`).join('')}</select>`}</td>
    <td class="r">${m.use}º${m.use === 1 && m.k >= 4 ? ' <span class="chip">−5 pos.</span>' : ''}${m.use > 10 ? ' <span class="chip bad">oltre 10</span>' : ''}</td><td class="r mono">${m.deg ? '−' + nf(m.deg, 2) : '0'}</td><td class="r mono"><b>${nf(m.mult, 2)}</b></td></tr>`; }).join('')}</tbody></table></div>
  <details class="card sec"><summary style="cursor:pointer;font-weight:700">Come ragiona la proiezione</summary><div class="small" style="margin:10px 0 14px"><p>Per ogni GP da correre sceglie la PU che fa perdere meno punti in tutta la stagione (degrado + penalità), pesando ogni gara per la sua importanza: (moltiplicatore della pista ÷ media dei tuoi componenti)<sup>peso sviluppo</sup> × peso delle ultime 4 gare. Le PU più usurate e la penalità finiscono dove sei più debole. Punti base per GP: ${nf(pj.B, 0)} (${pj.real ? `media con le tue ${pj.real} gare` : 'stima iniziale'}). Si ricalcola da sola quando salvi una formazione, cambi il piano sviluppi o fissi una PU.</p></div>
  <div class="grid g3"><div><label for="pPen">Costo stimato di una penalità (punti)</label><input id="pPen" type="number" value="${pj.P.pen}"></div><div><label for="pFin">Peso ultime 4 gare</label><select id="pFin">${[1, 1.5, 2, 3].map(v => `<option value="${v}" ${pj.P.fin === v ? 'selected' : ''}>×${nf(v, v % 1 ? 1 : 0)}</option>`).join('')}</select></div><div><label for="pAl">Peso dello sviluppo</label><select id="pAl">${[[0, 'Nessuno'], [1, 'Leggero'], [2, 'Normale'], [4, 'Forte']].map(([v, l]) => `<option value="${v}" ${pj.P.alpha === v ? 'selected' : ''}>${l}</option>`).join('')}</select></div></div></details>`;
  $('#mMax').onchange = () => saveMe({ puMax: +$('#mMax').value, puPins: {} }, 'Proiezione ricalcolata');
  $('#mReset').onclick = () => saveMe({ puPins: {} }, 'Tutte le PU tornate in automatico');
  for (const s of document.querySelectorAll('[data-pin]')) s.onchange = () => { const p = { ...pins }; if (s.value) p[s.dataset.pin] = +s.value; else delete p[s.dataset.pin]; saveMe({ puPins: p }); };
  for (const id of ['pPen', 'pFin', 'pAl']) $('#' + id).onchange = () => saveMe({ proj: { pen: +$('#pPen').value, fin: +$('#pFin').value, alpha: +$('#pAl').value } }, 'Parametri aggiornati');
}

// =====================================================================
// SVILUPPI
// =====================================================================
async function sviluppi() {
  const R = LG.rules, plan = (LG.me && LG.me.plan) || [], wk = LG.computed.week;
  const ST = { planned: 'Da comunicare', sent: 'Comunicato', done: 'Attivo', cancelled: 'Annullato' };
  app.innerHTML = `<div class="head"><div><div class="kick">Imperium · ${wk >= 1 ? 'settimana ' + wk : 'pre-stagione: si parte lunedì ' + fmtW(1)}</div><h2>Sviluppi</h2></div><span class="chip">Totale piano ${nf(plan.filter(p => p.status !== 'cancelled').reduce((s, p) => s + p.cost, 0), 1)} mln</span></div>
  <div class="card scroll"><h3>Il tuo piano</h3><table style="margin-top:8px"><thead><tr><th>Sviluppo</th><th>Comunicare entro</th><th>Lavori</th><th>Attivo da</th><th class="r">Costo</th><th>Stato</th></tr></thead><tbody>${plan.map(p => { const dl = friBefore(p.s), late = p.status === 'planned' && dl < Date.now(); return `<tr><td><b>${esc(p.lab)}</b> ${Object.keys(p.fx).map(c => `<span class="chip ${c}">${c} ${p.fx[c]}</span>`).join(' ')}</td><td class="${late ? 'bad' : ''}">ven ${dl.toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}</td><td class="small">sett. ${p.s}–${p.e} · ${fmtW(p.s)} → ${fmtW(p.e)}</td><td>${esc((LG.calendar.find(g => weekOf(g) >= p.e) || { name: 'fine stagione' }).name)}</td><td class="r mono">${nf(p.cost, 1)}</td><td><select data-st="${p.id}" style="min-height:36px;width:auto">${Object.entries(ST).map(([k, l]) => `<option value="${k}" ${p.status === k ? 'selected' : ''}>${l}</option>`).join('')}</select></td></tr>`; }).join('')}</tbody></table>
    <p class="note">Si parte il lunedì, la comunicazione va fatta entro il venerdì prima; l'effetto vale dal lunedì dopo la fine. Due sviluppi insieme: +2 settimane ciascuno (già nel piano).</p></div>
  <div class="card scroll sec"><h3>Moltiplicatore GP per GP</h3><table style="margin-top:8px"><thead><tr><th>GP</th><th>Pista</th><th>Comp.</th><th class="c">M</th><th class="c">A</th><th class="c">T</th><th class="r">Bonus</th></tr></thead><tbody>${LG.calendar.map(g => { const lv = devLv(g.n); return `<tr class="${g.n === LG.computed.next ? 'me' : ''}"><td class="mono">${g.n}</td><td>${esc(g.name)}</td><td>${compChip(g.comp, g.assumed)}</td>${['M', 'A', 'T'].map(c => `<td class="c mono ${g.comp === c ? '' : 'dim'}">${lv[c]}</td>`).join('')}<td class="r mono"><b>${nf(devAt(g.n), 2)}</b></td></tr>`; }).join('')}</tbody></table></div>
  <div class="grid g2 sec">
    <div class="card scroll"><h3>Livelli attuali della lega</h3><table style="margin-top:10px"><thead><tr><th>Squadra</th><th>Motore</th><th>Aero</th><th>Telaio</th></tr></thead><tbody>${LG.teams.map(t => `<tr class="${t.id === myId() ? 'me' : ''}"><td><a href="#/squadra/${t.id}" style="text-decoration:none">${esc(t.name)}</a></td>${['M', 'A', 'T'].map(c => `<td><span class="mono">${t.dev[c]}</span> <span class="dim small">${nf(multVal(t.dev[c]), 2)}</span></td>`).join('')}</tr>`).join('')}</tbody></table></div>
    <div class="card"><h3>Registra uno sviluppo avversario</h3>
      <div class="grid g2" style="margin-top:12px"><div><label for="dvTeam">Squadra</label><select id="dvTeam">${LG.teams.filter(t => t.id !== myId()).map(t => `<option value="${t.id}">${esc(t.name)}</option>`).join('')}</select></div><div><label for="dvDate">Comunicato il</label><input id="dvDate" type="date" value="${new Date().toISOString().slice(0, 10)}"></div></div>
      <div class="grid g2" style="margin-top:10px">${[1, 2].map(i => `<div class="grid g2" style="gap:8px"><div><label for="dvC${i}">Componente ${i}</label><select id="dvC${i}"><option value="">—</option><option value="M">Motore</option><option value="A">Aerodinamica</option><option value="T">Telaio</option></select></div><div><label for="dvL${i}">Livello</label><select id="dvL${i}">${R.devCost.map((c, k) => `<option value="${k + 1}">Liv ${k + 1}</option>`).join('')}</select></div></div>`).join('')}</div>
      <div style="margin-top:10px"><label for="dvPack">Oppure pacchetto completo</label><select id="dvPack"><option value="0">Nessuno</option>${R.packs.map((p, k) => `<option value="${k + 1}">Pacchetto ${k + 1} · ${p.cost} mln · ${p.weeks} sett.</option>`).join('')}</select></div>
      <button class="btn pri" id="dvSend" style="margin-top:12px">Registra</button></div>
  </div>
  <div class="card sec scroll"><h3>Sviluppi registrati</h3>${LG.developments.length ? `<table style="margin-top:8px"><thead><tr><th>Data</th><th>Squadra</th><th>Pacchetti</th><th class="r">Costo</th></tr></thead><tbody>${LG.developments.slice().reverse().map(d => `<tr><td>${fmtD(d.date)}</td><td>${esc(team(d.team).name)}</td><td>${(d.singles || []).map(s => `${compChip(s.c)} liv ${s.lvl}`).join(' ')}${d.pack ? ' Pacchetto ' + d.pack : ''}</td><td class="r mono">${nf(d.cost, 1)}</td></tr>`).join('')}</tbody></table>` : '<div class="empty" style="margin-top:8px">Nessuno sviluppo avversario registrato</div>'}</div>`;
  for (const s of document.querySelectorAll('[data-st]')) s.onchange = () => saveMe({ planStatus: { [s.dataset.st]: s.value } }, 'Stato aggiornato');
  $('#dvSend').onclick = async () => {
    const singles = []; for (const i of [1, 2]) { const c = $('#dvC' + i).value; if (c) singles.push({ c, lvl: +$('#dvL' + i).value }); }
    const pack = +$('#dvPack').value; if (singles.length && pack) return toast('Il pacchetto completo occupa entrambi gli slot');
    try { await api('/api/dev', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ team: +$('#dvTeam').value, date: $('#dvDate').value, singles, pack }) }); toast('✓ Sviluppo registrato'); await league(true); route(); } catch (e) { toast('⚠ ' + esc(e.message)); }
  };
}

// =====================================================================
// FINANZE
// =====================================================================
async function finanze() {
  const F = finance();
  app.innerHTML = `<div class="head"><div><div class="kick">Imperium</div><h2>Finanze</h2></div></div>
  <div class="grid g4"><div class="card kpi"><div class="l">Saldo attuale</div><div class="n">${nf(F.bal, 2)}</div><div class="small mute">mln · budget iniziale ${LG.rules.budget}</div></div><div class="card kpi"><div class="l">Previsto a fine stagione</div><div class="n ${F.end < 0 ? 'bad' : ''}">${nf(F.end, 1)}</div><div class="small mute">${F.left} GP · stipendi netti ≈ ${nf(F.avgSal - F.avgSav, 2)} a GP · senza premi futuri</div></div><div class="card kpi"><div class="l">Sviluppi da pagare</div><div class="n">${nf(F.planLeft, 1)}</div><div class="small mute">mln nel piano</div></div><div class="card kpi"><div class="l">Power unit da comprare</div><div class="n">${nf(F.puLeft, 0)}</div><div class="small mute">mln secondo la proiezione</div></div></div>
  <div class="grid g2 sec" style="align-items:start">
    <div class="card scroll"><h3>Movimenti</h3><table style="margin-top:8px"><thead><tr><th>GP</th><th>Voce</th><th class="r">mln</th><th></th></tr></thead><tbody>${F.rows.length ? F.rows.map(r => `<tr><td class="mono dim">${r.n || '–'}</td><td>${esc(r.lab)}${r.auto ? '' : ' <span class="chip">manuale</span>'}</td><td class="r mono ${r.a < 0 ? 'bad' : 'ok'}">${r.a > 0 ? '+' : ''}${nf(r.a, 2)}</td><td class="r">${r.id ? `<button class="btn" data-ldel="${r.id}" style="min-height:32px;padding:0 10px" aria-label="Elimina">×</button>` : r.rep ? `<button class="btn" data-rep="${r.n},${r.rep}" style="min-height:32px;padding:0 10px">${r.a <= -0.75 ? 'era affidabilità' : 'era incidente'}</button>` : ''}</td></tr>`).join('') : '<tr><td colspan="4" class="mute">Nessun movimento: compaiono a ogni GP corso</td></tr>'}</tbody></table></div>
    <div><div class="card"><h3>Aggiungi una voce</h3><div class="grid g3" style="margin-top:10px;gap:8px"><div><label for="lN">GP</label><select id="lN"><option value="0">–</option>${LG.calendar.map(g => `<option value="${g.n}">${g.n}. ${esc(g.code)}</option>`).join('')}</select></div><div style="grid-column:span 2"><label for="lLab">Descrizione</label><input id="lLab" maxlength="80" placeholder="es. multa, correzione"></div></div><div class="grid g2" style="margin-top:8px;gap:8px;align-items:end"><div><label for="lA">Importo (mln, negativo = spesa)</label><input id="lA" inputmode="decimal" placeholder="-2"></div><button class="btn pri" id="lAdd">Aggiungi</button></div></div>
    <div class="card sec"><h3>Pole della lega</h3><div class="small mute" style="margin:4px 0 10px">Segna i GP in cui hai fatto la pole: +1 mln</div><div style="display:flex;gap:6px;flex-wrap:wrap">${Object.keys(LG.computed.days).map(n => { const on = +((LG.results || {})[n] || {}).pole === myId(); return `<button class="chipbtn" data-pole="${n}" aria-pressed="${on}">${esc(LG.calendar[n - 1].code)}</button>`; }).join('') || '<span class="mute small">Nessun GP corso</span>'}</div></div>
    <p class="note">Calcolati da soli: stipendi (0,5 mln + valore/24 per i piloti, valore/24 per la scuderia), risparmio crediti, premi di giornata, riparazioni, sviluppi comunicati, power unit oltre la 3ª, penali e multe.</p></div>
  </div>`;
  $('#lAdd').onclick = () => saveMe({ addLedger: { n: +$('#lN').value, lab: $('#lLab').value.trim(), a: $('#lA').value } }, 'Voce aggiunta');
  app.onclick = e => {
    const d = e.target.closest('[data-ldel]'), p = e.target.closest('[data-pole]'), r = e.target.closest('[data-rep]');
    if (d) saveMe({ delLedger: d.dataset.ldel }, 'Voce eliminata');
    if (p) { const n = +p.dataset.pole, on = p.getAttribute('aria-pressed') === 'true'; saveMe({ gpExtra: { n, pole: on ? null : myId() } }); }
    if (r) { const [n, k] = r.dataset.rep.split(','); const cur = ((LG.results || {})[n] || {}).repairs || {}; saveMe({ gpExtra: { n: +n, repairs: { ...cur, [k]: (cur[k] ?? 0.25) >= 0.75 ? 0.25 : 0.75 } } }); }
  };
  cleanup = () => { app.onclick = null; };
}

// =====================================================================
// GRAFICO 3D: la corsa al Mondiale, GP per GP (una corsia per squadra, linea con puntini)
// =====================================================================
let THREE_P = null;
function loadThree() { if (window.THREE) return Promise.resolve(window.THREE); if (!THREE_P) THREE_P = new Promise((ok, ko) => { const s = document.createElement('script'); s.src = '/vendor/three.min.js'; s.onload = () => ok(window.THREE); s.onerror = ko; document.head.append(s); }); return THREE_P; }
function hasWebGL() { try { const c = document.createElement('canvas'); return !!(c.getContext('webgl') || c.getContext('experimental-webgl')); } catch { return false; } }
// dati per il grafico: stagione corrente dai GP calcolati, stagioni passate da LG.history
function raceData(year) {
  if (+year !== LG.season) {
    const H = (LG.history || {})[year]; if (!H) return null;
    const teams = H.teams.map(t => { const cur = LG.teams.find(x => x.name === t.name) || {}; let s = 0; return { id: cur.id || t.name, name: t.name, short: cur.short || t.name.slice(0, 3).toUpperCase(), color: cur.color || '#888', cum: t.mpts.map(v => (s += v || 0)), day: t.mpts.map((v, i) => ({ mpts: v, pos: t.pos ? t.pos[i] : null })) }; });
    return { year, gps: H.gps, teams, note: H.note };
  }
  const days = LG.computed.days, ns = Object.keys(days).map(Number).sort((a, b) => a - b);
  const teams = LG.teams.map(t => { let s = 0; const day = ns.map(n => { const r = days[n].find(x => x.team === t.id) || {}; return { mpts: r.mpts || 0, pos: r.pos || null, score: r.score }; }); return { id: t.id, name: t.name, short: t.short, color: t.color, cum: day.map(d => (s += d.mpts)), day }; });
  return { year, gps: ns.map(n => ({ code: LG.calendar[n - 1].code, name: LG.calendar[n - 1].name })), teams };
}
async function scene3d(box, D) {
  const N = D.gps.length, me = myId();
  box.innerHTML = `<div class="scene3d"><div class="labels3d"></div><div class="tip"></div>
    <div class="ctl3d"><button class="btn" data-play aria-label="Riproduci la stagione">▶</button><input type="range" min="0" max="${N}" step="0.01" value="${N}" aria-label="GP della stagione"><span class="mono small" data-step></span></div>
    <div class="hint">Trascina per ruotare · rotella o due dita per lo zoom · tocca una squadra</div></div>
    <ol class="tower" aria-label="Classifica Mondiale"></ol>`;
  const stage = box.querySelector('.scene3d'), towerEl = box.querySelector('.tower');
  const msg = t => { stage.insertAdjacentHTML('beforeend', `<div class="msg">${t}</div>`); stage.querySelector('.ctl3d').hidden = true; stage.querySelector('.hint').hidden = true; towerEl.hidden = true; return () => {}; };
  if (!N) return msg(`La stagione ${D.year} parte il ${fmtD(LG.calendar[0].date, { day: 'numeric', month: 'long' })}: qui le squadre si sfideranno GP dopo GP.`);
  if (!hasWebGL()) return msg('Questo dispositivo non supporta la grafica 3D');
  let T; try { T = await loadThree(); } catch { return msg('Grafico 3D non disponibile'); }
  const W = () => stage.clientWidth, H = () => stage.clientHeight;
  const renderer = new T.WebGLRenderer({ antialias: true, alpha: true }); renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1)); renderer.setSize(W(), H());
  stage.prepend(renderer.domElement);
  const scene = new T.Scene(), cam = new T.PerspectiveCamera(34, W() / H(), 1, 8000);
  scene.add(new T.HemisphereLight(0xc8d2ea, 0x0a0b10, 0.8));
  const key = new T.DirectionalLight(0xffffff, 0.75); key.position.set(-400, 700, 600); scene.add(key);
  const rim = new T.DirectionalLight(0xff2d48, 0.35); rim.position.set(500, 250, -700); scene.add(rim);
  // corsie ordinate per classifica finale: la capolista in fondo, così nessuno resta nascosto
  const fin = t => t.cum[N - 1] || 0;
  const lanes = D.teams.slice().sort((a, b) => fin(b) - fin(a)), K = lanes.length;
  const DX = Math.max(20, Math.min(36, 820 / N)), DZ = 30, BW = DX * 0.6, BD = DZ * 0.56;
  const maxP = Math.max(25, ...lanes.map(fin)), HMAX = 280, SY = HMAX / maxP;
  const x0 = -(N - 1) * DX / 2, z0 = -(K - 1) * DZ / 2, zEnd = z0 + (K - 1) * DZ;
  // griglia sottile a terra e linee di riferimento dei punti sul fondo
  const gridM = new T.LineBasicMaterial({ color: 0x2a3142, transparent: true, opacity: 0.7 }), seg = [];
  for (let k = 0; k <= N; k++) { const x = x0 - DX / 2 + k * DX; seg.push(x, 0, z0 - DZ / 2, x, 0, zEnd + DZ / 2); }
  for (let l = 0; l <= K; l++) { const z = z0 - DZ / 2 + l * DZ; seg.push(x0 - DX / 2, 0, z, x0 - DX / 2 + N * DX, 0, z); }
  const step = maxP > 250 ? 100 : 50;
  for (let v = step; v <= maxP; v += step) { const y = v * SY; seg.push(x0 - DX / 2, y, z0 - DZ / 2, x0 - DX / 2 + N * DX, y, z0 - DZ / 2); }
  const gg = new T.BufferGeometry(); gg.setAttribute('position', new T.Float32BufferAttribute(seg, 3)); scene.add(new T.LineSegments(gg, gridM));
  // una linea per squadra (punti dopo ogni GP) con un puntino a ogni GP e una tenda trasparente fino a terra
  const SEG = 10, RAD = 8, dotG = new T.SphereGeometry(1, 18, 12), lines = [], pick = [];
  lanes.forEach((t, li) => {
    const col = new T.Color(t.color), mine = t.id === me, z = z0 + li * DZ;
    const pts = t.cum.map((v, k) => new T.Vector3(x0 + k * DX, Math.max(0.5, v * SY), z));
    const path = new T.CurvePath(); for (let k = 0; k < N - 1; k++) path.add(new T.LineCurve3(pts[k], pts[k + 1]));
    const tubeM = new T.MeshStandardMaterial({ color: col, roughness: 0.35, metalness: 0.1, emissive: col, emissiveIntensity: mine ? 0.55 : 0.25, transparent: true });
    let tube = null; if (N > 1) { tube = new T.Mesh(new T.TubeGeometry(path, (N - 1) * SEG, mine ? 2.6 : 1.5, RAD, false), tubeM); scene.add(tube); }
    const curtM = new T.MeshBasicMaterial({ color: col, transparent: true, opacity: mine ? 0.2 : 0.09, side: T.DoubleSide, depthWrite: false });
    const cg = new T.BufferGeometry(), cp = new Float32Array(N * 2 * 3), idx = [];
    for (let k = 0; k < N - 1; k++) { const a = k * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    cg.setAttribute('position', new T.BufferAttribute(cp, 3)); cg.setIndex(idx); const curt = new T.Mesh(cg, curtM); scene.add(curt);
    const dotM = new T.MeshStandardMaterial({ color: col.clone().lerp(new T.Color(0xffffff), 0.35), emissive: col, emissiveIntensity: 0.35, roughness: 0.3, transparent: true });
    const dots = pts.map((q, k) => { const d = new T.Mesh(dotG, dotM); d.position.copy(q); const dd = t.day[k] || {};
      d.userData = { t, html: `<b style="color:${t.color}">${esc(t.name)}</b><br>Dopo ${esc(D.gps[k].name)}: <b>${t.cum[k]}</b> punti${dd.pos ? `<br>${dd.pos}º di giornata · +${dd.mpts || 0}` : ''}` };
      scene.add(d); pick.push(d); return d; });
    const head = new T.Mesh(dotG, new T.MeshBasicMaterial({ color: col.clone().lerp(new T.Color(0xffffff), 0.6), transparent: true })); scene.add(head);
    lines.push({ t, pts, tube, tubeM, curt, cp, curtM, cBase: curtM.opacity, dots, dotM, head, r: mine ? 4.6 : 3.4 });
  });
  const posAt = (L, p) => { if (p <= 1) return L.pts[0].clone().setY(L.pts[0].y * Math.max(0, p)); const k = Math.min(N - 1, Math.floor(p - 1)), f = Math.min(1, p - 1 - k); return k >= N - 1 ? L.pts[N - 1].clone() : L.pts[k].clone().lerp(L.pts[k + 1], f); };
  // etichette: sigle dei GP davanti, scala dei punti sul fondo, sigla squadra a fine corsia
  const lab = stage.querySelector('.labels3d'), ticks = []; for (let v = step; v <= maxP; v += step) ticks.push(v);
  lab.innerHTML = D.gps.map((g, k) => `<div class="l3 gp" data-k="${k}">${esc(g.code)}</div>`).join('') + ticks.map(v => `<div class="l3 ax">${v}</div>`).join('');
  const gl = [...lab.querySelectorAll('.gp')], al = [...lab.querySelectorAll('.ax')];
  // torre della classifica a destra, che si riordina durante la riproduzione
  towerEl.innerHTML = lanes.map((t, i) => `<li data-i="${i}" class="${t.id === me ? 'me' : ''}"><span class="p mono"></span><i style="background:${t.color}"></i><span class="n">${esc(t.name)}</span><span class="d mono"></span><b class="mono"></b></li>`).join('');
  const rowsEl = [...towerEl.children];
  // telecamera inquadrata sull'intera scena
  const orb = { th: -0.62, ph: 1.12, z: 1 };
  const place = () => {
    const a = W() / H(), span = Math.max(N * DX, K * DZ * 1.4), need = span / 2 / Math.tan(cam.fov * Math.PI / 360) / Math.min(1.25, a) * 1.12;
    const r = need * orb.z, cy = HMAX * 0.12;
    cam.position.set(r * Math.sin(orb.ph) * Math.sin(orb.th), cy + r * Math.cos(orb.ph), r * Math.sin(orb.ph) * Math.cos(orb.th)); cam.lookAt(0, cy, 0);
  };
  place();
  let p = 0, playing = true, focus = null;
  const range = stage.querySelector('input[type=range]'), stepEl = stage.querySelector('[data-step]'), playB = stage.querySelector('[data-play]'), v = new T.Vector3();
  const scr = (x, y, z) => { v.set(x, y, z).project(cam); return [(v.x + 1) / 2 * W(), (1 - v.y) / 2 * H(), v.z < 1]; };
  let lastTower = '';
  function update() {
    const kc = Math.max(0, Math.min(N - 1, Math.ceil(p) - 1));
    stepEl.textContent = p <= 0.001 ? 'Inizio stagione' : `Dopo GP ${D.gps[kc].n || kc + 1} · ${D.gps[kc].name}${D.gps[kc].n && D.gps[kc].n !== kc + 1 ? ` · ${kc + 1}ª gara` : ''}`;
    for (const L of lines) {
      const o = focus == null || focus === L.t ? 1 : 0.1, hp = posAt(L, p), done = Math.max(0, Math.min(N - 1, p - 1));
      if (L.tube) { L.tube.geometry.setDrawRange(0, Math.floor(done * SEG) * RAD * 6); L.tube.visible = done > 0; } L.tubeM.opacity = o;
      for (let k = 0; k < N; k++) { const q = k <= done ? L.pts[k] : hp; L.cp.set([q.x, q.y, q.z, q.x, 0, q.z], k * 6); }
      L.curt.geometry.attributes.position.needsUpdate = true; L.curt.visible = p > 1; L.curtM.opacity = L.cBase * o;
      L.dots.forEach((d, k) => { const f = Math.max(0, Math.min(1, (p - k - 0.6) / 0.4)); d.visible = f > 0; d.scale.setScalar(L.r * 0.8 * (0.4 + 0.6 * f)); });
      L.dotM.opacity = o; L.head.position.copy(hp); L.head.scale.setScalar(L.r * 1.25); L.head.visible = p > 0 && p < N; L.head.material.opacity = o;
    }
    const g0 = scr(x0, 0, zEnd + DZ * 0.9), g1 = scr(x0 + DX, 0, zEnd + DZ * 0.9), every = Math.max(1, Math.ceil(30 / Math.max(1, Math.hypot(g1[0] - g0[0], g1[1] - g0[1]))));
    gl.forEach((el, k) => { const [x, y] = scr(x0 + k * DX, 0, zEnd + DZ * 0.9); el.style.transform = `translate(${x}px,${y}px) translate(-50%,0)`; el.style.opacity = (k % every && k !== N - 1) ? 0 : k < Math.ceil(p) ? 0.95 : 0.3; });
    al.forEach((el, i) => { const [x, y] = scr(x0 - DX / 2 + N * DX, ticks[i] * SY, z0 - DZ / 2); el.style.transform = `translate(${x + 6}px,${y}px) translate(0,-50%)`; });
    // classifica al punto della riproduzione
    const kk = Math.max(0, Math.min(N - 1, Math.floor(p - 1e-6))), f = p <= 0 ? 0 : p >= N ? 1 : Math.min(1, p - kk);
    const at = lanes.map(t => { const prev = kk > 0 ? t.cum[kk - 1] : 0; return Math.round(prev + (t.cum[kk] - prev) * f); });
    const ord = at.map((x, i) => i).sort((a, b) => at[b] - at[a] || a - b), sig = at.join(',') + '|' + (focus ? focus.id : '');
    if (sig !== lastTower) { lastTower = sig; const lead = at[ord[0]];
      ord.forEach((i, r) => { const el = rowsEl[i]; el.style.transform = `translateY(${r * 100}%)`; el.querySelector('.p').textContent = r + 1; el.querySelector('b').textContent = at[i]; el.querySelector('.d').textContent = r ? '−' + (lead - at[i]) : ''; el.classList.toggle('dim', !!focus && focus !== lanes[i]); }); }
  }
  // interazione: ruota, zoom, evidenzia
  const el = renderer.domElement, tip = stage.querySelector('.tip'), ray = new T.Raycaster(), mv = new T.Vector2(); let drag = null, pinch = null, moved = false;
  const hitAt = e => { const r = el.getBoundingClientRect(); mv.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1); ray.setFromCamera(mv, cam); return [ray.intersectObjects(pick.filter(m => m.visible))[0], r]; };
  el.addEventListener('pointerdown', e => { drag = { x: e.clientX, y: e.clientY, th: orb.th, ph: orb.ph }; moved = false; el.setPointerCapture(e.pointerId); });
  el.addEventListener('pointermove', e => {
    if (drag) { if (Math.abs(e.clientX - drag.x) + Math.abs(e.clientY - drag.y) > 4) moved = true; orb.th = Math.max(-1.3, Math.min(1.3, drag.th - (e.clientX - drag.x) * 0.006)); orb.ph = Math.max(0.4, Math.min(1.45, drag.ph - (e.clientY - drag.y) * 0.005)); place(); tip.style.display = 'none'; return; }
    const [hit, r] = hitAt(e);
    if (hit) { tip.innerHTML = hit.object.userData.html; tip.style.display = 'block'; tip.style.left = Math.min(r.width - 250, e.clientX - r.left + 14) + 'px'; tip.style.top = (e.clientY - r.top + 14) + 'px'; } else tip.style.display = 'none';
  });
  el.addEventListener('pointerleave', () => { tip.style.display = 'none'; });
  el.addEventListener('pointerup', e => { drag = null; if (moved) return; const [hit] = hitAt(e); focus = hit && focus !== hit.object.userData.t ? hit.object.userData.t : null; });
  el.addEventListener('wheel', e => { e.preventDefault(); orb.z = Math.max(0.45, Math.min(2.2, orb.z * (1 + Math.sign(e.deltaY) * 0.08))); place(); }, { passive: false });
  el.addEventListener('touchmove', e => { if (e.touches.length === 2) { const d = Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); if (pinch) { orb.z = Math.max(0.45, Math.min(2.2, orb.z * pinch / d)); place(); } pinch = d; drag = null; } }, { passive: true });
  el.addEventListener('touchend', () => { pinch = null; });
  rowsEl.forEach((r, i) => { r.onclick = () => { focus = focus === lanes[i] ? null : lanes[i]; }; });
  range.oninput = () => { p = +range.value; playing = false; playB.textContent = '▶'; };
  playB.onclick = () => { if (p >= N) p = 0; playing = !playing; playB.textContent = playing ? '❚❚' : '▶'; };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { p = N; playing = false; } else playB.textContent = '❚❚';
  const ro = new ResizeObserver(() => { renderer.setSize(W(), H()); cam.aspect = W() / H(); cam.updateProjectionMatrix(); place(); }); ro.observe(stage);
  let raf = 0, last = performance.now();
  const loop = now => { const dt = Math.min(0.05, (now - last) / 1000); last = now; if (playing) { p = Math.min(N, p + dt * Math.max(1.5, N / 9)); range.value = p; if (p >= N) { playing = false; playB.textContent = '▶'; } } update(); renderer.render(scene, cam); raf = requestAnimationFrame(loop); };
  raf = requestAnimationFrame(loop);
  return () => { cancelAnimationFrame(raf); ro.disconnect(); scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) o.material.dispose(); }); renderer.dispose(); };
}

// =====================================================================
// PITWALL
// =====================================================================
const TYRE = { SOFT: 'S', MEDIUM: 'M', HARD: 'H', INTERMEDIATE: 'I', WET: 'W' };
const TCOL = { SOFT: 'var(--soft)', MEDIUM: 'var(--med)', HARD: 'var(--hard)', INTERMEDIATE: 'var(--inter)', WET: 'var(--wet)' };
const tyre = c => `<span class="tyre ${c && TYRE[c] ? c : 'X'}" title="${esc(c || 'sconosciuta')}">${c && TYRE[c] ? TYRE[c] : '?'}</span>`;

async function pitwall(_, q) {
  const S = { team: +(q.get('team') || localStorage.getItem('ff1team') || myId()), key: +q.get('session') || null, sessions: [], snap: null, track: null, frames: {}, t: null, playing: false, speed: 8, lastFetch: 0, live: false, timers: [], raf: 0, err: null, manual: null };
  app.innerHTML = `<div class="head"><div><div class="kick">Pitwall</div><h2>Live timing</h2></div><div class="pw-top"><select id="pwSess" aria-label="Sessione"><option>Carico le sessioni…</option></select><span id="pwMode"></span></div></div>
  <div class="card" style="padding:12px 14px"><div class="teampick" id="pwTeams">${LG.teams.map(t => `<button class="chipbtn" data-team="${t.id}" style="--tc:${t.color}" aria-pressed="${t.id === S.team}"><span class="dot" style="background:${t.color}"></span>${esc(t.name)}</button>`).join('')}</div></div>
  <div class="pw">
    <div>
      <div class="trackbox"><svg id="pwSvg" viewBox="0 0 1000 690" role="img" aria-label="Tracciato con le auto"></svg><div class="hud" id="pwHud"></div></div>
      <div class="scrub" id="pwScrub" hidden><button class="btn" id="pwPlay" aria-label="Play">▶</button><input type="range" id="pwRange" min="0" max="1000" value="1000" aria-label="Momento della sessione"><select id="pwSpeed" style="width:auto"><option value="1">×1</option><option value="4">×4</option><option value="8" selected>×8</option><option value="16">×16</option><option value="32">×32</option></select><span class="mono small" id="pwClock"></span></div>
      <div id="pwMine" class="sec"><div id="pwPick"></div><div id="pwCards"></div></div>
      <div class="card sec"><div class="head" style="margin-bottom:6px"><h3>Team radio</h3><span class="small mute" id="pwRadioSub"></span></div><ul class="radios" id="pwRadio"></ul></div>
    </div>
    <div>
      <div class="card tower" id="pwTower"><div class="empty"><span class="spin"></span> Carico i dati della sessione da OpenF1…</div></div>
      <div class="grid g2 sec" id="pwFanta"></div>
      <div class="card sec" id="pwWx"></div>
      <div class="card sec"><h3>Direzione gara</h3><ul class="msgs" id="pwMsgs" style="padding-left:18px;margin:8px 0 0"></ul></div>
    </div>
  </div>
  <p class="note" id="pwNote"></p>`;

  const stop = () => { S.timers.forEach(clearInterval); S.timers = []; cancelAnimationFrame(S.raf); };
  cleanup = stop;

  // sessioni
  try { S.sessions = await api('/api/sessions'); } catch (e) { $('#pwTower').innerHTML = `<div class="empty">Dati F1 non raggiungibili: ${esc(e.message)}</div>`; return; }
  if (!S.sessions.length) { $('#pwTower').innerHTML = '<div class="empty">Nessuna sessione disponibile</div>'; return; }
  const liveS = S.sessions.find(s => s.live);
  const pick = S.key && S.sessions.find(s => s.key === S.key) || liveS || S.sessions.find(s => s.name === 'Race' && Date.parse(s.end) < Date.now()) || S.sessions[0];
  $('#pwSess').innerHTML = S.sessions.map(s => `<option value="${s.key}" ${s.key === pick.key ? 'selected' : ''}>${s.live ? '● LIVE · ' : ''}${esc(s.country)} ${s.year} · ${esc(s.name)} · ${fmtD(s.start)}</option>`).join('');
  $('#pwSess').onchange = () => openSession(S.sessions.find(s => s.key === +$('#pwSess').value));
  $('#pwTeams').onclick = e => { const b = e.target.closest('[data-team]'); if (!b) return; S.team = +b.dataset.team; localStorage.setItem('ff1team', S.team); for (const x of document.querySelectorAll('#pwTeams [data-team]')) x.setAttribute('aria-pressed', +x.dataset.team === S.team); drawAll(); };
  $('#pwPlay').onclick = () => { S.playing = !S.playing; if (S.playing && S.t >= Date.parse(S.sess.end)) S.t = Date.parse(S.sess.start); $('#pwPlay').textContent = S.playing ? '❚❚' : '▶'; };
  $('#pwSpeed').onchange = () => { S.speed = +$('#pwSpeed').value; };
  $('#pwRange').oninput = () => { const a = Date.parse(S.sess.start), b = Date.parse(S.sess.end); S.t = a + (b - a) * $('#pwRange').value / 1000; S.lastFetch = 0; };

  async function openSession(s) {
    stop(); S.sess = s; S.snap = null; S.track = null; S.frames = {}; S.live = !!s.live; S.playing = false;
    S.t = S.live ? Date.now() : Date.parse(s.end);
    $('#pwPlay').textContent = '▶';
    $('#pwScrub').hidden = S.live;
    $('#pwMode').innerHTML = S.live ? '<span class="live">LIVE</span>' : '<span class="chip">Replay</span>';
    $('#pwSvg').innerHTML = '<text x="500" y="345" text-anchor="middle" fill="#5b6375" font-size="22">Disegno il tracciato…</text>';
    api('/api/track?session=' + s.key).then(tr => { S.track = prepTrack(tr); drawTrack(); }).catch(() => { $('#pwSvg').innerHTML = '<text x="500" y="345" text-anchor="middle" fill="#5b6375" font-size="22">Tracciato non disponibile</text>'; });
    await fetchSnap(true);
    let prev = performance.now();
    S.timers.push(setInterval(() => { // orologio e aggiornamenti
      const now = performance.now(), dt = now - prev; prev = now;
      if (S.live) S.t = Date.now();
      else if (S.playing) { S.t = Math.min(Date.parse(S.sess.end), S.t + dt * S.speed); if (S.t >= Date.parse(S.sess.end)) { S.playing = false; $('#pwPlay').textContent = '▶'; } }
      const need = S.live ? 6000 : Math.max(2500, 30000 / S.speed);
      if (Date.now() - S.lastFetch > need) fetchSnap();
      if (!S.live) { const a = Date.parse(S.sess.start), b = Date.parse(S.sess.end); $('#pwRange').value = Math.round((S.t - a) / (b - a) * 1000); }
      $('#pwClock').textContent = new Date(S.t).toLocaleTimeString('it-IT');
    }, 250));
    const loop = () => { drawCars(); S.raf = requestAnimationFrame(loop); };
    S.raf = requestAnimationFrame(loop);
  }

  async function fetchSnap() {
    S.lastFetch = Date.now();
    const url = `/api/live?session=${S.sess.key}${S.live ? '' : '&t=' + encodeURIComponent(new Date(S.t).toISOString())}`;
    try { S.snap = await api(url); S.err = null; } catch (e) { S.err = e.message; }
    const m = Math.floor(S.t / 60e3) * 60e3;
    for (const k of [m, m + 60e3]) if (!S.frames[k] && !(S.live && k > Date.now())) { S.frames[k] = { pending: true }; api(`/api/frames?session=${S.sess.key}&t=${new Date(k + 1000).toISOString()}`).then(f => { S.frames[k] = f; }).catch(() => { S.frames[k] = { frames: {} }; }); }
    drawAll();
  }

  // --- tracciato ---
  function prepTrack(tr) {
    const pts = tr.points || []; if (pts.length < 20) return { pts: [], lapTime: tr.lapTime };
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const W = 1000, H = 690, pad = 50, s = Math.min((W - 2 * pad) / (x1 - x0 || 1), (H - 2 * pad) / (y1 - y0 || 1));
    const ox = (W - (x1 - x0) * s) / 2, oy = (H - (y1 - y0) * s) / 2;
    const P = (x, y) => [ox + (x - x0) * s, H - (oy + (y - y0) * s)];
    const scr = pts.map(([x, y]) => P(x, y));
    const cum = [0]; for (let i = 1; i < scr.length; i++) cum.push(cum[i - 1] + Math.hypot(scr[i][0] - scr[i - 1][0], scr[i][1] - scr[i - 1][1]));
    return { pts: scr, cum, len: cum[cum.length - 1], P, lapTime: tr.lapTime };
  }
  function at(fr) { const T = S.track, d = ((fr % 1) + 1) % 1 * T.len; let lo = 0, hi = T.cum.length - 1; while (lo < hi) { const m = (lo + hi) >> 1; if (T.cum[m] < d) lo = m + 1; else hi = m; } return T.pts[lo]; }
  function drawTrack() {
    const T = S.track, svg = $('#pwSvg');
    if (!T || !T.pts.length) { svg.innerHTML = '<text x="500" y="345" text-anchor="middle" fill="#5b6375" font-size="22">Tracciato non disponibile per questa sessione</text>'; return; }
    const d = 'M' + T.pts.map(p => p.map(v => v.toFixed(1)).join(',')).join('L') + 'Z';
    const [sx, sy] = T.pts[0];
    svg.innerHTML = `<path d="${d}" fill="none" stroke="#252b39" stroke-width="22" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#3a4257" stroke-width="10" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#5b6375" stroke-width="1.5" stroke-dasharray="6 10"/><rect x="${sx - 3}" y="${sy - 14}" width="6" height="28" fill="#fff"/><g id="pwCars"></g>`;
    drawCars();
  }
  function carXY(c) {
    const T = S.track; if (!T || !T.pts.length) return null;
    const m = Math.floor(S.t / 60e3) * 60e3, f = S.frames[m];
    const fr = f && f.frames && f.frames[c.num];
    if (fr) { const sec = (S.t - m) / 1000, a = Math.floor(sec); const p0 = fr[a] || fr[a - 1] || fr[a - 2], p1 = fr[a + 1] || p0; if (p0) { const k = sec - a; return T.P(p0[0] + (p1[0] - p0[0]) * k, p0[1] + (p1[1] - p0[1]) * k); } }
    // stima: avanzamento nel giro dal momento di inizio giro
    if (c.lapStart && T.lapTime && S.snap && /race|sprint|practice|qual/i.test(S.snap.session.name)) { const lt = (c.pace || c.last || T.lapTime); const frc = (S.t - Date.parse(c.lapStart)) / 1000 / lt; if (frc >= 0 && frc < 1.6) return at(Math.min(frc, 0.999)); }
    return null;
  }
  function mineSet() {
    const L = S.snap && S.snap.lineups && S.snap.lineups[S.team];
    const l = L && !L.hidden ? L : S.manual;
    if (!l) return { drv: new Set(), team: null, l: null };
    return { drv: new Set([l.p1, l.p2]), team: l.t, l };
  }
  function drawCars() {
    const g = document.getElementById('pwCars'); if (!g || !S.snap) return;
    const M = mineSet(), tc = team(S.team).color;
    const cars = S.snap.cars.slice().sort((a, b) => (M.drv.has(a.code) ? 1 : 0) - (M.drv.has(b.code) ? 1 : 0));
    let html = '';
    for (const c of cars) {
      if (c.out) continue;
      const p = carXY(c); if (!p) continue;
      const mine = M.drv.has(c.code), con = M.team && c.team === M.team;
      html += `<g transform="translate(${p[0].toFixed(1)},${p[1].toFixed(1)})">${mine ? `<circle r="17" fill="none" stroke="${tc}" stroke-width="3"/>` : con ? `<circle r="14" fill="none" stroke="${tc}" stroke-width="2" stroke-dasharray="3 3"/>` : ''}<circle r="${mine ? 10 : 7}" fill="${c.color || '#888'}" stroke="#0a0c11" stroke-width="2"/>${mine || con || (c.pos && c.pos <= 3) ? `<text x="${mine ? 20 : 15}" y="5" fill="#fff" font-size="${mine ? 17 : 13}" font-weight="800" paint-order="stroke" stroke="#0a0c11" stroke-width="4">${esc(c.code)}</text>` : ''}</g>`;
    }
    g.innerHTML = html;
  }

  // --- pannelli ---
  function drawAll() {
    const sn = S.snap;
    if (S.err && !sn) { $('#pwTower').innerHTML = `<div class="empty">${esc(S.err)}${S.live ? '<br><br>Con l\'accesso gratuito i dati di questa sessione arrivano a sessione finita: scegli una sessione conclusa per il replay.' : ''}</div>`; return; }
    if (!sn) return;
    const M = mineSet();
    const flag = sn.flag ? `<span class="flag ${esc(sn.flag)}">${esc(sn.flag === 'SC' ? 'SAFETY CAR' : sn.flag)}</span>` : '';
    const wx = sn.weather;
    $('#pwHud').innerHTML = `<span class="chip">${esc(sn.session.country)} · ${esc(sn.session.name)}</span>${sn.lap ? `<span class="chip mono">Giro ${sn.lap}${sn.totalLaps ? '/' + sn.totalLaps : ''}</span>` : ''}${flag}${wx ? `<span class="chip">🌡 ${nf(wx.track, 0)}° pista</span>${wx.rain ? '<span class="flag WET">🌧 Pioggia</span>' : wx.rainRecent ? '<span class="chip warn">🌧 Pioggia di recente</span>' : ''}` : ''}${S.err ? '<span class="chip warn">dati in ritardo</span>' : ''}`;
    $('#pwTower').innerHTML = `<table><thead><tr><th>Pos</th><th>Pilota</th><th class="r">Distacco</th><th class="c">Gomma</th><th class="r">Soste</th><th class="r">Passo</th></tr></thead><tbody>${sn.cars.map(c => `<tr class="${M.drv.has(c.code) || (M.team && c.team === M.team) ? 'sel' : ''}"><td class="mono">${c.out ? `<span class="bad small">${esc(c.status)}</span>` : c.pos || '–'}</td><td><span class="code"><span class="dot" style="background:${c.color || '#888'}"></span>${esc(c.code)}${M.drv.has(c.code) ? ' <span style="color:' + team(S.team).color + '">●</span>' : ''}</span></td><td class="r mono small">${c.out ? `<span class="bad">${esc(c.note)}</span>` : c.pos === 1 ? 'Leader' : c.gap == null ? '' : typeof c.gap === 'number' ? '+' + nf(c.gap, 1) : esc(c.gap)}</td><td class="c">${tyre(c.compound)}<span class="small dim mono"> ${c.tyreAge ?? ''}</span></td><td class="r mono">${c.stops}</td><td class="r mono small">${lapT(c.pace)}</td></tr>`).join('')}</tbody></table>`;
    $('#pwMsgs').innerHTML = sn.msgs.length ? sn.msgs.map(m => `<li><span class="mono dim small">${m.lap ? 'G' + m.lap : fmtT(m.t)}</span> ${esc(m.msg)}</li>`).join('') : '<li class="mute">Nessun messaggio</li>';
    drawMine(); drawFanta(); drawWx(); drawRadio();
    $('#pwNote').innerHTML = `Dati OpenF1${S.live ? ' in tempo reale' : ', replay della sessione'}. Strategia e passo sono stime: passo = media degli ultimi 5 giri puliti; soste previste dalla vita tipica delle mescole (S≈20, M≈30, H≈40 giri). ${sn.demo ? `<b>Prova del pitwall:</b> ${esc(sn.demo)}, con le formazioni note.` : ''}`;
  }
  function carCard(c, label) {
    if (!c) return `<div class="card"><div class="mute">${esc(label)}: non in pista in questa sessione</div></div>`;
    const tl = (S.snap.totalLaps || S.snap.lap || 1);
    const bar = c.stints.map(s => { const to = s.to || S.snap.lap || s.from; const w = Math.max(1, (to - s.from + 1) / tl * 100); return `<i style="width:${w}%;background:${TCOL[s.c] || 'var(--dim)'}" title="${esc(s.c)} giri ${s.from}-${to}"></i>`; }).join('');
    const det = S.snap.fanta && S.snap.fanta.detail && S.snap.fanta.detail[c.code];
    return `<div class="card carcard" style="--cc:${c.color || '#888'}">
      <div class="head" style="margin-bottom:4px"><div><div class="small mute">${esc(label)} · ${esc(c.teamName || '')}</div><h3 style="font-size:22px">${esc(c.name)}</h3></div><div class="big">${c.out ? `<span class="bad" style="font-size:26px">${esc(c.status)}</span>` : 'P' + (c.pos || '–')}</div></div>
      <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap">${tyre(c.compound)} <b>${esc(c.compound || 'Gomma sconosciuta')}</b><span class="mute small">${c.tyreAge != null ? c.tyreAge + ' giri' : ''}</span><span class="chip">${c.stops} ${c.stops === 1 ? 'sosta fatta' : 'soste fatte'}</span>${c.plan != null && !c.out ? `<span class="chip" style="border-color:var(--red)">Strategia: ${c.plan} ${c.plan === 1 ? 'sosta' : 'soste'}</span>` : ''}</div>
      ${c.note ? `<div class="small mute" style="margin-top:6px">${esc(c.note)}</div>` : ''}
      <div class="stintbar">${bar}</div>
      <div class="stats"><div><span>Passo</span><b>${lapT(c.pace)}</b></div><div><span>Ultimo</span><b>${lapT(c.last)}</b></div><div><span>Degrado</span><b>${c.slope == null ? '–' : (c.slope >= 0 ? '+' : '') + nf(c.slope, 2) + 's'}</b></div><div><span>Distacco</span><b>${c.pos === 1 ? 'leader' : c.gap == null ? '–' : typeof c.gap === 'number' ? '+' + nf(c.gap, 1) : esc(c.gap)}</b></div><div><span>Migliore</span><b>${lapT(c.best)}</b></div><div><span>Punti fanta</span><b>${det ? det.tot : '–'}</b></div></div>
      ${c.pits.length ? `<div class="small mute" style="margin-top:8px">Soste: ${c.pits.map(p => `giro ${p.lap}${p.stop ? ` (${nf(p.stop, 1)} s)` : ''}`).join(' · ')}</div>` : ''}</div>`;
  }
  function drawMine() {
    const sn = S.snap, t = team(S.team), L = sn.lineups[S.team];
    // la parte con le tendine si ridisegna solo quando cambia squadra, sessione o formazione:
    // così una tendina aperta non si chiude a ogni aggiornamento dei tempi
    const key = JSON.stringify([S.team, S.sess.key, L || null, sn.cars.map(c => c.code).join()]);
    if (S.pickKey !== key) {
      S.pickKey = key;
      if (L && L.hidden) $('#pwPick').innerHTML = `<div class="card"><h3>${esc(t.name)}</h3><div class="mute" style="margin-top:6px">🔒 Formazione invisibile fino all'inizio delle qualifiche</div></div>`;
      else {
        const l = L || S.manual;
        $('#pwPick').innerHTML = `<div class="card" style="margin-bottom:12px"><div class="head" style="margin-bottom:8px"><h3>${esc(t.name)}</h3><span class="small mute">${L ? `Formazione del GP${sn.demo ? ' (prova)' : ''}` : 'Nessuna formazione per questa sessione: scegli chi seguire'}</span></div>
          ${L ? `<div style="font:900 22px/1.2 var(--font)">${esc(lastName(L.p1))} · ${esc(lastName(L.p2))} · ${esc(f1t(L.t).name)}${L.pu ? ` <span class="chip">PU ${L.pu}</span>` : ''}</div>` : `<div class="grid g3" style="gap:8px">${['p1', 'p2', 't'].map((k, i) => `<div><label for="pwM${k}">${['Pilota 1', 'Pilota 2', 'Scuderia'][i]}</label><select id="pwM${k}"><option value="">—</option>${(k === 't' ? Object.keys(LG.f1teams).map(c => `<option value="${c}" ${l && l.t === c ? 'selected' : ''}>${esc(f1t(c).name)}</option>`) : sn.cars.map(c => `<option value="${esc(c.code)}" ${l && l[k] === c.code ? 'selected' : ''}>${esc(c.name)}</option>`)).join('')}</select></div>`).join('')}</div>`}</div>`;
        bindManual();
      }
    }
    if (L && L.hidden) { $('#pwCards').innerHTML = ''; return; }
    const l = L || S.manual;
    if (!l) { $('#pwCards').innerHTML = ''; return; }
    const by = c => c && sn.cars.find(x => x.code === c);
    const tcars = l.t ? sn.cars.filter(x => x.team === l.t) : [];
    const tp = sn.fanta && sn.fanta.tp && l.t ? sn.fanta.tp[l.t] : null;
    $('#pwCards').innerHTML = `<div class="grid g2">${l.p1 ? carCard(by(l.p1), 'Pilota 1') : ''}${l.p2 ? carCard(by(l.p2), 'Pilota 2') : ''}</div>
      ${l.t ? `<div class="card sec" style="border-top:4px solid ${f1t(l.t).color}"><div class="head" style="margin-bottom:8px"><h3>Scuderia · ${esc(f1t(l.t).name)}</h3><span class="mono">${tp != null ? tp + ' punti fanta' : ''}</span></div>
      <table><tbody>${tcars.map(c => `<tr><td class="mono">${c.out ? `<span class="bad">${esc(c.status)}</span>` : 'P' + (c.pos || '–')}</td><td><b>${esc(c.code)}</b></td><td>${tyre(c.compound)} <span class="small dim">${c.tyreAge ?? ''} giri</span></td><td>${c.out ? `<span class="bad">${esc(c.note)}</span>` : `${c.stops} ${c.stops === 1 ? 'sosta' : 'soste'}${c.plan != null ? ` · strategia a ${c.plan}` : ''}`}</td><td class="r mono small">${lapT(c.pace)}</td></tr>`).join('') || '<tr><td class="mute">Auto non trovate</td></tr>'}</tbody></table></div>` : ''}`;
  }
  function bindManual() { for (const k of ['p1', 'p2', 't']) { const s = document.getElementById('pwM' + k); if (s) s.onchange = () => { S.manual = { ...(S.manual || {}), [k]: s.value }; if (!S.manual.p1 && !S.manual.p2 && !S.manual.t) S.manual = null; drawAll(); }; } }
  function drawWx() {
    const w = S.snap.weather, box = $('#pwWx');
    if (!w) { box.innerHTML = '<h3>Meteo in pista</h3><div class="mute small" style="margin-top:6px">Nessun dato meteo per questa sessione</div>'; return; }
    const dirs = ['N', 'NE', 'E', 'SE', 'S', 'SO', 'O', 'NO'], dir = w.windDir != null ? dirs[Math.round(w.windDir / 45) % 8] : '';
    const trend = w.trackTrend == null || Math.abs(w.trackTrend) < 0.3 ? 'stabile' : w.trackTrend > 0 ? `in salita (+${nf(w.trackTrend, 1)}° in 15')` : `in calo (${nf(w.trackTrend, 1)}° in 15')`;
    box.innerHTML = `<div class="head" style="margin-bottom:8px"><h3>Meteo in pista</h3>${w.rain ? '<span class="flag WET">🌧 Pioggia</span>' : w.rainRecent ? '<span class="chip warn">Pioggia negli ultimi 15 minuti</span>' : '<span class="chip">Asciutto</span>'}</div>
      <div class="stats" style="margin-top:0"><div><span>Pista</span><b>${nf(w.track, 1)}°</b></div><div><span>Aria</span><b>${nf(w.air, 1)}°</b></div><div><span>Umidità</span><b>${nf(w.hum, 0)}%</b></div><div><span>Vento</span><b>${nf(w.wind, 1)} m/s</b></div><div><span>Direzione</span><b>${dir || '–'}</b></div><div><span>Ora</span><b>${fmtT(w.at)}</b></div></div>
      <div class="small mute" style="margin-top:8px">Temperatura della pista ${trend}${w.rain || w.rainRecent ? ' · occhio alle gomme intermedie' : ''}.</div>`;
  }
  // radio: si aggiungono le nuove in cima senza ricreare quelle già presenti (un audio in ascolto non si interrompe)
  function drawRadio() {
    const M = mineSet(), sn = S.snap, list = $('#pwRadio');
    const tc = M.team ? sn.cars.filter(c => c.team === M.team).map(c => c.code) : [];
    const want = new Set([...M.drv, ...tc]);
    const items = sn.radios.filter(r => r.code && want.has(r.code)).slice(-10).reverse();
    $('#pwRadioSub').textContent = want.size ? `${items.length ? items.length + ' messaggi' : 'nessun messaggio'} dei piloti seguiti` : 'scegli una squadra o dei piloti';
    const keep = new Set(items.map(r => r.url));
    for (const li of [...list.children]) if (!keep.has(li.dataset.url)) li.remove();
    let prev = null;
    for (const r of items) {
      let li = [...list.children].find(x => x.dataset.url === r.url);
      if (!li) {
        const car = sn.cars.find(c => c.code === r.code) || {};
        li = document.createElement('li'); li.dataset.url = r.url;
        li.innerHTML = `<div class="rhead"><span class="dot" style="background:${car.color || '#888'}"></span><b>${esc(r.code)}</b><span class="mono small dim">${fmtT(r.t)}</span></div><audio controls preload="none" src="${esc(r.url)}"></audio>`;
      }
      if (prev ? prev.nextSibling !== li : list.firstChild !== li) list.insertBefore(li, prev ? prev.nextSibling : list.firstChild);
      prev = li;
    }
    if (!items.length && !list.children.length) list.innerHTML = '';
  }
  function drawFanta() {
    const F = S.snap.fanta, box = $('#pwFanta');
    if (!F) { box.innerHTML = `<div class="card" style="grid-column:1/-1"><h3>Classifiche fanta live</h3><div class="mute small" style="margin-top:6px">Disponibili durante gara e sprint di un GP del calendario${S.snap.session.year < LG.season ? ' (o della gara di prova)' : ''}.</div></div>`; return; }
    const day = F.day.filter(r => r.score != null);
    box.innerHTML = `<div class="card"><div class="head" style="margin-bottom:6px"><h3>Gara fanta</h3>${F.provisional ? '<span class="live">LIVE</span>' : '<span class="chip">Finale</span>'}</div>
      ${day.length ? `<table><tbody>${day.map(r => `<tr class="${r.team === S.team ? 'me' : ''}"><td class="mono">${r.pos}</td><td>${esc(team(r.team).short)}</td><td class="small dim">${esc(r.lineup.p1)} ${esc(r.lineup.p2)} ${esc(r.lineup.t)}</td><td class="r mono"><b>${r.score}</b></td></tr>`).join('')}</tbody></table>` : '<div class="mute small">Nessuna formazione inserita per questo GP</div>'}</div>
      <div class="card"><div class="head" style="margin-bottom:6px"><h3>Mondiale live</h3></div><table><tbody>${F.mondiale.map((r, i) => { const prev = [...F.mondiale].sort((a, b) => b.before - a.before).findIndex(x => x.team === r.team); const mv = prev - i; return `<tr class="${r.team === S.team ? 'me' : ''}"><td class="mono">${i + 1}</td><td>${esc(team(r.team).short)} ${mv > 0 ? `<span class="up small">▲${mv}</span>` : mv < 0 ? `<span class="down small">▼${-mv}</span>` : ''}</td><td class="r mono"><b>${r.total}</b></td><td class="r mono small dim">${r.add ? '+' + r.add : ''}</td></tr>`; }).join('')}</tbody></table></div>`;
  }

  await openSession(pick);
}

route();
})();
