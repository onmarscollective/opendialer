import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "od-storage-scoped-"));
for (const name of ["server.mjs", "file-storage.mjs"]) copyFileSync(join(root, name), join(dir, name));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
mkdirSync(join(dir, "data"));
const probe = createServer(); await new Promise((done) => probe.listen(0, "127.0.0.1", done));
const port = probe.address().port; await new Promise((done) => probe.close(done));
const server = spawn(process.execPath, ["server.mjs"], { cwd: dir, env: { ...process.env, DATABASE_URL: "", PORT: String(port), OPEN_DIALER_ENCRYPTION_KEY: "test-storage-key-not-for-production" }, stdio: "pipe" });
const base = `http://127.0.0.1:${port}`;
const blob = (id) => join(dir, "data", "files", `${createHash("sha256").update(id).digest("hex")}.json`);
try {
  for (let i = 0; i < 100; i++) { try { await fetch(`${base}/api/session`); break; } catch (error) { if (i === 99) throw error; await new Promise((done) => setTimeout(done, 50)); } }
  const setup = await fetch(`${base}/api/setup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Owner", email: "owner@example.test", company: "Test", password: "test-password-123" }) });
  assert.equal(setup.status, 204);
  const headers = { cookie: setup.headers.get("set-cookie").split(";")[0], "content-type": "application/json" };
  const accountsPath = blob("accounts");
  const accounts = JSON.parse(readFileSync(accountsPath, "utf8"));
  accounts.users[0].workspace = "ws_other";
  accounts.workspaces.push({ id: "ws_other", name: "Other" });
  writeFileSync(accountsPath, JSON.stringify(accounts));
  const workspace = join(dir, "data", "ws_other.json");
  const badWorkspace = '{"leads":';
  writeFileSync(workspace, badWorkspace);
  assert.equal((await fetch(`${base}/api/state`, { headers })).status, 400);
  assert.equal((await fetch(`${base}/api/leads`, { method: "POST", headers, body: JSON.stringify({ name: "Lead", phone: "+12025550100" }) })).status, 400);
  assert.equal(readFileSync(workspace, "utf8"), badWorkspace, "failed mutation must preserve the nonlegacy workspace");
  writeFileSync(workspace, JSON.stringify({ leads: [], campaignSettings: { Spring: {} } }));
  const pdf = blob("ws_other:script-pdf:Spring");
  const badBlob = '{"data":';
  writeFileSync(pdf, badBlob);
  assert.equal((await fetch(`${base}/api/campaigns/script-pdf?campaign=Spring`, { headers })).status, 400);
  assert.equal(readFileSync(pdf, "utf8"), badBlob, "failed blob read must preserve the original bytes");
  writeFileSync(pdf, JSON.stringify({ name: "script.pdf", data: Buffer.from("%PDF-test").toString("base64") }));
  const restored = await fetch(`${base}/api/campaigns/script-pdf?campaign=Spring`, { headers });
  assert.equal(restored.status, 200);
  assert.equal(await restored.text(), "%PDF-test");
  console.log("Corrupt nonlegacy workspace and scoped blob fail without being replaced; restored blob is readable.");
} finally { server.kill(); }
