'use strict';
// Verifica del modello di prestazioni con dati sintetici: Ferrari forte in curve lente e debole sui rettilinei,
// Mercedes forte sui rettilinei. Il modello deve ritrovarlo e consigliare di conseguenza.
const assert = require('assert');
process.env.PERF_PREV_FILE = require('os').tmpdir() + '/perf-prev-synth.json'; try { require('fs').unlinkSync(process.env.PERF_PREV_FILE); } catch {}
process.env.OPENF1_PER_MIN = '100000';
const f1 = require('../lib/f1'), perf = require('../lib/perf');
const L = JSON.parse(require('fs').readFileSync(__dirname + '/../data/league.json', 'utf8'));
const circuits = [['Sakhir', 'BAH'], ['Jeddah', 'SAU'], ['Monaco', 'MON'], ['Monza', 'ITA'], ['Singapore', 'SGP'], ['Silverstone', 'UK'], ['Hungaroring', 'HUN'], ['Las Vegas', 'LAS'], ['Suzuka', 'JAP'], ['Baku', 'AZE'], ['Spa-Francorchamps', 'BEL'], ['Marina Bay', 'SGP']];
const T = { FER: { a: 0.4, pow: 1.5, hs: 0, ls: -1.5 }, MER: { a: 0.3, pow: -1.2, hs: 0, ls: 0.8 }, MCL: { a: 0.1, pow: 0, hs: -0.5, ls: 0 } };
const drivers = Object.entries(L.drivers).map(([c, d], i) => ({ driver_number: i + 1, name_acronym: c, team_name: L.f1teams[d.team].name, team_colour: '888888' }));
const MEAN = [0, 1, 2].map(i => Object.values(perf.PROFILE).reduce((s, p) => s + p[i], 0) / Object.keys(perf.PROFILE).length);
const sessions = []; circuits.forEach(([name], k) => { const d = new Date(Date.UTC(2026, 2 + k, 10)); sessions.push({ session_key: 100 + k, meeting_key: 500 + k, session_name: 'Race', circuit_short_name: name, country_name: name, date_start: d.toISOString(), date_end: new Date(d.getTime() + 7200e3).toISOString(), year: 2026 }); sessions.push({ session_key: 200 + k, meeting_key: 500 + k, session_name: 'Qualifying', circuit_short_name: name, country_name: name, date_start: new Date(d.getTime() - 864e5).toISOString(), date_end: new Date(d.getTime() - 864e5 + 3600e3).toISOString(), year: 2026 }); });
f1.setFetch(async url => {
  const u = String(url), [p, qs] = u.slice(26).split('?'), sp = new URLSearchParams(qs);
  let rows = [];
  if (p === 'sessions') rows = sp.get('year') === '2026' ? sessions : [];
  if (p === 'drivers') rows = drivers;
  if (p === 'laps') { const sk = +sp.get('session_key'), k = sk % 100, code = circuits[k][1], prof = perf.PROFILE[code];
    for (const d of drivers) { const t = L.drivers[d.name_acronym].team, m = T[t] || { a: 1, pow: 0, hs: 0, ls: 0 }; const gap = m.a + m.pow * (prof[0] - MEAN[0]) + m.hs * (prof[1] - MEAN[1]) + m.ls * (prof[2] - MEAN[2]); for (let l = 1; l <= 20; l++) rows.push({ driver_number: d.driver_number, lap_number: l, lap_duration: 90 * (1 + gap / 100) + (l % 3) * 0.01 }); } }
  return { ok: true, status: 200, json: async () => rows };
});
(async () => {
  const M = await perf._build(L, [2026]);
  console.log('FER', JSON.stringify(M.teams.FER), '\nMER', JSON.stringify(M.teams.MER));
  assert.ok(M.teams.FER.beta.pow > 0.3 && M.teams.FER.beta.ls < -0.3, 'Ferrari: debole sui rettilinei, forte sulle curve lente');
  assert.ok(M.teams.MER.beta.pow < -0.3, 'Mercedes forte sui rettilinei');
  const jed = perf.predict(L, M, L.calendar[1]), mon = perf.predict(L, M, L.calendar[7]);
  assert.ok(jed.teams.FER > mon.teams.FER + 0.3, 'Ferrari peggio a Jeddah che a Monaco');
  assert.ok(jed.notes.FER && /poco adatta/.test(jed.notes.FER.text), jed.notes.FER && jed.notes.FER.text);
  console.log('Jeddah:', jed.notes.FER.text, '\nMonaco:', mon.notes.FER && mon.notes.FER.text);
  console.log('✓ modello sintetico ok');
})().catch(e => { console.error(e); process.exit(1); });
