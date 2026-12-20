import pg from 'pg';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, symlinkSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { copyServerModules } from './test-server-modules.mjs';

const adminUrl = process.env.OPEN_DIALER_TEST_POSTGRES_URL;
if (!adminUrl) throw new Error('Set OPEN_DIALER_TEST_POSTGRES_URL to an isolated PostgreSQL test server.');
const admin = new pg.Client({ connectionString: adminUrl }); await admin.connect();
const db = `od_workflow_${Date.now()}`; await admin.query(`CREATE DATABASE ${db}`);
const url = new URL(adminUrl); url.pathname = `/${db}`;
const dir = mkdtempSync(join(tmpdir(), 'od-pg-workflow-'));
const fixture = resolve('scripts/fixtures/apify-fetch-mock.mjs');
copyServerModules(dir);
writeFileSync(join(dir, 'file-storage.mjs'), readFileSync('file-storage.mjs'));
let source = readFileSync('server.mjs', 'utf8');
source = source.replace(/(setInterval\(\(\) => void enqueueDueWorkflows\(\).*?), 60_000\);/, '$1, 250);').replace(/(setInterval\(\(\) => void processWorkflowRuns\(\).*?), 15_000\);/, '$1, 250);');
assert.match(source, /enqueueDueWorkflows\(\).*?, 250\);/, 'test-only scheduler interval replacement');
assert.match(source, /processWorkflowRuns\(\).*?, 250\);/, 'test-only worker interval replacement');
writeFileSync(join(dir, 'server.mjs'), source);
symlinkSync(resolve('node_modules'), join(dir, 'node_modules'), process.platform === 'win32' ? 'junction' : 'dir');
const env = { ...process.env, DATABASE_URL: url.href, OPEN_DIALER_ENCRYPTION_KEY: 'isolated-concurrency-test-key-not-production', APIFY_MOCK_LOG: join(dir, 'apify.log') };
const ports = [7151, 7152], bases = ports.map((port) => `http://127.0.0.1:${port}`);
const servers = ports.map((port) => spawn(process.execPath, ['--import', pathToFileURL(fixture).href, 'server.mjs'], { cwd: dir, env: { ...env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] }));
let logs = '', cookie = '';
for (const server of servers) server.stderr.on('data', (data) => logs += data);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function api(base, path, method = 'GET', body) {
  const response = await fetch(base + path, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
  return { status: response.status, data: await response.json().catch(() => null) };
}
try {
  for (const base of bases) { let ok = false; for (let i = 0; i < 100; i++) { try { if ((await api(base, '/api/session')).status === 200) { ok = true; break; } } catch {} await sleep(100); } assert(ok, 'server failed to start'); }
  assert.equal((await api(bases[0], '/api/setup', 'POST', { name: 'Owner', email: 'owner@example.test', company: 'Test', password: 'test-password-123' })).status, 204);
  assert.equal((await api(bases[0], '/api/apify/connection', 'PUT', { token: 'apify_test_token_123456789' })).status, 200);
  const nodes = [{ id: 'trigger', step: null }, { id: 'set', step: { type: 'set', json: '{"search":"plumbers"}' } }, { id: 'actor', step: { type: 'apify', actor: 'test~success', maxItems: 10, maxTotalChargeUsd: 1 } }, { id: 'map', step: { type: 'map_fields', json: '{"name":"title","phone":"phoneNumber"}' } }, { id: 'import', step: { type: 'import_leads', campaign: 'Scheduled' } }];
  const flow = { id: 'au_pg_concurrency', name: 'Concurrent schedule', on: true, trigger: 'schedule', schedule: { cron: '* * * * *', timezone: 'UTC' }, nodes, edges: nodes.slice(1).map((node, index) => ({ from: nodes[index].id, to: node.id, port: 'out' })) };
  const saved = await api(bases[0], '/api/automations', 'PUT', { automations: [flow] });
  assert.equal(saved.status, 200, JSON.stringify(saved.data));
  const client = new pg.Client({ connectionString: url.href }); client.on('error', () => {}); await client.connect();
  const row = await client.query("SELECT payload FROM open_dialer_state WHERE id='workspace'");
  const state = row.rows[0].payload; state.automations[0].schedule.nextAt = Date.now() - 1;
  await client.query("UPDATE open_dialer_state SET payload=$1::jsonb WHERE id='workspace'", [JSON.stringify(state)]);
  let current;
  for (let i = 0; i < 150; i++) { await sleep(200); current = await api(bases[i % 2], '/api/state'); if (current.data?.workflowRuns?.some((run) => run.automationId === flow.id && run.status === 'completed')) break; }
  assert.equal(current.data.workflowRuns.filter((run) => run.automationId === flow.id && run.status === 'completed').length, 1, `one completed scheduled run: ${JSON.stringify(current.data.workflowRuns)} ${JSON.stringify(current.data.automations[0]?.schedule)}`);
  assert.equal(current.data.leads.filter((lead) => lead.phone === '+12025550999').length, 1, 'one imported lead');
  await sleep(1200);
  assert.deepEqual(readFileSync(join(dir, 'apify.log'), 'utf8').trim().split('\n'), ['success'], 'one provider start');
  await client.end();
  console.log('Two PostgreSQL servers: one schedule, one Apify start, one import passed.');
} catch (error) { console.error(error.message, logs.slice(-2000)); process.exitCode = 1; }
finally { for (const server of servers) server.kill(); await Promise.all(servers.map((server) => new Promise((r) => server.exitCode !== null ? r() : server.once('exit', r)))); await admin.query(`DROP DATABASE ${db} WITH (FORCE)`); await admin.end(); rmSync(dir, { recursive: true, force: true }); }
