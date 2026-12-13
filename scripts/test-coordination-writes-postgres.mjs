import pg from 'pg';
import { spawn } from 'node:child_process';
import assert from 'node:assert/strict';
const url=process.env.OPEN_DIALER_TEST_POSTGRES_URL; if (!url) throw new Error('Set OPEN_DIALER_TEST_POSTGRES_URL to an isolated PostgreSQL test server.');
const admin=new pg.Client({connectionString:url}); await admin.connect();
const db='od_coord_'+Date.now(); await admin.query(`CREATE DATABASE ${db}`);
const env={...process.env,DATABASE_URL:url.slice(0,url.lastIndexOf('/')+1)+db,OPEN_DIALER_ENCRYPTION_KEY:'coordination-test-key-12345678901234567890'};
const servers=[55071,55072].map(port=>spawn(process.execPath,['server.mjs'],{env:{...env,PORT:String(port)},stdio:['ignore','pipe','pipe']}));
for(const p of servers) p.stderr.on('data',d=>process.stderr.write(d));
try {
  const bases=[55071,55072].map(p=>`http://127.0.0.1:${p}`);
  for(const base of bases){let ready=false; for(let i=0;i<150;i++){try{ready=(await fetch(base+'/api/session')).ok;if(ready)break}catch{} await new Promise(r=>setTimeout(r,100))} assert(ready,'server did not start');}
  const setup=await fetch(bases[0]+'/api/setup',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({name:'Owner',email:'owner@example.test',company:'Test',password:'test-password-123'})}); assert.equal(setup.status,204,await setup.text());
  const cookie=setup.headers.get('set-cookie').split(';')[0];
  const replies=await Promise.all(Array.from({length:20},(_,i)=>fetch(bases[i%2]+'/api/leads',{method:'POST',headers:{cookie,'content-type':'application/json'},body:JSON.stringify({name:'Concurrent '+i,phone:'+1202555'+String(1000+i)})})));
  for(const r of replies) assert.equal(r.status,201,await r.text());
  const dbClient=new pg.Client({connectionString:env.DATABASE_URL});await dbClient.connect(); const rows=await dbClient.query("SELECT payload FROM open_dialer_state WHERE id='workspace'"); assert.equal(rows.rows[0].payload.leads.filter(l=>l.name.startsWith('Concurrent ')).length,20); await dbClient.end();
  console.log('Two servers preserved 20 concurrent PostgreSQL updates.');
}finally{for(const p of servers)p.kill(); await Promise.all(servers.map(p=>new Promise(r=>p.exitCode!==null?r():p.once('exit',r)))); await admin.query(`DROP DATABASE ${db}`);await admin.end();}

