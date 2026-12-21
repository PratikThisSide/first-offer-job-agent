const assert=require('node:assert/strict'),fs=require('fs'),{Client}=require('pg')
const {collect}=require('../../src/core/discovery/alerts'),{initial}=require('../../src/core/matching/engine')
const {sites}=require('../../src/core/discovery/boards')
const selected=['Indeed','Naukri','LinkedIn','Internshala']
const db=new Client({host:'db',user:'postgres',password:fs.readFileSync('/vault/db','utf8').trim()})
const q=async(s,p)=>(await db.query(s,p)).rows
async function run(){
 await db.connect()
 try{
 const schema='alerts_'+Date.now()
 await q('begin')
 await q('create schema '+schema)
 await q('set local search_path to '+schema)
 await q(fs.readFileSync('database/schema.sql','utf8'))
 await q("insert into preferences values(1,$1)",[{alerts:true,sites:selected}])
 await q("insert into mailbox(id,account) values(1,'fixture@example.org')")
 const client=async()=>async path=>{
 if(path.startsWith('messages?'))return {messages:[{id:selected.find(s=>path.includes(sites[s]))}]}
 const site=path.split('/')[1].split('?')[0],domain=sites[site]
 const html='<div><a href="https://www.'+domain+'/jobs/view/142">Java Intern</a><p>'+site+' Demo</p><p>Hyderabad</p><p>0 years experience</p></div>'
 return {payload:{headers:[{name:'From',value:'alerts@'+domain}],mimeType:'text/html',body:{data:Buffer.from(html).toString('base64url')}}}
 }
 const runScan=()=>collect(q,null,{settings:initial,limit:10,interns:true,client,active:()=>true,ingest:async j=>(await q('insert into jobs(url,fingerprint,data) values($1,$2,$3) on conflict do nothing returning id',[j.url,j.key,j])).length})
 assert.equal((await runScan()).added,4)
 assert.equal((await runScan()).duplicates,4)
 assert.equal((await q('select * from alert_cache')).length,4)
 assert.equal((await q("select * from jobs where data->>'alert'='true'")).length,4)
 console.log('PASS four board alerts, PostgreSQL ingestion, cache and repeat scans')
 }finally{await q('rollback');await db.end()}
}
run()

