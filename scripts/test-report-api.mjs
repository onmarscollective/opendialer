import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'od-report-'));
const port = 5800 + Math.floor(Math.random() * 500);
const server = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], { cwd: dir, env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, PORT: String(port), OPEN_DIALER_ENCRYPTION_KEY: randomBytes(32).toString('hex') }, stdio: ['ignore', 'pipe', 'pipe'] });
let output = '';
const cookies = new Map();
server.stderr.on('data', (chunk) => output += chunk);
async function call(path, method = 'GET', body) {
  const cookie = [...cookies].map(([k, v]) => `${k}=${v}`).join('; ');
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'content-type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  for (const value of response.headers.getSetCookie()) { const [pair] = value.split(';'); const at = pair.indexOf('='); if (at > 0) cookies.set(pair.slice(0, at), pair.slice(at + 1)); }
  return { status: response.status, data: await response.json().catch(() => null) };
}
try {
  for (let i = 0; i < 80; i++) { try { await call('/api/session'); break; } catch { await new Promise((resolve) => setTimeout(resolve, 200)); } }
  assert.equal((await call('/api/setup', 'POST', { name: 'Owner', email: 'owner@example.test', company: 'Test', password: 'test-password-123' })).status, 204);
  const lead = (await call('/api/leads', 'POST', { name: 'One', phone: '+12025550101', campaign: 'First' })).data;
  assert.equal((await call(`/api/leads/${lead.id}`, 'PATCH', { campaigns: ['First', 'Enterprise'], status: 'Won' })).status, 200);
  assert.equal((await call('/api/leads', 'POST', { name: 'Two', phone: '+12025550102', campaign: 'First' })).status, 201);
  const automation = { id: 'au_report_test', name: 'Report', on: false, trigger: 'manual', nodes: [
    { id: 'trigger', step: null, x: 0, y: 0 }, { id: 'set', step: { type: 'set', json: '{"campaigns":["First","Enterprise"]}' }, x: 1, y: 0 },
    { id: 'report', step: { type: 'campaign_report', campaignsField: 'campaigns' }, x: 2, y: 0 },
  ], edges: [{ from: 'trigger', port: 'out', to: 'set' }, { from: 'set', port: 'out', to: 'report' }] };
  const saved = await call('/api/automations', 'PUT', { automations: [automation] });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  const run = await call('/api/automations/run-manual', 'POST', { automation: saved.data[0] });
  assert.equal(run.status, 200, JSON.stringify(run.data));
  assert.deepEqual(run.data.results.at(-1).outputs.out.map(({ campaign, leadCount, stages }) => ({ campaign, leadCount, won: stages.Won })), [{ campaign: 'First', leadCount: 2, won: 1 }, { campaign: 'Enterprise', leadCount: 1, won: 1 }]);
  const company = await call('/api/companies', 'POST', { company: 'Other', name: 'Other owner', email: 'other@example.test' });
  assert.equal(company.status, 201, JSON.stringify(company.data));
  const companies = await call('/api/admin/companies');
  const otherId = companies.data.companies.find((entry) => entry.name === 'Other').id;
  assert.equal((await call('/api/admin/open', 'POST', { id: otherId })).status, 204);
  const isolated = await call('/api/automations/run-manual', 'POST', { automation });
  assert.equal(isolated.status, 200, JSON.stringify(isolated.data));
  assert.deepEqual(isolated.data.results.at(-1).outputs.out.map((entry) => entry.leadCount), [0, 0]);
  console.log('Campaign report API save, execution, and workspace isolation passed.');
} catch (error) { console.error(error, output.slice(-2500)); process.exitCode = 1; }
finally { server.kill(); await new Promise((resolve) => setTimeout(resolve, 300)); rmSync(dir, { recursive: true, force: true }); }
