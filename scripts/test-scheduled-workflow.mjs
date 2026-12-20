import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'od-schedule-'));
const port = 5200 + Math.floor(Math.random() * 500);
const env = { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, PORT: String(port), OPEN_DIALER_ENCRYPTION_KEY: randomBytes(32).toString('hex') };
let server, cookie = '', output = '';
function start() { server = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] }); server.stderr.on('data', (chunk) => output += chunk); }
async function call(path, method = 'GET', body) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'content-type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
  return { status: response.status, data: await response.json().catch(() => null) };
}
async function ready() { for (let i = 0; i < 80; i++) { try { await call('/api/session'); return; } catch { await new Promise((r) => setTimeout(r, 200)); } } throw new Error('Server did not start'); }
try {
  start(); await ready();
  assert.equal((await call('/api/setup', 'POST', { name: 'Owner', email: 'owner@example.test', company: 'Test', password: 'test-password-123' })).status, 204);
  const flow = { id: 'au_schedule', name: 'Scheduled test', on: true, trigger: 'schedule', schedule: { cron: '* * * * *', timezone: 'UTC' }, nodes: [
    { id: 'trigger', step: null, x: 0, y: 0 }, { id: 'set', step: { type: 'set', json: '{"leads":[{"name":"Scheduled","phone":"+12025550112"}]}' }, x: 1, y: 0 },
    { id: 'split', step: { type: 'split', field: 'leads' }, x: 2, y: 0 }, { id: 'import', step: { type: 'import_leads', campaign: 'Scheduled' }, x: 3, y: 0 },
  ], edges: [{ from: 'trigger', port: 'out', to: 'set' }, { from: 'set', port: 'out', to: 'split' }, { from: 'split', port: 'out', to: 'import' }] };
  const saved = await call('/api/automations', 'PUT', { automations: [flow] });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  assert.ok(saved.data[0].schedule.nextAt > Date.now());
  server.kill(); await new Promise((r) => server.once('exit', r)); start(); await ready();
  let result;
  for (let i = 0; i < 35; i++) { await new Promise((r) => setTimeout(r, 5000)); result = await call('/api/state'); if (['completed', 'failed'].includes(result.data?.automations?.[0]?.schedule?.lastRun?.status)) break; }
  assert.equal(result.data.automations[0].schedule.lastRun.status, 'completed');
  assert.equal(result.data.leads.filter((lead) => lead.name === 'Scheduled').length, 1);
  console.log('Scheduled workflow resumed after restart and imported once.');
} catch (error) { console.error(error, output.slice(-2000)); process.exitCode = 1; }
finally { server.kill(); await new Promise((r) => setTimeout(r, 300)); rmSync(dir, { recursive: true, force: true }); }
