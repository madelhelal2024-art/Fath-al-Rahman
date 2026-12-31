import {lessons as localLessons} from '../public/catalog.js';
import {createHmac,randomBytes,scrypt as rawScrypt, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {readFileSync} from 'node:fs';
const manifest=JSON.parse(readFileSync(new URL('./manifest.json',import.meta.url),'utf8'));
const scrypt=promisify(rawScrypt);
const scryptOpts={N:32768,r:8,p:1,maxmem:64*1024*1024};
const key=(v,k,p='hex')=>createHmac('sha256',v).update(k).digest(p);
const equal=(a,b)=>{const x=Buffer.from(a),y=Buffer.from(b);return x.length===y.length&&timingSafeEqual(x,y)};
async function check(p,hash){
 const [salt,digest]=hash.split(':');
 if(!salt||!digest)throw Error('config');
 return equal((await scrypt(p,salt,64,scryptOpts)).toString('hex'),digest);
}
const random=()=>randomBytes(32).toString('hex');
async function hash(p){
 const salt=random().slice(0,32);
 return salt+':'+(await scrypt(p,salt,64,scryptOpts)).toString('hex');
}
function reject(code,status=400){throw Object.assign(new Error(code),{publicCode:code,status})}
function readMail(raw){
 if(typeof raw!=='string')reject('email');
 const v=raw.toLowerCase().trim();
 if(v.length>254||v.split('@')[0].length>64||!/^[-a-z0-9.!#$%&'*+/=?^_`{|}~]+@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(v)||v.startsWith('.')||v.includes('..')||v.includes('.@'))reject('email');
 return v;
}
const cookie=(k,v,s)=>'__Host-abrar-'+k+'='+v+'; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age='+s;
function ticket(env,data,age){
 const body=Buffer.from(JSON.stringify({...data,exp:Date.now()+age*1000})).toString('base64url');
 return cookie('session',body+'.'+key(env.IDENTITY_KEY,'sig/'+body),age);
}
function verify(env,value){
 if(!value)return null;
 const [d,sig]=value.split('.');
 if(!sig||!equal(sig,key(env.IDENTITY_KEY,'sig/'+d)))return null;
 const obj=JSON.parse(Buffer.from(d,'base64url').toString('utf8'));
 return obj.exp>Date.now()?obj:null;
}
function bundle(env,code,teacher){
 const one=id=>({...manifest[id],key:key(Buffer.from(env.VAULT_KEY,'hex'),'deck-v1/'+id,'base64')});
 if(code==='zip'&&teacher)return {...manifest.zip,sequence:Array.from({length:52},(_,n)=>one(String(n).padStart(2,'0')))};
 if(typeof code!=='string'||! /^(?:0[1-9]|[1-4][0-9]|5[01]|all)$/.test(code))reject('forbidden',403);
 if(code==='01' && env.ABRAR_LESSON01_KEY) return {...manifest.lesson01,key:env.ABRAR_LESSON01_KEY};
 return one(code);
}
async function db(env,op,args){
 const catalog=op==='catalog';
 const path=catalog?'abrar_catalog_v2':'abrar_v1';
 const payload=catalog?{archive_sha:manifest.zip.digest}:{token:env.SERVER_TOKEN,op,args};
 const r=await fetch(env.SUPABASE_URL+'/rest/v1/rpc/'+path,{method:'POST',headers:{apikey:env.SUPABASE_PUBLISHABLE_KEY,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:AbortSignal.timeout(12000)});
 if(!r.ok)throw Error('db');
 return r.json();
}
export function makeHandler(env=process.env,transport=db){
 return async function handle(req,res){
  res.setHeader('Content-Type','application/json; charset=utf-8');
  res.setHeader('Cache-Control','private, no-store, max-age=0');
  res.setHeader('X-Content-Type-Options','nosniff');
  const send=(data,status=200)=>{res.statusCode=status;res.end(JSON.stringify(data))};
  async function rpc(op,args={}){
   const data=await transport(env,op,args);
   if(data.error)reject(data.error,data.error==='expired'?401:409);
   return data;
  }
  try{
   for(const k of ['SUPABASE_URL','SUPABASE_PUBLISHABLE_KEY','SERVER_TOKEN','TEACHER_EMAIL','STUDENT_HASH','IDENTITY_KEY','VAULT_KEY'])if(!env[k])throw Error('config');
   if(req.method==='GET'){
    let catalog;
    try { catalog=await rpc('catalog'); } catch { catalog=null; }
    let source='database';
    if(!Array.isArray(catalog)||catalog.length!==51||catalog.some((l,i)=>l.id!==i+1)){catalog=structuredClone(localLessons);source='bundled';}
    if(env.ABRAR_LESSON01_KEY) Object.assign(catalog[0],{first:1,last:7,practice:31,exercises:8,listening:8,matching:0,placement:0});
    const sum=k=>catalog.reduce((n,l)=>n+l[k],0);
    const info={ok:true,source,lessons:catalog.length,edition:manifest.zip.digest.slice(0,12),
     questions:sum('exercises'),listening:sum('listening'),matching:sum('matching'),placement:sum('placement')};
    if(req.query?.catalog==='1')info.catalog=catalog;
    return send(info);
   }
   if(req.method!=='POST')reject('method',405);
   const h=req.headers;
   if(!/^application\/json(?:;|$)/i.test(h['content-type']||'')||h['x-abrar']!=='1'||(h.origin&&h.origin!=='https://'+h.host&&!(h.host?.startsWith('localhost:')&&h.origin==='http://'+h.host))||(h['sec-fetch-site']&&h['sec-fetch-site']!=='same-origin'))reject('forbidden',403);
   if(Number(h['content-length']||0)>4096)reject('input',413);
   let data=req.body;
   if(typeof data==='string')data=JSON.parse(data);
   if(!data||Array.isArray(data)||typeof data!=='object'||JSON.stringify(data).length>4096)reject('input');
   const {op}=data;
   if(op==='logout'){res.setHeader('Set-Cookie',cookie('session','',0));return send({ok:true})}
   const cookies=Object.fromEntries((h.cookie||'').split(/;\s*/).map(v=>v.split('=')));
   let dev=cookies['__Host-abrar-device'];
   if(!/^[a-f0-9]{64}$/.test(dev||''))dev=random();
   const device=key(env.IDENTITY_KEY,'device/'+dev);
   const issue=(s)=>{
    const student=s.role==='student';
    const cc=[ticket(env,s,student?86400:21600)];
    if(student)cc.push(cookie('device',dev,15552000));
    res.setHeader('Set-Cookie',cc);
   };
   const limit=async kind=>{
    const ip=String(h['x-vercel-forwarded-for']||h['x-real-ip']||req.socket?.remoteAddress||'unknown').split(',')[0].trim();
    if(!(await rpc('throttle',{kind,id:key(env.IDENTITY_KEY,'limit/'+kind+'/'+ip)})).ok)reject('limit',429);
   };
   if(op==='login'){
    const {role,password}=data, email=readMail(data.email);
    if(!['teacher','student'].includes(role)||typeof password!=='string'||password.length>160||!password)reject('badlogin',401);
    await limit(role);
    if(role==='teacher'){
     const auth=await rpc('credential');
     if(!await check(password,auth.hash)||email!==env.TEACHER_EMAIL)reject('badlogin',401);
     issue({role,email,revision:auth.revision});return send({role,email,state:'approved'});
    }
    if(!await check(password,env.STUDENT_HASH)||email===env.TEACHER_EMAIL)reject('badlogin',401);
    const info=await rpc('enter',{email,device});
    issue({role,email,device});return send({role,email,...info});
   }
   const s=verify(env,cookies['__Host-abrar-session']);
   if(!s)reject('expired',401);
   const {email,role,revision}=s;
   if(role==='student'){
    if(s.device!==device)reject('expired',401);
    if(op!=='me'&&op!=='open')reject('forbidden',403);
    const info=await rpc('status',{email,device});
    if(op==='me')return send({email,role,...info});
    if(info.state!=='approved')reject('private',403);
    return send(bundle(env,data.code,false));
   }
   if(role!=='teacher'||email!==env.TEACHER_EMAIL)reject('expired',401);
   if(op==='list')return send(await rpc('list',{revision}));
   if(op==='add'||op==='change'){
    const who=readMail(data.email);
    if(who===email)reject('self');
    if(op==='add')return send(await rpc('add',{revision,email:who}));
    if(!Number.isSafeInteger(data.version)||!['approve','reject','suspend','restore','transfer','decline','reset'].includes(data.action))reject('input');
    return send(await rpc('change',{revision,email:who,action:data.action,version:data.version}));
   }
   if(op==='password'){
    await limit('teacher');
    if(typeof data.old!=='string'||typeof data.next!=='string'||data.next.length<12||data.next.length>160||data.old.length>160||data.next===data.old)reject('weak');
    const auth=await rpc('credential');
    if(!await check(data.old,auth.hash))reject('current',403);
    if(await check(data.next,env.STUDENT_HASH))reject('weak');
    const out=await rpc('password',{revision,hash:await hash(data.next)});
    issue({role,email,revision:out.revision});return send({ok:true});
   }
   if(op==='me'||op==='open'){
    await rpc('teacher',{revision});
    return send(op==='me'?{role,email,state:'approved'}:bundle(env,data.code,true));
   }
   reject('input');
  }catch(e){
   if(e instanceof SyntaxError)return send({error:'input'},400);
   return send({error:e.publicCode||'unavailable'},e.status||503);
  }
 };
}
