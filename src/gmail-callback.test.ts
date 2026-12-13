import assert from "node:assert/strict";
import { gmailCallbackForGuide } from "./gmail-callback.ts";

const hosted = "https://dialer.example.com";
assert.deepEqual(gmailCallbackForGuide("http://localhost:3000/api/gmail/callback", hosted), { address: `${hosted}/api/gmail/callback`, needsPublicAddress: true });
assert.deepEqual(gmailCallbackForGuide("http://127.0.0.1:3000/api/gmail/callback", hosted), { address: `${hosted}/api/gmail/callback`, needsPublicAddress: true });
assert.deepEqual(gmailCallbackForGuide("http://localhost:3000/api/calendar/callback", hosted), { address: `${hosted}/api/calendar/callback`, needsPublicAddress: true });
assert.deepEqual(gmailCallbackForGuide("http://localhost:3000/api/gmail/callback", "http://localhost:3000"), { address: "http://localhost:3000/api/gmail/callback", needsPublicAddress: false });
assert.deepEqual(gmailCallbackForGuide("https://other.example.com/api/gmail/callback", hosted), { address: "https://other.example.com/api/gmail/callback", needsPublicAddress: false });
console.log("Gmail setup callback guidance passed.");
