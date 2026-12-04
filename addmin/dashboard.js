"use strict";
const CFG=window.APP_CONFIG||{};
const REMOTE=!!(CFG.SUPABASE_URL&&CFG.SUPABASE_ANON_KEY);
const LKEY='overhere_local_data';
const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const num=n=>Number(n||0).toLocaleString('en-IN');
const sum=o=>Object.values(o||{}).reduce((a,b)=>a+Number(b||0),0);
const pct=(a,b)=>b?Math.round(a/b*100):0;
/* Friendly names for app events and quick questions. Unknown names show as-is. */
const EV={app_open:'Opened the app',tab_view:'Switched tab',swipe:'Swiped a card',request_sent:'Sent a join request',request_withdrawn:'Withdrew a request',left_activity:'Left an activity',
  post_created:'Posted a plan',activity_edited:'Edited a plan',rating_submitted:'Rated a meetup',report_sent:'Sent a report',block:'Blocked someone',share_opened:'Opened share / invite',
  follow:'Followed a host',unfollow:'Unfollowed a host',filter:'Used a filter',sort:'Changed sort',map_view:'Opened the map',alert_saved:'Saved an alert',chat_message:'Sent a chat message',
  chat_mute:'Muted a chat',poll_created:'Created a poll',poll_vote:'Voted in a poll',sos_opened:'Opened SOS',safe_checkin:'Confirmed arrived safely',micro_feedback:'Answered a quick question',
  micro_dismissed:'Skipped a quick question',onboarding_done:'Finished sign-up in the app',theme:'Changed appearance',pwa_install:'Install prompt answered',
  account_created:'Created an account',profile_created:'Created a profile',verify_passed:'Passed a face or ID check',signed_out:'Signed out',activity_cancelled:'Cancelled a plan',
  feedback_opened:'Opened the feedback form',feedback_sent:'Sent feedback from the app',feedback_card_dismissed:'Said "not now" to the feedback card',micro_why_sent:'Said why after a quick question'};
const MICRO={swipe:'Swiping to find plans',request:'Asking to join',post:'Posting a plan',rating:'Rating a meetup'};
/* Where feedback came from (feedback.source); rows from before that column are from the landing page. */
const SRC={landing:'Landing page form','app:header':'App: Feedback button','app:beta':'App: Beta tag','app:profile':'App: Profile screen','app:card':'App: card in the feed','app:meetup':'App: after rating a meetup'};
const srcName=k=>SRC[k]||(k.startsWith('micro:')?'Why, after quick question: '+(MICRO[k.slice(6)]||k.slice(6)).toLowerCase():k);
let PASS='',last=null;

async function fetchStats(){
  if(!REMOTE)return localStats();
  const h={apikey:CFG.SUPABASE_ANON_KEY,'Content-Type':'application/json'};
  if(CFG.SUPABASE_ANON_KEY.startsWith('eyJ'))h.Authorization='Bearer '+CFG.SUPABASE_ANON_KEY;
  let r;
  try{r=await fetch(CFG.SUPABASE_URL.replace(/\/+$/,'').replace(/\/rest\/v1$/,'')+'/rest/v1/rpc/admin_stats',{method:'POST',headers:h,body:JSON.stringify({pass:PASS})})}
  catch(e){throw new Error("Couldn't reach Supabase. Check your internet connection and try again.")}
  if(r.ok){const j=await r.json();if(j&&j.error)throw new Error(/wrong password/i.test(j.error)?'Wrong password.':j.error);return j}
  const t=await r.text();
  if(/wrong password/i.test(t))throw new Error('Wrong password.');
  if(r.status===404||/admin_stats|could not find/i.test(t))throw new Error('The dashboard is not set up in Supabase yet. Run the "Added later" part of schema.sql in the SQL editor, then set your password (see the comments in that file).');
  throw new Error('Could not load ('+r.status+'). Try again.');
}
/* Human review: people who used all 5 tries at a face or ID check. Returns null if schema-app.sql has not been run yet. */
const BASE=(CFG.SUPABASE_URL||'').replace(/\/+$/,'').replace(/\/rest\/v1$/,'');
async function rpc(fn,body){
  const h={apikey:CFG.SUPABASE_ANON_KEY,'Content-Type':'application/json'};
  if(CFG.SUPABASE_ANON_KEY.startsWith('eyJ'))h.Authorization='Bearer '+CFG.SUPABASE_ANON_KEY;
  const r=await fetch(BASE+'/rest/v1/rpc/'+fn,{method:'POST',headers:h,body:JSON.stringify(body)});
  const t=await r.text();
  if(!r.ok)throw new Error(/"message":"([^"]+)"/.exec(t)?.[1]||'Could not load ('+r.status+')');
  const j=t?JSON.parse(t):null;
  if(j&&j.error)throw new Error(j.error);   // wrong password or locked: the database answers {error}
  return j;
}
async function fetchReviews(){if(!REMOTE)return null;try{return await rpc('admin_reviews',{pass:PASS})}catch(e){return null}}
/* The face-review Edge Function: frames from failed face scans (private, signed links for an hour), and decisions,
   which also delete that person's frames. The password is checked by the database, as for rpc(). */
/* FACE_REVIEW_FN: off until the face-review Edge Function is deployed on live. While off, there are no scan frames
   and face decisions go straight to the database (admin_decide_review), as before. */
const FACE_REVIEW_FN=false;
async function faceReview(body){
  const h={apikey:CFG.SUPABASE_ANON_KEY,'Content-Type':'application/json'};
  if(CFG.SUPABASE_ANON_KEY.startsWith('eyJ'))h.Authorization='Bearer '+CFG.SUPABASE_ANON_KEY;
  const r=await fetch(BASE+'/functions/v1/face-review',{method:'POST',headers:h,body:JSON.stringify({pass:PASS,...body})});
  const j=await r.json().catch(()=>({}));
  if(!r.ok||j.error)throw new Error(j.error||'Could not reach the face-review function ('+r.status+')');
  return j;
}
async function fetchFrames(rv){if(!FACE_REVIEW_FN||!rv||!rv.some(x=>x.kind==='face'))return {};try{return (await faceReview({action:'frames'})).frames||{}}catch(e){console.warn(e);return null}}
const SIGNED=/^https:\/\/[a-z0-9-]+\.supabase\.co\/storage\/v1\/object\/sign\/face-review\//;
const when=ms=>new Date(ms).toLocaleString([], {day:'numeric',month:'short',hour:'numeric',minute:'2-digit'});
function reviewPanel(rv,fr){
  if(!rv)return '';
  const KIND={face:'Face check',kyc:'ID check'};
  return panel('Needs human review',rv.length?rv.length+' waiting':'nobody waiting',rv.length?`<p class="small mute">These people used up their tries at a check twice: 5 tries, a quiet 1-hour wait (they are only told 'a few hours'), then 5 more. Each time after that, the check is paused for 24 hours; after that they get 5 new tries, but they stay here until you decide. Tries include cancelled or broken scans; the best score is the provider's confidence (0–100, 80 passes) that it was a live person. For a face check, the first two pictures are their profile photos (what their face had to match), and the smaller ones are frames from their failed scans: compare them. Approve if you are sure it is the same real person, or ask them to try again (they get 5 new tries straight away). Deciding deletes the scan frames. People may also email admin@overhere.social about it.</p>${fr===null?'<div class="err">The scan frames could not load. Is the face-review Edge Function deployed?</div>':''}`
    +rv.map(x=>`<div class="rv">${x.kind==='face'?[x.photo,x.photo2].map((ph,i)=>/^[0-9a-f-]{36}\/[0-9a-z]{16}\.jpg$/.test(ph||'')?`<img class="rvp" src="${esc(BASE+'/storage/v1/object/public/avatars/'+ph)}" alt="Photo ${i+1} of ${esc(x.name)}" width="56" height="56">`:`<span class="rvp none" title="No photo ${i+1}">?</span>`).join(''):''}${x.kind==='face'?((fr&&fr[x.user])||[]).filter(f=>SIGNED.test(f.url)).map(f=>`<a href="${esc(f.url)}" target="_blank" rel="noopener" title="Failed scan, ${esc(when(f.at))}"><img class="rvf" src="${esc(f.url)}" alt="Frame from a failed scan by ${esc(x.name)}, ${esc(when(f.at))}" width="44" height="44"></a>`).join(''):''}<span class="who"><b>${esc(x.name)}</b> · ${esc(KIND[x.kind]||x.kind)} · since ${esc(when(x.since))}${x.attempts!=null?` · ${+x.attempts} tries, ${+x.fails} failed${x.best!=null?`, best score ${Math.round(x.best)}`:''}`:''}${x.rounds>1?` · used up their tries ${+x.rounds} times`:''} · ${x.until?`paused until ${esc(when(x.until))}`:'can try again now'}</span>
      <button class="btn sec" data-rv="${esc(x.user)}" data-k="${esc(x.kind)}" data-ok="0">Ask to try again</button><button class="btn" data-rv="${esc(x.user)}" data-k="${esc(x.kind)}" data-ok="1">Approve</button></div>`).join('')
    :'<p class="empty">No one is waiting for review.</p>')+'<div style="height:16px"></div>';
}

/* Reports from people in the app (admin_reports in schema-app.sql): the open ones grouped by the person reported (or
   the plan, for a check-in that went wrong), with one decision for the group; who is suspended; the last decisions.
   Null when schema-app.sql has not been re-run yet. Each new report is also emailed to the team (_report_email). */
async function fetchReports(){if(!REMOTE)return null;try{return await rpc('admin_reports',{pass:PASS})}catch(e){return null}}
const URGENT=['Made me feel unsafe','Check-in: something went wrong'];
const OUTCOME={dismissed:'dismissed',warned:'warned',suspended:'suspended'};
const avatar=(ph,name)=>/^[0-9a-f-]{36}\/[0-9a-z]{16}\.jpg$/.test(ph||'')?`<img class="rvp" src="${esc(BASE+'/storage/v1/object/public/avatars/'+ph)}" alt="${esc(name)}" width="56" height="56">`:`<span class="rvp none" aria-hidden="true">${esc((name||'?')[0])}</span>`;
/* What each report is about, from its reason and what it points at: a label on each one and the filters. */
const KIND={message:'Message',profile:'Person',plan:'Plan',checkin:'Check-in',removed:'Removed by host',left:'Left the plan',noshow:'No-show'};
const kindOf=r=>r.reason.startsWith('Removed: ')?'removed':r.reason.startsWith('Check-in:')?'checkin':r.reason.startsWith('Opted out')?'left'
  :/no-show/i.test(r.reason)?'noshow':r.msg!=null||r.msg_text!=null?'message':r.target?'profile':'plan';
const FILTERS=[['all','All'],['urgent','Urgent'],['message','Messages'],['profile','People'],['plan','Plans']];
const SORTS=[['urgent','Most urgent first'],['oldest','Oldest waiting'],['most','Most reports']];
let RF='all',RS='urgent';   // the Reports filter and sort, kept while the dashboard reloads
const waited=ms=>{const m=(Date.now()-ms)/6e4,d=Math.round(m/1440);return m<60?`${Math.max(1,Math.round(m))} min`:m<1440?`${Math.round(m/60)} h`:`${d} day${d>1?'s':''}`};
function reportsPanel(rp){
  if(!rp)return '';
  const groups=new Map();
  (rp.open||[]).forEach(r=>{const k=r.target||'act:'+r.act;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(r)});
  const gs=[...groups.values()];
  const past=p=>{const e=Object.entries(p||{}).map(([k,v])=>`${OUTCOME[k]||k} ${+v}×`);return e.length?` · before: ${esc(e.join(', '))}`:''};
  const count={all:gs.length,urgent:0,message:0,profile:0,plan:0};
  const open=gs.map((rs,i)=>{
    const f=rs[0],person=!!f.target,urgent=rs.some(r=>URGENT.includes(r.reason));
    const kinds=new Set(rs.map(kindOf)),who=new Set(rs.map(r=>r.reporter||r.id)).size,since=Math.min(...rs.map(r=>r.at));
    /* which filters this box shows under */
    const tags=['all',urgent&&'urgent',kinds.has('message')&&'message',person&&'profile',!person&&'plan'].filter(Boolean);
    tags.slice(1).forEach(t=>count[t]++);
    return `<div class="rg${urgent?' urgent':''}" data-f="${tags.join(' ')}" data-u="${urgent?1:0}" data-who="${who}" data-n="${rs.length}" data-at="${since}">
      <div class="rv">${person?avatar(f.photo,f.target_name):''}<span class="who"><b>${esc(person?f.target_name:'A plan: '+(f.plan||'(gone)'))}</b>${urgent?' <span class="tagu">Urgent</span>':''}${f.suspended?' <span class="tagu">Suspended</span>':''}<br><span class="small mute">${rs.length} report${rs.length>1?'s':''} from ${who} ${who>1?'people':'person'} · waiting ${esc(waited(since))}${person?past(f.past):''}</span></span></div>
      <ul class="rl">${rs.map((r,j)=>{
        /* one chat button per plan in a box: several reports from the same chat share it */
        const k=kindOf(r),chat=r.act&&rs.findIndex(x=>x.act===r.act)<j?'':r.act?(r.chat_n?`Show group chat (${+r.chat_n} message${r.chat_n>1?'s':''})`:''):(person&&r.reporter?'Show group chats they were both in':'');
        return `<li><span class="rk">${esc(KIND[k])}</span> <b>${esc(r.reason.replace(/^(Removed|Check-in|Opted out): /,''))}</b> <span class="small mute">· ${esc(when(r.at))} · from ${esc(r.reporter_name||'someone')}${r.plan&&person?` · plan: ${esc(r.plan)}`:''}</span>${r.msg_text?`<div class="rq">“${esc(r.msg_text)}”</div>`:''}${r.note?`<div class="rn">${esc(r.note)}</div>`:''}${chat?`<div><button class="btn sec rcb" data-chat="${esc(r.id)}" data-label="${esc(chat)}" aria-expanded="false" aria-controls="ch-${esc(r.id)}">${esc(chat)}</button></div><div class="chats" id="ch-${esc(r.id)}" hidden></div>`:''}</li>`;
      }).join('')}</ul>
      <label for="rpn${i}">${person?'Note (shown to them if you warn or suspend)':'Note (only for the team)'}</label>
      <textarea id="rpn${i}" class="rpn" maxlength="300" rows="2" placeholder="${person?'e.g. Messages to other members must stay respectful.':'What you found'}"></textarea>
      <div class="ra" data-ids="${esc(rs.map(r=>r.id).join(','))}" data-n="rpn${i}" data-who="${esc(person?f.target_name:'this plan')}">
        <button class="btn sec" data-ra="dismissed">${person?'Dismiss':'Mark reviewed'}</button>${person?`<button class="btn warnb" data-ra="warned">Warn</button>${f.suspended?'':'<button class="btn badb" data-ra="suspended">Suspend</button>'}`:''}</div></div>`;
  }).join('');
  /* filters (with how many each shows) and the sort; they only show, hide and order the boxes, so a note being typed
     or an open chat stays as it is */
  const bar=gs.length>1?`<div class="rbar"><div class="rf" role="group" aria-label="Show">${FILTERS.map(([k,l])=>`<button type="button" class="chipb" data-rf="${k}" aria-pressed="${RF===k}"${count[k]?'':' disabled'}>${l} <span class="mute">${count[k]}</span></button>`).join('')}</div>
    <label class="small rsl">Sort <select id="rsort" class="rsel">${SORTS.map(([k,l])=>`<option value="${k}"${RS===k?' selected':''}>${l}</option>`).join('')}</select></label></div>`:'';
  const sus=(rp.suspended||[]).map(p=>`<div class="rv">${avatar(p.photo,p.name)}<span class="who"><b>${esc(p.name)}</b> · since ${esc(when(p.since))}${p.note?`<br><span class="small mute">${esc(p.note)}</span>`:''}</span><button class="btn sec" data-lift="${esc(p.user)}" data-who="${esc(p.name)}">Lift suspension</button></div>`).join('');
  const done=(rp.handled||[]).map(h=>[when(h.at),h.target_name||('Plan: '+(h.plan||'?')),h.reason,OUTCOME[h.status]||h.status,h.note||'']);
  return panel('Reports',gs.length?`${gs.length} to review`:'nothing to review',
    `<p class="small mute">Reports people sent about someone's profile, a chat message or a meetup. Each one is also emailed to the team. Open the group chat to see what led up to a report: the reported message is marked in red and the reported person's messages are tinted. <b>Dismiss</b> closes them with no action. <b>Warn</b> sends the person a notice in Updates with your note. <b>Suspend</b> stops them posting, asking to join and sending messages, and hides their upcoming plans from new people; nothing of theirs is deleted, and you can lift it below. The people who reported get a thank-you that doesn't say what you decided.</p>`
    +(gs.length?bar+`<div id="rgs">${open}</div><p class="empty" id="rnone" hidden>Nothing here with this filter.</p>`:'<p class="empty">No open reports.</p>')
    +(sus?`<h3 class="rh">Suspended</h3>${sus}`:'')
    +(done.length?`<details><summary>Last ${done.length>1?done.length+' decisions':'decision'}</summary><table><thead><tr>${['When','About','Reason','Decision','Note'].map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${done.map(r=>`<tr>${r.map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`:''))+'<div style="height:16px"></div>';
}
/* Show the boxes the filter asks for, in the order the sort asks for. Most urgent: urgent reasons first, then more
   different people reporting, then waiting longest. */
function arrangeReports(){
  const box=$('#rgs');if(!box)return;
  const gs=[...box.children],n=g=>+g.dataset.n,at=g=>+g.dataset.at,u=g=>+g.dataset.u,who=g=>+g.dataset.who;
  gs.sort(RS==='oldest'?(a,b)=>at(a)-at(b):RS==='most'?(a,b)=>n(b)-n(a)||at(a)-at(b):(a,b)=>u(b)-u(a)||who(b)-who(a)||at(a)-at(b));
  gs.forEach(g=>{g.hidden=!g.dataset.f.split(' ').includes(RF);box.appendChild(g)});
  $('#rnone').hidden=gs.some(g=>!g.hidden);
  document.querySelectorAll('[data-rf]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.rf===RF)));
}
/* A report's group chat (admin_report_chat), loaded the first time it's opened: every message with who sent it and
   when, the reported one marked, the reported person's tinted, and a switch to show only theirs. */
function chatHtml(j){
  if(j.error)return `<div class="err">${esc(j.error)}</div>`;
  if(!j.chats?.length)return '<p class="small mute">No group chat to show: they were never in a plan together, or it was deleted.</p>';
  return j.chats.map(c=>{
    const ms=c.msgs||[],theirs=ms.filter(m=>m.target).length;
    return `<div class="chat"><div class="chh"><b>${esc(c.plan)}</b> <span class="small mute">· ${esc(when(c.plan_at))} · hosted by ${esc(c.host)} · ${ms.length} message${ms.length===1?'':'s'}</span>
      ${theirs?`<label class="small only"><input type="checkbox" data-only> Only their messages (${theirs})</label>`:''}</div>
      <div class="cl" tabindex="0" aria-label="Group chat for ${esc(c.plan)}">${ms.length?ms.map(m=>m.sys
        ?`<div class="cm sys">${esc(m.body)} · ${esc(when(m.at))}</div>`
        :`<div class="cm${m.target?' tg':''}${m.reported?' rep':''}"><span class="cn">${esc(m.name||'Deleted account')}</span> <span class="small mute">${esc(when(m.at))}</span>${m.reported?' <span class="tagu">Reported</span>':''}<div>${esc(m.body)}</div>${m.poll?`<div class="small mute">Poll: ${esc(m.poll.q)} (${esc((m.poll.opts||[]).map(o=>o&&o.t!=null?o.t:o).join(' / '))})</div>`:''}</div>`).join(''):'<p class="small mute">No messages.</p>'}</div></div>`;
  }).join('');
}
function wireReports(){
  document.querySelectorAll('[data-rf]').forEach(b=>b.onclick=()=>{RF=b.dataset.rf;arrangeReports()});
  const so=$('#rsort');if(so)so.onchange=()=>{RS=so.value;arrangeReports()};
  arrangeReports();
  document.querySelectorAll('[data-chat]').forEach(b=>b.onclick=async()=>{
    const box=$('#ch-'+b.dataset.chat),opening=box.hidden;
    box.hidden=!opening;b.setAttribute('aria-expanded',String(opening));
    b.textContent=opening?'Hide group chat':b.dataset.label;
    if(!opening||box.dataset.done)return;
    box.innerHTML='<p class="small mute">Loading the chat…</p>';
    let j;try{j=await rpc('admin_report_chat',{pass:PASS,p_report:b.dataset.chat})}catch(e){j={error:e.message}}
    box.innerHTML=chatHtml(j);if(!j.error)box.dataset.done='1';
    /* open at the reported message, with a few lines of what came before it showing; otherwise at the end */
    box.querySelectorAll('.cl').forEach(cl=>{const r=cl.querySelector('.rep');cl.scrollTop=r?Math.max(0,r.offsetTop-cl.offsetTop-90):cl.scrollHeight});
    box.querySelectorAll('[data-only]').forEach(x=>x.onchange=()=>x.closest('.chat').querySelector('.cl').classList.toggle('only',x.checked));
  });
}

/* Same totals, worked out from data saved in this browser when Supabase is not connected. */
function localStats(){
  let all={};try{all=JSON.parse(localStorage.getItem(LKEY)||'{}')}catch(e){}
  const P=all.participants||[],F=all.feedback||[],E=all.events||[],R=F.filter(f=>f.rating);
  const cnt=(arr,f)=>arr.reduce((o,x)=>{[].concat(f(x)).forEach(k=>{if(k!=null&&k!=='')o[k]=(o[k]||0)+1});return o},{});
  const micro={};E.filter(e=>e.name==='micro_feedback'&&/^[1-4]$/.test(String(e.props?.score))).forEach(e=>{const m=micro[e.props.moment]=micro[e.props.moment]||{s:0,n:0};m.s+=+e.props.score;m.n++});
  return {participants:P.length,by_gender:cnt(P,p=>p.gender),by_hood:cnt(P,p=>p.neighborhood),by_interest:cnt(P,p=>p.interests||[]),signups_by_day:{},
    feedback:F.length,rated:R.length,avg_rating:R.length?R.reduce((a,f)=>a+f.rating,0)/R.length:null,rating_dist:cnt(R,f=>f.rating),
    would_use:cnt(F.filter(f=>!String(f.source||'').startsWith('micro:')),f=>f.would_use||'No answer'),by_source:cnt(F,f=>f.source||'landing'),
    quotes:F.filter(f=>f.consent_quote&&(f.liked||f.improve)).slice(-30).reverse(),events:cnt(E,e=>e.name),
    micro:Object.fromEntries(Object.entries(micro).map(([k,v])=>[k,{avg:v.s/v.n,n:v.n}])),tried:new Set(E.map(e=>e.participant_id).filter(Boolean)).size,sessions_30d:new Set(E.map(e=>e.session_id)).size};
}

/* The waitlist (overhere.social/waitlist): everyone who filled in the form, newest first, and a CSV of what the filter
   shows. Confirmed: they clicked "Confirm my place" in their email. Null when schema-app.sql has not been re-run yet. */
async function fetchWaitlist(){if(!REMOTE)return null;try{return await rpc('admin_waitlist',{pass:PASS})}catch(e){return null}}
const WSRC={instagram:'Instagram',linkedin:'LinkedIn',reddit:'Reddit',threads:'Threads',friend:'A friend',other:'Other'};
const WF=[['yes','Confirmed'],['no','Not confirmed yet'],['all','All']],WMAX=50;
let WL=[],WK='yes',WALL=false;
const wlRows=()=>WL.filter(r=>WK==='all'||!!r.confirmed===(WK==='yes'));
const ist=ms=>ms?new Date(ms).toLocaleString('sv-SE',{timeZone:'Asia/Kolkata'}).slice(0,16):'';
function waitlistPanel(wl){
  if(!wl)return '';
  WL=wl;
  return panel('Waitlist',`${num(wl.filter(r=>r.confirmed).length)} confirmed`,'<div id="wl"></div>')+'<div style="height:16px"></div>';
}
function drawWaitlist(){
  const box=$('#wl');if(!box)return;
  const rows=wlRows(),ok=WL.filter(r=>r.confirmed).length,n={yes:ok,no:WL.length-ok,all:WL.length},some=WALL?rows:rows.slice(0,WMAX);
  box.innerHTML=`<div class="rbar"><div class="rf" role="group" aria-label="Show">${WF.map(([k,l])=>`<button type="button" class="chipb" data-wf="${k}" aria-pressed="${WK===k}">${l} <span class="mute">${num(n[k])}</span></button>`).join('')}</div>
    <button type="button" class="btn sec" id="wcsv"${rows.length?'':' disabled'}>Export CSV</button></div>`
    +(rows.length?`<div class="wt" tabindex="0" role="region" aria-label="Waitlist"><table><thead><tr>${['Name','Email','City','Area','Heard from','Signed up','Confirmed'].map(h=>`<th>${h}</th>`).join('')}</tr></thead><tbody>${some.map(r=>`<tr>${[r.first_name,r.email,r.city,r.area||'–',WSRC[r.source]||'–',when(r.at),r.confirmed?when(r.confirmed):'Not yet'].map(c=>`<td>${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`
      +(some.length<rows.length?`<p style="margin:12px 0 0"><button type="button" class="btn sec" id="wall">Show all ${num(rows.length)}</button></p>`:''):'<p class="empty">Nobody here yet.</p>');
  box.querySelectorAll('[data-wf]').forEach(b=>b.onclick=()=>{WK=b.dataset.wf;WALL=false;drawWaitlist();$(`[data-wf="${WK}"]`).focus()});
  $('#wcsv').onclick=exportWaitlist;
  const a=$('#wall');if(a)a.onclick=()=>{WALL=true;drawWaitlist()};
}
/* People typed these values into a public form, so one that a spreadsheet would run as a formula gets a ' in front. The
   first character (a BOM) makes Excel read names in Hindi and other scripts properly. */
function exportWaitlist(){
  const cell=v=>{const s=String(v??'');return '"'+(/^[=+\-@\t\r]/.test(s)?"'":'')+s.replace(/"/g,'""')+'"'},yn=v=>v?'Yes':'No';
  const lines=[['First name','Email','City','Area','Heard from','18 or older','Agreed to Privacy Policy','Confirmed','Signed up (IST)','Confirmed at (IST)'],
    ...wlRows().map(r=>[r.first_name,r.email,r.city,r.area,WSRC[r.source],yn(r.age_ok),yn(r.privacy_ok),yn(r.confirmed),ist(r.at),ist(r.confirmed)])];
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob(['\ufeff'+lines.map(l=>l.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
  a.download=`overhere-waitlist-${{yes:'confirmed',no:'not-confirmed',all:'all'}[WK]}-${ist(Date.now()).slice(0,10)}.csv`;
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);
}

/* ---------- chart pieces (single series each, so no legend; the title names it) ---------- */
function bars(entries,{fmt=v=>num(v),tip=(l,v)=>`${l}: ${fmt(v)}`,max}={}){
  if(!entries.length)return '<p class="empty">No data yet.</p>';
  const m=max||Math.max(...entries.map(e=>e[1]),1);
  return `<div class="rows">${entries.map(([l,v])=>`<div class="row"><span class="lab" title="${esc(l)}">${esc(l)}</span><span class="track"><span class="fill${v>0?'':' zero'}" tabindex="0" data-tip="${esc(tip(l,v))}" style="width:calc(${Math.max(0,v)/m*100}% - 60px)"></span><span class="val">${fmt(v)}</span></span></div>`).join('')}</div>`;
}
const table=(head,rows)=>`<details><summary>Show as table</summary><table><thead><tr>${head.map((h,i)=>`<th class="${i?'n':''}">${esc(h)}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr>${r.map((c,i)=>`<td class="${i?'n':''}">${esc(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></details>`;
const panel=(title,sub,body)=>`<section class="panel"><div class="ph"><h2>${title}</h2>${sub?`<span class="mute">${sub}</span>`:''}</div>${body}</section>`;
const sorted=o=>Object.entries(o||{}).map(([k,v])=>[k,Number(v)]).sort((a,b)=>b[1]-a[1]);
function niceMax(v){if(v<=4)return 4;const p=Math.pow(10,Math.floor(Math.log10(v))),n=v/p;return (n<=2?2:n<=5?5:10)*p}
function dayChart(byDay){
  const days=[];for(let i=29;i>=0;i--){const d=new Date(Date.now()-i*864e5);days.push(d.toLocaleDateString('en-CA',{timeZone:'Asia/Kolkata'}))}
  const vals=days.map(d=>Number(byDay?.[d]||0)),top=niceMax(Math.max(...vals,1)),lab=d=>new Date(d+'T12:00:00').toLocaleDateString([], {day:'numeric',month:'short'});
  if(!sum(byDay))return '<p class="empty">No sign-ups in the last 30 days'+(REMOTE?'':' (sign-up dates are not kept in local mode)')+'.</p>';
  return `<div class="cols"><span class="gl" style="top:0"></span><span class="gl" style="top:50%"></span><span class="yt" style="top:0">${num(top)}</span><span class="yt" style="top:50%">${num(top/2)}</span><span class="yt" style="top:100%">0</span>
    ${days.map((d,i)=>`<span class="col" tabindex="0" data-tip="${esc(lab(d))}: ${vals[i]} sign-up${vals[i]===1?'':'s'}"><i style="height:${vals[i]/top*100}%"></i></span>`).join('')}</div>
    <div class="xt"><span>${lab(days[0])}</span><span>${lab(days[15])}</span><span>Today</span></div>`
    +table(['Day','Sign-ups'],days.map((d,i)=>[lab(d),vals[i]]).filter(r=>r[1]));
}

function view(st,rv,fr,rp,wl){
  last=new Date();
  const P=Number(st.participants||0),T=Number(st.tried||0),F=Number(st.feedback||0),wu=st.would_use||{},wuN=sum(wu);
  const avg=st.avg_rating==null?null:Number(st.avg_rating),rated=st.rated==null?F:Number(st.rated);   // rated: the dashboard from before schema-app.sql was re-run
  const srcs=sorted(st.by_source).map(([k,v])=>[srcName(k),v]);
  const EVs=sorted(st.events).map(([k,v])=>[EV[k]||k,v]);
  const micro=Object.entries(st.micro||{}).map(([k,v])=>[MICRO[k]||k,Number(v.avg),Number(v.n)]).sort((a,b)=>b[1]-a[1]);
  const funnel=[['Signed up',P],['Posted or joined a plan',T],['Gave feedback',F]];
  const city=sorted(st.by_city||st.by_hood);   // by_hood: the dashboard from before schema-app.sql was re-run
  const rating=[5,4,3,2,1].map(n=>[`${n} star${n>1?'s':''}`,Number(st.rating_dist?.[n]||0)]);
  const would=['Yes','Maybe','No','No answer'].filter(k=>wu[k]!=null).map(k=>[k,Number(wu[k])]);
  $('#main').innerHTML=`${REMOTE?'':'<div class="note">Supabase is not connected, so this shows data saved in this browser only.</div>'}
  <div class="top"><div><h1>How the beta is going</h1><p class="small mute" style="margin:0">The charts are totals only: no names or emails. Feedback text appears only where people agreed to be quoted. Updated ${last.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}.</p></div>
    <div style="display:flex;gap:8px"><button class="btn sec" id="refresh">Refresh</button>${REMOTE?'<button class="btn sec" id="lock">Lock</button>':''}</div></div>
  ${reportsPanel(rp)}
  ${reviewPanel(rv,fr)}
  ${waitlistPanel(wl)}
  <div class="kpis">
    <div class="panel kpi hero"><div class="l">Sign-ups</div><div class="v">${num(P)}</div><div class="s">${num(st.sessions_30d||0)} app sessions in the last 30 days</div></div>
    <div class="panel kpi"><div class="l">Posted or joined a plan</div><div class="v">${num(T)}</div><div class="s">${P?pct(T,P)+'% of sign-ups':'–'}</div></div>
    <div class="panel kpi"><div class="l">Feedback responses</div><div class="v">${num(F)}</div><div class="s">${P?pct(F,P)+'% of sign-ups':'–'}</div></div>
    <div class="panel kpi"><div class="l">Average rating</div><div class="v">${avg==null?'–':avg.toFixed(1)+' / 5'}</div><div class="s">${rated?'from '+num(rated)+' responses':'no ratings yet'}</div></div>
    <div class="panel kpi"><div class="l">Would use it</div><div class="v">${wuN?pct(wu.Yes||0,wuN)+'%':'–'}</div><div class="s">${wuN?`said Yes (${num(wu.Maybe||0)} maybe)`:'no answers yet'}</div></div>
  </div>
  <div class="grid two">
    ${panel('From sign-up to feedback','people',bars(funnel,{max:Math.max(P,1),tip:(l,v)=>`${l}: ${num(v)}${P?' ('+pct(v,P)+'% of sign-ups)':''}`})+table(['Step','People'],funnel))}
    ${panel('Sign-ups per day','last 30 days',dayChart(st.signups_by_day))}
  </div>
  <div class="grid">
    ${panel('Gender','sign-ups',bars(sorted(st.by_gender))+table(['Gender','Sign-ups'],sorted(st.by_gender)))}
    ${panel('City','sign-ups, by home area',bars(city)+table(['City','Sign-ups'],city))}
    ${panel('Interests','people who picked each',bars(sorted(st.by_interest))+table(['Interest','People'],sorted(st.by_interest)))}
    ${panel('Ratings','feedback responses',bars(rating)+table(['Rating','Responses'],rating))}
    ${panel('Would you use this in your city?','responses',bars(would)+table(['Answer','Responses'],would))}
    ${panel('Where feedback comes from','responses, by the way people got to the form',srcs.length?bars(srcs)+table(['Where','Responses'],srcs):'<p class="empty">No feedback yet.</p>')}
    ${panel('Quick questions in the app','average ease, 1 to 4',micro.length?bars(micro.map(([l,a])=>[l,a]),{max:4,fmt:v=>v.toFixed(1),tip:(l,v)=>`${l}: ${v.toFixed(1)} of 4 (${micro.find(m=>m[0]===l)[2]} answers)`})+table(['Moment','Average (1-4)','Answers'],micro.map(([l,a,n])=>[l,a.toFixed(2),n])):'<p class="empty">No answers yet.</p>')}
  </div>
  ${panel('What testers do in the app','times each action happened',bars(EVs.slice(0,20))+(EVs.length>20?`<p class="small mute" style="margin-top:8px">Showing the top 20 of ${EVs.length} actions. The table has all of them.</p>`:'')+table(['Action','Times'],EVs))}
  <div style="height:16px"></div>
  ${panel('What people said','only people who agreed to be quoted',(st.quotes||[]).length?`<div class="quotes">${st.quotes.map(q=>`<div class="q"><div class="st">${q.rating?'★'.repeat(q.rating)+'☆'.repeat(5-q.rating):'After a quick question'} · ${q.at?new Date(q.at).toLocaleDateString([], {day:'numeric',month:'short'}):''}</div>${q.liked?`<p><b>Liked:</b> ${esc(q.liked)}</p>`:''}${q.improve?`<p style="margin:0"><b>Missing or confusing:</b> ${esc(q.improve)}</p>`:''}</div>`).join('')}</div>`:'<p class="empty">No quotable feedback yet.</p>')}`;
  $('#refresh').onclick=load;
  document.querySelectorAll('[data-rv]').forEach(b=>b.onclick=async()=>{
    b.disabled=true;
    try{
      const ok=b.dataset.ok==='1';
      /* a face decision goes through face-review so the scan frames are deleted with it */
      if(b.dataset.k==='face'&&FACE_REVIEW_FN)await faceReview({action:'decide',user:b.dataset.rv,kind:'face',approve:ok});
      else await rpc('admin_decide_review',{pass:PASS,p_user:b.dataset.rv,p_kind:b.dataset.k,p_approve:ok});
      load();
    }
    catch(e){b.disabled=false;alert(e.message)}
  });
  /* a decision on a group of reports; Warn and Suspend ask first, since the person is told */
  document.querySelectorAll('[data-ra]').forEach(b=>b.onclick=async()=>{
    const box=b.closest('.ra'),act=b.dataset.ra,note=($('#'+box.dataset.n)?.value||'').trim();
    if(act!=='dismissed'&&!confirm(`${act==='warned'?'Warn':'Suspend'} ${box.dataset.who}? They get a notice${note?' with your note':''}.`))return;
    box.querySelectorAll('button').forEach(x=>x.disabled=true);
    try{await rpc('admin_act_report',{pass:PASS,p_reports:box.dataset.ids.split(','),p_action:act,p_note:note});load()}
    catch(e){box.querySelectorAll('button').forEach(x=>x.disabled=false);alert(e.message)}
  });
  document.querySelectorAll('[data-lift]').forEach(b=>b.onclick=async()=>{
    if(!confirm(`Lift ${b.dataset.who}'s suspension? They get a notice that they can use Overhere again.`))return;
    b.disabled=true;
    try{await rpc('admin_lift_suspension',{pass:PASS,p_user:b.dataset.lift});load()}
    catch(e){b.disabled=false;alert(e.message)}
  });
  wireReports();drawWaitlist();
  const lk=$('#lock');if(lk)lk.onclick=()=>{PASS='';login()};
}
function login(err){
  $('#main').innerHTML=`<div class="panel login"><h1 style="font-size:22px">Beta dashboard</h1><p class="small mute">Enter the dashboard password you set in Supabase (see schema.sql). It is checked by the database, not stored in this page.</p>
  <form id="f"><label for="pw">Password</label><input type="password" id="pw" autocomplete="current-password" required>
  ${err?`<div class="err">${esc(err)}</div>`:''}<p style="margin-top:16px"><button class="btn" type="submit" style="width:100%">Open dashboard</button></p></form></div>`;
  $('#pw').focus();
  $('#f').onsubmit=e=>{e.preventDefault();PASS=$('#pw').value;load()};
}
async function load(){
  const b=document.querySelector('#f button,#refresh');if(b){b.disabled=true;b.textContent='Loading…'}
  try{const st=await fetchStats(),[rv,rp,wl]=await Promise.all([fetchReviews(),fetchReports(),fetchWaitlist()]);view(st,rv,await fetchFrames(rv),rp,wl)}catch(e){REMOTE?login(e.message):($('#main').innerHTML=`<div class="err">${esc(e.message)}</div>`)}
}
/* One tooltip for every bar and column: follows the pointer, or sits above the focused mark. */
const tip=$('#tip');
function showTip(el,x,y){tip.textContent=el.dataset.tip;tip.classList.add('on');const r=tip.getBoundingClientRect();tip.style.left=Math.min(innerWidth-r.width-8,Math.max(8,x-r.width/2))+'px';tip.style.top=Math.max(8,y-r.height-12)+'px'}
document.addEventListener('pointermove',e=>{const el=e.target.closest?.('[data-tip]');if(el)showTip(el,e.clientX,e.clientY);else tip.classList.remove('on')});
document.addEventListener('focusin',e=>{const el=e.target.closest?.('[data-tip]');if(el){const r=el.getBoundingClientRect();showTip(el,r.left+r.width/2,r.top)}else tip.classList.remove('on')});
document.addEventListener('focusout',()=>tip.classList.remove('on'));
REMOTE?login():load();
