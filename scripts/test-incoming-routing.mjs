import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../server.mjs", import.meta.url), "utf8");
const code = source.slice(source.indexOf("async function syncIncomingRouting("), source.indexOf("async function refreshIncomingRouting("));
let origin = "https://first.example.test";
let current = { voice_url: "https://old.example.test/voice", sms_url: "https://old.example.test/sms", voice_method: "POST", sms_method: "POST" };
let updates = 0;
let writes = 0;
const state = { connection: { accountSid: `AC${"1".repeat(32)}`, selectedNumberSid: `PN${"2".repeat(32)}` } };
const sync = runInNewContext(`(${code.trim()})`, {
  URL,
  incomingUrl: (_req, _ws, endpoint) => new URL(`/api/${endpoint}`, origin),
  currentWorkspace: () => "workspace",
  incomingRoutingErrors: new Map(),
  twilioGet: async () => ({ ...current }),
  twilioRequest: async (_connection, _path, params) => {
    updates++;
    current = { ...current, voice_url: params.VoiceUrl, sms_url: params.SmsUrl, voice_method: params.VoiceMethod, sms_method: params.SmsMethod };
    return { ...current };
  },
  routingTimeoutMs: 10_000,
  routingIdentity: (connection) => JSON.stringify(connection && { accountSid: connection.accountSid, selectedNumberSid: connection.selectedNumberSid, tokenCiphertext: connection.tokenCiphertext, iv: connection.iv, tag: connection.tag, incomingRouting: connection.incomingRouting }),
  updateState: async (change) => { const result = change(state); if (result !== false) writes++; return result; },
});

await sync({}, state, true);
assert.equal(updates, 1);
assert.equal(state.connection.incomingRouting.voiceUrl, "https://first.example.test/api/incoming");
await sync({}, state);
assert.equal(updates, 1);
assert.equal(writes, 1);
origin = "https://second.example.test";
await sync({}, state);
assert.equal(updates, 2);
assert.equal(current.voice_url, "https://second.example.test/api/incoming");
current.voice_url = "https://someone-else.example.test/voice";
await assert.rejects(sync({}, state), /changed outside/);
assert.equal(updates, 2);
current.voice_application_sid = `AP${"3".repeat(32)}`;
await assert.rejects(sync({}, state, true), /application or SIP trunk/);
assert.equal(updates, 2);
console.log("Incoming routing: connection, refresh and external routing protection passed.");

// Both request paths abort when Twilio stalls; a timeout while consuming a GET body must propagate too.
const requestCode = source.slice(source.indexOf("async function twilioRequest("), source.indexOf("function maskNumber("));
const timed = runInNewContext(`(() => { ${requestCode}; return { twilioGet, twilioRequest }; })()`, {
  AbortSignal, URLSearchParams,
  twilioAuthHeader: () => "test",
  fetch: async (_url, options) => ({ ok: true, json: () => new Promise((_resolve, reject) => options.signal.addEventListener("abort", () => reject(options.signal.reason))) }),
});
const keepAlive = setInterval(() => {}, 1000);
try {
  await assert.rejects(timed.twilioGet({}, "https://example.test", 25), /timeout/i);
  await assert.rejects(timed.twilioRequest({ accountSid: "test" }, "/test", {}, 25), /timeout/i);
} finally { clearInterval(keepAlive); }
