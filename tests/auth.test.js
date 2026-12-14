import test from 'node:test';
import assert from 'node:assert/strict';
import {scryptSync,randomBytes} from 'node:crypto';
import {makeHandler} from '../server/app.js';
const random=()=>randomBytes(32).toString('hex');
const digest=p=>{const salt=random();return salt+':'+scryptSync(p,salt,64,{N:32768,r:8,p:1,maxmem:64*1024*1024}).toString('hex')};
test('Authorization for pending, approved and suspended students and separate teacher access',async()=>{
 const student=random(),teacher=random();
 const env={SUPABASE_URL:'mock',SUPABASE_PUBLISHABLE_KEY:'mock',TEACHER_EMAIL:'teacher@example.invalid',SERVER_TOKEN:random(),VAULT_KEY:random(),IDENTITY_KEY:random(),STUDENT_HASH:digest(student)};
 let state='pending';const teacherHash=digest(teacher);
 const handler=makeHandler(env,async(env,op,args)=>{
  if(op==='throttle'||op==='teacher')return {ok:true};
  if(op==='credential')return {hash:teacherHash,revision:1};
  if(op==='enter'||op==='status')return {state};
  if(op==='list')return {students:[]};
  throw Error('unexpected request');
 });
 let cookie='';
 async function post(body,status,origin='https://test.invalid'){
  let data;
  const res={setHeader(k,v){if(k==='Set-Cookie')cookie=[v].flat().map(x=>x.split(';')[0]).join('; ')},end(x){data=JSON.parse(x)}};
  await handler({method:'POST',headers:{host:'test.invalid',origin,'content-type':'application/json','x-abrar':'1',cookie},body},res);
  assert.equal(res.statusCode,status);
  return data;
 }
 const login={op:'login',email:'student@example.invalid',password:student,role:'student'};
 await post({op:'open',code:'06'},401);
 await post(login,403,'https://another.invalid');
 await post({...login,email:env.TEACHER_EMAIL},401);
 await post({...login,email:env.TEACHER_EMAIL,role:'teacher'},401);
 assert.equal((await post(login,200)).state,'pending');
 await post({op:'list'},403);await post({op:'open',code:'06'},403);
 state='approved';
 assert.equal((await post({op:'open',code:'06'},200)).file,'Abrar-06.pptx');
 await post({op:'open',code:'zip'},403);await post({op:'open',code:'../server'},403);
 await post({op:'change',action:'approve'},403);
 state='suspended';await post({op:'open',code:'all'},403);
 await post({op:'login',email:env.TEACHER_EMAIL,password:teacher,role:'teacher'},200);
 await post({op:'list'},200);
 assert.equal((await post({op:'open',code:'zip'},200)).sequence.length,52);
 await post({op:'logout'},200);await post({op:'me'},401);
});
