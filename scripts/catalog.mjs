// Emit a single, insert-only SQL statement for this edition of the course.
import {lessons} from '../public/catalog.js';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';
const {zip}=JSON.parse(readFileSync(new URL('../server/manifest.json',import.meta.url)));
assert.match(zip.digest,/^[a-f0-9]{64}$/);
assert.equal(lessons.length,51);
const lines=lessons.map((l,i)=>{
 assert.equal(l.id,i+1);
 const fields=[l.id,l.title,l.group,l.first,l.last,l.cards,l.exercises,l.audio,l.listening,l.practice,l.matching,l.placement];
 return '('+fields.map(x=>{
  if(typeof x==='string')return "'"+x.replaceAll("'","''")+"'";
  assert.ok(typeof x==='boolean'||Number.isSafeInteger(x));
  return String(x);
 }).join(',')+')';
});
const names='lesson_id,title,group_id,first_page,last_page,cards,exercises,reading_audio,listening,practice,matching,placement';
console.log('insert into abrar.lesson_catalog(edition,'+names+")\nselect '"+zip.digest+"', v.* from (values\n"+lines.join(',\n')+'\n) as v('+names+') on conflict (edition,lesson_id) do nothing;');
