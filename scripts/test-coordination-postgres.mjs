import pg from 'pg';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, symlinkSync, writeFileSync, readFileSync, copyFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createCipheriv, createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
const adminUrl=process.env.OPEN_DIALER_TEST_POSTGRES_URL; if (!adminUrl) throw new Error('Set OPEN_DIALER_TEST_POSTGRES_URL to an isolated PostgreSQL test server.');
const admin=new pg.Client({connectionString:adminUrl}); await admin.connect(); const db='od_jobs_'+Date.now(); await admin.query(`CREATE DATABASE ${db}`);
const parsed=new URL(adminUrl); parsed.pathname='/'+db; const url=parsed.href, dir=mkdtempSync(join(tmpdir(),'od-coord-')), secret='coordination-test-key-12345678901234567890';
symlinkSync(resolve('node_modules'),join(dir,'node_modules'),process.platform==='win32'?'junction':'dir');
let source=readFileSync('server.mjs','utf8').replace(/(setInterval\(\(\) => void runDueJobs\(\).*?), 60_000\);/, '$1, 200);');
writeFileSync(join(dir,'server.mjs'),source); copyFileSync('file-storage.mjs',join(dir,'file-storage.mjs'));
writeFileSync(join(dir,'mock.mjs'),`import {appendFileSync,existsSync} from 'node:fs'; const real=globalThis.fetch; globalThis.fetch=async (url,options)=>{if(!String(url).includes('api.twilio.com'))return real(url,options); appendFileSync('sent.log','send\\n'); while(!existsSync('release')) await new Promise(r=>setTimeout(r,50)); return Response.json({sid:'SM'+'1'.repeat(32)});};`);
const env={...process.env,DATABASE_URL:url,OPEN_DIALER_ENCRYPTION_KEY:secret}; const servers=[55073,55074].map(port=>spawn(process.execPath,['--import',pathToFileURL(join(dir,'mock.mjs')).href,'server.mjs'],{cwd:dir,env:{...env,PORT:String(port)},stdio:['ignore','pipe','pipe']})); for(const p of servers)p.stderr.on('data',d=>process.stderr.write(d));
const bases=[55073,55074].map(p=>`http://127.0.0.1:${p}`), sleep=ms=>new Promise(r=>setTimeout(r,ms));
try {
 for(const base of bases){let ready=false;for(let i=0;i<100;i++){try{ready=(await fetch(base+'/api/session')).ok;if(ready)break}catch{}await sleep(100)}assert(ready)}
 const setup=await fetch(bases[0]+'/api/setup',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'Owner',email:'owner@example.test',company:'Test',password:'test-password-123'})}); assert.equal(setup.status,204,await setup.text()); const cookie=setup.headers.get('set-cookie').split(';')[0];
 const client=new pg.Client({connectionString:url});await client.connect(); client.on('error',()=>{});
 const iv=Buffer.alloc(12,1),cipher=createCipheriv('aes-256-gcm',createHash('sha256').update(secret).digest(),iv),encrypted=Buffer.concat([cipher.update('token'),cipher.final()]);
 const graph={id:'flow',name:'Recovery',on:true,trigger:'outcome',nodes:[{id:'trigger',step:null},{id:'send',step:{type:'sms',text:'Hello'}}],edges:[]};
 const state={leads:[{id:'lead',name:'Lead',phone:'+12025550100',campaigns:[]}],connection:{selectedNumber:'+12025550101',accountSid:'AC'+'1'.repeat(32),tokenCiphertext:encrypted.toString('base64'),iv:iv.toString('base64'),tag:cipher.getAuthTag().toString('base64')},automations:[graph],scheduled:[{id:'job',automationId:'flow',leadId:'lead',next:['send'],ctx:{},runAt:0}]};
 await client.query("INSERT INTO open_dialer_state (id,payload) VALUES ('workspace',$1) ON CONFLICT (id) DO UPDATE SET payload=EXCLUDED.payload,updated_at=NOW()",[state]);
 for(let i=0;i<100&&!existsSync(join(dir,'sent.log'));i++) await sleep(100);assert(existsSync(join(dir,'sent.log')),'send did not start');
 for (const base of bases) { const req=await fetch(base+'/api/automations/jobs/job/resolve',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({action:'continue'})}); assert.equal(req.status,409,await req.text()); }
 const lead=await fetch(bases[1]+'/api/leads',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({name:'Unblocked',phone:'+12025550109'})}); assert.equal(lead.status,201,await lead.text());
 const locked=await client.query("SELECT pid FROM pg_locks WHERE locktype='advisory' AND granted AND classid=hashtext('workspace')::oid AND objid=hashtext('job')::oid"); assert.equal(locked.rowCount,1); await client.query('SELECT pg_terminate_backend($1)',[locked.rows[0].pid]); await sleep(700);
 const before=await client.query("SELECT payload FROM open_dialer_state WHERE id='workspace'"); assert.equal(before.rows[0].payload.scheduled[0].status,'uncertain'); assert.equal(readFileSync(join(dir,'sent.log'),'utf8'),'send\n');
 let resolved=false; for (const base of bases) { const response=await fetch(base+'/api/automations/jobs/job/resolve',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({action:'continue'})}); if (response.status===200) { resolved=true; break; } assert.equal(response.status,409); } assert(resolved, 'other worker must permit verified review');
 writeFileSync(join(dir,'release'),'');await sleep(800);assert.equal(readFileSync(join(dir,'sent.log'),'utf8'),'send\n'); const after=await client.query("SELECT payload FROM open_dialer_state WHERE id='workspace'"); assert.equal(after.rows[0].payload.scheduled.length,0, 'stale worker must not revive the reviewed job'); assert(after.rows[0].payload.leads.some(lead=>lead.name==='Unblocked')); await client.end();console.log('Two PostgreSQL workers sent once; live review rejected and unrelated mutation remained available.');
}finally{for(const p of servers)p.kill();await Promise.all(servers.map(p=>new Promise(r=>p.exitCode!==null?r():p.once('exit',r))));await admin.query(`DROP DATABASE ${db} WITH (FORCE)`);await admin.end();}


