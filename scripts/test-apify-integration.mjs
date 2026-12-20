import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
const dir = mkdtempSync(join(tmpdir(), 'od-apify-'));
const port = 5700 + Math.floor(Math.random() * 300);
const log = join(dir, 'apify.log');
const env = { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, PORT: String(port), OPEN_DIALER_ENCRYPTION_KEY: randomBytes(32).toString('hex'), APIFY_MOCK_LOG: log };
let server, cookie = '', output = '';
const preload = new URL('./fixtures/apify-fetch-mock.mjs', import.meta.url).href;
const serverPath = fileURLToPath(new URL('../server.mjs', import.meta.url));
function start() { server = spawn(process.execPath, ['--import', preload, serverPath], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] }); server.stderr.on('data', (c) => output += c); }
async function call(path, method = 'GET', body) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'content-type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
  return { status: response.status, data: await response.json().catch(() => null) };
}
async function ready() { for (let i = 0; i < 80; i++) { try { await call('/api/session'); return; } catch { await new Promise((r) => setTimeout(r, 200)); } } throw Error('Server failed to start'); }
async function awaitStatus(id, statuses, timeout = 90000) {
  const until = Date.now() + timeout;
  while (Date.now() < until) { const result = await call('/api/automations/runs'); const run = result.data?.find((entry) => entry.id === id); if (run && statuses.includes(run.status)) return run; await new Promise((r) => setTimeout(r, 1000)); }
  throw Error(`Timed out waiting for ${statuses.join(', ')}`);
}
function workflow(actor) { return { id: `au_${actor}`, name: 'Apify integration', on: false, trigger: 'manual', nodes: [
  { id: 'trigger', step: null, x: 0, y: 0 },
  { id: 'input', step: { type: 'set', json: '{"searchStringsArray":["plumbers"]}' }, x: 1, y: 0 },
  { id: 'actor', step: { type: 'apify', actor: `owner~${actor}`, maxItems: 10, maxTotalChargeUsd: 1 }, x: 2, y: 0 },
  { id: 'map', step: { type: 'map_fields', json: '{"name":"title","phone":"phoneNumber"}' }, x: 3, y: 0 },
  { id: 'import', step: { type: 'import_leads', campaign: 'Apify Test' }, x: 4, y: 0 },
], edges: [{ from: 'trigger', port: 'out', to: 'input' }, { from: 'input', port: 'out', to: 'actor' }, { from: 'actor', port: 'out', to: 'map' }, { from: 'map', port: 'out', to: 'import' }] }; }
try {
  start(); await ready();
  assert.equal((await call('/api/setup', 'POST', { name: 'Owner', email: 'owner@example.test', company: 'Test', password: 'test-password-123' })).status, 204);
  assert.equal((await call('/api/apify/connection', 'PUT', { token: 'apify_test_token_1234567890' })).status, 200);
  const success = await call('/api/automations/run-manual', 'POST', { automation: workflow('success') });
  assert.equal(success.status, 202, JSON.stringify(success.data));
  const completed = await awaitStatus(success.data.runId, ['completed', 'failed']);
  assert.equal(completed.status, 'completed', JSON.stringify(completed));
  assert.equal((await call('/api/state')).data.leads.filter((lead) => lead.name === 'Test Business' && lead.campaigns.includes('Apify Test')).length, 1);
  const lost = await call('/api/automations/run-manual', 'POST', { automation: workflow('lost') });
  assert.equal(lost.status, 202, JSON.stringify(lost.data));
  await awaitStatus(lost.data.runId, ['uncertain']);
  assert.equal(readFileSync(log, 'utf8').trim().split('\n').filter((line) => line === 'lost').length, 1);
  server.kill(); await new Promise((r) => server.once('exit', r)); start(); await ready();
  await new Promise((r) => setTimeout(r, 20000));
  assert.equal((await awaitStatus(lost.data.runId, ['uncertain'], 3000)).status, 'uncertain');
  assert.equal(readFileSync(log, 'utf8').trim().split('\n').filter((line) => line === 'lost').length, 1);
  assert.equal((await call(`/api/automations/runs/${lost.data.runId}/stop`, 'POST', {})).status, 200);
  assert.equal((await call('/api/automations/run-manual', 'POST', { automation: workflow('lost') })).status, 400);
  assert.equal((await call(`/api/automations/runs/${lost.data.runId}/resolve`, 'POST', {})).status, 200);
  const allowed = await call('/api/automations/run-manual', 'POST', { automation: workflow('lost') });
  assert.equal(allowed.status, 202);
  assert.equal((await call(`/api/automations/runs/${allowed.data.runId}/stop`, 'POST', {})).status, 200);
  const slow = await call('/api/automations/run-manual', 'POST', { automation: workflow('slow') });
  assert.equal(slow.status, 202);
  await awaitStatus(slow.data.runId, ['uncertain']);
  for (let i = 0; i < 30 && !readFileSync(log, 'utf8').includes('slow\n'); i++) await new Promise((r) => setTimeout(r, 100));
  assert.ok(readFileSync(log, 'utf8').includes('slow\n'));
  assert.equal((await call(`/api/automations/runs/${slow.data.runId}/stop`, 'POST', {})).status, 200);
  await new Promise((r) => setTimeout(r, 9000));
  const stopped = await awaitStatus(slow.data.runId, ['stopped'], 3000);
  assert.equal(stopped.unresolved, true);
  assert.equal(stopped.providerRunId, 'slowrun1');
  console.log('Apify integration: mapping, import, lost start and restart passed.');
} catch (error) { console.error(error, output.slice(-3000)); process.exitCode = 1; }
finally { if (server && server.exitCode === null) server.kill(); await new Promise((r) => setTimeout(r, 300)); rmSync(dir, { recursive: true, force: true }); }
