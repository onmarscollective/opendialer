import { copyServerModules } from './test-server-modules.mjs';
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { get } from "node:http";
import { gunzipSync } from "node:zlib";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "open-dialer-state-test-"));
copyFileSync(join(root, "server.mjs"), join(dir, "server.mjs"));
copyFileSync(join(root, "file-storage.mjs"), join(dir, "file-storage.mjs"));
copyServerModules(dir);
copyFileSync(join(root, "posthog-diagnostics.mjs"), join(dir, "posthog-diagnostics.mjs"));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
mkdirSync(join(dir, "data"));
const probe = createServer();
await new Promise((resolve) => probe.listen(0, "127.0.0.1", resolve));
const port = probe.address().port;
await new Promise((resolve) => probe.close(resolve));
const server = spawn(process.execPath, ["server.mjs"], { cwd: dir, env: { ...process.env, PORT: String(port), DATABASE_URL: "", NODE_ENV: "development", OPEN_DIALER_ENCRYPTION_KEY: "state-test-only-not-a-production-key" }, stdio: "pipe" });
let output = "";
server.stdout.on("data", (chunk) => { output += chunk; });
server.stderr.on("data", (chunk) => { output += chunk; });
const base = `http://127.0.0.1:${port}`;
let cookie = "";
async function request(path, options = {}) {
  const response = await fetch(base + path, { ...options, headers: { "content-type": "application/json", cookie, ...options.headers } });
  if (response.headers.get("set-cookie")) cookie = response.headers.get("set-cookie").split(";")[0];
  assert.ok(response.ok, await response.clone().text());
  if (response.status === 204) return { body: {}, size: 0 };
  const text = await response.text();
  return { body: JSON.parse(text), size: Buffer.byteLength(text) };
}
function apply(old, update) {
  if (update.full) return update.full;
  const result = { ...old };
  for (const key of update.removed) delete result[key];
  for (const [key, operation, ...args] of update.changes) {
    if (operation === "set") result[key] = args[0];
    else { result[key] = [...result[key]]; result[key].splice(args[0], args[1], ...args[2]); }
  }
  return result;
}
try {
  for (let i = 0; i < 50; i++) { try { await request("/api/session"); break; } catch (error) { if (i === 49) throw error; await new Promise((resolve) => setTimeout(resolve, 100)); } }
  await request("/api/setup", { method: "POST", body: JSON.stringify({ name: "Demo", email: "demo@example.test", company: "Demo", password: "demo-password-123" }) });
  const calls = Array.from({ length: 10000 }, (_, id) => ({ id: `call_${id}`, leadId: "lead_test", outcome: "No answer", note: "Follow up next week" }));
  const workspace = { leads: [{ id: "lead_test", name: "Test", campaigns: ["Demo"] }], calls, activity: [] };
  const save = () => writeFileSync(join(dir, "data", "open-dialer.json"), JSON.stringify(workspace));
  save();
  const initial = await request("/api/state", { headers: { "x-state-sync": "1" } });
  const diagnosticId = "01234567-89ab-4cde-8123-456789abcdef";
  const diagnosticResponse = await fetch(base + "/api/state", { headers: { cookie, "x-state-request-id": diagnosticId, "accept-encoding": "identity" } });
  assert.equal(diagnosticResponse.headers.get("x-state-request-id"), diagnosticId);
  assert.equal(Number(diagnosticResponse.headers.get("content-length")), Buffer.byteLength(await diagnosticResponse.text()));
  const compressed = await new Promise((resolve, reject) => {
    get(base + "/api/state", { headers: { cookie, "accept-encoding": "gzip" } }, (response) => {
      const chunks = []; response.on("data", (chunk) => chunks.push(chunk));
      response.on("end", () => resolve({ headers: response.headers, body: Buffer.concat(chunks) }));
      response.on("error", reject);
    }).on("error", reject);
  });
  assert.equal(compressed.headers["content-encoding"], "gzip");
  assert.equal(Number(compressed.headers["content-length"]), compressed.body.length);
  assert.deepEqual(JSON.parse(gunzipSync(compressed.body)), (await request("/api/state", { headers: { "accept-encoding": "identity" } })).body);
  assert.ok(compressed.body.length < initial.size / 2, "large state response should shrink significantly");
  const noGzip = await fetch(base + "/api/state", { headers: { cookie, "accept-encoding": "gzip;q=0" } });
  assert.equal(noGzip.headers.get("content-encoding"), null);
  await noGzip.arrayBuffer();
  await request("/api/diagnostics/state-failure", { method: "POST", body: JSON.stringify({ id: diagnosticId, phase: "body", status: 200, elapsed: 886, online: true, secret: "DO_NOT_LOG" }) });
  assert.match(output, /\[state-client\].*phase=body/);
  assert.match(output, /\[state-response\].*event=finish/);
  assert.ok(!output.includes("DO_NOT_LOG"));
  assert.equal(initial.body.full.calls.length, calls.length);
  const unchanged = await request("/api/state", { headers: { "x-state-sync": "1", "x-state-token": initial.body.token } });
  assert.ok(unchanged.size < initial.size / 100);
  assert.deepEqual(apply(initial.body.full, unchanged.body), initial.body.full);
  workspace.calls[5000].outcome = "Answered";
  workspace.calls.unshift({ id: "new", leadId: "lead_test", outcome: "Missed" });
  save();
  const changed = await request("/api/state", { headers: { "x-state-sync": "1", "x-state-token": unchanged.body.token } });
  const legacy = await request("/api/state");
  assert.deepEqual(apply(initial.body.full, changed.body), legacy.body);
  workspace.calls.splice(10, 2);
  workspace.calls.reverse();
  workspace.leads = [];
  save();
  const removed = await request("/api/state", { headers: { "x-state-sync": "1", "x-state-token": changed.body.token } });
  const latest = await request("/api/state");
  assert.deepEqual(apply(legacy.body, removed.body), latest.body);
  const fallback = await request("/api/state", { headers: { "x-state-sync": "1", "x-state-token": "missing" } });
  assert.deepEqual(fallback.body.full, latest.body);
  console.log(`State sync: initial ${initial.size} bytes, unchanged ${unchanged.size} bytes, changed ${changed.size} bytes; full fallback matched.`);
} finally { server.kill(); }

