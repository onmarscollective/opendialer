import assert from "node:assert/strict";
import { createCipheriv, createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, symlinkSync, copyFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { createServer } from "node:net";

const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "od-job-recovery-"));
mkdirSync(join(dir, "data"));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
const source = readFileSync(join(root, "server.mjs"), "utf8")
  .replace('setInterval(() => void runDueJobs().catch((error) => console.error(`[open-dialer] ${error.message}`)), 60_000);', 'setInterval(() => void runDueJobs().catch((error) => console.error(`[open-dialer] ${error.message}`)), 200);')
  .replace('await markSending("text");', 'await markSending("text"); if (process.env.CRASH_SEND) process.exit(88);')
  .replace('const sent = await twilioRequest(state.connection, "/Messages.json", smsSendParams(to, state.connection.selectedNumber, body));', 'const sent = await twilioRequest(state.connection, "/Messages.json", smsSendParams(to, state.connection.selectedNumber, body)); if (process.env.CRASH_AFTER_SEND) process.exit(89);');
writeFileSync(join(dir, "server.mjs"), source);
copyFileSync(join(root, "file-storage.mjs"), join(dir, "file-storage.mjs"));
writeFileSync(join(dir, "mock.mjs"), `import { appendFileSync } from 'node:fs'; const real = globalThis.fetch; globalThis.fetch = (url, options) => { if (!String(url).includes('api.twilio.com')) return real(url, options); appendFileSync('sent.log', 'send\\n'); return Promise.resolve(Response.json({sid:'SM' + '1'.repeat(32)})); };`);
const probe = createServer(); await new Promise((done) => probe.listen(0, "127.0.0.1", done));
const port = probe.address().port; await new Promise((done) => probe.close(done));
const secret = "test-recovery-key-at-least-32-characters-long";
const start = (crash = "") => spawn(process.execPath, ["--import", pathToFileURL(join(dir, "mock.mjs")).href, "server.mjs"], { cwd: dir, env: { ...process.env, DATABASE_URL: "", PORT: String(port), OPEN_DIALER_ENCRYPTION_KEY: secret, ...(crash ? { [crash]: "1" } : {}) }, stdio: "pipe" });
const base = `http://127.0.0.1:${port}`;
const waitReady = async () => { for (let i = 0; i < 100; i++) { try { if ((await fetch(base + "/api/session")).ok) return; } catch {} await new Promise((done) => setTimeout(done, 50)); } throw new Error("server did not start"); };
let server = start();
try {
  await waitReady();
  const setup = await fetch(base + "/api/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Owner", email: "owner@example.test", company: "Test", password: "test-password-123" }) });
  assert.equal(setup.status, 204, await setup.text());
  const cookie = setup.headers.get("set-cookie").split(";")[0];
  server.kill(); await new Promise((done) => server.once("exit", done));
  const iv = Buffer.alloc(12, 1), cipher = createCipheriv("aes-256-gcm", createHash("sha256").update(secret).digest(), iv);
  const encrypted = Buffer.concat([cipher.update("token"), cipher.final()]);
  const graph = { id: "flow", name: "Recovery", on: true, trigger: "outcome", nodes: [{ id: "trigger", step: null }, { id: "first", step: { type: "stage", stage: "Meeting booked" } }, { id: "send", step: { type: "sms", text: "Hello" } }, { id: "last", step: { type: "stage", stage: "Won" } }], edges: [{ from: "first", port: "out", to: "send" }, { from: "send", port: "out", to: "last" }] };
  const job = (id, next) => ({ id, automationId: "flow", leadId: "lead", next, ctx: {}, runAt: 0 });
  writeFileSync(join(dir, "data", "open-dialer.json"), JSON.stringify({ leads: [{ id: "lead", name: "Lead", phone: "+12025550100", campaigns: [] }], connection: { selectedNumber: "+12025550101", accountSid: `AC${"1".repeat(32)}`, tokenCiphertext: encrypted.toString("base64"), iv: iv.toString("base64"), tag: cipher.getAuthTag().toString("base64") }, automations: [graph], scheduled: [job("uncertain", ["first"]), job("other", ["last"])] }));
  server = start("CRASH_SEND"); await new Promise((done) => server.once("exit", done));
  let state = JSON.parse(readFileSync(join(dir, "data", "open-dialer.json"), "utf8"));
  assert.equal(state.scheduled.find((j) => j.id === "uncertain").status, "uncertain");
  assert.deepEqual(state.scheduled.find((j) => j.id === "uncertain").progress.queue, ["send"]);
  assert.equal(state.leads[0].status, "Meeting booked");
  assert(state.activity.some((entry) => entry.action === "Automation delivery pending"));
  server = start(); await waitReady();
  for (let i = 0; i < 50; i++) { await new Promise((done) => setTimeout(done, 100)); state = JSON.parse(readFileSync(join(dir, "data", "open-dialer.json"), "utf8")); if (!state.scheduled.some((j) => j.id === "other")) break; }
  assert.equal(state.scheduled.length, 1);
  assert.equal(state.scheduled[0].status, "uncertain");
  assert.equal(state.leads[0].status, "Won");
  assert.equal(existsSync(join(dir, "sent.log")), false, "uncertain send was not retried");
  const baseline = await (await fetch(base + "/api/state", { headers: { cookie, "x-state-sync": "1" } })).json();
  assert.equal(baseline.full.scheduled[0].status, "uncertain");
  const resolveJob = () => fetch(base + "/api/automations/jobs/uncertain/resolve", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ action: "continue" }) });
  assert.equal((await resolveJob()).status, 200);
  assert.equal((await resolveJob()).status, 409);
  const delta = await (await fetch(base + "/api/state", { headers: { cookie, "x-state-sync": "1", "x-state-token": baseline.token } })).json();
  const scheduled = structuredClone(baseline.full.scheduled);
  const change = delta.changes.find(([key]) => key === "scheduled");
  assert(change, "incremental refresh includes recovery status changes");
  assert.equal(change[1], "splice");
  scheduled.splice(change[2], change[3], ...change[4]);
  assert(!scheduled.some((job) => job.status === "uncertain"), "delta removes the review prompt after resolution");
  for (let i = 0; i < 50; i++) { await new Promise((done) => setTimeout(done, 100)); state = JSON.parse(readFileSync(join(dir, "data", "open-dialer.json"), "utf8")); if (!state.scheduled.length) break; }
  assert.equal(state.scheduled.length, 0);
  assert.equal(existsSync(join(dir, "sent.log")), false, "manual continuation skips the send");
  server.kill(); await new Promise((done) => server.once("exit", done));
  state.scheduled = [job("after-send", ["send"])];
  writeFileSync(join(dir, "data", "open-dialer.json"), JSON.stringify(state));
  server = start("CRASH_AFTER_SEND"); await new Promise((done) => server.once("exit", done));
  state = JSON.parse(readFileSync(join(dir, "data", "open-dialer.json"), "utf8"));
  assert.equal(state.scheduled[0].status, "uncertain");
  assert.equal(readFileSync(join(dir, "sent.log"), "utf8"), "send\n");
  server = start(); await waitReady();
  await new Promise((done) => setTimeout(done, 600));
  assert.equal(readFileSync(join(dir, "sent.log"), "utf8"), "send\n", "successful provider response was not replayed");
  const discard = await fetch(base + "/api/automations/jobs/after-send/resolve", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ action: "discard" }) });
  assert.equal(discard.status, 200);
  console.log("Scheduled automation restart retains uncertain sends, supports review, and resumes other jobs.");
} finally { if (server.exitCode === null) server.kill(); }


