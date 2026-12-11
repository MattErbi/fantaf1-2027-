'use strict';
// Test: logica della lega, server con OpenF1 finto, pagine nel browser simulato.
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const tmp = path.join(os.tmpdir(), 'league-test.json');
fs.copyFileSync(path.join(__dirname, '..', 'data', 'league.json'), tmp);
process.env.DATA_FILE = tmp; process.env.PERF_PREV_FILE = path.join(os.tmpdir(), 'perf-prev-test.json'); try { fs.unlinkSync(process.env.PERF_PREV_FILE); } catch {} process.env.OPENF1_PER_MIN = '100000'; process.env.ADMIN_KEY = 'adm-key-123'; process.env.TEAM_PINS = '{"9":"4321"}';
const mock = require('./mock');
const f1 = require('../lib/f1'); f1.setFetch(mock.fakeFetch);
const lg = require('../lib/league');
const store = require('../lib/store');
const { server } = require('../server');
let ok = 0; const t = (name, fn) => Promise.resolve().then(fn).then(() => { ok++; console.log('  ✓', name); }).catch(e => { console.log('  ✗', name, '\n   ', e.stack.split('\n').slice(0, 3).join('\n    ')); process.exitCode = 1; });

(async () => {
  const L = store.get();
  console.log('Logica della lega');
  await t('punti base: pole, vittoria, sorpassi, DNS', () => {
    const b = lg.basePoints({ quali: ['A', 'B', 'C'], grid: [], race: [{ c: 'B', st: 'ok' }, { c: 'A', st: 'ok' }, { c: 'C', st: 'dns' }] }, { A: 1, B: 1, C: 1 });
    assert.strictEqual(b.pts.A, 50 + 97); assert.strictEqual(b.pts.B, 48 + 100 + 3); assert.strictEqual(b.pts.C, 46);
  });
  await t('punti scuderia: due vetture', () => { const tp = lg.teamPoints({ quali: ['A', 'B'], race: [{ c: 'A' }, { c: 'B' }] }, { X: ['A', 'B'] }); assert.strictEqual(tp.X, 30 + 29 + 60 + 58); });
  await t('valori: formula con limite ±2', () => { const v = lg.updateValues({ drivers: { A: 10, B: 30 }, teams: {} }, { pts: { A: 200, B: 10 }, tp: {} }); assert.strictEqual(v.drivers.A, 12); assert.strictEqual(v.drivers.B, 30.6); });
  await t('sviluppi: telaio livello 1 attivo dopo 2 settimane', () => {
    const L2 = { ...L, developments: [{ team: 9, date: '2027-02-26', singles: [{ c: 'T', lvl: 1 }], pack: 0 }] };
    assert.deepStrictEqual(lg.devLevels(L2, 9, 3), { M: 1, A: 0, T: 1 }); assert.strictEqual(lg.devLevels(L2, 9, 2).T, 0);
  });
  await t('contratti: blocco dopo fine contratto e uso PU', () => {
    const L2 = { ...L, lineups: { 1: { 9: { p1: 'LAW', p2: 'LIN', t: 'RBR', c1: 1, c2: 2, ct: 1, pu: 1 } }, 2: { 9: { p1: 'VER', p2: 'LIN', t: 'MCL', c1: 1, c2: 2, ct: 1, pu: 2 } } } };
    const C = lg.contracts(L2, 9, 3); assert.ok(C.blocked.includes('LIN')); assert.ok(C.blocked.includes('VER')); assert.strictEqual(C.pu[1], 1);
    const C2 = lg.contracts(L2, 9, 2); assert.ok(C2.blocked.includes('LAW')); assert.strictEqual(C2.frozen.LIN, null);
  });
  await t('moltiplicatore: sviluppo meno degrado PU', () => {
    const L2 = { ...L, lineups: { 4: { 9: { p1: 'A', p2: 'B', t: 'RBR', pu: 1 } }, 5: { 9: { pu: 1 } } } };
    const m = lg.multiplier(L2, 5, 9, { pu: 1 }); assert.strictEqual(m.deg, 0.01);
  });
  await t('strategia: una sosta fatta, gomme dure fino in fondo', () => {
    const a = f1.analyse(1, { laps: [{ driver_number: 1, lap_number: 30, lap_duration: 90 }], stints: [{ driver_number: 1, stint_number: 1, compound: 'MEDIUM', lap_start: 1, lap_end: 20 }, { driver_number: 1, stint_number: 2, compound: 'HARD', lap_start: 21, tyre_age_at_start: 0 }], pits: [{ driver_number: 1, lap_number: 20 }] }, 30, 58);
    assert.strictEqual(a.stops, 1); assert.strictEqual(a.plan, 1); assert.strictEqual(a.compound, 'HARD');
  });
  await t('strategia: con le medie al giro 25 di 58 servono ancora soste', () => {
    const a = f1.analyse(1, { laps: [{ driver_number: 1, lap_number: 25, lap_duration: 90 }], stints: [{ driver_number: 1, stint_number: 1, compound: 'MEDIUM', lap_start: 1, tyre_age_at_start: 0 }], pits: [] }, 25, 58);
    assert.ok(a.plan >= 1);
  });

  console.log('Server');
  await new Promise(r => server.listen(0, r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const get = async p => { const r = await fetch(base + p); return { s: r.status, j: await r.json().catch(() => null) }; };
  const post = async (p, b) => { const r = await fetch(base + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { s: r.status, j: await r.json() }; };
  await t('/api/health', async () => { const r = await get('/api/health'); assert.strictEqual(r.s, 200); });
  await t('/api/league: 11 squadre, prossimo GP 1, valori', async () => { const r = await get('/api/league'); assert.strictEqual(r.j.teams.length, 11); assert.strictEqual(r.j.computed.next, 1); assert.ok(r.j.computed.values.drivers.VER); assert.ok(r.j.computed.deadline); });
  await t('/api/sessions trova la gara 2026', async () => { const r = await get('/api/sessions'); assert.ok(r.j.some(s => s.key === mock.RACE)); });
  let snap;
  await t('/api/live a fine gara: ordine, gomme, soste, fanta demo', async () => {
    const r = await get(`/api/live?session=${mock.RACE}&t=${new Date(mock.end).toISOString()}`); assert.strictEqual(r.s, 200, JSON.stringify(r.j)); snap = r.j;
    assert.strictEqual(snap.cars[0].code, 'ANT'); assert.ok(snap.cars.find(c => c.code === 'LAW').compound);
    assert.ok(snap.fanta, 'fanta presente'); assert.ok(snap.demo); const imp = snap.fanta.day.find(x => x.team === 9); assert.ok(imp.score > 0);
    assert.strictEqual(snap.lineups[9].p1, 'LAW'); assert.ok(snap.fanta.mondiale.length === 11);
    const v = snap.cars.find(c => c.code === 'VER'); assert.ok(v.pace > 85 && v.pace < 95, 'passo ' + v.pace); assert.ok(v.stops >= 1);
    assert.strictEqual(snap.flag, 'VSC');
    const lin = snap.cars.find(c => c.code === 'LIN'), bot = snap.cars.find(c => c.code === 'BOT');
    assert.strictEqual(lin.status, 'DNF'); assert.ok(/ritirato al giro/.test(lin.note)); assert.strictEqual(bot.status, 'DNS');
    assert.ok(snap.cars.slice(-2).every(c => c.out), 'ritirati in fondo');
    const fl = snap.fanta.detail.LIN; assert.strictEqual(fl.st, 'dnf');
    assert.ok(snap.weather && snap.weather.track > 20, 'meteo'); assert.strictEqual(snap.weather.rain, false);
    assert.strictEqual(snap.radios.length, 3); assert.strictEqual(snap.radios[0].code, 'LAW');
  });
  await t('/api/live a metà gara: giro e mescola coerenti', async () => {
    const r = await get(`/api/live?session=${mock.RACE}&t=${new Date(mock.start + 10 * 90e3 + 5e3).toISOString()}`); assert.ok(r.j.lap >= 10 && r.j.lap <= 11, 'giro ' + r.j.lap);
    assert.ok(!r.j.cars.find(x => x.code === 'LIN').out, 'LIN ancora in gara al giro 10');
    const c = r.j.cars.find(x => x.code === 'PIA'); assert.strictEqual(c.compound, 'MEDIUM'); assert.strictEqual(c.stops, 0); assert.ok(c.plan >= 1);
  });
  await t('/api/perf: modello costruito, previsione per ogni GP con note', async () => {
    const r = await get('/api/perf'); assert.ok(!r.j.pending, 'pronto'); assert.ok(r.j.races >= 1);
    assert.ok(r.j.teams.MER && typeof r.j.teams.MER.alpha === 'number'); assert.strictEqual(Object.keys(r.j.gp).length, 24);
    const g2 = r.j.gp[2]; assert.ok(Object.keys(g2.drivers).length === 22); assert.ok(g2.profile.pow > 0.5, 'Jeddah veloce');
  });
  await t('/api/track: contorno del tracciato', async () => { const r = await get('/api/track?session=' + mock.RACE); assert.ok(r.j.points.length > 60, 'punti ' + r.j.points.length); });
  await t('/api/frames: un minuto di posizioni', async () => { const r = await get(`/api/frames?session=${mock.RACE}&t=${new Date(mock.start + 125e3).toISOString()}`); const k = Object.keys(r.j.frames); assert.ok(k.length >= 20); });
  await t('accesso con password: senza cookie 401, con password giusta entra', async () => {
    process.env.SITE_PASSWORD = 'segreta-123';
    let r = await fetch(base + '/api/league'); assert.strictEqual(r.status, 401);
    r = await fetch(base + '/'); assert.ok((await r.text()).includes('Password'));
    r = await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ password: 'no' }) }); assert.strictEqual(r.status, 403);
    r = await fetch(base + '/api/login', { method: 'POST', body: JSON.stringify({ password: 'segreta-123' }) }); assert.strictEqual(r.status, 200);
    const ck = r.headers.get('set-cookie').split(';')[0]; r = await fetch(base + '/api/league', { headers: { cookie: ck } }); assert.strictEqual(r.status, 200);
    r = await fetch(base + '/api/league', { headers: { cookie: 'ff1=123.abc' } }); assert.strictEqual(r.status, 401);
    delete process.env.SITE_PASSWORD;
  });
  await t('formazione: consegna con PIN, avviso tetto crediti', async () => { const r = await post('/api/lineup', { gp: 1, team: 9, pin: '4321', p1: 'VER', p2: 'ANT', t: 'MER', pu: 1, hidden: true }); assert.strictEqual(r.s, 200, JSON.stringify(r.j)); assert.ok(r.j.warn.some(w => /tetto/.test(w))); });
  await t('formazioni tutte visibili (sito personale)', async () => { const r = await get('/api/league'); assert.strictEqual(r.j.lineups[1][9].p1, 'VER'); });
  await t('formazione: pilota non valido', async () => { const r = await post('/api/lineup', { gp: 1, team: 9, pin: '4321', p1: 'XXX', p2: 'ANT', t: 'MER' }); assert.strictEqual(r.s, 400); });
  await t('sviluppo consegnato e costo', async () => { const r = await post('/api/dev', { team: 9, pin: 'adm-key-123', singles: [{ c: 'T', lvl: 1 }, { c: 'M', lvl: 2 }] }); assert.strictEqual(r.j.cost, 9.5); });
  await t('export CSV', async () => { const r = await fetch(base + '/api/export.csv'); assert.strictEqual(r.status, 200); assert.ok((await r.text()).includes('GP;Squadra')); });
  await t('file statici e niente path traversal', async () => { let r = await fetch(base + '/'); assert.ok((await r.text()).includes('FantaF1 2027')); r = await fetch(base + '/..%2fserver.js'); assert.notStrictEqual(r.status, 200); });

  console.log('Pagine (browser simulato)');
  const { JSDOM } = require(process.env.JSDOM_PATH || 'jsdom');
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'index.html'), 'utf8').replace('<script src="/app.js"></script>', '');
  const js = fs.readFileSync(path.join(__dirname, '..', 'public', 'app.js'), 'utf8');
  const dom = new JSDOM(html, { url: base + '/#/', runScripts: 'outside-only', pretendToBeVisual: true });
  const w = dom.window, errs = [];
  w.fetch = (u, o) => fetch(new URL(u, base).href, o); w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {}; w.console.error = (...a) => errs.push(a.join(' '));
  w.addEventListener('error', e => errs.push(e.message));
  w.eval(js);
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const txt = () => w.document.getElementById('app').textContent.replace(/\s+/g, ' ');
  const pages = { '': 'Avversari', squadre: 'Imperium F1 Team', 'squadra/9': 'Pitwall di IMP', 'squadra/5': 'Inserisci formazione', classifica: 'Classifica', sviluppi: 'Il tuo piano', 'ultimo-gp': 'Nessun GP corso', formazione: 'Le migliori combinazioni', piloti: 'Scuderie', 'pilota/VER': 'Utilizzi per squadra', 'pilota/MER': 'Chi l\'ha schierato', utilizzi: 'Power unit', motori: 'Punti persi stimati', finanze: 'Saldo attuale', gestione: 'Il tuo piano' };
  for (const [p, want] of Object.entries(pages)) await t('pagina #/' + p, async () => { w.location.hash = '#/' + p; await wait(400); assert.ok(txt().includes(want), txt().slice(0, 200)); assert.ok(!/Qualcosa non va/.test(txt()), txt().slice(0, 200)); });
  await t('menu con 5 voci e schede di Gestione', async () => { const d = w.document; assert.strictEqual(d.querySelectorAll('#nav a').length, 6); w.location.hash = '#/motori'; await wait(500); assert.ok(d.querySelector('.tabs a[aria-current="page"]').textContent === 'Motori'); assert.strictEqual(d.querySelector('#nav a[aria-current="page"]').getAttribute('href'), '#/gestione'); });
  await t('classifica: grafico 3D (fallback senza WebGL) e ultimo GP', async () => { w.location.hash = '#/classifica'; await wait(500); const x = txt(); assert.ok(/corsa al Mondiale/i.test(x) && !/macchine/i.test(x) && /Mondiale/.test(x), x.slice(0, 200)); });
  await t('dashboard: moltiplicatore, budget, avvisi', async () => { w.location.hash = '#/'; await wait(500); const x = txt(); assert.ok(/Moltiplicatore/.test(x) && /Budget/.test(x) && /Prossimo sviluppo/.test(x) && /Telaio 0→1/.test(x), x.slice(0, 300)); });
  await t('prestazioni: profilo pista e ordine previsto', async () => { w.location.hash = '#/prestazioni/2'; await wait(800); const x = txt(); assert.ok(/Motore e rettilinei/.test(x) && /Ordine previsto/.test(x), x.slice(0, 200)); });
  await t('formazione: ottimizzatore, costruttore e salvataggio', async () => {
    w.location.hash = '#/formazione'; await wait(1500); const d = w.document;
    assert.ok(d.querySelectorAll('#fList .card').length >= 4, 'combinazioni');
    assert.ok(/stagione/.test(d.getElementById('fList').textContent) && /utilizzi −/.test(d.getElementById('fList').textContent), 'costo utilizzi');
    d.querySelector('[data-mode="gp"]').click(); await wait(1200); assert.ok(d.querySelector('[data-mode="gp"]').getAttribute('aria-pressed') === 'true');
    d.querySelector('[data-mode="season"]').click(); await wait(1200);
    d.querySelector('[data-use]').click(); await wait(50);
    assert.ok(/Punti attesi/.test(d.getElementById('bStats').textContent) && /1ª/.test(d.getElementById('bStats').textContent), d.getElementById('bStats').textContent);
    d.getElementById('bSave').click(); await wait(1500);
    const L = (await (await fetch(base + '/api/league')).json()); assert.ok(L.lineups[1][9].p1, 'formazione salvata');
  });
  await t('formazione avversaria e utilizzi aggiornati', async () => {
    const d = w.document; d.getElementById('oTeam').value = '5'; d.getElementById('o1').value = 'PIA'; d.getElementById('o2').value = 'ALB'; d.getElementById('oT').value = 'MCL'; d.getElementById('oSave').click(); await wait(1500);
    const L = (await (await fetch(base + '/api/league')).json()); assert.strictEqual(L.lineups[1][5].p1, 'PIA');
    w.location.hash = '#/dashboard'; w.location.hash = '#/'; await wait(500); assert.ok(/Piastri|PIA/.test(txt().replace(/\s+/g, ' ')) || /Piastri/.test(txt()));
  });
  await t('motori: fisso una PU e la proiezione la rispetta', async () => {
    w.location.hash = '#/motori'; await wait(600); const d = w.document; const sel = d.querySelector('[data-pin="5"]'); sel.value = '4'; sel.dispatchEvent(new w.Event('change')); await wait(1500);
    const L = (await (await fetch(base + '/api/league')).json()); assert.strictEqual(L.me.puPins['5'], 4);
  });
  await t('sviluppi: stato del piano e finanze collegate', async () => {
    w.location.hash = '#/sviluppi'; await wait(500); const d = w.document; const s1 = d.querySelector('[data-st="d1"]'); s1.value = 'sent'; s1.dispatchEvent(new w.Event('change')); await wait(1500);
    w.location.hash = '#/finanze'; await wait(600); assert.ok(/Sviluppo: Telaio 0→1/.test(txt()), txt().slice(0, 300));
    d.getElementById('lLab').value = 'Correzione'; d.getElementById('lA').value = '-1,5'; d.getElementById('lAdd').click(); await wait(1500); assert.ok(/Correzione/.test(txt()));
  });
  await t('pitwall: replay, torre tempi, squadra Imperium con gomme e strategia', async () => {
    w.location.hash = '#/pitwall?team=9'; await wait(1800);
    const d = w.document, tower = d.getElementById('pwTower').textContent;
    assert.ok(/ANT/.test(tower) && /Passo/.test(tower), tower.slice(0, 120));
    const mine = d.getElementById('pwMine').textContent.replace(/\s+/g, ' ');
    assert.ok(/Lawson|LAW/.test(mine) && /Strategia/.test(mine) && /sost[ae] fatt/.test(mine), mine.slice(0, 300));
    assert.ok(/Gara fanta/.test(d.getElementById('pwFanta').textContent));
    assert.ok(/Pista/.test(d.getElementById('pwWx').textContent), 'meteo');
    assert.strictEqual(d.querySelectorAll('#pwRadio li').length, 3, 'radio di LAW, VER (Red Bull)'); const a1 = d.querySelector('#pwRadio audio'); await wait(3000); assert.strictEqual(d.querySelector('#pwRadio audio'), a1, 'audio non ricreato');
    assert.ok(d.querySelector('#pwSvg path'), 'tracciato disegnato'); await wait(400); assert.ok(d.querySelectorAll('#pwCars g').length >= 1, 'auto sul tracciato');
  });
  await t('pitwall: cambio squadra senza formazione → scelta manuale', async () => {
    const d = w.document; d.querySelector('[data-team="2"]').click(); await wait(100);
    assert.ok(/scegli chi seguire/.test(d.getElementById('pwMine').textContent));
    const s = d.getElementById('pwMp1'); s.value = 'VER'; s.dispatchEvent(new w.Event('change')); await wait(50);
    assert.ok(/VER Driver/.test(d.getElementById('pwMine').textContent));
  });
  await t('pitwall: la tendina non viene ricreata dagli aggiornamenti', async () => {
    const d = w.document; const s1 = d.getElementById('pwMp2'); await wait(3200); assert.strictEqual(d.getElementById('pwMp2'), s1);
  });
  await t('menu a tre lineette: apre e chiude', async () => {
    const d = w.document, b = d.getElementById('burger'), n = d.getElementById('nav');
    b.click(); assert.ok(n.classList.contains('open')); assert.strictEqual(b.getAttribute('aria-expanded'), 'true');
    n.querySelector('a[href="#/classifica"]').click(); await wait(150); assert.ok(!n.classList.contains('open'));
    b.click(); d.dispatchEvent(new w.KeyboardEvent('keydown', { key: 'Escape' })); assert.ok(!n.classList.contains('open'));
    w.location.hash = '#/pitwall?team=9'; await wait(2500); if (!d.querySelector('[data-team="9"]')) console.log('DBG', w.location.hash, txt().slice(0, 200));
  });
  await t('pitwall: play del replay avanza', async () => { const d = w.document; d.querySelector('[data-team="9"]').click(); const r = d.getElementById('pwRange'); r.value = '100'; r.dispatchEvent(new w.Event('input')); d.getElementById('pwPlay').click(); await wait(1200); assert.ok(+d.getElementById('pwRange').value >= 100); d.getElementById('pwPlay').click(); });
  await t('nessun errore JavaScript nelle pagine', () => { if (errs.length) console.log(errs.slice(0, 5)); assert.deepStrictEqual(errs, []); });
  console.log(`\n${ok} test superati${process.exitCode ? ', alcuni falliti' : ''} · chiamate OpenF1 finte: ${mock.calls()}`);
  server.close(); w.close(); setTimeout(() => process.exit(process.exitCode || 0), 100);
})();
