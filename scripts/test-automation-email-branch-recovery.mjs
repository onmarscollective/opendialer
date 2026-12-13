import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readFileSync, writeFileSync, symlinkSync, copyFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { spawn } from "node:child_process";
import { createServer } from "node:net";

const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "od-email-branch-recovery-"));
mkdirSync(join(dir, "data"));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
let source = readFileSync(join(root, "server.mjs"), "utf8").replaceAll("\r\n", "\n");
function inject(before, after) {
  assert(source.includes(before), `Missing injection point: ${before}`);
  source = source.replace(before, after);
}
inject('setInterval(() => void runDueJobs().catch((error) => console.error(`[open-dialer] ${error.message}`)), 60_000);', 'setInterval(() => void runDueJobs().catch((error) => console.error(`[open-dialer] ${error.message}`)), 200);');
inject('await checkpoint();\n        for (const key', 'await checkpoint();\n        if (process.env.CRASH_BRANCH && id === "branch") process.exit(87);\n        for (const key');
inject('} else await sendPlainEmail(config, to, cleanText(fill(step.subject), 200), fill(step.body));', '} else { await sendPlainEmail(config, to, cleanText(fill(step.subject), 200), fill(step.body)); if (process.env.CRASH_EMAIL) process.exit(88); }');
writeFileSync(join(dir, "server.mjs"), source);
copyFileSync(join(root, "file-storage.mjs"), join(dir, "file-storage.mjs"));
writeFileSync(join(dir, "mock.mjs"), `import { appendFileSync } from 'node:fs'; const real = globalThis.fetch; globalThis.fetch = (url, options) => { if (!String(url).includes('api.resend.com/emails')) return real(url, options); appendFileSync('sent.log', 'send\\n'); return Promise.resolve(Response.json({id:'email-1'})); };`);
const probe = createServer(); await new Promise((done) => probe.listen(0, "127.0.0.1", done));
const port = probe.address().port; await new Promise((done) => probe.close(done));
const start = (crash = "") => spawn(process.execPath, ["--import", pathToFileURL(join(dir, "mock.mjs")).href, "server.mjs"], { cwd: dir, env: { ...process.env, DATABASE_URL: "", PORT: String(port), OPEN_DIALER_ENCRYPTION_KEY: "test-recovery-key-at-least-32-characters-long", RESEND_API_KEY: "test", RESEND_FROM_EMAIL: "sender@example.test", ...(crash ? { [crash]: "1" } : {}) }, stdio: "pipe" });
const base = `http://127.0.0.1:${port}`;
const statePath = join(dir, "data", "open-dialer.json");
const read = () => JSON.parse(readFileSync(statePath, "utf8"));
const waitReady = async () => { for (let i = 0; i < 100; i++) { try { if ((await fetch(base + "/api/session")).ok) return; } catch {} await new Promise((done) => setTimeout(done, 50)); } throw new Error("server did not start"); };
const waitExit = async (proc, expected) => { const [code] = await new Promise((done) => proc.once("exit", (...args) => done(args))); assert.equal(code, expected); };
const stop = async (proc) => { proc.kill(); await new Promise((done) => proc.once("exit", done)); };
let server = start();
try {
  await waitReady();
  const setup = await fetch(base + "/api/setup", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Owner", email: "owner@example.test", company: "Test", password: "test-password-123" }) });
  assert.equal(setup.status, 204, await setup.text());
  const cookie = setup.headers.get("set-cookie").split(";")[0];
  await stop(server);
  const graph = { id: "flow", name: "Branch recovery", on: true, trigger: "outcome", nodes: [
    { id: "trigger", step: null }, { id: "branch", step: { type: "if", field: "company", op: "is", value: "Acme" } },
    { id: "email", step: { type: "email", to: "detail:Email", subject: "Hello", body: "Hello" } },
    { id: "yes", step: { type: "stage", stage: "Meeting booked" } }, { id: "no", step: { type: "stage", stage: "Lost" } }
  ], edges: [ { from: "branch", port: "yes", to: "email" }, { from: "branch", port: "no", to: "no" }, { from: "email", port: "out", to: "yes" } ] };
  writeFileSync(statePath, JSON.stringify({ leads: [{ id: "lead", name: "Lead", company: "Acme", details: { Email: "lead@example.test" }, campaigns: [] }], automations: [graph], scheduled: [{ id: "job", automationId: "flow", leadId: "lead", next: ["branch"], ctx: {}, runAt: 0 }] }));
  server = start("CRASH_BRANCH"); await waitExit(server, 87);
  let state = read();
  assert.deepEqual(state.scheduled[0].progress.queue, ["email"]);
  assert(state.scheduled[0].progress.ran.includes("branch"));
  // A changed field proves restart uses the saved branch instead of evaluating it again.
  state.leads[0].company = "Other"; writeFileSync(statePath, JSON.stringify(state));
  server = start("CRASH_EMAIL"); await waitExit(server, 88);
  state = read();
  assert.equal(state.scheduled[0].status, "uncertain");
  assert.equal(state.scheduled[0].uncertain.channel, "email");
  assert.equal(state.scheduled[0].uncertain.node, "email");
  assert.equal(readFileSync(join(dir, "sent.log"), "utf8"), "send\n");
  server = start(); await waitReady();
  await new Promise((done) => setTimeout(done, 600));
  assert.equal(readFileSync(join(dir, "sent.log"), "utf8"), "send\n", "uncertain email must not be resent after restart");
  const response = await fetch(base + "/api/automations/jobs/job/resolve", { method: "POST", headers: { cookie, "content-type": "application/json" }, body: JSON.stringify({ action: "continue" }) });
  assert.equal(response.status, 200);
  for (let i = 0; i < 50; i++) { await new Promise((done) => setTimeout(done, 100)); state = read(); if (!state.scheduled.length) break; }
  assert.equal(state.scheduled.length, 0);
  assert.equal(state.leads[0].status, "Meeting booked", "saved yes branch continues after review");
  assert.equal(readFileSync(join(dir, "sent.log"), "utf8"), "send\n");
  console.log("Branch checkpoints survive restart; uncertain email is not resent and continues on the saved branch after review.");
} finally { if (server.exitCode === null) server.kill(); }

