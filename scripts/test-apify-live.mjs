// One isolated live Actor run. Supply a short-lived token on stdin; never log it.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { once } from 'node:events';

let token = '';
process.stdin.setEncoding('utf8');
for await (const chunk of process.stdin) { token += chunk; if (token.includes('\n')) break; }
token = token.trim();
if (!token) throw new Error('Provide an Apify token on stdin.');
const dir = mkdtempSync(join(tmpdir(), 'od-apify-live-'));
const port = 7200 + Math.floor(Math.random() * 500);
const server = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], { cwd: dir, env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, PORT: String(port), OPEN_DIALER_ENCRYPTION_KEY: randomBytes(32).toString('hex') }, stdio: ['ignore', 'pipe', 'pipe'] });
let cookie = '';
async function call(path, method = 'GET', body) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'content-type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
  return { status: response.status, data: await response.json().catch(() => null) };
}
try {
  for (let i = 0; i < 80; i++) { try { await call('/api/session'); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  assert.equal((await call('/api/setup', 'POST', { name: 'Test', email: 'owner@example.test', company: 'Isolated test', password: 'test-password-123' })).status, 204);
  assert.equal((await call('/api/apify/connection', 'PUT', { token })).status, 200);
  const flow = { id: 'au_live_test', name: 'Isolated Apify test', on: false, trigger: 'manual', nodes: [
    { id: 'trigger', step: null, x: 0, y: 0 },
    { id: 'input', step: { type: 'set', json: JSON.stringify({ searchStringsArray: ['HVAC contractors Raleigh North Carolina'], maxCrawledPlacesPerSearch: 1, maxReviews: 0, maxImages: 0, scrapeContacts: false }) }, x: 1, y: 0 },
    { id: 'actor', step: { type: 'apify', actor: 'compass~crawler-google-places', maxItems: 1, maxTotalChargeUsd: 0.5 }, x: 2, y: 0 },
    { id: 'map', step: { type: 'map_fields', json: '{"name":"title","company":"title","phone":"phoneUnformatted"}' }, x: 3, y: 0 },
    { id: 'import', step: { type: 'import_leads', campaign: 'Isolated Apify test' }, x: 4, y: 0 },
  ], edges: [{ from: 'trigger', port: 'out', to: 'input' }, { from: 'input', port: 'out', to: 'actor' }, { from: 'actor', port: 'out', to: 'map' }, { from: 'map', port: 'out', to: 'import' }] };
  const started = await call('/api/automations/run-manual', 'POST', { automation: flow });
  assert.equal(started.status, 202, 'Could not start the workflow.');
  console.log('Started one isolated Actor run with a $0.50 run-charge limit and one-result limit.');
  let run, uncertainSince = 0;
  for (let i = 0; i < 90; i++) {
    await new Promise((r) => setTimeout(r, 5000));
    const runs = await call('/api/automations/runs');
    run = runs.data.find((item) => item.id === started.data.runId);
    if (['completed', 'failed'].includes(run?.status)) break;
    if (run?.status === 'uncertain') uncertainSince ||= Date.now(); else uncertainSince = 0;
    // The worker records uncertainty before dispatch, including while the request
    // is still in flight. Give its bounded request time to complete.
    if (uncertainSince && Date.now() - uncertainSince > 45_000) break;
  }
  if (!run) throw new Error('The workflow run could not be found.');
  console.log(`Workflow status: ${run.status}.`);
  if (run.providerRunId) console.log(`Apify run ID: ${run.providerRunId}.`);
  if (run.error) console.log(`Workflow error: ${run.error}`);
  if (run.status !== 'completed') { process.exitCode = 1; }
  else {
    const state = await call('/api/state');
    const count = state.data.leads.filter((lead) => lead.campaigns?.includes('Isolated Apify test')).length;
    console.log(`Leads imported into the isolated test workspace: ${count}.`);
    if (!count) { console.log('The Actor returned no usable phone number; import was not verified.'); process.exitCode = 1; }
  }
} finally {
  token = '';
  server.kill();
  await Promise.race([once(server, 'exit'), new Promise((r) => setTimeout(r, 1000))]);
  const root = resolve(tmpdir());
  if (resolve(dir).startsWith(root + sep)) rmSync(dir, { recursive: true, force: true });
}
