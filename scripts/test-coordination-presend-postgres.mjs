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
source=source.replace('await markSending("text");', `const fs = await import('node:fs'); let paused = false; try { const fd=fs.openSync('pause-marker','wx'); fs.closeSync(fd); paused=true; } catch (error) { if (error.code !== 'EEXIST') throw error; } if (paused) while (!fs.existsSync('resume-old')) await new Promise(r=>setTimeout(r,50)); await markSending("text");`);
writeFileSync(join(dir,'server.mjs'),source); copyFileSync('file-storage.mjs',join(dir,'file-storage.mjs'));
writeFileSync(join(dir,'mock.mjs'),`import {appendFileSync,existsSync} from 'node:fs'; const real=globalThis.fetch; globalThis.fetch=async (url,options)=>{if(!String(url).includes('api.twilio.com'))return real(url,options); appendFileSync('sent.log','send\\n'); return Response.json({sid:'SM'+'1'.repeat(32)});};`);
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
 for(let i=0;i<100&&!existsSync(join(dir,'pause-marker'));i++) await sleep(100); assert(existsSync(join(dir,'pause-marker')), 'first worker did not pause before sending');
 const locked=await client.query("SELECT pid FROM pg_locks WHERE locktype='advisory' AND granted AND classid=hashtext('workspace')::oid AND objid=hashtext('job')::oid"); assert.equal(locked.rowCount,1); await client.query('SELECT pg_terminate_backend($1)',[locked.rows[0].pid]);
 for(let i=0;i<100&&!existsSync(join(dir,'sent.log'));i++) await sleep(100); assert(existsSync(join(dir,'sent.log')), 'successor did not send');
 writeFileSync(join(dir,'resume-old'),''); await sleep(800); assert.equal(readFileSync(join(dir,'sent.log'),'utf8'),'send\n', 'stale worker must not send');
 const after=await client.query("SELECT payload FROM open_dialer_state WHERE id='workspace'"); assert.equal(after.rows[0].payload.scheduled.length,0); await client.end(); console.log('A paused worker was fenced before sending after another worker took over.');
}finally{for(const p of servers)p.kill();await Promise.all(servers.map(p=>new Promise(r=>p.exitCode!==null?r():p.once('exit',r))));await admin.query(`DROP DATABASE ${db} WITH (FORCE)`);await admin.end();}


