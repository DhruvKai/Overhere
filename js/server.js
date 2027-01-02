"use strict";
/* Part of the app (app.html loads the parts in order, app.js last): talking to the database, notifications, feedback, the face check and swiping. */
const rupees=n=>'₹'+Math.round(n).toLocaleString('en-IN');
/* after COST_S on the plan's cost line: only what the short name doesn't already say */
function costSub(a){
  const t=a.total,each=t?Math.ceil(t/(a.cap+1)/10)*10:0;
  if(a.cost==='host')return a.host==='me'?'you cover everyone':'';
  return t?`about ${rupees(each)} each`:'';
}
const metWith=u=>S.acts.filter(a=>a.status==='past'&&attended(a)&&(a.host===u||a.members.includes(u))).length;
function signals(u){
  const ints=USERS[u]?.ints||[],av=USERS[u]?.avail||[],t=trust(u),met=metWith(u);
  const chips=[...ints.filter(x=>(S.me.ints||[]).includes(x)).map(x=>'Both like '+x),...av.filter(x=>(S.me.avail||[]).includes(x)).map(x=>'Both free '+x.toLowerCase())].map(x=>`<span class="chip acc">${esc(x)}</span>`);
  if(met)chips.push(`<span class="chip ok">${I('users',11)} Met you ${met}× before</span>`);
  if(t.shows+t.noshows>=3&&t.rate<90)chips.push(`<span class="chip warn">${I('alert-triangle',11)} Missed ${t.noshows} of ${t.shows+t.noshows} meetups</span>`);
  return `<div class="sig">${chips.length?chips.join(''):'<span class="small mute">Nothing in common yet</span>'}</div>`;
}
function matchF(a,f){return (f.cat==='all'||a.cat===f.cat)&&(!f.dfrom||dayKey(a.when)>=f.dfrom)&&(!f.dto||dayKey(a.when)<=f.dto)&&(f.tod==='any'||tod(a.when)===f.tod)&&(!f.dist||kmAway(a)<=f.dist)}
function alertLabel(f){const p=[f.cat==='all'?'Any plan':CATS[f.cat].label];if(f.tod!=='any')p.push(f.tod[0].toUpperCase()+f.tod.slice(1));if(f.dist)p.push(`Within ${f.dist} km`);return p.join(' · ')}
/* ---- usage events: sent to Supabase from the published site, kept in this browser when running from a file ---- */
const uuid4=()=>crypto.randomUUID?crypto.randomUUID():'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g,c=>{const r=Math.random()*16|0;return(c==='x'?r:(r&3|8)).toString(16)});
const SESSION=uuid4();
function track(name,props={}){
  try{
    /* opt-in only: nothing is sent before sign-in, or unless "Share usage statistics" is on (log_event checks it too) */
    if(SB&&!S.me?.usageOk)return;
    const row={id:uuid4(),participant_id:ME,session_id:SESSION,name,props};
    if(SB&&location.protocol.startsWith('http')){
      /* log_event takes who you are from your login and limits how many events one session can send */
      SB.rpc('log_event',{p_session:SESSION,p_name:name,p_props:props}).then(()=>{},()=>{});
    }else{
      const k='overhere_local_data',all=JSON.parse(localStorage.getItem(k)||'{"participants":[],"feedback":[]}');
      (all.events=all.events||[]).push({...row,created_at:new Date().toISOString()});
      if(all.events.length>2000)all.events.splice(0,all.events.length-2000);
      localStorage.setItem(k,JSON.stringify(all));
    }
  }catch(e){}
}
/* ---- one-question feedback after key moments, asked once each ---- */
function askMicro(k){if(MICRO[k]&&!S.asked[k])ui.micro=k}
function microHtml(){
  const k=ui.micro;if(!k||ui.modal)return '';
  /* after "Hard" or "OK", one line on why (ui.microWhy holds the score) */
  if(ui.microWhy)return `<div class="micro" role="dialog" aria-label="Quick question"><div class="mq"><span>Thanks! One more thing</span><button class="ib" data-a="microx" aria-label="Skip">${I('x',15)}</button></div>
  <p><label for="mf_t" style="margin:0;font-size:inherit">${ui.microWhy===1?'What made it hard?':'What would have made it easier?'}</label></p>
  <textarea id="mf_t" class="mft" maxlength="1000" placeholder="A few words is plenty"></textarea>
  <label class="chk top"><input type="checkbox" id="mf_ok"> <span><b>Required:</b> I agree this is stored and used to improve Overhere (<a href="privacy" target="_blank" rel="noopener">Privacy policy</a>).</span></label>
  <div class="row" style="margin-top:8px"><button class="btn sm ghost" data-a="microx">Skip</button><button class="btn sm" id="mf_go" data-a="microsend" disabled><span class="spin" aria-hidden="true"></span>Send</button></div></div>`;
  return `<div class="micro" role="dialog" aria-label="Quick question"><div class="mq"><span>Quick question</span><button class="ib" data-a="microx" aria-label="Dismiss question">${I('x',15)}</button></div><p>${MICRO[k]}</p>
  <div class="mf">${[['😞','Hard',1],['😐','OK',2],['🙂','Easy',3],['😀','Very easy',4]].map(([e,l,n])=>`<button data-a="microans" data-n="${n}"><span aria-hidden="true">${e}</span>${l}</button>`).join('')}</div></div>`;
}
/* ---- the feedback sheet, and when to ask for it ---- */
/* S.asked also remembers: fbSent (when you last sent feedback from the app), fbFirst and fbOpens (your first visit and
   how many times you've opened the app), fbTime (minutes of use, counted up to FB_TIME), fbDid (you've posted a plan or
   asked to join one), fbReady (both were true when you last opened Overhere), fbNo and fbNoAt (how often, and when, you
   said "not now" to the card). The same rules as the app's lib/feedback.ts, which shares S.asked. */
const FB_TIME=10*60e3,FB_TICK=60e3,FB_AGAIN=7*864e5;
let OPENED=false;
/* fbDid is saved when you post or ask; the rest covers what you did before it was. */
const fbDid=a=>!!(a.fbDid||a.post||a.request||S.acts.some(x=>x.host==='me'||x.members.includes('me'))||S.reqs.some(r=>r.user==='me'));
function countOpen(){if(OPENED||!S.me)return;OPENED=true;const a=S.asked;a.fbOpens=(a.fbOpens||0)+1;if(!a.fbFirst)a.fbFirst=now();
  if(!a.fbReady&&(a.fbTime||0)>=FB_TIME&&fbDid(a))a.fbReady=true;save()}
/* Minutes of use while the page is in view, saved once a minute until FB_TIME is reached. */
setInterval(()=>{const a=S.me&&S.asked;if(!a||document.visibilityState!=='visible'||(a.fbTime||0)>=FB_TIME)return;
  a.fbTime=Math.min(FB_TIME,(a.fbTime||0)+FB_TICK);save()},FB_TICK);
/* The card in the feed waits until you've used Overhere for 10 minutes in all and posted a plan or asked to join one.
   It's checked when you open Overhere (fbReady, set by countOpen), so it shows on a later visit, never straight after
   posting or asking, which have their own quick question. It comes back once, a week after "not now". */
function fbDue(){
  const a=S.asked||{};if(a.fbSent||(a.fbNo||0)>=2||!a.fbReady)return false;
  return !(a.fbNo&&now()-(a.fbNoAt||0)<FB_AGAIN);
}
const fbCard=()=>fbDue()?`<div class="fbcard"><span class="fe" aria-hidden="true">💬</span><div class="fx"><b>How's Overhere going so far?</b><span>20 seconds, and it shapes what we build next.</span></div>
  <button class="btn sm" data-a="fb" data-k="card">Tell us</button><button class="ib" data-a="fbnot" title="Not now" aria-label="Not now">${I('x',15)}</button></div>`:'';
/* Send stays off until the required parts are done, and the line under it says what's missing. */
function fbState(){
  const b=document.getElementById('fb_go');if(b&&!b.classList.contains('busy')){
    const r=!!document.querySelector('input[name=fb_r]:checked'),ok=!!document.getElementById('fb_ok')?.checked;
    b.disabled=!(r&&ok);
    const w=document.getElementById('fb_why');if(w)w.textContent=r&&ok?'':!r&&!ok?'Pick a face and tick the required box to send.':!r?'Pick a face to send.':'Tick the required box to send.';
  }
  const m=document.getElementById('mf_go');if(m&&!m.classList.contains('busy'))m.disabled=!(val('mf_t')&&document.getElementById('mf_ok')?.checked);
}
function busyBtn(b,on){if(!b)return;b.disabled=on;b.classList.toggle('busy',on);if(on)b.setAttribute('aria-busy','true');else b.removeAttribute('aria-busy')}
/* send_feedback (schema-app.sql) links it to your login and limits how much can arrive. */
async function sendFeedback(p){await call('send_feedback',{p:{consent_store:true,consent_version:FEEDBACK_V,...p}})}
/* ---- theme + install ---- */
let installEvt=null;
const isStandalone=()=>matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function applyTheme(t){
  if(t==='light'||t==='dark')document.documentElement.setAttribute('data-theme',t);else document.documentElement.removeAttribute('data-theme');
  const dark=t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches);
  document.querySelector('meta[name=theme-color]')?.setAttribute('content',dark?'#15130F':'#3F7D4E');
}
const themePref=()=>{try{return localStorage.getItem('overhere_theme')||'system'}catch(e){return 'system'}};
/* ---- new plans since you last looked: tell you about ones from people you follow, or that match an alert ---- */
function newPlanPosted(a){
  if(!visible(a))return;
  const fol=S.following.includes(a.host),al=S.alerts.find(x=>matchF(a,{...x,dfrom:'',dto:''}));
  if(fol)notify(`${uname(a.host)} posted "${short(a.desc)}" for ${whenStr(a.when)}.`,{kind:'update',title:'New plan from someone you follow',tag:'Following',tone:'info',act:a.id,key:'follow:'+a.id});
  if(al)notify(`"${short(a.desc)}", ${whenStr(a.when)}, matches your alert "${al.label}".`,{kind:'update',title:'New plan for your alert',tag:'Alert',tone:'info',act:a.id,key:'alert:'+a.id});
}
function checkNewPlans(){
  const newest=Math.max(0,...S.acts.map(a=>a.created||0));
  if(!S.seenPost){S.seenPost=newest;save();return}
  const fresh=S.acts.filter(a=>a.created>S.seenPost&&a.host!=='me');
  if(!fresh.length)return;
  fresh.forEach(newPlanPosted);S.seenPost=newest;save();
}
let SENDING=[];   // messages on their way: {act, text}
function msgHtml(a,x,i){
  if(x.from==='sys')return `<div class="msg sys">${esc(x.text)}</div>`;
  const me=x.from==='me',who=me?'':`<div class="who">${esc(uname(x.from))}${x.poll||x.reported?'':`<button class="mflag" data-a="msgrep" data-id="${a.id}" data-m="${i}" title="Report message" aria-label="Report this message">${I('flag',12)}</button>`}</div>`;
  if(x.poll){
    const tot=x.poll.opts.reduce((n,o)=>n+o.v.length,0);
    return `<div class="msg poll ${me?'mine':''}">${who}<div class="pq">${I('bar-chart',14)} ${esc(x.poll.q)}</div>${x.poll.opts.map((o,j)=>{const on=o.v.includes('me'),pct=tot?Math.round(o.v.length/tot*100):0;
      return `<button class="po ${on?'on':''}" data-a="vote" data-id="${a.id}" data-m="${i}" data-o="${j}"${chatClosed(a)?' disabled':''} aria-pressed="${on}" aria-label="${esc(o.t)}: ${o.v.length} ${o.v.length===1?'vote':'votes'}"><span class="pb" style="width:${pct}%"></span><span class="pt3">${esc(o.t)}</span><span class="pn2">${o.v.length}</span></button>`}).join('')}
      <div class="small mute">${tot} ${tot===1?'vote':'votes'} · tap to vote</div></div>`;
  }
  return `<div class="msg ${me?'me':''} ${x.reported?'rep':''}">${who}${x.reported?'<i>You reported this message.</i>':esc(x.text)}</div>`;
}
function getLoc(){
  const done=(st,loc)=>{if(ui.modal?.type==='sos'){ui.modal.locState=st;if(loc)ui.modal.loc=loc;render()}};
  if(!navigator.geolocation)return done('fail');
  navigator.geolocation.getCurrentPosition(p=>done('ok',{lat:p.coords.latitude,lng:p.coords.longitude,acc:p.coords.accuracy}),()=>done('fail'),{enableHighAccuracy:true,timeout:10000,maximumAge:60000});
}
const backB=m=>m.back?`<button class="ib" data-a="close" title="Back" aria-label="Back" style="margin-left:-8px">${I('chevron-left',18)}</button>`:'';
const ageOf=dob=>{const d=new Date(dob);return isNaN(d)?'?':Math.floor((Date.now()-d)/31557600000)};
/* Date and time for a plan, like booking sites do it: a row of days (the next two weeks, then "Other" for any date)
   and a time list in 15-minute steps. Times less than an hour away are greyed out. */
const ymd=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const defaultWhen=()=>{const d=new Date(now()+864e5);d.setHours(19,0,0,0);return d.getTime()};   // tomorrow, 7 pm
function whenPicker(ts){
  const w=new Date(Math.round(ts/6e4)*6e4),day0=new Date(now());day0.setHours(0,0,0,0);
  const days=Array.from({length:14},(_,i)=>new Date(day0.getFullYear(),day0.getMonth(),day0.getDate()+i));
  const sel=ymd(w),inRow=days.some(d=>ymd(d)===sel);
  const chip=(d,i)=>`<label><input type="radio" name="f_day" value="${ymd(d)}" ${ymd(d)===sel?'checked':''}><span><small>${i===0?'Today':i===1?'Tmrw':d.toLocaleDateString('en-IN',{weekday:'short'})}</small><b>${d.getDate()}</b><small>${d.toLocaleDateString('en-IN',{month:'short'})}</small></span></label>`;
  const hm=`${String(w.getHours()).padStart(2,'0')}:${String(w.getMinutes()).padStart(2,'0')}`;
  /* the 15-minute steps, plus the plan's own time if it's between two (older plans could be at any minute) */
  const mins=[...new Set([...Array.from({length:96},(_,i)=>i*15),w.getHours()*60+w.getMinutes()])].sort((a,b)=>a-b);
  const times=mins.map(x=>{const h=Math.floor(x/60),mi=x%60,v=`${String(h).padStart(2,'0')}:${String(mi).padStart(2,'0')}`;
    return `<option value="${v}" ${v===hm?'selected':''}>${new Date(2000,0,1,h,mi).toLocaleTimeString('en-IN',{hour:'numeric',minute:'2-digit'})}</option>`}).join('');
  return `<label id="f_dayl">Date</label><div class="days" role="radiogroup" aria-labelledby="f_dayl">${days.map(chip).join('')}
    <label><input type="radio" name="f_day" value="other" ${inRow?'':'checked'}><span>${I('calendar',17)}<small>Other</small></span></label></div>
    <input id="f_date" type="date" aria-label="Pick a date" ${inRow?'hidden':''} min="${ymd(days[0])}" value="${inRow?'':sel}" style="margin-top:8px">
    <label for="f_time">Time</label><select id="f_time">${times}</select>`;
}
/* the picked date and time as a timestamp (NaN when no date is picked) */
function whenValue(){
  const d=document.querySelector('[name=f_day]:checked')?.value,day=d==='other'?val('f_date'):d,tm=val('f_time');
  return day&&tm?new Date(`${day}T${tm}`).getTime():NaN;
}
/* grey out times that have passed (or are under an hour away) on the picked day, and move off one if it's picked */
function fixTimes(){
  const sel=document.getElementById('f_time'),d=document.querySelector('[name=f_day]:checked')?.value;if(!sel)return;
  document.getElementById('f_date')?.toggleAttribute('hidden',d!=='other');
  const day=d==='other'?val('f_date'):d,min=now()+3600e3;
  for(const o of sel.options)o.disabled=!!day&&new Date(`${day}T${o.value}`).getTime()<min;
  if(sel.selectedOptions[0]?.disabled){const ok=[...sel.options].find(o=>!o.disabled);if(ok)sel.value=ok.value}
}
function profileOf(id){
  if(id==='me')return {name:S.me.name,gender:S.me.gender,age:ageOf(S.me.dob),job:S.me.job||'',bio:S.me.bio||''};
  return USERS[id]||{name:'Someone',gender:'',age:'',job:'',bio:''};
}
function av(id,cls=''){
  const n=id==='me'?(S.me?.name||'?'):(USERS[id]?.name||'?'),hues=['#3F7D4E','#8B5CF6','#10B981','#EC4899','#0EA5E9','#EAB308'];
  const me=id==='me'?' data-me':'',ph=me?S.me?.photo:USERS[id]?.photo;
  if(ph)return `<span class="av ${cls}"${me}><img src="${esc(ph)}" alt="${esc(n)}" loading="lazy" decoding="async"></span>`;
  let h=0;for(const c of n)h+=c.charCodeAt(0);
  return `<span class="av ${cls}"${me} style="background:${hues[h%hues.length]}">${esc(n[0].toUpperCase())}</span>`;
}
const catPill=(k,tint)=>{const c=CATS[k];return `<span class="cat" style="color:${c.fg}${tint?';background:'+c.bg:''}">${I(c.icon,12)}${c.label}</span>`};
const opts=(name,list,sel)=>`<div class="opts">${list.map(v=>`<label class="opt"><input type="checkbox" name="${name}" value="${esc(v)}" ${sel&&sel.includes(v)?'checked':''}>${esc(v)}</label>`).join('')}</div>`;
const many=n=>[...document.querySelectorAll(`input[name="${n}"]:checked`)].map(x=>x.value);
let toastT;
/* goes by itself (longer messages stay a little longer); the cross closes it sooner */
function toast(msg){
  const t=document.getElementById('toast'),s=document.createElement('span'),b=document.createElement('button');
  const hide=()=>{clearTimeout(toastT);t.classList.remove('show')};
  s.textContent=msg;b.type='button';b.className='tx';b.setAttribute('aria-label','Close message');b.innerHTML=I('x',16);b.onclick=hide;
  t.replaceChildren(s,b);t.classList.add('show');clearTimeout(toastT);toastT=setTimeout(hide,msg.length>70?5000:2600);
}
/* A notification for you, made by the app (reminders, alerts). The key stops the same one being made twice. */
function notify(text,o={}){
  const n={id:'tmp'+Math.random().toString(36).slice(2),text,at:now(),read:false,kind:o.kind||'update',title:o.title||'Update',tag:o.tag||'',tone:o.tone||'',act:o.act||null,check:!!o.check,safe:!!o.safe,chat:!!o.chat};
  S.notes.unshift(n);toast(text);   // the message alone: each one makes sense without its title
  if(SB)call('add_notification',{p_kind:n.kind,p_title:n.title,p_tag:n.tag,p_tone:n.tone,p_act:n.act,p_body:text,p_flags:['check','safe','chat'].filter(k=>n[k]),p_key:o.key||null},true).catch(()=>{});
}

/* ---------- domain logic ---------- */
/* visible: listed in Discover (open plans only: a full one leaves discovery). eligible: can be requested right now. */
/* the server sends plans within NEAR_KM of your home area and of the city you browse; Distance narrows that down */
function visible(a){return a.status==='open'&&a.host!=='me'&&audOK(a)&&!isBlocked(a.host)&&a.when>now()&&inView(a)}
function eligible(a){return visible(a)&&a.status==='open'&&spots(a)>0&&!S.dismissed.includes(a.id)}
/* Swipe's order (the 7 Nov spec's "algorithm"): real people's plans first, so a new post isn't buried behind the sample
   hosts' ones; then by score(): what your profile says (interests, usual availability, people you follow) plus what
   you do in the app (taste: categories you swipe right on, ask to join or save go up, ones you skip go down); then
   the soonest first. */
const isSample=id=>!!USERS[id]?.sample;
const deck=()=>S.acts.filter(a=>eligible(a)&&!myReq(a.id)&&a.when<swipeEnd()).sort((a,b)=>isSample(a.host)-isSample(b.host)||score(b)-score(a)||a.when-b.when);
/* Discover lists every upcoming plan, including the ones in Swipe.
   Plans that declined you drop out of Discover; they stay in Requests (where you can still share them). */
const feed=()=>S.acts.filter(a=>visible(a)&&!myReq(a.id)).sort((a,b)=>a.when-b.when);

/* ---------- talking to the database ---------- */
/* A plan opened from an invite link is sent even when it's further away than the plans you'd normally see. */
const inviteId=()=>(location.hash.match(/^#act=([0-9a-f-]{36})$/i)||[])[1]||null;
let INVITE=inviteId();
async function call(fn,args={},quiet){
  const {data,error}=await SB.rpc(fn,args);
  if(error){if(!quiet)toast(friendly(error));throw error}
  return data;
}
/* Edge Functions (the real face check). */
async function edge(name,body){
  const {data,error}=await SB.functions.invoke(name,{body});
  if(error){let m=error.message;try{const j=await error.context?.json();if(j?.error)m=j.error}catch(e){}throw new Error(m)}
  return data;
}
function friendly(e){
  const m=String(e?.message||e||'');
  if(/Failed to fetch|NetworkError|Load failed/i.test(m))return "Can't reach Overhere. Check your connection and try again.";
  if(/captcha/i.test(m))return "The security check didn't go through. Please try again in a minute.";
  if(/JWT|sign in again|not signed|refresh token/i.test(m))return 'Please sign in again.';
  if(/phone (signups|provider|logins?) .*disabled|unsupported phone provider/i.test(m))return "Phone sign-in isn't switched on yet. Please use email for now.";
  /* sending errors first: Supabase's "Error sending confirmation OTP to provider: Invalid ..." would otherwise read as a wrong code */
  if(/(error|fail).*send.*(sms|otp)|sms.*(fail|error)|invalid phone/i.test(m))return "We couldn't send the SMS. Check the number, or try again in a minute.";
  if(/token has expired|otp.*(expired|invalid)|invalid.*(otp|token)/i.test(m))return 'That code is wrong or has expired. Check it, or tap Resend code.';
  if(/violates|invalid input|syntax|permission denied|does not exist|schema cache/i.test(m))return 'Something there was not accepted. Please check it and try again.';
  return m&&m.length<160?m:'Something went wrong. Please try again.';
}
/* Read everything again. Several calls at once collapse into one extra read. After something you did, the page is
   always drawn again. quiet: a check in the background (the timer, a ping), which draws only if something changed. */
let busy=null,again=false,mustDraw=false,early=null;
const readState=()=>call('app_state',INVITE?{p_act:INVITE}:{},true);
function refresh(quiet=false){
  if(!quiet)mustDraw=true;
  if(busy){again=true;return busy}
  clearTimeout(soonT);   // this read covers any ping that has already arrived
  busy=(async()=>{
    const first=early;early=null;
    try{applyState(await (first||readState()));ui.err=''}
    catch(e){ui.err=friendly(e);if(!loaded)loaded=false}
    busy=null;
    if(again){again=false;return refresh(true)}
    tick();const all=mustDraw;mustDraw=false;redraw(!all);
  })();
  return busy;
}
/* Supabase Realtime: the database touches your row in `pings` when something changes for you (or for everyone). */
let soonT;
const soon=()=>{clearTimeout(soonT);soonT=setTimeout(()=>refresh(true),300)};
function listen(){
  SB.channel('pings').on('postgres_changes',{event:'*',schema:'public',table:'pings',filter:'user_id=eq.'+ME},soon)
    .on('postgres_changes',{event:'*',schema:'public',table:'pings',filter:'user_id=eq.'+EVERYONE},soon).subscribe();
}
/* Run an action, then read everything again. Returns the function's answer, or undefined if it failed (already shown). */
async function run(fn,args){
  try{const r=await call(fn,args);await refresh();return r===null?true:r}catch(e){return undefined}
}

/* Reminders and check-ins for plans you are part of, made on this device. */
function tick(){
  if(!S.me||!loaded)return false;
  let ch=false;
  S.acts.forEach(a=>{
    const mine=attended(a),left=a.when-now();
    if(a.status!=='past'&&left<=0){a.status='past';ch=true}
    /* Safety check-in when the meetup starts, and a nudge if there's no answer after 30 minutes. */
    if(mine&&a.members.length&&!a.arrive&&left<=0&&-left<3*3600e3){
      a.arrive='asked';a.arriveAt=now();ch=true;
      notify(`"${short(a.desc)}" is starting. Tap to confirm you arrived safely.`,{kind:'remind',title:'Arrived safely?',tag:'Check in',tone:'warn',act:a.id,safe:true,key:'arrive:'+a.id});
    }
    if(a.arrive==='asked'&&!a.arriveNag&&now()-a.arriveAt>=30*6e4){
      a.arriveNag=true;ch=true;
      notify(`You haven't confirmed you're OK at "${short(a.desc)}". Tap to answer or alert ${S.me.trusted?S.me.trusted.name:'your trusted contact'}.`,{kind:'remind',title:'No reply yet',tag:'Safety',tone:'bad',act:a.id,safe:true,key:'arrivenag:'+a.id});
    }
    if(a.status!=='past'&&mine&&left>0){
      if(!a.reminded&&left<=2*3600e3){
        a.reminded=a.remind24=true;ch=true;
        notify(`"${short(a.desc)}" starts at ${new Date(a.when).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}.`,{kind:'remind',title:'Activity in 2 hours',tag:'Soon',tone:'warn',act:a.id,key:'remind2:'+a.id});
      }else if(!a.remind24&&left<=24*3600e3){
        a.remind24=true;ch=true;
        notify(`"${short(a.desc)}" is ${whenStr(a.when).replace(/^(Today|Tomorrow)/,w=>w.toLowerCase())} at ${a.venue.split(',')[0]}.`,{kind:'remind',title:'Coming up',tag:'Within 24h',tone:'warn',act:a.id,key:'remind24:'+a.id});
      }
    }
    /* After the plan, the database asks: the host to record attendance when it ends (and reminds them daily), and the
       people the host marked to rate it or say what happened. */
  });
  if(ch)save();return ch;
}

/* ---------- verification: face scan and ID check ----------
   Each check is 'simulated' or 'live', set in the database (app_config face_check / id_check).
   Simulated: the database function verify_simulated records a pretend pass.
   Live face check (AWS Face Liveness, see face-scan.md):
     1. the Edge Function face-start creates a session and records that you started it
     2. face-widget.js (window.OverhereFaceWidget) films a few seconds straight to AWS, not to us
     3. the Edge Function face-result asks AWS for the result and records pass or fail.
   The browser never decides whether a check passed. */
const scripts={};
function loadScript(src){
  return scripts[src]||(scripts[src]=new Promise((ok,no)=>{
    /* before the page's own styles, so the widget's global body/html rules don't override the app's */
    const css=document.createElement('link');css.rel='stylesheet';css.href=src.replace(/\.js$/,'.css');document.head.insertBefore(css,document.head.querySelector('style'));
    const el=document.createElement('script');el.src=src;el.onload=()=>ok();el.onerror=()=>{delete scripts[src];css.remove();el.remove();no(new Error('The face check could not load. Please try again.'))};document.head.appendChild(el);
  }));
}
const CHECKS={
  async simulated(kind){await new Promise(r=>setTimeout(r,1300));return call('verify_simulated',{p_kind:kind,p_pass:true,p_consent:true},true)},
  async live(kind){
    if(kind!=='face')throw new Error('The ID check is not connected yet. Please try again later.');
    const ses=await edge('face-start',{consent:true,consent_v:2});   // 2: the wording that says a failed scan's frame is kept for review
    if(ses?.status==='review')return ses;   // out of tries: blocked until a person reviews it, no camera
    await loadScript('face-widget.js');
    if(!window.OverhereFaceWidget)throw new Error('The face check is not available yet. Please try again later.');
    await window.OverhereFaceWidget.run(document.getElementById('face_box'),ses);   // resolves once the video is analysed
    return edge('face-result',{sessionId:ses.sessionId});
  }
};
function openVerify(kind,next){
  ui.modal={type:'verify',kind,next,state:VER[kind]?.review?'flagged':VER[kind]?.wait?'wait':'idle'};render();
  /* it's 2 MB: fetched while you read the sheet, so Start doesn't have to wait for it */
  if(kind==='face'&&MODE.face==='live'&&ui.modal.state==='idle'&&twoPhotos())loadScript('face-widget.js').catch(()=>{});
}
async function scan(){
  const m=ui.modal;if(!m||m.state==='scanning')return;
  const v=VER[m.kind]||{},out=(v.attempts||0)>=(v.max||5);   // out of tries: the call only files the review, no scan
  if(!out&&!document.getElementById('v_ok')?.checked)return toast('Please tick the box to agree first');
  m.state='scanning';m.err='';render();
  try{
    const r=await (MODE[m.kind]==='live'?CHECKS.live(m.kind):CHECKS.simulated(m.kind));
    if(r?.verify)VER=r.verify;
    if(r?.status==='passed'){
      track('verify_passed',{kind:m.kind});
      const nx=m.next;ui.modal=null;toast(m.kind==='face'?'Face check passed':'ID verified');
      await refresh();if(nx)nx();return;
    }
    m.state=r?.status==='review'?'flagged':'fail';
    if(r?.message)m.err=r.message;   // live check: why it failed (not live, or not the same face as the photo)
  }catch(e){m.state='fail';m.err=friendly(e)}
  await refresh();
  if(ui.modal===m){if(VER[m.kind]?.review)m.state='flagged';else if(VER[m.kind]?.wait)m.state='wait';render()}
}
/* Browsing is open to everyone; posting and asking to join need the face check. The ID check is off for now. */
const gate=fn=>{if(S.me.face)fn();else openVerify('face',fn)};
const safetyOnce=fn=>{if(S.tips.safety1)fn();else{ui.modal={type:'safety1',next:fn};render()}};

/* ---------- swipe ---------- */
function swipe(dir){
  const a=deck()[0];if(!a)return;
  const el=document.querySelector('.card.top');
  /* the first skip asks "are you sure?" once, then never again (a request already has its own sheet) */
  if(dir==='left'&&!S.tips.swipe_left){if(el)el.style.transform='';ui.modal={type:'swipeask',dir,id:a.id};render();return}
  track('swipe',{dir});
  /* the how-to hints under the deck only show until the first swipe */
  if(!S.tips.swiped){S.tips.swiped=true;save()}
  if(dir==='right'){if(el)el.style.transform='';ui.modal={type:'confirm',id:a.id};render();return}
  if(el){el.style.transition='transform .25s';el.style.transform='translateX(-600px) rotate(-25deg)'}
  setTimeout(()=>{
    S.dismissed.push(a.id);learn(a.cat,-0.5);askMicro('swipe');save();
    if(!deck().length){ui.tab='discover';toast("You've seen everything nearby. Here's Discover.")}
    render();
  },230);
}
function bindDrag(){
  const el=document.querySelector('.card.top');if(!el)return;
  let sx=0,dx=0,down=false,dragged=false;
  const st=el.querySelector('.stamp');
  /* a tap opens the details; a drag must not */
  el.addEventListener('click',e=>{if(dragged){e.stopPropagation();dragged=false}});
  /* a new press starts fresh, so a small drag that snapped back doesn't swallow the next tap (on Share, say) */
  el.onpointerdown=e=>{dragged=false;if(e.target.closest('button'))return;down=true;sx=e.clientX;el.setPointerCapture(e.pointerId);el.style.transition='none'};
  el.onpointermove=e=>{
    if(!down)return;dx=e.clientX-sx;
    el.style.transform=`translateX(${dx}px) rotate(${dx/18}deg)`;
    st.textContent=dx>0?'REQUEST':'SKIP';st.style.color=dx>0?'#A7D7A0':'#FECACA';st.style.opacity=Math.min(Math.abs(dx)/100,1);
  };
  el.onpointerup=()=>{
    if(!down)return;down=false;el.style.transition='transform .25s';
    const d=dx;dx=0;st.style.opacity=0;dragged=Math.abs(d)>6;
    if(d>110)swipe('right');else if(d<-110)swipe('left');else el.style.transform='';
  };
}

