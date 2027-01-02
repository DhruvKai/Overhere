"use strict";
/* Part of the app (app.html loads the parts in order, app.js last): what the screens know, and small helpers. */
/* ---------- state ---------- */
/* Everything lives in Supabase and is read again (app_state) whenever something changes for you.
   Inside the page your own id is written 'me', so the screens can say "You". */
const ONLINE=!!(SB_URL&&CFG.SUPABASE_ANON_KEY&&/^https?:$/.test(location.protocol)&&window.supabase);
const SB=ONLINE?window.supabase.createClient(SB_URL,CFG.SUPABASE_ANON_KEY):null;
const EVERYONE='00000000-0000-0000-0000-000000000000';
let DUE=[],ME=null,MYPHONE='',AUTHU={},MODE={face:'simulated',kyc:'simulated'},VER={face:{fails:0,attempts:0,max:5,review:false},kyc:{fails:0,attempts:0,max:5,review:false}},skew=0,loaded=false,LOCKED=0,CITIES=[],VIEW={city:null,auto:false};
const isUuid=x=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
/* Your private settings, saved to your account. ACT_FLAGS remember which reminders an activity already gave you. */
/* noteSeen: when you last opened Notifications (the newest one's time then), so the bell only counts newer ones */
const PRIV=['dismissed','following','alerts','muted','tips','asked','actf','seenPost','savedF','city','saved','taste','noteSeen'];
/* The consent version that includes the Terms and community guidelines (terms.html). The database says which one is
   current (app_state's terms_v), so the app only asks once the database can record the answer. */
let TERMS_V=null,GONE18=false;
const ACT_FLAGS=['arrive','arriveAt','arriveNag','reminded','remind24','checkin'];
const blank=()=>({me:null,acts:[],reqs:[],chats:{},notes:[],ratings:{},blocked:[],reported:{},dismissed:[],following:[],alerts:[],muted:{},tips:{},asked:{},actf:{},seenPost:0,city:null,saved:[]});
let S=blank();
const freshF=()=>({cat:'all',dfrom:'',dto:'',tod:'any',dist:0,sort:'for',view:'list'});
const SORTS={for:['sparkles','My interests','Plans that match what you like come first'],soon:['clock','Time','Soonest first'],near:['map-pin','Distance','Closest to you first']};
const DISTS=[2,5,10,25];
const freshUi=()=>({tab:'swipe',modal:null,f:freshF(),auth:{mode:'in'}});
let ui=freshUi();
const sid=id=>id==='me'?ME:id;   // back to a database id

/* Turn the database's answer into the shapes the screens use. */
function applyState(st){
  ME=st.me;MODE=st.mode||MODE;VER=st.verify||VER;skew=(st.now||Date.now())-Date.now();
  LOCKED=st.locked||0;TERMS_V=st.terms_v||null;DUE=Array.isArray(st.due)?st.due:[];
  CITIES=Array.isArray(st.cities)?st.cities:[];VIEW={city:st.city||null,auto:!!st.city_auto};
  const mid=id=>id===ME?'me':id,p=st.profile,first=!loaded,known=new Set(S.notes.map(n=>n.id));
  const keepLocal=dirty?Object.fromEntries(PRIV.map(k=>[k,S[k]])):null,keepTrusted=dirty?S.me?.trusted:undefined;
  loaded=true;
  if(!p){S=blank();USERS={};return}
  const priv=p.state||{};
  USERS={};let mine={};
  (st.people||[]).forEach(x=>{
    const u={name:x.name,gender:x.gender,age:x.age,job:x.job||'',bio:x.bio||'',photo:avatarUrl(x.photo),photo2:avatarUrl(x.photo2),verified:!!x.face,trust:[x.met||0,x.shows||0,x.noshows??Math.max(0,(x.met||0)-(x.shows||0))],hist:x.hist||[],ints:x.ints||[],avail:x.avail||[],sample:!!x.sample};
    if(x.id===ME)mine=u;else USERS[x.id]=u;
  });
  S=blank();
  PRIV.forEach(k=>{if(priv[k]!=null)S[k]=priv[k]});
  if(keepLocal)Object.assign(S,keepLocal);   // settings you changed a moment ago and are still being saved
  S.following=(Array.isArray(S.following)?S.following:[]).filter(isUuid);S.dismissed=(Array.isArray(S.dismissed)?S.dismissed:[]).filter(isUuid);S.saved=(Array.isArray(S.saved)?S.saved:[]).filter(isUuid).slice(-100);
  if(typeof S.city!=='string'||S.city.length>8)S.city=null;
  ['muted','tips','asked','actf','taste'].forEach(k=>{if(!S[k]||typeof S[k]!=='object'||Array.isArray(S[k]))S[k]={}});if(typeof S.seenPost!=='number')S.seenPost=0;if(typeof S.noteSeen!=='number')S.noteSeen=0;
  S.savedF=(Array.isArray(S.savedF)?S.savedF:[]).filter(x=>x&&/^sf[0-9a-z]+$/.test(x.id)&&typeof x.label==='string'&&x.f&&typeof x.f==='object').slice(0,10);
  S.alerts=(Array.isArray(S.alerts)?S.alerts:[]).filter(x=>x&&/^al[0-9a-z]+$/.test(x.id)&&typeof x.label==='string');
  S.me={name:p.name,last:p.last_name||'',dob:p.dob,gender:p.gender,hood:p.hood,ll:p.lat!=null?[p.lat,p.lng]:null,job:p.job||'',bio:p.bio||'',ints:p.ints||[],avail:p.avail||[],
    usageOk:!!p.usage_ok,face:!!p.face,kyc:!!p.kyc,obDone:!!p.onboarded,terms:!TERMS_V||p.consent_version===TERMS_V,trusted:keepTrusted!==undefined?keepTrusted:(priv.trusted||null),trustv:mine.trust||[0,0],hist:mine.hist||[],photoPath:AVATAR_RE.test(p.photo||'')?p.photo:'',photo:avatarUrl(p.photo),photo2Path:AVATAR_RE.test(p.photo2||'')?p.photo2:'',photo2:avatarUrl(p.photo2)};
  if(first)dropOldPhoto();
  const t=now();
  S.acts=(st.acts||[]).map(a=>{
    const mem=(a.members||[]).map(mid);
    return {id:a.id,host:mid(a.host),cat:a.cat,desc:a.desc,cap:a.cap,when:a.when,aud:a.aud&&a.aud.length?a.aud:'everyone',venue:a.venue,cost:a.cost,
      ...(a.total?{total:a.total}:{}),...(a.repeat?{repeat:a.repeat}:{}),...(a.lat!=null?{ll:[a.lat,a.lng]}:{}),hood:a.hood,status:a.when<=t?'past':a.status,created:a.created,
      members:mem.length===a.mcount?mem:Array.from({length:a.mcount},()=>'?'),dur:a.dur||2,relist:a.relist||0,attDone:!!a.att_done,
      myAtt:a.my_att||null,myReply:!!a.my_reply,...flagsOf(a.id)};
  });
  /* your home area and your own venues are known places, so the profile and edit forms accept them as they are */
  if(S.me.ll)PLACE_AT[S.me.hood.toLowerCase()]=S.me.ll;
  S.acts.forEach(a=>{if(a.host==='me'&&a.ll)PLACE_AT[a.venue.toLowerCase()]=a.ll});
  const pastIds=new Set(S.acts.filter(a=>a.status==='past').map(a=>a.id));
  /* A rejection is silent (the 7 Nov spec): your own rejected requests show as Closed, the same as requests closed
     when a plan filled up. Old waitlist entries are closed too. */
  S.reqs=(st.reqs||[]).sort((x,y)=>x.at-y.at).map(r=>({id:r.id,act:r.act,user:mid(r.user),note:r.note||'',
    status:pastIds.has(r.act)&&r.status==='pending'?'no_action':r.status==='waitlist'||(r.status==='rejected'&&r.user===ME)?'closed':r.status}));
  (st.reported||[]).forEach(m=>{S.reported[m]=true});
  (st.msgs||[]).forEach(m=>{(S.chats[m.act]=S.chats[m.act]||[]).push({id:m.id,from:m.sys?'sys':m.from?mid(m.from):'?',text:m.text,at:m.at,reported:!!S.reported[m.id],
    ...(m.poll?{poll:{q:m.poll.q,opts:m.poll.opts.map((o,j)=>({t:o,v:(m.votes||[]).filter(v=>v.o===j).map(v=>mid(v.u))}))}}:{})})});
  S.notes=(st.notes||[]).map(n=>({id:n.id,at:n.at,kind:n.kind,title:n.title,tag:n.tag,tone:n.tone,act:n.act,text:n.text,read:n.read,key:n.key||'',
    check:n.flags.includes('check'),safe:n.flags.includes('safe'),chat:n.flags.includes('chat')}));
  (st.ratings||[]).forEach(r=>{S.ratings[r.act]={at:r.at,ok:r.ok,stars:r.stars,people:Object.fromEntries(Object.entries(r.people||{}).map(([k,v])=>[mid(k),v]))}});
  S.blocked=(st.blocked||[]).map(mid);
  if(!first){const fresh=S.notes.filter(n=>!n.read&&!known.has(n.id));if(fresh.length)toast(fresh[0].title+' · '+fresh[0].text)}
  checkNewPlans();countOpen();
  try{localStorage.setItem('overhere_participant',JSON.stringify({id:ME,name:S.me.name}))}catch(e){}
}
/* Reminder flags saved for one activity: only the known keys, with plain values. */
function flagsOf(id){const f=S.actf&&S.actf[id],o={};if(f&&typeof f==='object')ACT_FLAGS.forEach(k=>{const v=f[k];if(typeof v==='boolean'||typeof v==='number'||v==='asked'||v==='ok')o[k]=v});return o}
/* Profile photos are kept in Supabase Storage (bucket "avatars", readable by link), up to two files per person at
   <user id>/<16 random characters>.jpg, so everyone sees them: the profile picture and a second photo. The face
   check needs both and compares the live face with each.
   Photos used to stay in this browser only (overhere_photo:<id>): those copies are cleared, not uploaded. */
const AVATAR_URL=SB_URL?SB_URL+'/storage/v1/object/public/avatars/':'';
const AVATAR_RE=/^[0-9a-f-]{36}\/[0-9a-z]{16}\.jpg$/;
const avatarUrl=p=>AVATAR_URL&&AVATAR_RE.test(p||'')?AVATAR_URL+p:'';
const dropOldPhoto=()=>{try{localStorage.removeItem('overhere_photo:'+ME)}catch(e){}};
/* Set (or clear, with null) photo 1 or 2 on the server, then delete the files it replaces. Clearing photo 1 clears
   both. Any change clears a passed face check, because that check matched the old photos (set_photo in schema-app.sql). */
async function setPhoto(path,slot=1){
  const r=await run('set_photo',{p_path:path,p_slot:slot});if(r===undefined)return false;
  const gone=[r?.old,r?.old2].filter(x=>x&&x!==path);
  if(gone.length)SB.storage.from('avatars').remove(gone).catch(()=>{});
  if(slot===2){S.me.photo2Path=path||'';S.me.photo2=avatarUrl(path)}
  else{S.me.photoPath=path||'';S.me.photo=avatarUrl(path);if(!path){S.me.photo2Path='';S.me.photo2=''}}
  if(r?.face_reset){S.me.face=false;toast('Photo changed. Please do the face check again, so it matches your new photo.')}
  return true;
}
const twoPhotos=()=>!!(S.me?.photo&&S.me?.photo2);
/* What makes a photo pass the face check. */
const PHOTO_TIPS=`<ul class="ptips"><li>${I('scan-face',15)}<span><b>Your face must be clearly visible:</b> just you, facing the camera, nothing covering it.</span></li><li>${I('sun',15)}Good light. No filters, sunglasses, masks or mirror selfies.</li><li>${I('layers',15)}Two different, recent photos, like one close-up and one from another day.</li></ul>`;
/* The two photo slots (photo 2 only after photo 1). An empty slot opens the picker, with the tips shown under the
   slots while a photo is still missing. A photo you already have just shows as itself; tapping Change gives the tips
   in a popup first (photoRules). */
function photoPair(){
  const slot=n=>{const ph=n===1?S.me.photo:S.me.photo2,off=n===2&&!S.me.photo;
    return `<button class="pslot${ph?' on':''}" data-a="${ph?'changephoto':'pickphoto'}" data-k="${n}" ${off?'disabled':''} aria-label="${ph?'Change':'Add'} photo ${n}">${ph?`<img src="${esc(ph)}" alt="">`:I('camera',26)}<span>${ph?'Change':n===1?'Add photo 1':'Add photo 2'}</span></button>`};
  return `<div class="ppair">${slot(1)}${slot(2)}</div>${twoPhotos()?'':PHOTO_TIPS}`;
}
/* Before replacing a photo: what the new one needs, then the picker. Its own overlay, like the cropper, so the
   edit sheet underneath keeps what you've typed. */
function photoRules(slot){
  document.getElementById('pr_ov')?.remove();
  const ov=document.createElement('div');ov.className='ov';ov.id='pr_ov';
  ov.innerHTML=`<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="pr_t"><div class="sh"><h2 id="pr_t">Change photo ${slot}</h2><button class="ib" id="pr_x" title="Close">${I('x',18)}</button></div>
  <div class="sb"><p class="small mute" style="margin:0 0 12px">Your face check is matched against both photos, so the new one needs to show you clearly.</p>${PHOTO_TIPS}
  ${S.me.face?`<p class="small" style="margin:0 0 14px;color:var(--warn)">You're verified. A new photo means doing the face check again, so it matches.</p>`:''}
  <div class="row"><button class="btn ghost" id="pr_no">Cancel</button><button class="btn" id="pr_ok">${I('camera',16)} Choose photo</button></div></div></div>`;
  document.getElementById('shell').appendChild(ov);
  const close=()=>ov.remove(),$$=id=>document.getElementById(id);
  $$('pr_x').onclick=$$('pr_no').onclick=close;
  $$('pr_ok').onclick=()=>{close();cropSlot=slot;(document.getElementById('p_photo')||photoInput()).click()};
  ov.onclick=e=>{if(e.target===ov)close()};
  ov.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape')close()};
  $$('pr_ok').focus();
}

/* Private settings are saved to your account a moment after the last change. */
let saveT=null,dirty=false;
function save(){
  if(!S.me||!SB)return true;
  S.acts.forEach(a=>{const f={};ACT_FLAGS.forEach(k=>{if(a[k]!=null&&a[k]!==false)f[k]=a[k]});if(Object.keys(f).length)S.actf[a.id]=f});
  dirty=true;clearTimeout(saveT);saveT=setTimeout(pushState,700);return true;
}
async function pushState(){
  saveT=null;if(!S.me)return;
  const ids=new Set(S.acts.map(a=>a.id));
  Object.keys(S.actf).forEach(k=>{if(!ids.has(k))delete S.actf[k]});
  S.dismissed=S.dismissed.filter(id=>ids.has(id));
  const st={};PRIV.forEach(k=>{st[k]=S[k]});if(S.me.trusted)st.trusted=S.me.trusted;
  try{await call('save_state',{s:st},true);if(!saveT)dirty=false}catch(e){toast("Couldn't save your settings. Check your connection.")}
}

/* ---------- helpers ---------- */
const now=()=>Date.now()+skew;
/* A plan ends its duration after it starts (the host picks 1 to 24 hours); its group chat is read-only from CHAT_OPEN_H
   hours after that (_chat_closed in schema-app.sql decides). */
const durTxt=h=>h+' hour'+(h===1?'':'s'),endOf=a=>a.when+(a.dur||2)*3600e3,hasEnded=a=>endOf(a)<=now();
const CHAT_OPEN_H=1,chatClosed=a=>endOf(a)+CHAT_OPEN_H*3600e3<now();
const uname=id=>id==='me'?'You':(USERS[id]?.name||'Someone');
/* Host name + age; opens their profile unless it's you. */
const hostName=id=>{const p=profileOf(id),t=`<span><span class="hname">${esc(id==='me'?'You':p.name)}</span>${id==='me'?'':', '+p.age}</span>`;
  return id==='me'?t:`<button class="hlink" data-a="user" data-id="${id}" title="View ${esc(p.name)}'s profile">${t}</button>`};
const short=s=>s.length>40?s.slice(0,40)+'…':s;
/* Times and dates typed into a poll ("8am", "20:30", "5 nov", "5/11") written the way the app shows them ("8:00 AM",
   "Thu, 5 Nov"). Anything else is left as typed. The same as tidyWhen in app/src/lib/when.ts: dates and times are each
   found in one pass, so nothing already rewritten is read again, and a weekday before a date is replaced by the right one. */
const MONTHS=['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const WHEN_DATE=(()=>{const mon='(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?',ord='(?:st|nd|rd|th)?',wd='(?:\\b(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\\.?,?\\s+)?';
  return new RegExp(`${wd}\\b(\\d{1,2})${ord}\\s+(${mon})(?:,?\\s+(\\d{4}))?\\b|${wd}\\b(${mon})\\s+(\\d{1,2})${ord}\\b(?:,?\\s+(\\d{4}))?|${wd}\\b(\\d{1,2})[/-](\\d{1,2})(?:[/-](\\d{4}|\\d{2}))?\\b`,'gi')})();
const WHEN_TIME=/\b(\d{1,2})(?:[:.](\d{2}))?\s*([ap])\.?m\b\.?|\b([01]?\d|2[0-3]):([0-5]\d)\b/gi;
function tidyWhen(s){
  const n=new Date(now()),tm=(h,m)=>new Date(2000,0,1,h,m).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}),mi=m=>MONTHS.indexOf(m.slice(0,3).toLowerCase());
  /* a day without a year is the next one from today */
  const dt=(day,mo,year)=>{let y=year??n.getFullYear();if(y<100)y+=2000;let d=new Date(y,mo,day);if(mo<0||d.getMonth()!==mo||d.getDate()!==day)return null;
    if(year==null&&d<new Date(n.getFullYear(),n.getMonth(),n.getDate()))d=new Date(y+1,mo,day);
    return d.toLocaleDateString([], {weekday:'short',day:'numeric',month:'short',...(d.getFullYear()!==n.getFullYear()?{year:'numeric'}:{})})};
  return s.replace(WHEN_DATE,(all,d1,m1,y1,m2,d2,y2,d3,m3,y3)=>(d1?dt(+d1,mi(m1),y1?+y1:null):m2?dt(+d2,mi(m2),y2?+y2:null):dt(+d3,+m3-1,y3?+y3:null))??all)
    .replace(WHEN_TIME,(all,h,m,ap,h24,m24)=>{if(h24!==undefined)return tm(+h24,+m24);h=+h;m=+(m||0);return h<1||h>12||m>59?all:tm(h%12+(ap.toLowerCase()==='p'?12:0),m)});
}
const fmt=t=>new Date(t).toLocaleString([], {weekday:'short',month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
/* [day, time], e.g. ['Tomorrow','4:30 pm'] */
function whenParts(t){
  const d=new Date(t),n=new Date(now()),day=x=>new Date(x.getFullYear(),x.getMonth(),x.getDate()).getTime();
  const diff=Math.round((day(d)-day(n))/864e5),tm=d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'});
  return [diff===0?'Today':diff===1?'Tomorrow':d.toLocaleDateString([], {weekday:'short',day:'numeric',month:'short'}),tm];
}
function whenStr(t){const [d,tm]=whenParts(t);return d==='Today'||d==='Tomorrow'?d+' '+tm:d+' · '+tm}
function ago(t){
  const s=Math.max(0,(now()-t)/1000);
  return s<60?'just now':s<3600?Math.floor(s/60)+'m ago':s<86400?Math.floor(s/3600)+'h ago':s<14*86400?Math.floor(s/86400)+'d ago':Math.floor(s/604800)+'w ago';
}
const dayKey=t=>{const d=new Date(t);return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const tod=t=>{const h=new Date(t).getHours();return h>=5&&h<12?'morning':h>=12&&h<17?'afternoon':h>=17&&h<21?'evening':'night'};
const spots=a=>a.cap-a.members.length;
const spotTxt=a=>spots(a)<=0?'Full':spots(a)+' spot'+(spots(a)===1?'':'s')+' open';
const tags=a=>[COST_S[a.cost],...(a.aud==='everyone'?[]:[a.aud.join(' / ')+' only']),...(a.repeat?[REPEAT[a.repeat]]:[])];
const actOf=id=>S.acts.find(a=>a.id===id);
const myReq=id=>S.reqs.find(r=>r.act===id&&r.user==='me');
/* What's left to do after a plan, if anything: 'host' (rate it and record attendance), 'member' (the host marked you
   as there: rate the plan and the host) or 'noshow' (marked as not there: say what happened). */
function needRate(a){
  if(!a)return null;
  if(a.host==='me')return a.members.length&&hasEnded(a)&&!a.attDone?'host':null;
  if(a.myAtt==='show'&&!S.ratings[a.id])return 'member';
  if(a.myAtt==='noshow'&&!a.myReply)return 'noshow';
  return null;
}
/* Reasons for leaving a plan and for removing someone (the 7 Nov spec). "Other" asks for the person's own words. */
const OPT_OUT=['Plans changed',"Running late and can't make it",'Travel or transport problem','Work or study commitment','Personal or family reason',
  'Cost is more than expected',"The plan isn't what I expected",'Feel uncomfortable with the group','Feel unsafe','Other'];
/* Words a plan's description can't contain. The database decides (blocked_terms and _bad_word in schema-app.sql, where
   the team can add more); this copy of the starting list warns while you type. Same list and matching in
   app/src/lib/words.ts. A trailing * also matches longer words. Matching ignores case, look-alike characters, letters
   stretched out or spaced out, and only matches whole words (so "Sussex" and "cocktail" are fine). */
const BAD_TERMS=['fuck*','motherfuck*','fck','fuk','shit','shitty','bullshit','bitch*','bastard*','asshole*','ass','arse','dick','dickhead*','cock','cunt*','pussy','wank*','slut*','whore*','boobs','tits','titties','cum','sex','sexy','horny','nudes','porn*','xxx','nsfw','onlyfans','sexting','rape','rapist','escort','escorts','hooker','hookers','prostitute*','nigger*','nigga','niggas','faggot*','retard','retarded','kys','hookup','hookups','fwb','cocaine','heroin','mdma','lsd','meth','ganja','charas','chutiya','chutiye','chutia','chut','bhenchod','behenchod','bhanchod','benchod','madarchod','maderchod','madarjaat','bsdk','bhosdi*','bhosda','gandu','gaand','lund','lauda','lavda','loda','lodu','jhatu','jhaant','chodu','randi','randwa','harami','haramkhor','kutiya','escort service','call girl','call girls','hook up','one night stand','friends with benefits','no strings attached','sugar daddy','sugar baby','sugar mommy','casual sex','looking for girlfriend','looking for a girlfriend','looking for boyfriend','looking for a boyfriend','body massage','kill yourself','ecstasy pills'];
const LOOK={'@':'a','4':'a','0':'o','1':'i','3':'e','5':'s','$':'s','7':'t','!':'i','|':'l'};
const normWords=t=>' '+String(t||'').toLowerCase().replace(/[@40135$7!|]/g,c=>LOOK[c]).replace(/[^a-z]+/g,' ').replace(/([a-z])\1{2,}/g,'$1')
  .replace(/\b([a-z]) (?=[a-z]\b)/g,'$1').trim()+' ';
function badWord(t){
  const n=normWords(t);
  for(const term of BAD_TERMS){const w=normWords(term.replace(/\*$/,'')).trim();if(w&&n.includes(term.endsWith('*')?' '+w:' '+w+' '))return w}
  return '';
}
function descWarn(){const w=badWord(val('f_desc'));fieldMsg('f_desc',w?`"${w}" isn't allowed in a plan. Please reword it so it's friendly for everyone.`:'')}
const RM_REASONS=['They asked to be removed','Harassment or unwelcome messages','Unsafe or inappropriate conduct','Repeatedly late','Spam or promotion','Other'];
const reasonList=(k,list)=>list.map(r=>`<label class="chk"><input type="radio" name="${k}_r" value="${esc(r)}"> ${esc(r)}</label>`).join('')
  +`<input id="${k}_other" maxlength="150" placeholder="If Other: say why in your own words" aria-label="Other reason" style="margin-top:6px">`;
function pickedReason(k){
  const r=document.querySelector(`input[name=${k}_r]:checked`)?.value;if(!r){toast('Pick a reason');return ''}
  if(r!=='Other')return r;
  const t=val(k+'_other');if(!t){toast('Say why in your own words');document.getElementById(k+'_other')?.focus();return ''}
  return t;
}
/* The host's form after a plan: was it OK, a rating, and everyone marked as there or a no-show. */
function attendForm(a){
  const prev=S.ratings[a.id];
  return `<div class="sum">${planThumb(a)}<div style="min-width:0"><div class="t">${esc(a.desc)}</div><div class="meta2"><span>${I('calendar',13)}${whenStr(a.when)}</span><span>${I('map-pin',13)}${esc(placeLine(a))}</span></div></div></div>
    <label>Did everything go OK?</label><div class="opts"><label class="opt"><input type="radio" name="rt_ok" value="yes" ${prev?.ok!=='no'?'checked':''}>Yes, all good</label><label class="opt"><input type="radio" name="rt_ok" value="no" ${prev?.ok==='no'?'checked':''}>Something went wrong</label></div>
    <div class="wrongbox" id="rt_wrong"${prev?.ok==='no'?'':' hidden'}><b>Are you still in a bad situation?</b><button class="btn bad" data-a="sos" data-id="${a.id}">${I('alert-triangle',16)} Yes, I need help now</button>
      <p class="small" style="margin:10px 0 6px">It already happened? Tap a name below to report someone, or email us. A person on our team reads every report.</p></div>
    <label>How did the plan go overall?</label><div class="rstars" role="radiogroup" aria-label="How the plan went">${[5,4,3,2,1].map(n=>`<label title="${n} star${n>1?'s':''}"><input type="radio" name="at_star" value="${n}" aria-label="${n} star${n>1?'s':''}" ${prev?.stars===n?'checked':''}><span>★</span></label>`).join('')}</div>
    <label>Who came?</label>
    ${a.members.filter(u=>u!=='?').map(u=>{const v=prev?.people?.[sid(u)];return `<div class="rp">${av(u,'sm')}<button class="hlink" data-a="user" data-id="${u}">${esc(uname(u))}</button><span class="rpo"><label class="opt"><input type="radio" name="at_${u}" value="show" ${v==='show'?'checked':''}>Showed up</label><label class="opt"><input type="radio" name="at_${u}" value="noshow" ${v==='noshow'?'checked':''}>No-show</label></span></div>`}).join('')}
    <p class="small mute">This updates each person's reliability record. People you mark as a no-show are asked what happened, and can tell us if it's wrong.</p>
    <div style="height:6px"></div><button class="btn" data-a="doattend" data-id="${a.id}">Save</button>`;
}
/* the trusted contact has to be someone else, not the number this account signed in with */
const ownPhone=p=>!!MYPHONE&&p.replace(/\D/g,'').slice(-10)===MYPHONE;
const audOK=a=>a.aud==='everyone'||a.aud.includes(S.me.gender);
const isBlocked=id=>S.blocked.includes(id);
/* Badges tell other people something, so they only show once the face check is real (not simulated). */
const isVer=id=>MODE.face==='live'&&(id==='me'?!!S.me.face:!!USERS[id]?.verified);
const vf=(id,long)=>isVer(id)?`<span class="vf">${long?I('badge-check',14)+' Verified':'✓'}</span>`:'';
const isPast=a=>a.status==='past'||a.when<=now();
const attended=a=>a.host==='me'||a.members.includes('me');
/* Invite links always use app.html, even when the page was opened at /app: the Android app opens links on /app.html
   (app.json), and the website serves both. */
const APP_URL=()=>new URL('app.html',location.href).href;
const actLink=a=>APP_URL()+'#act='+a.id;
/* Reliability, counted by the database: meetups (plans that have ended), and how often the host marked them there
   or a no-show. No formula: hosts see the counts. rate is only for the warning chip, from the marked ones. */
function trust(id){
  const [met,shows,noshows]=(id==='me'?S.me.trustv:USERS[id]?.trust)||[0,0,0];
  const marked=shows+(noshows||0);
  return {met,shows,noshows:noshows||0,rate:marked?Math.round(shows/marked*100):null};
}
const trustTxt=id=>{const t=trust(id);return t.met?`${t.met} meetup${t.met===1?'':'s'} · Showed up ${t.shows} · No-show ${t.noshows}`:'New to meetups'};
/* Past activities for a profile: history from before the app plus real ones. */
function pastList(id){
  const real=S.acts.filter(a=>a.status==='past'&&(a.host===id||a.members.includes(id))&&(id==='me'||S.ratings[a.id]))
    .map(a=>({t:a.desc,cat:a.cat,at:a.when,role:a.host===id?'Hosted':'Joined',act:a.id}));
  const old=((id==='me'?S.me.hist:USERS[id]?.hist)||[]).map(([t,cat,d,role])=>({t,cat,at:now()-d*864e5,role}));
  return [...real,...old].sort((a,b)=>b.at-a.at);
}
function pastHtml(list,none){
  if(!list.length)return `<p class="small mute">${none}</p>`;
  return `<div class="past">${list.slice(0,6).map(x=>{const a=x.act&&actOf(x.act);
    const nr=a&&needRate(a),rate=nr?`<button class="btn xs" data-a="rate" data-id="${a.id}">${nr==='noshow'?'Reply':'Rate'}</button>`:'';
    return `<div class="pi"><div class="pth" style="background:${planBg(a||{id:x.t,cat:x.cat,venue:'',desc:x.t})}"></div><div class="pm"><div class="t">${esc(x.t)}</div><div class="small mute">${esc(x.role)} · ${ago(x.at)}</div></div>${rate}</div>`}).join('')}</div>`;
}
/* ---- recommendations, distance, cost, host signals ---- */
function slotOf(t){const d=new Date(t),h=d.getHours(),we=d.getDay()===0||d.getDay()===6;if(h>=23||h<5)return 'Late nights';if(we)return h<17?'Weekend days':'Weekend evenings';return h>=17?'Weekday evenings':null}
function reasons(a){
  const r=[],s=slotOf(a.when);
  if(S.following.includes(a.host))r.push(['You follow '+uname(a.host),3]);
  const li=(S.me.ints||[]).find(i=>INT_CAT[i]===a.cat);if(li)r.push(['You like '+li,2]);
  if(s&&(S.me.avail||[]).includes(s))r.push(['Fits your '+s.toLowerCase(),1]);
  return r;
}
/* taste: per category, +1 for a right swipe or a request, +0.5 for a save, -0.5 for a skip; kept between -3 and 6 and
   stored with your private settings (profiles.state), so it follows you to the app. Worth half a point each. */
const tasteOf=c=>Math.max(-3,Math.min(6,+(S.taste?.[c])||0));
function learn(c,d){if(!CATS[c])return;S.taste=S.taste&&typeof S.taste==='object'?S.taste:{};S.taste[c]=Math.max(-3,Math.min(6,tasteOf(c)+d));save()}
const score=a=>reasons(a).reduce((n,x)=>n+x[1],0)+tasteOf(a.cat)*0.5;
/* Approximate spot for the map and distance, stable per activity, within ~4 km of your neighbourhood centre. */
