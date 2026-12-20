import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const dir = mkdtempSync(join(tmpdir(), 'od-manual-'));
const port = 4100 + Math.floor(Math.random() * 1000);
const server = spawn(process.execPath, [fileURLToPath(new URL('../server.mjs', import.meta.url))], { cwd: dir, env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, PORT: String(port), OPEN_DIALER_ENCRYPTION_KEY: randomBytes(32).toString('hex') }, stdio: ['ignore', 'pipe', 'pipe'] });
let output = '', cookie = '';
server.stdout.on('data', (chunk) => output += chunk);
server.stderr.on('data', (chunk) => output += chunk);
async function request(path, method = 'GET', body) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { 'content-type': 'application/json', cookie }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
  return { status: response.status, data: await response.json().catch(() => null) };
}
try {
  for (let i = 0; i < 50; i++) { try { await request('/api/session'); break; } catch { await new Promise((resolve) => setTimeout(resolve, 200)); } }
  assert.equal((await request('/api/automations/run-manual', 'POST', { automation: {} })).status, 401);
  assert.equal((await request('/api/setup', 'POST', { name: 'Owner', email: 'owner@example.test', company: 'Test', password: 'test-password-123' })).status, 204);
  assert.equal((await request('/api/apify/connection', 'PUT', { token: 'short' })).status, 400);
  assert.equal((await request('/api/apify/connection', 'PUT', { token: 'apify_test_token_1234567890' })).status, 200);
  assert.deepEqual((await request('/api/apify/connection')).data, { configured: true });
  const blobName = createHash('sha256').update('apify-connection').digest('hex') + '.json';
  assert.equal(readFileSync(join(dir, 'data', 'files', blobName), 'utf8').includes('apify_test_token_1234567890'), false);
  assert.deepEqual((await request('/api/apify/connection', 'DELETE')).data, { configured: false });
  const flow = { id: 'au_manual_test', name: 'Manual test', on: false, trigger: 'manual', nodes: [
    { id: 'trigger', step: null, x: 0, y: 0 }, { id: 'set', step: { type: 'set', json: '{"city":"Austin","count":3}' }, x: 300, y: 0 },
    { id: 'filter', step: { type: 'filter', field: 'city', operator: 'equals', value: '"Austin"' }, x: 600, y: 0 },
    { id: 'result', step: { type: 'set', json: '{"matched":true}' }, x: 900, y: 0 },
  ], edges: [{ from: 'trigger', port: 'out', to: 'set' }, { from: 'set', port: 'out', to: 'filter' }, { from: 'filter', port: 'yes', to: 'result' }] };
  const saved = await request('/api/automations', 'PUT', { automations: [flow] });
  assert.equal(saved.status, 200);
  assert.equal(saved.data[0].trigger, 'manual');
  assert.equal(saved.data[0].edges.length, 3);
  const state = await request('/api/state');
  assert.equal(state.data.automations.find((item) => item.id === flow.id).nodes.length, 4);
  const run = await request('/api/automations/run-manual', 'POST', { automation: flow });
  assert.equal(run.status, 200, JSON.stringify(run.data));
  assert.deepEqual(run.data.results.at(-1).outputs.out, [{ city: 'Austin', count: 3, matched: true }]);
  await request('/api/leads', 'POST', { name: 'One', phone: '+12025550101', campaign: 'First' });
  await request('/api/leads', 'POST', { name: 'Two', phone: '+12025550102', campaign: 'Enterprise' });
  await request('/api/leads', 'POST', { name: 'Other', phone: '+12025550103', campaign: 'Other' });
  assert.equal((await request('/api/leads', 'POST', { name: 'Duplicate', phone: '(202) 555-0101' })).status, 409);
  assert.equal((await request('/api/dnc', 'POST', { numbers: ['+12025550104'] })).status, 200);
  const suppressed = await request('/api/leads', 'POST', { name: 'Suppressed', phone: '(202) 555-0104', campaign: 'Other' });
  assert.equal(suppressed.data.dnc, true);
  assert.equal(suppressed.data.due, 'Suppressed');
  const query = { ...flow, nodes: [flow.nodes[0], { id: 'set', step: { type: 'set', json: '{"campaigns":["First","Enterprise"]}' }, x: 1, y: 0 }, { id: 'query', step: { type: 'get_leads', campaignsField: 'campaigns' }, x: 2, y: 0 }], edges: [{ from: 'trigger', port: 'out', to: 'set' }, { from: 'set', port: 'out', to: 'query' }] };
  const queried = await request('/api/automations/run-manual', 'POST', { automation: query });
  assert.equal(queried.status, 200, JSON.stringify(queried.data));
  assert.deepEqual(queried.data.results.at(-1).outputs.out.map((lead) => lead.name).sort(), ['One', 'Two']);
  query.nodes[1].step.json = '{}';
  assert.equal((await request('/api/automations/run-manual', 'POST', { automation: query })).status, 400);
  const importing = { ...flow, nodes: [flow.nodes[0], { id: 'data', step: { type: 'set', json: '{"leads":[{"name":"New","phone":"+12025550105"},{"name":"Duplicate","phone":"+12025550101"},{"name":"Bad","phone":"1"}]}' }, x: 1, y: 0 }, { id: 'split', step: { type: 'split', field: 'leads' }, x: 2, y: 0 }, { id: 'import', step: { type: 'import_leads', campaign: 'Enterprise' }, x: 3, y: 0 }], edges: [{ from: 'trigger', port: 'out', to: 'data' }, { from: 'data', port: 'out', to: 'split' }, { from: 'split', port: 'out', to: 'import' }] };
  const imported = await request('/api/automations/run-manual', 'POST', { automation: importing });
  assert.equal(imported.status, 200, JSON.stringify(imported.data));
  assert.deepEqual(imported.data.results.at(-1).outputs.out[0], { imported: 1, duplicates: 1, invalid: 1, tagged: 1 });
  const repeated = await request('/api/automations/run-manual', 'POST', { automation: importing });
  assert.deepEqual(repeated.data.results.at(-1).outputs.out[0], { imported: 0, duplicates: 2, invalid: 1, tagged: 0 });
  const rollback = structuredClone(importing);
  rollback.nodes[1].step.json = '{"leads":[{"name":"Rollback","phone":"+12025550106"}]}';
  rollback.nodes.push({ id: 'failure', step: { type: 'filter', field: '', operator: 'exists', value: '' }, x: 4, y: 0 });
  rollback.edges.push({ from: 'import', port: 'out', to: 'failure' });
  assert.equal((await request('/api/automations/run-manual', 'POST', { automation: rollback })).status, 400);
  assert.equal((await request('/api/state')).data.leads.some((lead) => lead.name === 'Rollback'), false);
  const csv = await request('/api/leads/import', 'POST', { campaign: 'First', leads: [{ name: 'CSV', phone: '+12025550107' }, { name: 'Existing', phone: '+12025550102' }] });
  assert.equal(csv.status, 201);
  assert.deepEqual(csv.data, { imported: 1, duplicates: 1, invalid: 0, tagged: 1 });
  const people = (await request('/api/state')).data.leads;
  const one = people.find((lead) => lead.name === 'One');
  const mutation = { ...flow, nodes: [flow.nodes[0], { id: 'set', step: { type: 'set', json: JSON.stringify({ id: one.id, phone: one.phone }) }, x: 1, y: 0 }, { id: 'action', step: { type: 'suppress_leads' }, x: 2, y: 0 }], edges: [{ from: 'trigger', port: 'out', to: 'set' }, { from: 'set', port: 'out', to: 'action' }] };
  assert.equal((await request('/api/automations/run-manual', 'POST', { automation: mutation })).status, 200);
  mutation.nodes[2].step = { type: 'stage_leads', stage: 'Won' };
  const blocked = await request('/api/automations/run-manual', 'POST', { automation: mutation });
  assert.deepEqual(blocked.data.results.at(-1).outputs.out[0], { updated: 0, skipped: 1 });
  assert.equal((await request('/api/state')).data.leads.find((lead) => lead.id === one.id).dnc, true);
  const unsafe = structuredClone(flow);
  unsafe.nodes[1].step = { type: 'sms', text: 'not allowed' };
  assert.equal((await request('/api/automations/run-manual', 'POST', { automation: unsafe })).status, 400);
  flow.nodes[1].step.json = '{';
  assert.equal((await request('/api/automations/run-manual', 'POST', { automation: flow })).status, 400);
  console.log('Manual workflow save, reload, execution and invalid input passed.');
} catch (error) { console.error(error, output.slice(-2000)); process.exitCode = 1; }
finally { server.kill(); await new Promise((resolve) => setTimeout(resolve, 300)); rmSync(dir, { recursive: true, force: true }); }
