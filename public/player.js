// The encrypted assets contain the original bytes. All decoding happens in the
// approved browser. This reader supports only the fixed Abrar lesson template.
const encoder=new TextEncoder(),decoder=new TextDecoder();
const join=chunks=>{
 const out=new Uint8Array(chunks.reduce((n,a)=>n+a.byteLength,0));
 let p=0;for(const a of chunks){out.set(a,p);p+=a.byteLength}return out;
};
const view=a=>new DataView(a.buffer,a.byteOffset,a.byteLength);
async function inflate(b){
 const s=new Blob([b]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
 return new Uint8Array(await new Response(s).arrayBuffer());
}
async function verify(bytes,expected,length){
 const digest=await crypto.subtle.digest('SHA-256',bytes);
 const hex=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,'0')).join('');
 if(bytes.byteLength!==length||hex!==expected)throw Error('integrity');
 return bytes;
}
export async function unlock(meta,signal,progress){
 let completed=0;
 const queue=(meta.sequence||[meta]).flatMap(m=>m.parts);
 const total=queue.length;
 const chunks=new Map();
 async function worker(){
  while(queue.length){
   const part=queue.shift();
   let res=await fetch('/vault/'+part,{signal});
   if(!res.ok)res=await fetch('/vault/'+part,{signal,cache:'reload'});
   if(!res.ok)throw Error('missing');
   chunks.set(part,new Uint8Array(await res.arrayBuffer()));progress(++completed/total*.9);
  }
 }
 await Promise.all(Array.from({length:5},worker));
 async function plain(m){
  const cipher=join(m.parts.map(p=>chunks.get(p)));
  for(const p of m.parts)chunks.delete(p);
  const key=await crypto.subtle.importKey('raw',Uint8Array.from(atob(m.key),v=>v.charCodeAt(0)),'AES-GCM',false,['decrypt']);
  const buf=await crypto.subtle.decrypt({name:'AES-GCM',iv:cipher.slice(0,12),additionalData:encoder.encode(m.code)},key,cipher.subarray(12));
  return verify(new Uint8Array(buf),m.digest,m.length);
 }
 if(meta.sequence){
  const files=[];for(const m of meta.sequence)files.push(await plain(m));
  return verify(join(files),meta.digest,meta.length);
 }
 const bytes=await plain(meta);
 if(!meta.compressed)return bytes;
 const h=view(bytes), offset=30+h.getUint16(26,true)+h.getUint16(28,true);
 return verify(await inflate(bytes.subarray(offset,offset+meta.compressed)),meta.sha256,meta.size);
}
export function download(bytes,name){
 const link=document.createElement('a');
 const type=name.endsWith('.zip')?'application/zip':'application/vnd.openxmlformats-officedocument.presentationml.presentation';
 const url=URL.createObjectURL(new Blob([bytes],{type}));
 link.href=url;link.download=name;document.body.append(link);link.click();link.remove();
 setTimeout(()=>URL.revokeObjectURL(url),45000);
}
function zip(b){
 const d=view(b),u32=p=>d.getUint32(p,true),u16=p=>d.getUint16(p,true);
 let e=b.length-22;
 while(e>0&&u32(e)!==0x06054b50)e--;
 if(!e)throw Error('zip');
 let p=u32(e+16);const list=new Map();
 for(let n=0;n<u16(e+10);n++){
  if(u32(p)!==0x02014b50)throw Error('zip');
  const size=u32(p+20),method=u16(p+10),off=u32(p+42),len=u16(p+28);
  const name=decoder.decode(b.subarray(p+46,p+46+len));
  const start=off+30+u16(off+26)+u16(off+28);
  list.set(name,{start,size,method});
  p+=46+len+u16(p+30)+u16(p+32);
 }
 const read=async name=>{
  const {start,size,method}=list.get(name);
  const raw=b.subarray(start,start+size);
  return method===8?inflate(raw):raw;
 };
 read.has=name=>list.has(name);
 return read;
}
const all=(node,name)=>node?Array.from(node.getElementsByTagNameNS('*',name)):[];
const first=(node,name)=>node?.getElementsByTagNameNS('*',name)[0];
const child=(node,name)=>node&&Array.from(node.children).find(el=>el.localName===name);
const att=(n,k)=>n?.getAttribute(k);
const rgb=n=>{const v=att(first(n,'srgbClr'),'val');return v?'#'+v:''};
const percent=x=>x*100+'%';
const unit=x=>x/16.72+'cqw';
const dom=tag=>document.createElement(tag);
// Draw the actual sloping PowerPoint connector and its arrowhead. An ordinary
// HTML border would instead outline the entire bounding rectangle.
function connector(node,box,line,w,h){
 const svgNS='http://www.w3.org/2000/svg';
 const create=(tag,attrs)=>{
  const n=document.createElementNS(svgNS,tag);
  for(const [k,v] of Object.entries(attrs))n.setAttribute(k,v);
  return n;
 };
 const width=w/9525,height=h/9525,stroke=+att(line,'w')/9525;
 const left=att(box,'flipV')==='1'?height:0,right=height-left;
 const theta=Math.atan2(right-left,width)*180/Math.PI;
 const svg=create('svg',{'aria-hidden':'true',viewBox:'0 0 '+width+' '+height,preserveAspectRatio:'none'});
 Object.assign(svg.style,{width:'100%',height:'100%',overflow:'visible'});
 node.style.pointerEvents='none';
 const g=create('g',{transform:'translate(0 '+left+') rotate('+theta+')',fill:rgb(line)});
 g.append(create('line',{x1:stroke*2,y1:0,x2:Math.hypot(width,height),y2:0,stroke:rgb(line),'stroke-width':stroke}));
 if(att(first(line,'headEnd'),'type')==='triangle'){
  const length=stroke*3.5,half=stroke*1.5;
  g.append(create('polygon',{points:'0,0 '+length+','+half+' '+length+','+(-half)}));
 }
 svg.append(g);node.append(svg);
}
export async function present(bytes,screen,quit,error,initialSlide=1){
 const read=zip(bytes),parser=new DOMParser();
 const xml=async name=>parser.parseFromString(decoder.decode(await read(name)),'application/xml');
 const media=new Map();
 const sound=new Audio();
 let closed=false,revision=0,scheduled,playback=0;
 function stop(){
  clearTimeout(scheduled);playback++;sound.pause();
 }
 function play(src,automatic=false){
  stop();const id=playback;
  sound.src=src;
  sound.play().catch(e=>{
   if(closed||playback!==id||e.name==='AbortError'||(automatic&&e.name==='NotAllowedError'))return;
   error('تعذّر تشغيل الصوت. اضغط على السماعة مرة أخرى.');
  });
 }
 async function url(path){
  const file=path.split('/').pop(),format=file.split('.').pop();
  if(!media.has(file)){
   const type=({png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',gif:'image/gif',wav:'audio/wav',mp3:'audio/mpeg'})[format];
   const data=await read('ppt/media/'+file);
   if(closed)return '';
   if(!media.has(file))media.set(file,URL.createObjectURL(new Blob([data],{type})));
  }
  return media.get(file);
 }
 function close(){
  closed=true;stop();sound.removeAttribute('src');sound.load();
  media.forEach(s=>URL.revokeObjectURL(s));media.clear();screen.replaceChildren();
 }
 async function show(i){
  const current=++revision;
  const [slide,refs]=await Promise.all([xml('ppt/slides/slide'+i+'.xml'),xml('ppt/slides/_rels/slide'+i+'.xml.rels')]);
  const rels=Object.fromEntries(all(refs,'Relationship').map(el=>[att(el,'Id'),att(el,'Target')]));
  const layout=Object.values(rels).find(v=>v.includes('slideLayout'));
  const scene=dom('div');scene.className='scene';scene.dataset.slide=String(i);
  const background=read.has('ppt/media/Abrar-Background.png')?'Abrar-Background.png':layout?.includes('Layout12.xml')?'game.jpg':'sheet.jpg';
  scene.style.backgroundImage='url("'+await url(background)+'")';
  const automatic=all(slide,'cmd').find(c=>att(c,'cmd')?.startsWith('playFrom('));
  const autoTarget=att(first(automatic,'spTgt'),'spid');
  let autoClip;
  const todo=[];
  for(const el of first(slide,'spTree').children){
   if(!['sp','pic'].includes(el.localName))continue;
   const nv=first(el,'cNvPr'),click=first(nv,'hlinkClick');
   const action=att(click,'action')||'',target=rels[att(click,'r:id')];
   // The fallback WAV poster shares the native MP3 frame's bounds. Render
   // just one focusable speaker and keep any separate syllable controls.
   const native=rels[att(first(el,'audioFile'),'r:link')];
   if(att(nv,'name')==='سماعة العرض'&&first(el.nextElementSibling,'audioFile'))continue;
   const clip=native||rels[att(first(click,'snd'),'r:embed')];
   const dest=target?.match(/^slide(\d+)\.xml$/)?.[1],exit=action.endsWith('=endshow');
   const node=dom(dest||clip||exit?'button':'div');
   const geom=first(el,'spPr'),box=first(geom,'xfrm'),off=first(box,'off'),size=first(box,'ext');
   const w=+att(size,'cx'),h=+att(size,'cy');
   node.className='shape';
   const name=att(nv,'name');
   node.dataset.name=name;
   Object.assign(node.style,{left:percent(+att(off,'x')/15925800),top:percent(+att(off,'y')/8953500),width:percent(w/15925800),height:percent(h/8953500)});
   if(att(box,'flipH')==='1')node.style.transform='scaleX(-1)';
   if(el.localName==='pic'){
    const img=dom('img'),crop=first(el,'srcRect');
    img.alt=att(nv,'descr')||name;img.draggable=false;
    const src=rels[att(first(el,'blip'),'r:embed')];
    todo.push(url(src).then(src=>{img.src=src}));
    if(crop){
     const [l,r,t,b]=['l','r','t','b'].map(k=>+att(crop,k)/100000);
     Object.assign(img.style,{width:percent(1/(1-l-r)),height:percent(1/(1-t-b)),left:percent(-l/(1-l-r)),top:percent(-t/(1-t-b))});
    }
    node.style.overflow='hidden';node.append(img);
   }else{
    const fill=rgb(child(geom,'solidFill')),line=first(geom,'ln'),border=rgb(line);
    const kind=att(first(geom,'prstGeom'),'prst');
    if(kind==='line'){
     connector(node,box,line,w,h);scene.append(node);continue;
    }else if(kind==='roundRect'){
     const val=Number(att(first(geom,'gd'),'fmla')?.split(' ').pop()||8500);
     node.style.borderRadius=unit(Math.min(w,h)/9525*val/100000);
    }else if(kind==='ellipse')node.style.borderRadius='50%';
    if(fill)node.style.backgroundColor=fill;
    if(border)node.style.border=unit(+att(line,'w')/9525)+' solid '+border;
    for(const par of all(el,'p')){
     const text=dom('span'),style=first(par,'rPr'),para=first(par,'pPr');
     text.textContent=all(par,'t').map(x=>x.textContent).join('');
     text.dir=att(para,'rtl')==='0'?'ltr':'rtl';
     if(att(para,'algn')==='r')text.style.alignSelf='flex-end';
     Object.assign(text.style,{fontWeight:att(style,'b')==='1'?'700':'400',color:rgb(style),fontSize:unit(+att(style,'sz')/75),lineHeight:String(+att(first(para,'spcPct'),'val')/100000||1.12)});
     node.append(text);
    }
   }
   if(node.tagName==='BUTTON'){
    const title=att(click,'tooltip')||name;
    node.type='button';node.title=title;node.setAttribute('aria-label',node.textContent.trim()||title);
    let audio;
    if(clip)todo.push(url(clip).then(u=>{
     audio=u;
     if(native&&autoTarget===att(nv,'id'))autoClip=u;
    }));
    node.addEventListener('click',()=>{
     if(closed||current!==revision)return;
     if(audio)play(audio);else stop();
     if(exit)quit();
     else if(dest)show(dest).catch(()=>error('تعذّر فتح هذه الشريحة.'));
    });
   }
   scene.append(node);
  }
  await Promise.all(todo);
  if(closed||current!==revision)return;
  screen.replaceChildren(scene);
  if(autoClip)scheduled=setTimeout(()=>{if(!closed&&current===revision)play(autoClip,true)},230);
  // Keep long lines within the original PowerPoint text rectangle on every device.
  const scale=[];
  for(const v of scene.querySelectorAll('.shape>span')){
   const limit=v.parentElement.getBoundingClientRect().width*.98,width=v.getBoundingClientRect().width;
   if(width>limit&&limit>0)scale.push([v,limit/width]);
  }
  for(const [node,factor] of scale)node.style.transform='scale('+factor+')';
 }
 try{await show(initialSlide)}catch(e){close();throw e}
 return {close,home:()=>{stop();return show(1)}};
}
