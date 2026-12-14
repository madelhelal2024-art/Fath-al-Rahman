import test from 'node:test';
import assert from 'node:assert/strict';
import {makeHandler} from '../server/app.js';
import {lessons} from '../public/catalog.js';
import {readFileSync} from 'node:fs';
const manifest=JSON.parse(readFileSync('server/manifest.json'));
const env=Object.fromEntries(['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','SERVER_TOKEN','TEACHER_EMAIL','STUDENT_HASH','IDENTITY_KEY','VAULT_KEY'].map(k=>[k,'test']));
async function get(catalog,query={}){
 let body;
 const res={setHeader(){},end(s){body=JSON.parse(s)}};
 await makeHandler(env,async(_,op)=>{assert.equal(op,'catalog');return catalog})({method:'GET',query},res);
 return {status:res.statusCode,body};
}
test('Interactive release and exercise menu positions match all 51 lesson files',async()=>{
 const {status,body}=await get(lessons);
 assert.equal(status,200);
 assert.deepEqual(body,{ok:true,edition:manifest.zip.digest.slice(0,12),lessons:51,questions:292,listening:538,matching:51,placement:51});
 assert.equal(lessons.reduce((n,l)=>n+l.cards,0),1622);
 for(const l of lessons){
  const code=String(l.id).padStart(2,'0');
  assert.equal(manifest[code].file,'Abrar-'+code+'.pptx');
  assert.equal(l.practice,l.cards+2);
  assert.equal(l.audio,l.id<=10);
  assert.ok(l.listening>0);
 }
 const full=await get(lessons,{catalog:'1'});
 assert.deepEqual(full.body.catalog,lessons);
 assert.equal(full.body.catalog[5].listening,36);
 assert.ok(!JSON.stringify(full.body).includes('.bin'));
 assert.equal(manifest.all.file,'Abrar-All-Interactive.pptx');
 assert.equal(manifest.zip.file,'Abrar-51-Lessons.zip');
});
test('A partial or out-of-order Supabase edition cannot pass the release check',async()=>{
 for(const value of [[],null,lessons.slice(0,-1),lessons.toReversed()]){
  const {status,body}=await get(value);
  assert.equal(status,503);assert.equal(body.error,'unavailable');
 }
});
