import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";

const root = resolve(import.meta.dirname, "..");
const dir = mkdtempSync(join(tmpdir(), "od-storage-integration-"));
for (const name of ["server.mjs", "file-storage.mjs"]) copyFileSync(join(root, name), join(dir, name));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
mkdirSync(join(dir, "data"));
const probe = createServer();
await new Promise((done) => probe.listen(0, "127.0.0.1", done));
const port = probe.address().port;
await new Promise((done) => probe.close(done));
const server = spawn(process.execPath, ["server.mjs"], { cwd: dir, env: { ...process.env, DATABASE_URL: "", PORT: String(port), OPEN_DIALER_ENCRYPTION_KEY: "test-storage-key-not-for-production" }, stdio: "pipe" });
const base = `http://127.0.0.1:${port}`;
try {
  for (let i = 0; i < 100; i++) {
    try { await fetch(`${base}/api/session`); break; } catch (error) { if (i === 99) throw error; await new Promise((done) => setTimeout(done, 50)); }
  }
  const setup = await fetch(`${base}/api/setup`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: "Owner", email: "owner@example.test", company: "Test", password: "test-password-123" }) });
  assert.equal(setup.status, 204);
  const cookie = setup.headers.get("set-cookie").split(";")[0];
  const path = join(dir, "data", "open-dialer.json");
  const invalid = '{"leads":';
  writeFileSync(path, invalid);
  const headers = { cookie, "content-type": "application/json" };
  assert.equal((await fetch(`${base}/api/state`, { headers })).status, 400);
  assert.equal((await fetch(`${base}/api/leads`, { method: "POST", headers, body: JSON.stringify({ name: "Lead", phone: "+12025550100" }) })).status, 400);
  assert.equal(readFileSync(path, "utf8"), invalid, "a failed mutation must preserve corrupt data for recovery");
  console.log("Corrupt workspace reads and writes fail without replacing the original file.");
} finally { server.kill(); }
