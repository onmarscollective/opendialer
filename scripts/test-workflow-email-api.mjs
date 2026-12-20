import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomBytes } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const dir = mkdtempSync(join(tmpdir(), 'od-email-node-'));
const port = 6750 + Math.floor(Math.random() * 350);
const mock = join(dir, 'mock.mjs');
writeFileSync(mock, `import { appendFileSync } from 'node:fs'; const original = globalThis.fetch; globalThis.fetch = async (url, options={}) => { if (String(url) !== 'https://api.resend.com/emails') return original(url, options); const body=JSON.parse(options.body); appendFileSync('email.log', JSON.stringify({to:body.to,subject:body.subject,text:body.text})+'\\n'); if (body.to[0]==='uncertain@example.test') throw Error('Simulated lost response'); return Response.json({id:'mock-email-id'}); };`);
const server = spawn(process.execPath, ['--import', pathToFileURL(mock).href, fileURLToPath(new URL('../server.mjs', import.meta.url))], { cwd: dir, env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, PORT: String(port), OPEN_DIALER_ENCRYPTION_KEY: randomBytes(32).toString('hex'), RESEND_API_KEY: 'mock-test-key', RESEND_FROM_EMAIL: 'sender@example.test' }, stdio: ['ignore', 'pipe', 'pipe'] });
let output = '', cookie = '';
server.stderr.on('data', (chunk) => output += chunk);
async function api(path, method = 'GET', body) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
  return { status: response.status, data: await response.json().catch(() => null) };
}
const sends = () => existsSync(join(dir, 'email.log')) ? readFileSync(join(dir, 'email.log'), 'utf8').trim().split('\n').map(JSON.parse) : [];
try {
  for (let i = 0; i < 80; i++) { try { await api('/api/session'); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  assert.equal((await api('/api/setup', 'POST', { name: 'Owner', email: 'owner@example.test', company: 'Test', password: 'test-password-123' })).status, 204);
  for (const lead of [{ name: 'First lead', phone: '+12025550110', campaign: 'First' }, { name: 'Second lead', phone: '+12025550111', campaign: 'Enterprise' }]) assert.equal((await api('/api/leads', 'POST', lead)).status, 201);
  function graph(id, to) {
    const nodes = [{ id: 'trigger', step: null }, { id: 'set', step: { type: 'set', json: '{"campaigns":["First","Enterprise"]}' } }, { id: 'report', step: { type: 'campaign_report', campaignsField: 'campaigns' } }, { id: 'collect', step: { type: 'collect' } }, { id: 'email', step: { type: 'send_email', to, subject: 'Campaign report', body: '{{json}}' } }];
    return { id, name: id, trigger: 'manual', on: false, nodes, edges: nodes.slice(1).map((node, index) => ({ from: nodes[index].id, to: node.id, port: 'out' })) };
  }
  for (const automation of [graph('au_report_ok', 'success@example.test'), graph('au_report_uncertain', 'uncertain@example.test')]) { const result = await api('/api/automations/run-manual', 'POST', { automation }); assert.equal(result.status, 202, JSON.stringify(result.data)); }
  let runs;
  for (let i = 0; i < 32; i++) { await new Promise((r) => setTimeout(r, 5000)); runs = (await api('/api/automations/runs')).data; if (runs.some((r) => r.automationId === 'au_report_ok' && r.status === 'completed') && runs.some((r) => r.automationId === 'au_report_uncertain' && r.status === 'uncertain')) break; }
  assert.equal(runs.find((r) => r.automationId === 'au_report_ok')?.status, 'completed', JSON.stringify(runs));
  assert.equal(runs.find((r) => r.automationId === 'au_report_uncertain')?.status, 'uncertain', JSON.stringify(runs));
  const sent = sends().find((item) => item.to[0] === 'success@example.test');
  const report = JSON.parse(sent.text).items;
  assert.deepEqual(report.map(({ campaign, leadCount }) => ({ campaign, leadCount })), [{ campaign: 'First', leadCount: 1 }, { campaign: 'Enterprise', leadCount: 1 }]);
  await new Promise((r) => setTimeout(r, 20_000));
  assert.equal(sends().filter((item) => item.to[0] === 'uncertain@example.test').length, 1, 'uncertain email must not retry');
  console.log('Workflow email: multi-campaign report and uncertain-no-retry passed.');
} catch (error) { console.error(error.message, output.slice(-1500)); process.exitCode = 1; }
finally { server.kill(); await new Promise((r) => setTimeout(r, 300)); rmSync(dir, { recursive: true, force: true }); }
