import assert from "node:assert/strict";
import { createCipheriv, createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, copyFileSync, readFileSync, symlinkSync, writeFileSync, existsSync, unlinkSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { spawn } from "node:child_process";
const root = resolve(import.meta.dirname, ".."), dir = mkdtempSync(join(tmpdir(), "od-routing-lock-"));
for (const name of ["server.mjs", "file-storage.mjs"]) copyFileSync(join(root, name), join(dir, name));
symlinkSync(join(root, "node_modules"), join(dir, "node_modules"), process.platform === "win32" ? "junction" : "dir");
mkdirSync(join(dir, "data"));
writeFileSync(join(dir, "mock.mjs"), `import { existsSync, writeFileSync } from 'node:fs'; const real=globalThis.fetch; globalThis.fetch=async (url,opts={})=>{if(!String(url).includes('/IncomingPhoneNumbers/')) return real(url,opts); if(!opts.signal) throw Error('missing timeout'); if(opts.method==='POST'){const p=new URLSearchParams(opts.body); return Response.json({voice_url:p.get('VoiceUrl'),sms_url:p.get('SmsUrl'),voice_method:'POST',sms_method:'POST'});} writeFileSync('entered','yes'); while(!existsSync('release')) { if(opts.signal.aborted) throw opts.signal.reason; await new Promise(r=>setTimeout(r,20)); } return Response.json({voice_url:'old',sms_url:'old',voice_method:'POST',sms_method:'POST'});};`);
const probe = createServer(); await new Promise(r => probe.listen(0,"127.0.0.1",r)); const port=probe.address().port; await new Promise(r=>probe.close(r));
const secret="test-routing-key-not-for-production", base=`http://127.0.0.1:${port}`;
const server=spawn(process.execPath,["--import","./mock.mjs","server.mjs"],{cwd:dir,env:{...process.env, DATABASE_URL:"",PORT:String(port),OPEN_DIALER_ENCRYPTION_KEY:secret,OPEN_DIALER_PUBLIC_URL:"https://example.test"},stdio:"pipe"});
try {
  for(let i=0;i<100;i++){try{await fetch(base+"/api/session");break;}catch(e){if(i===99)throw e;await new Promise(r=>setTimeout(r,50));}}
  const setup=await fetch(base+"/api/setup",{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify({name:"Owner",email:"owner@example.test",company:"Test",password:"test-password-123"})});
  assert.equal(setup.status,204); const cookie=setup.headers.get("set-cookie").split(";")[0], headers={cookie,"content-type":"application/json"};
  const iv=Buffer.alloc(12,1), cipher=createCipheriv("aes-256-gcm",createHash("sha256").update(secret).digest(),iv), encrypted=Buffer.concat([cipher.update("token"),cipher.final()]);
  const path=join(dir,"data","open-dialer.json");
  writeFileSync(path,JSON.stringify({leads:[],activity:[],connection:{accountSid:`AC${"1".repeat(32)}`,selectedNumberSid:`PN${"2".repeat(32)}`,selectedNumber:"+12025550101",incomingRouting:{numberSid:`PN${"2".repeat(32)}`,voiceUrl:"old",smsUrl:"old"},tokenCiphertext:encrypted.toString("base64"),iv:iv.toString("base64"),tag:cipher.getAuthTag().toString("base64")}}));
  const routing=await fetch(base+"/api/admin/server/url",{method:"PUT",headers,body:JSON.stringify({publicUrl:"https://new.example.test"})});
  assert.equal(routing.status,200);
  for(let i=0;i<100&&!existsSync(join(dir,"entered"));i++) await new Promise(r=>setTimeout(r,20));
  assert(existsSync(join(dir,"entered")),"routing request reached Twilio");
  const lead=await fetch(base+"/api/leads",{method:"POST",headers,body:JSON.stringify({name:"Concurrent Lead",phone:"+12025550100"}),signal:AbortSignal.timeout(2000)});
  assert.equal(lead.status,201,"unrelated mutation completes while Twilio is waiting");
  const bridge=await fetch(base+"/api/twilio/connection",{method:"PATCH",headers,body:JSON.stringify({bridgeNumber:"browser"}),signal:AbortSignal.timeout(2000)});
  assert.equal(bridge.status,200,"bridge changes do not wait for Twilio");
  writeFileSync(join(dir,"release"),"yes");
  let after;
  for(let i=0;i<100;i++){ after=JSON.parse(readFileSync(path,"utf8")); if(after.connection?.incomingRouting?.voiceUrl?.startsWith("https://new.example.test")) break; await new Promise(r=>setTimeout(r,20)); }
  assert.equal(after.connection.bridgeNumber,"browser");
  assert.match(after.connection.incomingRouting.voiceUrl, /^https:\/\/new\.example\.test/);
  // Start another refresh and verify disconnect waits for its Twilio operation.
  unlinkSync(join(dir,"entered")); unlinkSync(join(dir,"release"));
  // The mock's current routing matches the saved values for this refresh.
  after.connection.incomingRouting.voiceUrl="old"; after.connection.incomingRouting.smsUrl="old";
  writeFileSync(path,JSON.stringify(after));
  assert.equal((await fetch(base+"/api/admin/server/url",{method:"PUT",headers,body:JSON.stringify({publicUrl:"https://third.example.test"})})).status,200);
  for(let i=0;i<100&&!existsSync(join(dir,"entered"));i++) await new Promise(r=>setTimeout(r,20));
  assert(existsSync(join(dir,"entered")));
  let disconnected=false;
  const disconnect=fetch(base+"/api/twilio/connection",{method:"DELETE",headers}).then(r=>{disconnected=true;return r;});
  let urlCleared=false;
  const clearUrl=fetch(base+"/api/admin/server/url",{method:"PUT",headers,body:JSON.stringify({publicUrl:""})}).then(r=>{urlCleared=true;return r;});
  await new Promise(r=>setTimeout(r,150)); assert.equal(disconnected,false,"connection change waits for routing");
  assert.equal(urlCleared,false,"public URL changes wait for routing");
  writeFileSync(join(dir,"release"),"yes");
  assert.equal((await disconnect).status,204); assert.equal((await clearUrl).status,200);
  const state=JSON.parse(readFileSync(path,"utf8")); assert.equal(state.connection,null); assert(state.leads.some(l=>l.name==="Concurrent Lead"));
  console.log("Routing I/O leaves state writes responsive and serializes disconnect safely.");
} finally { server.kill(); }

