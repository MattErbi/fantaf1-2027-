// Archivio della lega: data/league.json. Se ci sono GITHUB_TOKEN e GITHUB_REPO,
// ogni modifica viene salvata anche nel repository (così sopravvive ai riavvii di Render).
'use strict';
const fs = require('fs');
const path = require('path');

const FILE = process.env.DATA_FILE || path.join(__dirname, '..', 'data', 'league.json');
let data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
let sha = null, rev = 0, lastSave = null, saveErr = null;
const gh = () => ({ token: process.env.GITHUB_TOKEN, repo: process.env.GITHUB_REPO, branch: process.env.GITHUB_BRANCH || 'main' });
let fetchImpl = (...a) => fetch(...a);

async function init() {
  const { token, repo, branch } = gh();
  if (!token || !repo) return;
  try {
    const r = await fetchImpl(`https://api.github.com/repos/${repo}/contents/data/league.json?ref=${branch}`, { headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'fantaf1' } });
    if (!r.ok) throw new Error('GitHub ' + r.status);
    const j = await r.json();
    sha = j.sha; data = JSON.parse(Buffer.from(j.content, 'base64').toString('utf8')); rev++;
  } catch (e) { saveErr = String(e.message || e); }
}

let chain = Promise.resolve();
function save(msg) {
  rev++;
  try { fs.writeFileSync(FILE, JSON.stringify(data, null, 2)); } catch (e) { saveErr = String(e.message || e); }
  const { token, repo, branch } = gh();
  if (!token || !repo) return Promise.resolve({ persisted: false });
  chain = chain.then(async () => {
    const body = { message: `${msg} [skip render]`, content: Buffer.from(JSON.stringify(data, null, 2)).toString('base64'), branch };
    if (sha) body.sha = sha;
    const r = await fetchImpl(`https://api.github.com/repos/${repo}/contents/data/league.json`, { method: 'PUT', headers: { Authorization: 'Bearer ' + token, Accept: 'application/vnd.github+json', 'User-Agent': 'fantaf1', 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    if (!r.ok) { saveErr = 'GitHub ' + r.status; if (r.status === 409 || r.status === 422) await init(); return { persisted: false }; }
    const j = await r.json(); sha = j.content && j.content.sha; lastSave = new Date().toISOString(); saveErr = null;
    return { persisted: true };
  }).catch(e => { saveErr = String(e.message || e); return { persisted: false }; });
  return chain;
}

module.exports = {
  init, save,
  get: () => data,
  rev: () => rev,
  set: d => { data = d; },
  setFetch: f => { fetchImpl = f; },
  status: () => ({ persistent: !!(gh().token && gh().repo), lastSave, saveErr, rev })
};
