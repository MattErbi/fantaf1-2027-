// Finto OpenF1: una gara 2026 (Abu Dhabi) con qualifica, 22 auto, soste, giri e posizioni sul tracciato.
'use strict';
const TEAMS = [['VER', 1, 'Red Bull Racing', '3671C6'], ['HAD', 6, 'Red Bull Racing', '3671C6'], ['NOR', 4, 'McLaren', 'FF8000'], ['PIA', 81, 'McLaren', 'FF8000'], ['RUS', 63, 'Mercedes', '27F4D2'], ['ANT', 12, 'Mercedes', '27F4D2'], ['LEC', 16, 'Ferrari', 'E8002D'], ['HAM', 44, 'Ferrari', 'E8002D'], ['ALB', 23, 'Williams', '64C4FF'], ['SAI', 55, 'Williams', '64C4FF'], ['LAW', 30, 'Racing Bulls', '6692FF'], ['LIN', 41, 'Racing Bulls', '6692FF'], ['ALO', 14, 'Aston Martin', '229971'], ['STR', 18, 'Aston Martin', '229971'], ['BEA', 87, 'Haas F1 Team', 'B6BABD'], ['OCO', 31, 'Haas F1 Team', 'B6BABD'], ['HUL', 27, 'Audi', 'FF2D00'], ['BOR', 5, 'Audi', 'FF2D00'], ['GAS', 10, 'Alpine', '0093CC'], ['COL', 43, 'Alpine', '0093CC'], ['PER', 11, 'Cadillac', 'C0A35A'], ['BOT', 77, 'Cadillac', 'C0A35A']];
const RACE = 9999, QUALI = 9998, MEET = 1300;
const start = Date.parse('2026-12-06T13:00:00Z'), LAP = 90, NL = 58;
const end = start + NL * LAP * 1000 + 300e3;
const sessions = [
  { session_key: QUALI, meeting_key: MEET, session_name: 'Qualifying', session_type: 'Qualifying', date_start: '2026-12-05T14:00:00Z', date_end: '2026-12-05T15:00:00Z', circuit_short_name: 'Yas Marina Circuit', country_name: 'United Arab Emirates', year: 2026 },
  { session_key: RACE, meeting_key: MEET, session_name: 'Race', session_type: 'Race', date_start: new Date(start).toISOString(), date_end: new Date(end).toISOString(), circuit_short_name: 'Yas Marina Circuit', country_name: 'United Arab Emirates', year: 2026 }
];
const drivers = TEAMS.map(([c, n, t, col]) => ({ driver_number: n, name_acronym: c, full_name: c + ' Driver', last_name: c, team_name: t, team_colour: col, session_key: RACE }));
// ordine: qualifica = ordine della lista, gara = leggero rimescolamento; LIN ritirato, BOT non partito
const qOrder = TEAMS.map(x => x[1]);
const rOrder = [12, 63, 4, 81, 1, 16, 44, 30, 6, 10, 27, 5, 55, 23, 87, 31, 14, 18, 11, 43, 41, 77];
const result = (order, race) => order.map((num, i) => ({ driver_number: num, position: race && num === 41 ? null : race && num === 77 ? null : i + 1, number_of_laps: race ? (num === 41 ? 20 : num === 77 ? 0 : NL) : 0, dnf: race && num === 41, dns: race && num === 77, dsq: false, session_key: race ? RACE : QUALI }));
const laps = [], stints = [], pits = [], position = [];
for (const [i, num] of rOrder.entries()) {
  if (num === 77) continue;
  const n = num === 41 ? 20 : NL;
  const pitLap = 18 + (i % 5), pit2 = i % 3 === 0 ? 38 : null;
  for (let l = 1; l <= n; l++) laps.push({ driver_number: num, lap_number: l, lap_duration: LAP + i * 0.02 + (l === pitLap || l === pit2 ? 20 : 0) + (l - (l > pitLap ? pitLap : 0)) * 0.03, is_pit_out_lap: l === pitLap + 1, date_start: new Date(start + ((l - 1) * LAP + i * 0.4) * 1000).toISOString(), session_key: RACE });
  stints.push({ driver_number: num, stint_number: 1, compound: 'MEDIUM', lap_start: 1, lap_end: Math.min(n, pitLap), tyre_age_at_start: 0 });
  if (n > pitLap) { stints.push({ driver_number: num, stint_number: 2, compound: 'HARD', lap_start: pitLap + 1, lap_end: pit2 || n, tyre_age_at_start: 0 }); pits.push({ driver_number: num, lap_number: pitLap, lane_duration: 21.3, stop_duration: 2.4, date: new Date(start + pitLap * LAP * 1000).toISOString() }); }
  if (pit2 && n > pit2) { stints.push({ driver_number: num, stint_number: 3, compound: 'SOFT', lap_start: pit2 + 1, lap_end: n, tyre_age_at_start: 0 }); pits.push({ driver_number: num, lap_number: pit2, lane_duration: 21.9, stop_duration: 2.6, date: new Date(start + pit2 * LAP * 1000).toISOString() }); }
  position.push({ driver_number: num, position: qOrder.indexOf(num) + 1, date: new Date(start - 60e3).toISOString() });
  position.push({ driver_number: num, position: i + 1, date: new Date(start + 30 * LAP * 1000).toISOString() });
}
// tracciato: ellisse
const locAt = (num, t) => { const k = ((t - start) / 1000 / LAP + rOrder.indexOf(num) * 0.004) % 1; return { x: Math.round(3000 * Math.cos(2 * Math.PI * k)), y: Math.round(1800 * Math.sin(2 * Math.PI * k)) }; };
const filt = (rows, qs) => rows.filter(r => {
  for (const [k, op, v] of qs) {
    const val = r[k];
    if (op === '=' && String(val) !== v) return false;
    if (k === 'date' || k === 'date_start') { const a = Date.parse(val), b = Date.parse(v); if (op === '>' && !(a > b)) return false; if (op === '<' && !(a < b)) return false; if (op === '>=' && !(a >= b)) return false; if (op === '<=' && !(a <= b)) return false; }
  }
  return true;
});
let calls = 0;
async function fakeFetch(url) {
  calls++;
  const u = String(url);
  if (!u.startsWith('https://api.openf1.org/v1/')) return { ok: false, status: 404, json: async () => ({}) };
  const [p, qs] = u.slice(26).split('?');
  const parts = (qs || '').split('&').filter(Boolean).map(s => { const m = /^([a-z_]+)(>=|<=|>|<|=)(.*)$/.exec(s); return [m[1], m[2], decodeURIComponent(m[3])]; });
  const ses = parts.find(x => x[0] === 'session_key');
  let rows;
  switch (p) {
    case 'sessions': rows = filt(sessions, parts.filter(x => x[0] !== 'year')); if (parts.find(x => x[0] === 'year' && x[2] !== '2026')) rows = []; break;
    case 'drivers': rows = drivers; break;
    case 'session_result': rows = ses && +ses[2] === QUALI ? result(qOrder, false) : result(rOrder, true); break;
    case 'starting_grid': rows = qOrder.map((n, i) => ({ driver_number: n, position: i + 1 })); break;
    case 'laps': rows = laps; break;
    case 'stints': rows = stints; break;
    case 'pit': rows = pits; break;
    case 'position': rows = position; break;
    case 'race_control': rows = [{ date: new Date(start + 600e3).toISOString(), lap_number: 7, category: 'SafetyCar', message: 'VIRTUAL SAFETY CAR DEPLOYED', flag: null }]; break;
    case 'weather': rows = Array.from({ length: 80 }, (_, i) => ({ date: new Date(start - 600e3 + i * 60e3).toISOString(), air_temperature: 26, track_temperature: 34 - i * 0.05, humidity: 55, wind_speed: 2.1, wind_direction: 180, rainfall: i > 60 && i < 66 ? 1 : 0, pressure: 1012 })); break;
    case 'team_radio': rows = [{ date: new Date(start + 300e3).toISOString(), driver_number: 30, recording_url: 'https://livetiming.formula1.com/static/2026/x/TeamRadio/LIALAW01_30.mp3' }, { date: new Date(start + 900e3).toISOString(), driver_number: 1, recording_url: 'https://livetiming.formula1.com/static/2026/x/TeamRadio/MAXVER01_1.mp3' }, { date: new Date(start + 2000e3).toISOString(), driver_number: 30, recording_url: 'https://livetiming.formula1.com/static/2026/x/TeamRadio/LIALAW02_30.mp3' }]; break;
    case 'intervals': { const t = Date.parse(parts.find(x => x[0] === 'date' && x[1] === '<')[2]); rows = rOrder.filter(n => n !== 77).map((n, i) => ({ driver_number: n, gap_to_leader: i ? +(i * 1.7).toFixed(3) : 0, interval: i ? 1.7 : 0, date: new Date(t - 2000).toISOString() })); break; }
    case 'location': {
      const a = Date.parse(parts.find(x => x[0] === 'date' && x[1] === '>')[2]), b = Date.parse(parts.find(x => x[0] === 'date' && x[1] === '<')[2]);
      const dn = parts.find(x => x[0] === 'driver_number'); const nums = dn ? [+dn[2]] : rOrder.filter(n => n !== 77);
      rows = []; for (let t = a + 100; t < b; t += 270) for (const n of nums) rows.push({ driver_number: n, date: new Date(t).toISOString(), ...locAt(n, t), z: 0 });
      break;
    }
    default: rows = [];
  }
  return { ok: true, status: 200, json: async () => JSON.parse(JSON.stringify(rows)) };
}
module.exports = { fakeFetch, RACE, QUALI, start, end, calls: () => calls };
