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
const routes = { '': home, squadre, squadra, piloti, pilota, classifica, sviluppi, calendario, 'ultimo-gp': ultimo, gp: ultimo, albo, regolamento, downloads, formazione, pitwall };
async function route() {
  if (cleanup) { cleanup(); cleanup = null; }
  const h = location.hash.replace(/^#\/?/, '');
  const [p, q] = h.split('?');
  const [name, arg] = p.split('/');
  const fn = routes[name] || home;
  for (const a of document.querySelectorAll('#nav a')) a.getAttribute('href') === '#/' + name ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current');
  app.innerHTML = '<div class="empty"><span class="spin"></span> Caricamento…</div>';
  try { await league(); await fn(arg, new URLSearchParams(q || '')); }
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

async function home() {
  const g = nextGP(), st = standings();
  const winner = LG.albo[LG.albo.length - 1];
  const tiles = [['#/formazione', 'Schiera formazione', 'Piloti, scuderia, power unit', '🏁', 1], ['#/pitwall', 'Pitwall', 'Live timing per ogni squadra', '📡', 1], ['#/classifica', 'Classifica', 'Il Mondiale della lega', '🏆'], ['#/ultimo-gp', 'Ultimo GP', 'Punteggi di giornata', '⏱️'], ['#/sviluppi', 'Sviluppi vettura', 'Motore, aero, telaio', '🔧'], ['#/squadre', 'Squadre', '11 scuderie della lega', '👥'], ['#/calendario', 'Calendario', '24 Gran Premi', '📅'], ['#/regolamento', 'Regolamento', 'Tutte le regole', '📘']];
  app.innerHTML = `
  <section class="hero">
    <div class="card next">
      <div class="kick">Prossimo GP · round ${g.n}/${LG.calendar.length}</div>
      <h1 style="margin:8px 0 10px">${esc(g.name)}</h1>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">${compChip(g.comp, g.assumed)}${g.sprint ? '<span class="chip">Sprint</span>' : ''}<span class="chip">${g.laps} giri</span><span class="mute">${fmtD(g.date, { weekday: 'long', day: 'numeric', month: 'long' })}</span></div>
      <div class="small mute" style="margin-top:16px">Consegna formazione entro</div>
      ${countdownHTML(LG.computed.deadline)}
      <div style="display:flex;gap:10px;margin-top:20px;flex-wrap:wrap"><a class="btn pri" href="#/formazione">Schiera la formazione</a><a class="btn" href="#/pitwall">Apri il pitwall</a></div>
    </div>
    <div class="card">
      <div class="head"><h3>Classifica</h3><a class="small mute" href="#/classifica">Completa →</a></div>
      <table><tbody>${st.slice(0, 6).map((t, i) => `<tr class="${t.id === ME ? 'me' : ''}"><td class="mono dim">${i + 1}</td><td><span class="dot" style="background:${t.color}"></span> <a href="#/squadra/${t.id}" style="text-decoration:none;font-weight:700">${esc(t.name)}</a></td><td class="r mono"><b>${t.points}</b></td></tr>`).join('')}</tbody></table>
      <div class="note">Campione in carica: <b class="gold">${esc(winner.winner)}</b> (${winner.year})</div>
    </div>
  </section>
  <section class="tiles sec">${tiles.map(t => `<a class="tile ${t[4] ? 'hot' : ''}" href="${t[0]}"><span class="ic" aria-hidden="true">${t[3]}</span><b>${t[1]}</b><span>${t[2]}</span></a>`).join('')}</section>`;
  tickCountdowns();
}

// ---------- CLASSIFICA ----------
function standings() { return [...LG.teams].sort((a, b) => b.points - a.points || a.name.localeCompare(b.name)); }
async function classifica() {
  const st = standings(), days = LG.computed.days, gps = Object.keys(days).map(Number).sort((a, b) => a - b);
  app.innerHTML = `<div class="head"><div><div class="kick">Mondiale ${LG.season}</div><h2>Classifica</h2></div><span class="mute">${gps.length ? `Dopo il GP ${gps[gps.length - 1]} · ${esc(LG.calendar[gps[gps.length - 1] - 1].name)}` : 'La stagione non è ancora iniziata'}</span></div>
  <div class="card scroll"><table><thead><tr><th>Pos.</th><th>Squadra</th><th class="r">Punti</th><th class="r">Distacco</th>${gps.map(n => `<th class="c" title="${esc(LG.calendar[n - 1].name)}">${esc(LG.calendar[n - 1].code)}</th>`).join('')}</tr></thead>
  <tbody>${st.map((t, i) => `<tr class="${t.id === ME ? 'me' : ''}"><td class="mono">${i + 1}</td><td><span class="dot" style="background:${t.color}"></span> <a href="#/squadra/${t.id}" style="font-weight:700;text-decoration:none">${esc(t.name)}</a></td><td class="r mono"><b>${t.points}</b></td><td class="r mono dim">${i ? t.points - st[0].points : '–'}</td>${gps.map(n => { const r = days[n].find(x => x.team === t.id); return `<td class="c mono small">${r && r.pos ? `<span class="${r.pos === 1 ? 'gold' : r.pos <= 3 ? '' : 'dim'}">${r.pos}º</span>` : '·'}</td>`; }).join('')}</tr>`).join('')}</tbody></table></div>
  <p class="note">Punti per piazzamento di giornata: ${LG.rules.mpts.join(' · ')}. I punteggi di giornata si calcolano da soli dai risultati F1; quelli ufficiali inseriti dall'amministratore hanno la precedenza.</p>`;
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
    <div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap"><a class="btn pri" href="#/pitwall?team=${t.id}">Pitwall di ${esc(t.short)}</a><a class="btn" href="#/formazione?team=${t.id}">Schiera formazione</a></div></div>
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

// ---------- CALENDARIO ----------
async function calendario() {
  const now = Date.now(), next = LG.computed.next;
  app.innerHTML = `<div class="head"><div><div class="kick">Stagione ${LG.season}</div><h2>Calendario</h2></div><div style="display:flex;gap:6px;flex-wrap:wrap">${compChip('M')}${compChip('A')}${compChip('T')}<span class="chip">* da confermare</span></div></div>
  <div class="card" style="padding:6px">${LG.calendar.map(g => { const done = Date.parse(g.date) < now && g.n !== next; return `<div class="round ${done ? 'done' : ''} ${g.n === next ? 'next' : ''}"><div class="rn">${String(g.n).padStart(2, '0')}</div>
    <div><div style="font-weight:800;font-size:18px">${esc(g.name)} <span class="dim small mono">${esc(g.code)}</span></div><div class="small mute">${fmtD(g.date, { weekday: 'short', day: 'numeric', month: 'long' })} · ${g.laps} giri${g.sprint ? ' · Sprint' : ''}</div></div>
    <div style="display:flex;gap:8px;align-items:center">${compChip(g.comp, g.assumed)}${g.n === next ? '<span class="chip" style="border-color:var(--red);color:var(--red)">Prossimo</span>' : done ? `<a class="small" href="#/gp/${g.n}">Risultati</a>` : ''}</div></div>`; }).join('')}</div>
  <p class="note">La componente chiave dà il bonus di sviluppo su quella pista (dal 4º GP). I primi tre GP sono senza bonus.</p>`;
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
async function sviluppi() {
  const R = LG.rules;
  app.innerHTML = `<div class="head"><div><div class="kick">Sviluppo vettura</div><h2>Sviluppi</h2></div></div>
  <div class="grid g2">
    <div class="card"><h3>Consegna sviluppo</h3>
      <div class="grid g2" style="margin-top:12px"><div><label for="dvTeam">Squadra</label><select id="dvTeam">${LG.teams.map(t => `<option value="${t.id}" ${t.id === ME ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div><div><label for="dvPin">PIN squadra</label><input id="dvPin" type="password" autocomplete="off" inputmode="numeric"></div></div>
      <div class="small mute" style="margin:14px 0 6px">Pacchetti singoli (massimo 2 insieme: +2 settimane ciascuno)</div>
      <div class="grid g2">${[1, 2].map(i => `<div class="grid g2" style="gap:8px"><div><label for="dvC${i}">Componente ${i}</label><select id="dvC${i}"><option value="">—</option><option value="M">Motore</option><option value="A">Aerodinamica</option><option value="T">Telaio</option></select></div><div><label for="dvL${i}">Livello</label><select id="dvL${i}">${R.devCost.map((c, k) => `<option value="${k + 1}">Liv ${k + 1} · ${c} mln · ${R.devWeeks[k]} sett.</option>`).join('')}</select></div></div>`).join('')}</div>
      <div style="margin-top:12px"><label for="dvPack">Oppure pacchetto completo (+1 a tutti i componenti, occupa entrambi gli slot)</label><select id="dvPack"><option value="0">Nessuno</option>${R.packs.map((p, k) => `<option value="${k + 1}">Pacchetto ${k + 1} · ${p.cost} mln · ${p.weeks} sett.</option>`).join('')}</select></div>
      <div class="head" style="margin:16px 0 0;align-items:center"><div class="kpi"><div class="l">Costo</div><div class="n" id="dvCost" style="font-size:28px">0 mln</div></div><button class="btn pri" id="dvSend">Consegna sviluppo</button></div>
      <p class="note">Si parte il lunedì dopo la consegna (entro venerdì); l'effetto vale dal lunedì dopo la fine.</p></div>
    <div class="card"><h3>Livelli attuali</h3><div class="scroll" style="margin-top:10px"><table><thead><tr><th>Squadra</th><th>Motore</th><th>Aero</th><th>Telaio</th></tr></thead><tbody>${LG.teams.map(t => `<tr class="${t.id === ME ? 'me' : ''}"><td>${esc(t.name)}</td>${['M', 'A', 'T'].map(c => `<td><span class="mono">${t.dev[c]}</span> <span class="dim small">${nf(multVal(t.dev[c]), 2)}</span></td>`).join('')}</tr>`).join('')}</tbody></table></div></div>
  </div>
  <div class="card sec"><h3>Sviluppi consegnati</h3><div class="scroll" style="margin-top:10px">${LG.developments.length ? `<table><thead><tr><th>Data</th><th>Squadra</th><th>Pacchetti singoli</th><th>Completo</th><th class="r">Costo</th></tr></thead><tbody>${LG.developments.slice().reverse().map(d => `<tr><td>${fmtD(d.date)}</td><td>${esc(team(d.team).name)}</td><td>${(d.singles || []).map(s => `${compChip(s.c)} liv ${s.lvl}`).join(' ') || '–'}</td><td>${d.pack ? 'Pacchetto ' + d.pack : '–'}</td><td class="r mono">${nf(d.cost, 1)} mln</td></tr>`).join('')}</tbody></table>` : '<div class="empty">Nessuno sviluppo consegnato</div>'}</div></div>`;
  const read = () => { const s = []; for (const i of [1, 2]) { const c = $('#dvC' + i).value; if (c) s.push({ c, lvl: +$('#dvL' + i).value }); } return { singles: s, pack: +$('#dvPack').value }; };
  const upd = () => { const d = read(); const cost = d.singles.reduce((a, x) => a + R.devCost[x.lvl - 1], 0) + (d.pack ? R.packs[d.pack - 1].cost : 0); $('#dvCost').textContent = nf(cost, 1) + ' mln'; };
  for (const id of ['dvC1', 'dvL1', 'dvC2', 'dvL2', 'dvPack']) $('#' + id).onchange = upd;
  $('#dvSend').onclick = async () => {
    const d = read(); if (d.singles.length && d.pack) return toast('Il pacchetto completo occupa entrambi gli slot: scegli uno o l\'altro');
    try { const r = await api('/api/dev', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ team: +$('#dvTeam').value, pin: $('#dvPin').value, ...d }) }); toast(`✓ Sviluppo consegnato · ${nf(r.cost, 1)} mln`); await league(true); sviluppi(); }
    catch (e) { toast('⚠ ' + esc(e.message)); }
  };
}

// ---------- SCHIERA FORMAZIONE ----------
async function formazione(_, q) {
  const g = nextGP(), R = LG.rules;
  const tid = +(q.get('team') || localStorage.getItem('ff1team') || ME);
  const delivered = LG.lineups[g.n] || {};
  const dOpts = Object.keys(LG.drivers).sort((a, b) => (valOf(b) || 0) - (valOf(a) || 0)).map(c => `<option value="${c}">${esc(drvName(c))} · ${nf(valOf(c))}</option>`).join('');
  const tOpts = Object.keys(LG.f1teams).sort((a, b) => (valOf(b) || 0) - (valOf(a) || 0)).map(c => `<option value="${c}">${esc(f1t(c).name)} · ${nf(valOf(c))}</option>`).join('');
  const ctr = id => `<select id="${id}" aria-label="Durata contratto" style="width:auto">${[1, 2, 3].map(x => `<option value="${x}">${x} ${x > 1 ? 'gare' : 'gara'}</option>`).join('')}</select>`;
  app.innerHTML = `<div class="head"><div><div class="kick">GP ${g.n} · ${esc(g.name)} · ${fmtD(g.date, { day: 'numeric', month: 'long' })}</div><h2>Schiera la formazione</h2></div><div>${compChip(g.comp, g.assumed)}</div></div>
  <div class="grid g2">
    <div class="card">
      <div class="grid g2"><div><label for="fTeam">Squadra</label><select id="fTeam">${LG.teams.map(t => `<option value="${t.id}" ${t.id === tid ? 'selected' : ''}>${esc(t.name)}</option>`).join('')}</select></div><div><label for="fPin">PIN squadra</label><input id="fPin" type="password" autocomplete="off" inputmode="numeric"></div></div>
      <div class="sec" style="margin-top:18px;display:grid;gap:12px">
        <div><label for="fP1">Pilota 1</label><div style="display:flex;gap:8px"><select id="fP1">${dOpts}</select>${ctr('fC1')}</div></div>
        <div><label for="fP2">Pilota 2</label><div style="display:flex;gap:8px"><select id="fP2">${dOpts}</select>${ctr('fC2')}</div></div>
        <div><label for="fT">Scuderia</label><div style="display:flex;gap:8px"><select id="fT">${tOpts}</select>${ctr('fCT')}</div></div>
        <div class="grid g2"><div><label for="fPU">Power unit</label><select id="fPU">${Array.from({ length: R.puMax }, (_, i) => `<option value="${i + 1}">Motore ${i + 1}</option>`).join('')}</select></div>
        <div><label for="fHid">Visibilità</label><select id="fHid"><option value="0">Visibile a tutti</option><option value="1">Formazione invisibile</option></select></div></div>
      </div>
      <div class="sec" style="margin-top:18px"><div class="head" style="margin-bottom:6px"><span class="mute small">Crediti</span><b class="mono" id="fCred">0 / ${R.cap}</b></div><div class="bar"><i id="fBar" style="width:0"></i></div><ul class="small" id="fWarn" style="margin:10px 0 0;padding-left:18px"></ul></div>
      <div style="display:flex;gap:10px;margin-top:16px;align-items:center;flex-wrap:wrap"><button class="btn pri" id="fSend">Consegna formazione</button><span class="small mute">Chiude all'inizio delle qualifiche${g.sprint ? ' sprint' : ''}</span></div>
      ${countdownHTML(LG.computed.deadline)}
    </div>
    <div class="card"><h3>Formazioni consegnate · GP ${g.n}</h3><div class="scroll" style="margin-top:10px"><table><tbody>${LG.teams.map(t => { const l = delivered[t.id]; return `<tr class="${t.id === ME ? 'me' : ''}"><td><span class="dot" style="background:${t.color}"></span> ${esc(t.name)}</td><td>${!l ? '<span class="dim">–</span>' : l.hidden ? '🔒 invisibile' : `${esc(lastName(l.p1))} · ${esc(lastName(l.p2))} · ${esc(f1t(l.t).name)} <span class="dim small">PU ${l.pu}</span>`}</td></tr>`; }).join('')}</tbody></table></div>
    <p class="note">${esc(LG.values.note || '')}</p></div>
  </div>`;
  const tm = () => team($('#fTeam').value);
  const load = () => { const l = delivered[tm().id]; if (l && !l.hidden) { $('#fP1').value = l.p1; $('#fP2').value = l.p2; $('#fT').value = l.t; $('#fPU').value = l.pu; $('#fC1').value = l.c1 || 1; $('#fC2').value = l.c2 || 1; $('#fCT').value = l.ct || 1; $('#fHid').value = l.hidden ? 1 : 0; } else if (!$('#fP2').dataset.init) { $('#fP2').selectedIndex = 1; $('#fP2').dataset.init = 1; } };
  const check = () => {
    const t = tm(), w = [];
    const v = c => t.frozen[c] != null ? t.frozen[c] : valOf(c);
    const p1 = $('#fP1').value, p2 = $('#fP2').value, ft = $('#fT').value, pu = +$('#fPU').value;
    const cr = (v(p1) || 0) + (v(p2) || 0) + (v(ft) || 0);
    $('#fCred').textContent = `${nf(cr)} / ${R.cap}`; $('#fCred').className = 'mono ' + (cr > R.cap ? 'bad' : ''); $('#fBar').style.width = Math.min(100, cr / R.cap * 100) + '%'; $('#fBar').style.background = cr > R.cap ? 'var(--bad)' : 'var(--red)';
    if (p1 === p2) w.push('<span class="bad">Stesso pilota due volte</span>');
    if (cr > R.cap) w.push(`<span class="bad">Oltre il tetto di ${nf(cr - R.cap)} crediti</span>`);
    else w.push(`Avanzano ${nf(R.cap - cr)} crediti`);
    for (const c of [p1, p2, ft]) { const lim = c in LG.f1teams ? R.limT : R.limD, u = t.use[c] || 0; if (t.blocked.includes(c)) w.push(`<span class="warn">${esc(nm(c))} è bloccato dopo il contratto: punti dimezzati</span>`); if (u >= lim) w.push(`<span class="warn">${esc(nm(c))} ha finito gli utilizzi (${u}/${lim})</span>`); else if (u === lim - 1) w.push(`Ultimo utilizzo di ${esc(nm(c))}`); if (t.frozen[c] != null) w.push(`${esc(nm(c))} in contratto: valore congelato a ${nf(t.frozen[c])}`); }
    const used = (t.pu || {})[pu] || 0;
    w.push(used ? `Motore ${pu}: ${used + 1}º utilizzo, degrado −${nf(R.deg[Math.min(used, 9)], 2)}` : pu > 3 ? `<span class="warn">Prima volta del motore ${pu}: penalità di 5 posizioni in qualifica</span>` : `Motore ${pu} nuovo`);
    const dev = g.comp === '-' ? 1 : multVal(t.dev[g.comp]);
    w.push(`Moltiplicatore previsto: <b>${nf(dev - R.deg[Math.min(used, 9)], 2)}</b>`);
    $('#fWarn').innerHTML = w.map(x => `<li>${x}</li>`).join('');
  };
  $('#fTeam').onchange = () => { localStorage.setItem('ff1team', $('#fTeam').value); load(); check(); };
  for (const id of ['fP1', 'fP2', 'fT', 'fPU', 'fC1', 'fC2', 'fCT']) $('#' + id).onchange = check;
  $('#fSend').onclick = async () => {
    const b = { gp: g.n, team: +$('#fTeam').value, pin: $('#fPin').value, p1: $('#fP1').value, p2: $('#fP2').value, t: $('#fT').value, c1: +$('#fC1').value, c2: +$('#fC2').value, ct: +$('#fCT').value, pu: +$('#fPU').value, hidden: $('#fHid').value === '1' };
    $('#fSend').disabled = true;
    try { const r = await api('/api/lineup', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); toast(`✓ Formazione consegnata (${nf(r.cred)} crediti)${r.warn.length ? '<br>' + r.warn.map(esc).join('<br>') : ''}${r.persisted === false ? '<br><span class="warn">Salvata solo su questo server: va attivato il salvataggio permanente</span>' : ''}`, 7000); await league(true); formazione(null, new URLSearchParams('team=' + b.team)); }
    catch (e) { toast('⚠ ' + esc(e.message)); $('#fSend').disabled = false; }
  };
  load(); check(); tickCountdowns();
}

// ---------- ALBO, REGOLAMENTO, DOWNLOADS ----------
async function albo() {
  app.innerHTML = `<div class="head"><div><div class="kick">Dal 2020</div><h2>Albo d'oro</h2></div></div>
  <div class="grid g3">${LG.albo.slice().reverse().map((a, i) => { const t = LG.teams.find(x => x.name === a.winner); return `<div class="card" style="border-top:4px solid ${t ? t.color : 'var(--gold)'}"><div class="mono dim" style="font-size:28px;font-weight:700">${a.year}</div><div style="font:900 24px/1.1 var(--font);margin-top:8px">${i === 0 ? '🏆 ' : ''}${esc(a.winner)}</div>${a.note ? `<div class="small mute" style="margin-top:6px">${esc(a.note)}</div>` : ''}</div>`; }).join('')}</div>`;
}
async function regolamento() {
  const R = LG.rules;
  const sec = (t, items) => `<div class="card"><h3>${t}</h3><ul style="margin:10px 0 0;padding-left:18px">${items.map(x => `<li style="margin:5px 0">${x}</li>`).join('')}</ul></div>`;
  app.innerHTML = `<div class="head"><div><div class="kick">FantaF1 ${LG.season}</div><h2>Regolamento</h2></div><a class="btn" href="https://fantalion.it/2026/documenti/Regolamento2026.pdf" target="_blank" rel="noopener">PDF regolamento 2026</a></div>
  <div class="grid g2">
    ${sec('Formazione', [`2 piloti + 1 scuderia, tetto di <b>${R.cap} crediti</b>`, `Contratti da 1 a 3 gare: il valore resta congelato per tutto il contratto`, `Massimo ${R.limD} gare per pilota e ${R.limT} per scuderia; oltre il limite o ripetendo subito dopo la fine del contratto i punti si dimezzano`, 'Rompere un contratto costa 4 mln', 'Consegna entro l\'inizio delle qualifiche; la formazione può essere invisibile fino ad allora'])}
    ${sec('Punteggi', ['Qualifica pilota: 52 − 2 × posizione · scuderia: 31 − posizione per ogni vettura', 'Gara pilota: 103 − 3 × posizione · scuderia: 62 − 2 × posizione per ogni vettura', 'Sorpassi: 3 punti per ogni posizione guadagnata dalla griglia', 'Ritirati classificati in fondo; non partiti e squalificati a 0', 'Punteggio di giornata = punti base × moltiplicatore, arrotondato per difetto', `Mondiale: ${R.mpts.join(', ')} punti ai primi 11 di giornata`])}
    ${sec('Sviluppi e moltiplicatore', [`Livelli: ${R.val.map((v, i) => `${i} → ${nf(v, 2)}`).join(' · ')}`, `Pacchetti singoli: ${R.devCost.map((c, i) => `liv ${i + 1} ${c} mln/${R.devWeeks[i]} sett.`).join(', ')}`, `Pacchetti completi: ${R.packs.map((p, i) => `${i + 1}: ${p.cost} mln/${p.weeks} sett.`).join(', ')}, in ordine, occupano entrambi gli slot`, 'Massimo 2 sviluppi insieme, +2 settimane ciascuno; bonus della componente chiave dal 4º GP', 'Si parte con un componente gratis a livello 1'])}
    ${sec('Power unit', [`${R.puFree} PU gratuite, massimo ${R.puMax}; dalla 4ª ${R.puCost} mln`, `Degrado per utilizzo: ${R.deg.map(d => nf(d, 2)).join(' · ')}; massimo 10 GP per PU`, 'Moltiplicatore = livello di sviluppo + (stato della PU − 1)', 'Dal 2027 montare la 4ª PU dà 5 posizioni di penalità in qualifica; si può solo dopo aver usato le prime 3'])}
    ${sec('Finanze', [`Budget iniziale ${R.budget} mln`, 'Stipendio pilota 0,5 mln + valore/24; scuderia valore/24', 'Crediti avanzati: metà convertita in mln, massimo 5', 'Premi di giornata 3 · 2 · 1 · 0,5 · 0,25 mln; pole della lega 1 mln', 'Riparazioni: 0,25 mln (affidabilità), 0,75 mln (incidente)'])}
    ${sec('Valori', ['Nuovo valore = vecchio + (riferimento − vecchio) / 4', 'Riferimento piloti 34 − 1,6 × (posizione − 1), limite ±2', 'Riferimento scuderie 30 − 2,6 × (posizione − 1), limite ±3', 'Posizione = ranking per punti base di giornata'])}
  </div><p class="note">Riassunto dal regolamento 2026 della lega con le novità 2027 note. In caso di dubbio vale il PDF ufficiale.</p>`;
}
async function downloads() {
  const groups = {}; for (const d of LG.downloads) (groups[d.group] = groups[d.group] || []).push(d);
  app.innerHTML = `<div class="head"><div><div class="kick">File</div><h2>Downloads</h2></div><a class="btn pri" href="/api/export.csv">Risultati ${LG.season} (CSV)</a></div>
  <div class="grid g2">${Object.keys(groups).map(k => `<div class="card"><h3>${esc(k)}</h3><ul style="margin:10px 0 0;padding-left:18px">${groups[k].map(d => `<li style="margin:6px 0"><a href="${esc(d.url)}" target="_blank" rel="noopener">${esc(d.name)}</a></li>`).join('')}</ul></div>`).join('')}</div>`;
}

// =====================================================================
// PITWALL
// =====================================================================
const TYRE = { SOFT: 'S', MEDIUM: 'M', HARD: 'H', INTERMEDIATE: 'I', WET: 'W' };
const TCOL = { SOFT: 'var(--soft)', MEDIUM: 'var(--med)', HARD: 'var(--hard)', INTERMEDIATE: 'var(--inter)', WET: 'var(--wet)' };
const tyre = c => `<span class="tyre ${c && TYRE[c] ? c : 'X'}" title="${esc(c || 'sconosciuta')}">${c && TYRE[c] ? TYRE[c] : '?'}</span>`;

async function pitwall(_, q) {
  const S = { team: +(q.get('team') || localStorage.getItem('ff1team') || ME), key: +q.get('session') || null, sessions: [], snap: null, track: null, frames: {}, t: null, playing: false, speed: 8, lastFetch: 0, live: false, timers: [], raf: 0, err: null, manual: null };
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
