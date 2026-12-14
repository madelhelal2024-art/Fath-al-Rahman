import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash,createHmac,createDecipheriv} from 'node:crypto';
import {inflateRawSync} from 'node:zlib';
const index=JSON.parse(readFileSync('server/manifest.json'));
const hash=x=>createHash('sha256').update(x).digest('hex');
const raw=code=>{
 const v=index[code], b=Buffer.concat(v.parts.map(p=>readFileSync('public/vault/'+p)));
 const key=createHmac('sha256',Buffer.from(process.env.VAULT_KEY,'hex')).update('deck-v1/'+code).digest();
 const d=createDecipheriv('aes-256-gcm',key,b.subarray(0,12));
 d.setAAD(Buffer.from(code));d.setAuthTag(b.subarray(-16));
 const data=Buffer.concat([d.update(b.subarray(12,-16)),d.final()]);
 assert.equal(data.length,v.length);assert.equal(hash(data),v.digest);
 if(code!=='all'){
  const offset=30+data.readUInt16LE(26)+data.readUInt16LE(28);
  const file=inflateRawSync(data.subarray(offset,offset+v.compressed));
  assert.equal(file.length,v.size);assert.equal(hash(file),v.sha256);
 }
 return data;
};
test('Original archive, 52 PPTX files and merged presentation',{skip:!process.env.VAULT_KEY},()=>{
 const zip=Buffer.concat(Array.from({length:52},(_,i)=>raw(String(i).padStart(2,'0'))));
 assert.equal(zip.length,index.zip.length);assert.equal(hash(zip),index.zip.digest);
 const all=raw('all');
 if(process.env.ORIGINALS){
  assert.ok(zip.equals(readFileSync(process.env.ORIGINALS+'/Abrar-51-Lessons.zip')));
  assert.ok(all.equals(readFileSync(process.env.ORIGINALS+'/Abrar-All-Interactive.pptx')));
 }
});
