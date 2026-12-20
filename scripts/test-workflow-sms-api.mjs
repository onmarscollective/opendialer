import assert from 'node:assert/strict';
import { createCipheriv, createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { spawn } from 'node:child_process';

const dir = mkdtempSync(join(tmpdir(), 'od-sms-node-'));
const port = 6300 + Math.floor(Math.random() * 400);
const encryptionKey = randomBytes(32).toString('hex');
const mock = join(dir, 'mock.mjs');
writeFileSync(mock, `import { appendFileSync } from 'node:fs'; const original = globalThis.fetch; globalThis.fetch = async (url, options={}) => { if (!String(url).includes('api.twilio.com')) return original(url, options); if (!String(url).endsWith('/Messages.json')) return Response.json({}); const to = new URLSearchParams(options.body).get('To'); appendFileSync('sms.log', to+'\\n'); if (to.endsWith('102')) throw Error('Simulated lost response'); return Response.json({ sid: 'SM'+'1'.repeat(32), status:'queued' }); };`);
const server = spawn(process.execPath, ['--import', pathToFileURL(mock).href, fileURLToPath(new URL('../server.mjs', import.meta.url))], { cwd: dir, env: { PATH: process.env.PATH, SYSTEMROOT: process.env.SYSTEMROOT, PORT: String(port), OPEN_DIALER_ENCRYPTION_KEY: encryptionKey }, stdio: ['ignore', 'pipe', 'pipe'] });
let output = '', cookie = '';
server.stderr.on('data', (chunk) => output += chunk);
async function api(path, method = 'GET', body) {
  const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: { cookie, 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  if (response.headers.get('set-cookie')) cookie = response.headers.get('set-cookie').split(';')[0];
  return { status: response.status, data: await response.json().catch(() => null) };
}
const calls = () => existsSync(join(dir, 'sms.log')) ? readFileSync(join(dir, 'sms.log'), 'utf8').trim().split('\n') : [];
try {
  for (let i = 0; i < 80; i++) { try { await api('/api/session'); break; } catch { await new Promise((r) => setTimeout(r, 200)); } }
  assert.equal((await api('/api/setup', 'POST', { name: 'Owner', email: 'owner@example.test', company: 'Test', password: 'test-password-123' })).status, 204);
  const iv = Buffer.alloc(12, 1), cipher = createCipheriv('aes-256-gcm', createHash('sha256').update(encryptionKey).digest(), iv);
  const encrypted = Buffer.concat([cipher.update('test-token'), cipher.final()]);
  mkdirSync(join(dir, 'data'), { recursive: true });
  writeFileSync(join(dir, 'data', 'open-dialer.json'), JSON.stringify({ leads: [
    { id: 'lead_one', name: 'One', phone: '+12025550100', campaigns: ['Normal'], dnc: false, status: 'New' },
    { id: 'lead_blocked', name: 'Blocked', phone: '+12025550101', campaigns: ['Normal'], dnc: true, status: 'Lost' },
    { id: 'lead_uncertain', name: 'Unknown', phone: '+12025550102', campaigns: ['Uncertain'], dnc: false, status: 'New' },
  ], connection: { selectedNumber: '+12025550999', accountSid: 'AC'+'1'.repeat(32), tokenCiphertext: encrypted.toString('base64'), iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64') }, settings: { features: { sms: true } } }));
  function graph(id, campaign, drip) {
    const nodes = [{ id: 'trigger', step: null }, { id: 'set', step: { type: 'set', json: JSON.stringify({ campaigns: [campaign] }) } }, { id: 'leads', step: { type: 'get_leads', campaignsField: 'campaigns' } }, ...(drip ? [{ id: 'drip', step: { type: 'drip', batchSize: 2, minMinutes: 1, maxMinutes: 1 } }] : []), { id: 'text', step: { type: 'send_text', text: 'Hi {{first_name}}' } }];
    return { id, name: id, trigger: 'manual', on: false, nodes, edges: nodes.slice(1).map((node, index) => ({ from: nodes[index].id, to: node.id, port: 'out' })) };
  }
  const normal = graph('au_normal', 'Normal', true), uncertain = graph('au_uncertain', 'Uncertain', false);
  for (const automation of [normal, uncertain]) { const result = await api('/api/automations/run-manual', 'POST', { automation }); assert.equal(result.status, 202, JSON.stringify(result.data)); }
  let runs;
  for (let i = 0; i < 32; i++) { await new Promise((r) => setTimeout(r, 5000)); runs = (await api('/api/automations/runs')).data; if (runs.some((r) => r.automationId === 'au_normal' && r.status === 'completed') && runs.some((r) => r.automationId === 'au_uncertain' && r.status === 'uncertain')) break; }
  assert.equal(runs.find((r) => r.automationId === 'au_normal')?.status, 'completed', JSON.stringify(runs));
  assert.equal(runs.find((r) => r.automationId === 'au_uncertain')?.status, 'uncertain', JSON.stringify(runs));
  assert.deepEqual(calls().sort(), ['+12025550100', '+12025550102']);
  const state = (await api('/api/state')).data;
  assert.equal(state.messages.filter((m) => m.direction === 'outgoing' && m.body === 'Hi One').length, 1);
  await new Promise((r) => setTimeout(r, 20_000));
  assert.equal(calls().filter((to) => to === '+12025550102').length, 1, 'uncertain attempt must not retry');
  console.log('Workflow SMS: drip, suppression, Unibox and uncertain-no-retry passed.');
} catch (error) { console.error(error, output.slice(-2500)); process.exitCode = 1; }
finally { server.kill(); await new Promise((r) => setTimeout(r, 300)); rmSync(dir, { recursive: true, force: true }); }
