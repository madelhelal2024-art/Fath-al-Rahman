import {groups,lessons as bundled} from './catalog.js';
let lessons=bundled;
let catalogRequest;
async function refreshCatalog(){
 // Always keep a complete local index for this deployment if the network drops.
 if(catalogRequest)return;
 catalogRequest=fetch('/api/portal?catalog=1',{cache:'no-store'});
 try{
  const response=await catalogRequest;
  if(!response.ok)throw Error('catalog');
  const {catalog}=await response.json();
  const fields=['id','group','first','last','cards','exercises','listening','practice','matching','placement'];
  if(!Array.isArray(catalog)||catalog.length!==bundled.length||catalog.some((row,i)=>
   row.id!==i+1||typeof row.title!=='string'||typeof row.audio!=='boolean'||!groups[row.group]||
   fields.some(k=>!Number.isSafeInteger(row[k])||row[k]<0)||!row.practice))throw Error('catalog');
  lessons=catalog;
  if($('#cards')&&!$('#cards').contains(document.activeElement))renderLessons();
 }catch{catalogRequest=null}
}
import {unlock,download,present} from './player.js';
const $=s=>document.querySelector(s);
const $$=s=>Array.from(document.querySelectorAll(s));
const root=$('#root'),modal=$('#modal'),viewer=$('#viewer'),loader=$('#loading');
const paths={
 student:'M2 9 12 4 22 9 12 14 2 9ZM6 11v5c3 3 9 3 12 0v-5M22 9v7',
 teacher:'M11 5h10v12h-7m-7 4v-5m5 5v-5c0-4-10-4-10 0v5M10 8a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM13 13l4-4',
 user:'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21a8 7 0 0 1 16 0',
 add:'M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM2 21a7 6 0 0 1 14 0M19 7v7m-3.5-3.5h7',
 key:'M15 3a6 6 0 1 1 0 12l-3-1-7 7H2v-4l7-7a6 6 0 0 1 6-7ZM16 8h.1',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
 check:'M5 12l4 4L20 5',
 eye:'M2 12C7 3 17 3 22 12 17 21 7 21 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0Z',
 left:'M20 12H4m7-7-7 7 7 7',back:'M4 12h16m-7-7 7 7-7 7',play:'M6 4 20 12 6 20Z',
 logout:'M11 4H4v16h7m-1-8h12m-5-5 5 5-5 5',
 download:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',
 book:'M12 6C9 3 5 3 2 4v15c4-1 7-1 10 1 3-2 6-2 10-1V4c-3-1-7-1-10 2Zm0 0v14',
 audio:'M3 9h4l5-4v14l-5-4H3zM16 8c2 2 2 6 0 8M19 5c4 4 4 10 0 14',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
 home:'M2 11 12 3 22 11M5 9v12h5v-7h4v7h5V9',
 expand:'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
 shield:'M12 3 4 6v6q0 6 8 10 8-4 8-10V6ZM8 12l3 3 5-6',
 refresh:'M20 9A8 8 0 1 0 19 17M20 4v5h-5',
 close:'M5 5l14 14M19 5 5 19'
};
const icon=k=>'<i aria-hidden="true"><svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" fill="none"><path d="'+paths[k]+'"/></svg></i>';
$$('[data-icon]').forEach(e=>e.outerHTML=icon(e.dataset.icon));
const safe=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
const ar=n=>String(n).replace(/\d/g,k=>'٠١٢٣٤٥٦٧٨٩'[+k]);
const two=n=>String(n).padStart(2,'0');
const normalize=s=>s.toLowerCase().replace(/[\u064B-\u065F\u0670ـ]/g,'').replace(/[أإآ]/g,'ا').replace(/[٠-٩]/g,n=>'٠١٢٣٤٥٦٧٨٩'.indexOf(n)).trim();
const emailText=v=>'<bdi dir="ltr">'+safe(v)+'</bdi>';
const click=(s,f)=>{const n=$(s);if(n)n.onclick=f};
const msg={badlogin:'راجع البريد وكلمة المرور ونوع الحساب.',email:'اكتب بريدًا إلكترونيًا صحيحًا.',self:'هذا البريد مخصّص للمعلّم.',stale:'تغيّرت بيانات الطالب. راجع القائمة وحاول مرة أخرى.',exists:'البريد مسجّل بالفعل. ابحث عنه في قائمة الطلاب.',weak:'اختر كلمة مرور مختلفة من ١٢ حرفًا على الأقل.',current:'كلمة المرور الحالية غير صحيحة.',expired:'انتهت الجلسة. سجّل الدخول مرة أخرى.',limit:'محاولات كثيرة. انتظر ١٠ دقائق ثم أعد المحاولة.',forbidden:'ليس لديك إذن بهذا الإجراء.',private:'تغيّرت حالة حسابك. راجع المعلّم.',unavailable:'تعذّر الاتصال بالمنصّة. حاول مرة أخرى.',integrity:'تعذّر التحقق من الملف. أعد المحاولة.',unsupported:'استخدم إصدارًا حديثًا من المتصفح لفتح العرض.'};
let session=null,tab='',timer,notifier,students=[],studentFilter='all',group=-1,search='',query='',active=null,controller,generation=0;
function toast(value){const el=$('#notice');clearTimeout(notifier);el.textContent=value;el.hidden=false;notifier=setTimeout(()=>el.hidden=true,4200)}
function failure(e){return msg[e.message]||'تعذّر إتمام العملية. تأكد من اتصالك وأعد المحاولة.'}
async function api(op,body={},signal){
 const r=await fetch('/api/portal',{method:'POST',headers:{'Content-Type':'application/json','X-Abrar':'1'},body:JSON.stringify({op,...body}),signal,cache:'no-store'});
 const value=await r.json().catch(()=>({error:'unavailable'}));
 if(!r.ok||value.error){
  if(value.error==='expired'&&session){end();toast(msg.expired)}
  throw Error(value.error||'unavailable');
 }
 return value;
}
const brand=(txt='منصّة تعلّم القراءة')=>'<div class="brand"><img class="logo" src="/ui/abrar.png" alt="شبكة أبرار"><div><b>مركز أبرار</b><small>'+txt+'</small></div></div>';
const art='<div class="art"><div class="spark" aria-hidden="true">✦</div><h2>فتح الرحمن</h2><p>في تعليم كلمات القرآن</p><div class="letters" aria-hidden="true"><span>بَ</span><span>بِ</span><span>بُ</span></div><div class="ribbon"><span>٥١ درسًا</span><b>·</b><span>تدريبات تفاعلية</span><b>·</b><span>تسجيلات صوتية</span></div></div>';
const authFrame=content=>'<main class="auth"><div class="welcome"><section class="sign">'+brand()+content+'</section>'+art+'</div></main>';
const mailField='<div><label for="email">البريد الإلكتروني</label><input type="email" id="email" required dir="ltr" autocomplete="username" autocapitalize="off" spellcheck="false" maxlength="254" placeholder="name@example.com"></div>';
const passField=(id,title,ac='current-password')=>'<div><label for="'+id+'">'+title+'</label><div class="passwordbox"><input type="password" id="'+id+'" required dir="ltr" maxlength="160" autocomplete="'+ac+'" placeholder="••••••••" '+(ac==='new-password'?'minlength="12"':'')+'><button type="button" data-reveal="'+id+'" aria-label="إظهار كلمة المرور" aria-pressed="false">'+icon('eye')+'</button></div></div>';
function toggles(){
 $$('[data-reveal]').forEach(el=>el.onclick=()=>{const field=$('#'+el.dataset.reveal),hide=field.type==='text';field.type=hide?'password':'text';el.setAttribute('aria-pressed',String(!hide));el.setAttribute('aria-label',hide?'إظهار كلمة المرور':'إخفاء كلمة المرور')});
}
function signIn(role='student'){
 const t=role==='teacher';
 root.innerHTML=authFrame('<h1>تسجيل الدخول</h1><p class="muted subtitle">'+(t?'تابع طلبات الطلاب وأدِر صلاحيات الدخول.':'استخدم بريدك وكلمة المرور التي أعطاك إياها المعلّم.')+'</p><div class="switch" role="group" aria-label="نوع الحساب"><button id="student" class="'+(t?'':'on')+'" aria-pressed="'+(!t)+'">'+icon('student')+'الطالب</button><button id="teacher" class="'+(t?'on':'')+'" aria-pressed="'+t+'">'+icon('teacher')+'المعلّم</button></div><form id="login" class="fields">'+mailField+passField('pass','كلمة المرور')+'<button class="primary wide" type="submit">'+(t?'دخول المعلّم':'الدخول إلى الدروس')+icon('left')+'</button></form><p class="formerror" role="alert" hidden></p><p class="note">'+icon('shield')+(t?'استخدم كلمة المرور الخاصة بحساب المعلّم.':'عند التسجيل لأول مرة، يُرسل طلبك إلى المعلّم للموافقة عليه.')+'</p>');
 click('#student',()=>{if(t)signIn('student')});click('#teacher',()=>{if(!t)signIn('teacher')});toggles();
 $('#login').onsubmit=async e=>{
  e.preventDefault();const f=e.target,btn=f.querySelector('[type="submit"]'),error=$('.formerror');
  try{btn.disabled=true;error.hidden=true;const s=await api('login',{role,email:$('#email').value,password:$('#pass').value});f.reset();route(s)}
  catch(ex){error.textContent=failure(ex);error.hidden=false}finally{btn.disabled=false}
 };
}
function end(){
 generation++;session=null;tab='';students=[];group=-1;studentFilter='all';search='';query='';
 clearInterval(timer);controller?.abort();modal.close();loader.close();closeDeck();signIn();
}
async function logout(){try{await api('logout');end()}catch(e){toast(failure(e))}}
const waitingText={
 pending:['طلبك بانتظار الموافقة','طابق هذا الرمز مع المعلّم. ستفتح الدروس هنا بمجرد موافقته على طلبك.'],
 'pending-device':['طلب دخول من جهاز جديد','اعرض الرمز على المعلّم ليوافق على نقل الدخول إلى هذا المتصفّح.'],
 busy:['هناك طلب قائم لهذا البريد','تواصل مع المعلّم لمراجعة الطلب السابق، ثم سجّل الدخول من هذا الجهاز.'],
 inactive:['هذا الجهاز غير معتمد','سجّل الدخول مجددًا لطلب الموافقة على هذا الجهاز.'],
 rejected:['لم تتم الموافقة على الطلب','تواصل مع المعلّم للتأكّد من البريد المسجّل.'],
 suspended:['الدخول موقوف مؤقتًا','تواصل مع المعلّم لاستعادة الوصول إلى الدروس.']
};
function waiting(){
 const [heading,text]=waitingText[session.state]||waitingText.inactive;
 root.innerHTML=authFrame('<div class="waitBox"><h1>'+heading+'</h1><p>'+text+'</p>'+emailText(session.email)+(session.code?'<div class="codeBox">رمز مطابقة الطلب<b dir="ltr">'+safe(session.code)+'</b></div>':'')+'<div class="row"><button id="refresh" class="primary">'+icon('refresh')+'تحقّق من الموافقة</button><button id="exit" class="tertiary">تسجيل الخروج</button></div></div>');
 click('#refresh',()=>sync(true));click('#exit',logout);
}
async function sync(manual=false){
 const id=generation;
 if(!session||(!manual&&document.hidden))return;
 try{
  const s=await api('me');
  if(id!==generation||!session)return;
  if(s.state!==session.state||s.email!==session.email||s.role!==session.role){route(s);return}
  if(manual)toast('لا يوجد تغيير في حالة الطلب حتى الآن.');
  if(s.role==='teacher'&&tab==='people'&&!modal.open)await refreshRows();
 }catch(e){if(manual)toast(failure(e))}
}
function route(s){
 generation++;clearInterval(timer);session=s;
 if(s.state!=='approved'){controller?.abort();closeDeck();waiting()}
 else{tab=s.role==='teacher'?'people':'lessons';shell()}
 timer=setInterval(sync,s.state==='approved'?60000:12000);
}
function shell(){
 const teacher=session.role==='teacher',people=tab==='people';
 root.innerHTML='<header><div class="wrap top">'+brand(teacher?'لوحة المعلّم':'لوحة الطالب')+(teacher?'<nav class="switch"><button id="people" class="'+(people?'on':'')+'">'+icon('student')+'الطلاب</button><button id="course" class="'+(people?'':'on')+'">'+icon('book')+'الدروس</button></nav>':'')+'<div class="line"><div class="who"><b>'+(teacher?'المعلّم':'الطالب')+'</b>'+emailText(session.email)+'</div>'+(teacher?'<button id="settings" title="تغيير كلمة المرور" aria-label="تغيير كلمة المرور" class="tertiary">'+icon('key')+'</button>':'')+'<button id="exit" class="tertiary" title="تسجيل الخروج">'+icon('logout')+'خروج</button></div></div></header><main class="wrap" id="body"></main>';
 click('#exit',logout);click('#course',()=>{tab='lessons';shell()});click('#people',()=>{tab='people';shell()});
 click('#settings',password);if(people)teacherPage();else courses(teacher);
}
const searchField=label=>'<div class="search">'+icon('search')+'<input id="search" type="search" aria-label="'+label+'" placeholder="'+label+'"></div>';
function courses(teacher){
 $('#body').innerHTML='<div class="banner"><div><h1>فتح الرحمن في تعليم كلمات القرآن</h1><p>تشمل التدريبات أسئلة استماع وأنشطة توصيل ووضع بطاقات. تشمل الدروس العشرة الأولى تسجيلات القراءة أيضًا.</p></div><div class="row"><button class="primary" id="merged">'+icon('book')+'العرض المدمج</button>'+(teacher?'<button class="secondary" id="archive">'+icon('download')+'كل الملفات</button>':'')+'</div></div><div class="sectionHead"><h2>فهرس الدروس <small id="lessonCount"></small></h2>'+searchField('ابحث باسم الدرس أو رقمه')+'</div><div id="group" class="chips" aria-label="مجموعة الدروس"></div><section class="books" id="cards"></section>';
 click('#merged',()=>openDeck('all','فتح الرحمن',false));click('#archive',()=>openDeck('zip','حزمة الدروس',true));
 $('#search').value=query;$('#search').oninput=e=>{query=e.target.value;renderLessons()};
 $('#group').innerHTML=['الكل',...groups].map((x,i)=>'<button data-category="'+(i-1)+'">'+x+'</button>').join('');
 $$('[data-category]').forEach(el=>el.onclick=()=>{group=+el.dataset.category;renderLessons()});renderLessons();refreshCatalog();
}
function renderLessons(){
 $$('[data-category]').forEach(el=>{const yes=+el.dataset.category===group;el.classList.toggle('on',yes);el.setAttribute('aria-pressed',String(yes))});
 const q=normalize(query),data=lessons.filter(x=>(group===-1||x.group===group)&&(!q||normalize(x.title).includes(q)||+q===x.id));
 $('#lessonCount').textContent=ar(data.length)+' من ٥١';
 $('#cards').innerHTML=data.map(x=>{
  const pages=x.id===1&&x.first===1?'١، ٦، ٧':ar(x.first)+(x.last===x.first?'':' – '+ar(x.last));
  const title=safe(x.title);
  return '<article class="lesson"><div class="spread"><div class="line num"><span class="number">'+ar(two(x.id))+'</span>'+groups[x.group]+'</div>'+
   '<span class="line listen">'+icon('audio')+(x.audio?'قراءة واستماع':'استماع')+'</span></div>'+
   '<div class="info"><h3>'+title+'</h3><small>ص '+pages+' &nbsp; · &nbsp; البطاقات '+ar(x.cards)+'</small>'+
   '<small>أسئلة الدرس '+ar(x.exercises)+' &nbsp; · &nbsp; أسئلة الاستماع '+ar(x.listening)+'</small></div>'+
   '<footer><button class="primary" data-open="'+x.id+'">'+icon('play')+'افتح الدرس</button>'+
   '<button class="light" data-practice="'+x.id+'">التدريبات</button>'+
   '<button class="tertiary" data-file="'+x.id+'" title="تحميل PowerPoint" aria-label="تحميل PowerPoint لدرس '+title+'">'+icon('download')+'</button></footer></article>';
 }).join('')||'<p class="empty">لا توجد دروس مطابقة. جرّب اسمًا آخر أو اختر «الكل».</p>';
 $$('[data-open],[data-file],[data-practice]').forEach(btn=>btn.onclick=()=>{
  const n=Number(btn.dataset.open||btn.dataset.file||btn.dataset.practice);
  const item=lessons[n-1];
  openDeck(two(n),item.title,!!btn.dataset.file,btn.dataset.practice?item.practice:1);
 });
}
const states={approved:'مقبول',pending:'قيد الانتظار',suspended:'موقوف',rejected:'مرفوض'};
const acts={approve:'موافقة',reject:'رفض',transfer:'نقل الدخول',decline:'رفض النقل',suspend:'إيقاف',restore:'السماح بالدخول',reset:'فصل الجهاز'};
function teacherPage(){
 $('#body').innerHTML='<div class="sectionHead"><div><h1>إدارة الطلاب</h1><p class="muted">أضف بريد الطالب مسبقًا أو راجع طلبه بعد تسجيل الدخول.</p></div><div class="row"><button class="secondary" id="reload" title="تحديث الطلبات">'+icon('refresh')+'تحديث</button><button class="primary" id="add">'+icon('add')+'إضافة طالب</button></div></div><div id="stats" class="stats"></div><section class="panel"><div class="sectionHead"><h2>الطلاب وطلبات الدخول</h2>'+searchField('ابحث بالبريد الإلكتروني')+'</div><div class="chips" id="filter"></div><div id="persons"><p class="empty">جارٍ تحميل القائمة…</p></div></section>';
 $('#search').value=search;$('#search').oninput=e=>{search=e.target.value;renderRows()};
 click('#add',addStudent);click('#reload',()=>refreshRows(true));refreshRows();
}
let revision=0;
async function refreshRows(manual=false){
 const token=++revision;
 try{
  const result=await api('list');
  if(token!==revision||tab!=='people'||session?.role!=='teacher')return;
  students=result.students;renderRows();if(manual)toast('تم تحديث القائمة.');
 }catch(ex){if($('#persons'))$('#persons').innerHTML='<p class="empty">'+failure(ex)+'</p>'}
}
function renderRows(){
 const count=fn=>students.filter(fn).length;
 const pending=s=>s.state==='pending'||!!s.code;
 const counts=[['student','إجمالي الطلاب',students.length],['clock','طلبات جديدة',count(pending)],['check','مقبولون',count(s=>s.state==='approved')]];
 $('#stats').innerHTML=counts.map(([k,v,n])=>'<div class="stat">'+icon(k)+'<div><b>'+ar(n)+'</b><small>'+v+'</small></div></div>').join('');
 $('#filter').innerHTML=Object.entries({all:'الكل',pending:'طلبات الدخول',approved:'المقبولون',suspended:'الموقوفون',rejected:'المرفوضون'}).map(([k,v])=>'<button data-state="'+k+'" class="'+(studentFilter===k?'on':'')+'">'+v+'</button>').join('');
 $$('[data-state]').forEach(el=>el.onclick=()=>{studentFilter=el.dataset.state;renderRows()});
 const rows=students.map((s,i)=>{
  if(!(studentFilter==='all'||(studentFilter==='pending'?pending(s):s.state===studentFilter))||!s.email.includes(search.toLowerCase().trim()))return '';
  const other=s.state==='approved'&&s.code;
  const ops=s.state==='pending'?['approve','reject']:s.state==='approved'?[...(other?['transfer','decline']:[]),...(s.connected&&!other?['reset']:[]),'suspend']:['restore'];
  const time=new Date(s.updated).toLocaleDateString('ar-EG',{day:'numeric',month:'long',year:'numeric',timeZone:'Africa/Cairo'});
  const hint=s.code?'رمز المطابقة '+emailText(s.code):s.state==='approved'?(s.connected?'جهاز معتمد':'بانتظار أول دخول'):'';
  return '<div class="person"><div class="id">'+emailText(s.email)+'<small>'+time+(hint?' &nbsp; · &nbsp; '+hint:'')+'</small></div><span class="state '+(other?'pending':s.state)+'">'+(other?'جهاز جديد':states[s.state])+'</span><div class="row">'+ops.map(k=>'<button data-index="'+i+'" data-action="'+k+'" class="'+(['approve','restore','transfer'].includes(k)?'light':k==='reset'?'secondary':'danger')+'">'+acts[k]+'</button>').join('')+'</div></div>';
 }).join('');
 $('#persons').innerHTML=rows||'<p class="empty">'+(students.length?'لا توجد نتائج مطابقة.':'لا يوجد طلاب بعد. أضف أول طالب أو انتظر طلب تسجيل جديد.')+'</p>';
 $$('[data-action]').forEach(b=>b.onclick=()=>change(students[+b.dataset.index],b.dataset.action));
}
function promptForm(title,content,submitText,work,style='primary'){
 modal.innerHTML='<div class="spread"><h2>'+title+'</h2><button id="cancel" class="tertiary" aria-label="إغلاق">'+icon('close')+'</button></div><form id="dialogForm"><div class="fields">'+content+'</div><p role="alert" class="formerror" hidden></p><div class="row"><button type="submit" class="'+style+'">'+submitText+'</button><button type="button" id="back" class="tertiary">إلغاء</button></div></form>';
 click('#cancel',()=>modal.close());click('#back',()=>modal.close());toggles();modal.showModal();
 $('#dialogForm').onsubmit=async e=>{
  e.preventDefault();const button=e.target.querySelector('[type="submit"]'),err=e.target.querySelector('.formerror');
  try{button.disabled=true;err.hidden=true;const ok=await work();modal.close();if(ok)toast(ok)}
  catch(ex){err.textContent=ex.message==='confirm'?'كلمتا المرور غير متطابقتين.':failure(ex);err.hidden=false;if(ex.message==='stale')refreshRows()}
  finally{button.disabled=false}
 };
}
function addStudent(){
 promptForm('إضافة طالب','<small>سيُعتمد هذا البريد مسبقًا. يستطيع الطالب الدخول من أول جهاز باستخدام كلمة مرور الطلاب. شارك معه الرابط وكلمة المرور بنفسك.</small>'+mailField,'إضافة واعتماد',async()=>{
  await api('add',{email:$('#email').value});search='';$('#search').value='';studentFilter='all';await refreshRows();return 'تم اعتماد البريد.';
 });
}
function change(s,action){
 const why={approve:'طابق الرمز مع الطالب قبل قبول الطلب.',reject:'لن يتمكن الطالب من فتح الدروس.',transfer:'طابق الرمز مع الطالب. سيتوقف الدخول من الجهاز السابق.',decline:'سيظل الجهاز الحالي معتمدًا.',suspend:'سيتوقف فتح أي عرض جديد إلى أن تسمح للطالب بالدخول.',restore:'سيتمكن الطالب من الدخول مجددًا.',reset:'سيُعتمد أول متصفّح يسجّل الدخول مجددًا بهذا البريد. استخدم هذا الإجراء فقط بحضور الطالب.'}[action];
 promptForm(acts[action],emailText(s.email)+'<span>'+why+'</span>'+(s.code?'<strong dir="ltr">'+safe(s.code)+'</strong>':''),acts[action],async()=>{
  await api('change',{email:s.email,version:s.version,action});await refreshRows();return 'تم تحديث حالة الطالب.';
 },['approve','transfer','restore'].includes(action)?'primary':'danger');
}
function password(){
 promptForm('تغيير كلمة المرور',passField('old','كلمة المرور الحالية')+passField('next','كلمة جديدة من ١٢ حرفًا على الأقل','new-password')+passField('again','تأكيد كلمة المرور','new-password'),'حفظ التغيير',async()=>{
  if($('#next').value!==$('#again').value)throw Error('confirm');
  await api('password',{old:$('#old').value,next:$('#next').value});return 'تم تغيير كلمة المرور وإنهاء جلسات المعلّم الأخرى.';
 });
}
modal.addEventListener('close',()=>{modal.replaceChildren()});
function closeDeck(){
 if(document.fullscreenElement)document.exitFullscreen().catch(()=>{});
 active?.close();active=null;viewer.hidden=true;document.body.style.overflow='';$('#screen').replaceChildren();$('#saveDeck').onclick=null;
}
async function openDeck(code,title,save,slide=1){
 if(controller||active)return;
 const local=new AbortController();controller=local;
 loader.querySelector('progress').value=0;$('#loadTitle').textContent=(save?'جارٍ تجهيز الملف…':'جارٍ فتح العرض…');loader.showModal();
 try{
  const meta=await api('open',{code},local.signal);
  const bytes=await unlock(meta,local.signal,n=>loader.querySelector('progress').value=n);
  local.signal.throwIfAborted();
  if(save){download(bytes,meta.file);return}
  loader.close();viewer.hidden=false;document.body.style.overflow='hidden';$('#currentTitle').textContent=title;
  const player=await present(bytes,$('#screen'),closeDeck,toast,slide);
  if(local.signal.aborted||viewer.hidden){player.close();return}
  active=player;
  click('#saveDeck',()=>download(bytes,meta.file));$('#homeDeck').focus({preventScroll:true});
 }catch(e){
  closeDeck();
  if(!local.signal.aborted){
   if(e.message==='private')await sync();
   toast(typeof DecompressionStream==='undefined'?msg.unsupported:failure(e));
  }
 }finally{loader.close();controller=null}
}
loader.querySelector('button').onclick=()=>controller?.abort();
loader.oncancel=()=>controller?.abort();
click('#closeDeck',closeDeck);click('#homeDeck',()=>active?.home());
click('#expand',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await viewer.requestFullscreen()}catch{toast('استخدم وضع الشاشة الأفقية لعرض أكبر.')}});
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!viewer.hidden&&!document.fullscreenElement)closeDeck()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&session)sync()});
window.addEventListener('pageshow',e=>{if(e.persisted)location.reload()});
api('me').then(route).catch(e=>{signIn();if(e.message!=='expired')toast(failure(e))});
