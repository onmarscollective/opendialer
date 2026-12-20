import { copyServerModules } from './test-server-modules.mjs';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtempSync,copyFileSync,symlinkSync,readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
const dir=mkdtempSync(join(tmpdir(),'od-file-coordination-'));
copyFileSync('server.mjs',join(dir,'server.mjs'));copyFileSync('file-storage.mjs',join(dir,'file-storage.mjs'));
copyServerModules(dir);
symlinkSync(resolve('node_modules'),join(dir,'node_modules'),process.platform==='win32'?'junction':'dir');
const ports=[55075,55076],bases=ports.map(p=>`http://127.0.0.1:${p}`), servers=ports.map(p=>spawn(process.execPath,['server.mjs'],{cwd:dir,env:{...process.env,DATABASE_URL:'',PORT:String(p),OPEN_DIALER_ENCRYPTION_KEY:'file-coordination-test-key-1234567890123'},stdio:['ignore','pipe','pipe']}));
for(const p of servers)p.stderr.on('data',d=>process.stderr.write(d));
try {
 for(const base of bases){let ready=false;for(let i=0;i<100;i++){try{ready=(await fetch(base+'/api/session')).ok;if(ready)break}catch{}await new Promise(r=>setTimeout(r,100))}assert(ready)}
 const setup=await fetch(bases[0]+'/api/setup',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'Owner',email:'owner@example.test',company:'Test',password:'test-password-123'})});assert.equal(setup.status,204,await setup.text());const cookie=setup.headers.get('set-cookie').split(';')[0];
 const replies=await Promise.all(Array.from({length:20},(_,i)=>fetch(bases[i%2]+'/api/leads',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({name:'Concurrent '+i,phone:'+1202555'+String(1000+i)})})));for(const r of replies)assert.equal(r.status,201,await r.text());
 const state=JSON.parse(readFileSync(join(dir,'data','open-dialer.json'),'utf8'));assert.equal(state.leads.filter(l=>l.name.startsWith('Concurrent ')).length,20);
 console.log('Two file-mode servers preserved 20 concurrent updates.');
}finally{for(const p of servers)p.kill();await Promise.all(servers.map(p=>new Promise(r=>p.exitCode!==null?r():p.once('exit',r))))}
