import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'od-drip-'));
const port = 6100 + Math.floor(Math.random() * 500);
const env = { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, PORT: String(port), OPEN_DIALER_ENCRYPTION_KEY: randomBytes(32).toString('hex') };
let server, cookie = '', output = '';
function start() { server = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] }); server.stdout.on('data', (chunk) => output += chunk); server.stderr.on('data', (chunk) => output += chunk); }
async function call(path, method = 'GET', body) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'content-type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
  return { status: response.status, data: await response.json().catch(() => null) };
}
async function ready() { for (let i = 0; i < 80; i++) { try { await call('/api/session'); return; } catch { await new Promise((r) => setTimeout(r, 200)); } } throw new Error('Server did not start'); }
async function waitUntil(check, attempts = 50) { for (let i = 0; i < attempts; i++) { const value = await check(); if (value) return value; await new Promise((r) => setTimeout(r, 3000)); } throw new Error('Timed out waiting for Drip worker'); }
try {
  start(); await ready();
  assert.equal((await call('/api/setup', 'POST', { name: 'Owner', email: 'owner@example.test', company: 'Test', password: 'test-password-123' })).status, 204);
  const flow = { id: 'au_drip_test', name: 'Drip integration', on: false, trigger: 'manual', nodes: [
    { id: 'trigger', step: null, x: 0, y: 0 },
    { id: 'set', step: { type: 'set', json: '{"leads":[{"name":"Drip One","phone":"+12025550181"},{"name":"Drip Two","phone":"+12025550182"}]}' }, x: 1, y: 0 },
    { id: 'split', step: { type: 'split', field: 'leads' }, x: 2, y: 0 },
    { id: 'drip', step: { type: 'drip', batchSize: 1, minMinutes: 1, maxMinutes: 1 }, x: 3, y: 0 },
    { id: 'import', step: { type: 'import_leads', campaign: 'Drip Test' }, x: 4, y: 0 },
  ], edges: [{ from: 'trigger', port: 'out', to: 'set' }, { from: 'set', port: 'out', to: 'split' }, { from: 'split', port: 'out', to: 'drip' }, { from: 'drip', port: 'out', to: 'import' }] };
  const started = await call('/api/automations/run-manual', 'POST', { automation: flow });
  assert.equal(started.status, 202, JSON.stringify(started.data));
  const id = started.data.runId;
  await waitUntil(async () => { const state = await call('/api/state'); return state.data.leads.some((lead) => lead.name === 'Drip One'); }, 60);
  let state = (await call('/api/state')).data;
  assert.equal(state.leads.some((lead) => lead.name === 'Drip Two'), false, 'second batch must wait');
  assert.equal((await call(`/api/automations/runs/${id}/pause`, 'POST')).status, 200);
  const stored = () => JSON.parse(readFileSync(join(dir, 'data', 'open-dialer.json'), 'utf8')).workflowRuns.find((job) => job.id === id);
  const paused = stored();
  assert.equal(paused.status, 'paused');
  const beforeDue = paused.run.queue.find((entry) => entry.drip && !entry.barrier)?.drip.nextAt;
  assert.ok(Number.isFinite(beforeDue), 'next batch has a saved deadline');
  await new Promise((r) => setTimeout(r, 12000));
  server.kill(); await new Promise((r) => server.once('exit', r)); start(); await ready();
  state = (await call('/api/state')).data;
  assert.equal(state.leads.some((lead) => lead.name === 'Drip Two'), false, 'paused run must not advance during restart');
  const beforeResume = Date.now();
  assert.equal((await call(`/api/automations/runs/${id}/resume`, 'POST')).status, 200);
  const resumed = stored();
  const afterDue = resumed.run.queue.find((entry) => entry.drip && !entry.barrier)?.drip.nextAt;
  const pausedDuration = beforeResume - paused.pausedAt;
  assert.ok(Math.abs((afterDue - beforeDue) - pausedDuration) < 2000, 'resuming preserves the remaining countdown');
  await waitUntil(async () => { const result = await call('/api/automations/runs'); return result.data.find((entry) => entry.id === id && entry.status === 'completed'); }, 80);
  state = (await call('/api/state')).data;
  assert.equal(state.leads.filter((lead) => lead.name === 'Drip One').length, 1);
  assert.equal(state.leads.filter((lead) => lead.name === 'Drip Two').length, 1);
  console.log('Drip pause/resume preserved countdown across restart and imported each batch once.');
} catch (error) { console.error(error, output.slice(-2500)); process.exitCode = 1; }
finally { server?.kill(); await new Promise((r) => setTimeout(r, 300)); rmSync(dir, { recursive: true, force: true }); }
