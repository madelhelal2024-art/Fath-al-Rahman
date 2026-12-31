// A Git checkout already contains the encrypted assets. A direct deployment can
// provide a specific Git revision to fetch only missing, content-addressed parts.
import fs from 'node:fs/promises';
import {createHash} from 'node:crypto';
const ref=(await fs.readFile('.vault-ref','utf8').catch(()=>'' )).trim();
const all=JSON.parse(await fs.readFile('server/manifest.json','utf8'));
const parts=Object.values(all).flatMap(x=>x.parts||[]);
const queue=[...new Set(parts)];
const valid=(b,name)=>createHash('sha256').update(b).digest('hex').slice(0,32)+'.bin'===name;
const repo='madelhelal2024-art/Fath-al-Rahman';
await fs.mkdir('public/vault',{recursive:true});
async function get(name){
 if(!/^[a-f0-9]{32}\.bin$/.test(name))throw Error('Invalid asset name');
 const file='public/vault/'+name;
 let data=await fs.readFile(file).catch(()=>null);
 if(!data&&/^[0-9a-f]{40}$/.test(ref)){
  for(let i=0;i<4;i++)try{
   const addr=i===2?'https://cdn.jsdelivr.net/gh/'+repo+'@'+ref+'/'+file:'https://raw.githubusercontent.com/'+repo+'/'+ref+'/'+file;
   const res=await fetch(addr,{signal:AbortSignal.timeout(25000)});
   if(!res.ok)throw Error('asset HTTP '+res.status);
   const buf=Buffer.from(await res.arrayBuffer());
   if(!valid(buf,name))throw Error('asset checksum');
   data=buf;await fs.writeFile(file,data);break;
  }catch(e){console.warn(name,e.message);await new Promise(r=>setTimeout(r,600*(i+1)))}
 }
 if(!data||!valid(data,name))throw Error('Missing or corrupt asset '+name);
}
await Promise.all(Array.from({length:8},async()=>{while(queue.length)await get(queue.pop())}));
console.log('Verified '+parts.length+' encrypted files');

// Check production dependencies without logging credentials, responses or user data.
if(process.env.VERCEL_ENV==='production'){
 const {SUPABASE_URL:url,SUPABASE_PUBLISHABLE_KEY:apikey,SERVER_TOKEN:token}=process.env;
 for(const [name,body] of [['abrar_catalog_v2',{archive_sha:all.zip.digest}],['abrar_v1',{token,op:'credential',args:{}}]]){
  try{
   const endpoint=new URL(url);
   if(!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(endpoint.origin))throw Error('host');
   const res=await fetch(endpoint.origin+'/rest/v1/rpc/'+name,{method:'POST',headers:{apikey,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(7000)});
   const data=await res.json().catch(()=>null);
   console.log('Abrar health',name,res.status,Array.isArray(data)?data.length:data?.hash?'configured':/^(PGRST\d+|\d{5})$/.test(data?.code)?data.code:'unavailable');
  }catch(e){console.log('Abrar health',name,e.cause?.code||e.name)}
 }
}
