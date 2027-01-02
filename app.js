"use strict";
/* The web app, in parts that app.html loads in this order (plain scripts that share one set of names, no build step):
     config.js       the addresses and keys             shared.js       helpers every page uses
     js/data.js      icons, categories, plan photos     js/state.js     what the screens know, small helpers
     js/places.js    where plans are, place search      js/server.js    the database, notifications, face check, swiping
     js/tabs.js      the tabs, cards, map, chats list   js/sheets.js    the pop-ups
     js/signin.js    sign-in and sign-up                js/photo.js     profile photos
     app.js          drawing the page, what every button does, and starting up
   A new part has to be added to app.html and to CORE in sw.js. */
/* ---------- a plan card grows into its plan ---------- */
/* Opening a plan from its card (Discover, Activities, the swipe deck): a stand-in with the card's photo grows from the
   card's box to the plan sheet's box while the list dims, and the sheet's own content fades in over it. Closing runs
   back into the same card, if it's still on screen, and a little quicker: the sheet goes into the stand-in and shrinks
   with it, its words fade out first, the photo travels to the card's photo, and the card's own words fade in on the
   way. So what lands is the card itself, and nothing changes when the real one takes over. Off with Reduce motion. */
const GROW_MS=380,GROW_EASE='cubic-bezier(.2,.8,.2,1)',SHRINK_MS=300,SHRINK_EASE='cubic-bezier(.3,0,.1,1)';
const stillMotion=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
const growPhoto=el=>el.querySelector('.media,.thumb')||(el.classList.contains('card')?el:null);
/* the cards for one plan in the list, so the same one is found again after a re-render (keepScroll keeps its place) */
const growCards=id=>[...document.querySelectorAll(`#screen main [data-a="detail"][data-id="${CSS.escape(id)}"]`)];
function growFrom(el,id){
  if(!el||stillMotion()||!el.closest('#screen main'))return null;
  const idx=growCards(id).indexOf(el),ph=growPhoto(el);if(idx<0)return null;
  return {id,idx,bg:ph?ph.style.background:'',rad:getComputedStyle(el).borderRadius,prad:ph?getComputedStyle(ph).borderRadius:'0px'};
}
/* where the card and its photo are now, in the overlay's coordinates */
function growBoxes(g,o){
  const el=growCards(g.id)[g.idx];if(!el)return null;
  const r=el.getBoundingClientRect(),ph=growPhoto(el),pr=ph?ph.getBoundingClientRect():null;
  if(r.bottom<o.top||r.top>o.bottom)return null;   // scrolled out of sight: nothing to grow from or shrink into
  return {el,card:{left:r.left-o.left,top:r.top-o.top,width:r.width,height:r.height},photo:pr&&{left:pr.left-r.left,top:pr.top-r.top,width:pr.width,height:pr.height}};
}
const px=b=>({left:b.left+'px',top:b.top+'px',width:b.width+'px',height:b.height+'px'});
/* a copy of the card to show inside the stand-in, as big as the card; its photo is left out when the stand-in has one */
function growCopy(el,box,photo){
  const c=el.cloneNode(true),ph=photo&&growPhoto(c);
  c.classList.add('pgc');c.inert=true;c.style.width=box.width+'px';c.style.height=box.height+'px';
  if(ph){c.style.background='none';ph.style.background='none'}
  return c;
}
/* one run of the stand-in, from the card (t=0) to the sheet (t=1) or back */
function growRun(g,open,done){
  const ov=document.querySelector('#screen .ov'),sh=ov?.querySelector('.sheet');if(!sh)return false;
  const o=ov.getBoundingClientRect(),bx=growBoxes(g,o);if(!bx)return false;
  const sr=sh.getBoundingClientRect(),dp=sh.querySelector('.dphoto'),dr=dp?.getBoundingClientRect();
  const sheet={left:sr.left-o.left,top:sr.top-o.top,width:sr.width,height:sr.height};
  const photo=dr&&{left:dr.left-sr.left,top:dr.top-sr.top,width:dr.width,height:Math.min(dr.height,sr.bottom-dr.top)};
  const gh=document.createElement('div');gh.className='pgrow';gh.innerHTML='<div class="pgp"></div>';
  const gp=gh.firstChild;gp.style.background=g.bg;if(!g.bg||!bx.photo||!photo)gp.hidden=true;
  const copy=growCopy(bx.el,bx.card,!gp.hidden),dim=getComputedStyle(ov).backgroundColor,clear='rgba(20,16,10,0)';
  const ms=open?GROW_MS:SHRINK_MS,opt={duration:ms,easing:open?GROW_EASE:SHRINK_EASE,fill:'both'};
  const card={...px(bx.card),borderRadius:g.rad},big={...px(sheet),borderRadius:getComputedStyle(sh).borderRadius};
  const move=(el,a,b)=>el.animate(open?[a,b]:[b,a],opt),fade=(el,...k)=>el.animate(k.map(([opacity,offset])=>({opacity,offset})),{duration:ms,fill:'both'});
  const at=sh.querySelector('.sb')?.scrollTop;
  gh.appendChild(copy);ov.classList.add('growing');ov.appendChild(gh);bx.el.style.visibility='hidden';
  const run=move(gh,card,big);
  if(!gp.hidden)move(gp,{...px(bx.photo),borderRadius:g.prad},{...px(photo),borderRadius:getComputedStyle(dp).borderRadius});
  move(ov,{backgroundColor:clear},{backgroundColor:dim});
  const sc=sheet.width/bx.card.width;move(copy,{transform:'none',height:bx.card.height+'px'},{transform:`scale(${sc})`,height:sheet.height/sc+'px'});
  if(open){fade(sh,[0,0],[0,.2],[1,.75],[1,1]);fade(copy,[1,0],[0,.2],[0,1])}
  else{
    ov.style.pointerEvents='none';
    sh.style.width=sr.width+'px';sh.style.height=sr.height+'px';gh.insertBefore(sh,copy);   // (moving it loses its scroll)
    if(at)sh.querySelector('.sb').scrollTop=at;
    move(sh,{transform:`scale(${1/sc})`},{transform:'none'});
    fade(sh,[1,0],[0,.35],[0,1]);fade(copy,[0,0],[0,.3],[1,.7],[1,1]);
    gh.animate([{},{boxShadow:getComputedStyle(bx.el).boxShadow}],opt);
  }
  run.finished.then(()=>{if(open){gh.remove();ov.classList.remove('growing');sh.getAnimations().forEach(x=>x.cancel());ov.getAnimations().forEach(x=>x.cancel());bx.el.style.visibility=''}done?.()}).catch(()=>{});
  return true;
}
function growPlan(g){growRun(g,true)}
/* Close the open sheet (or go back to the one it came from). A plan opened from its card shrinks back into it first. */
let shrinking=false;
function closeModal(){
  const m=ui.modal;if(shrinking)return;
  if(m?.type==='detail'&&m.grow&&!m.back&&!stillMotion()&&growRun(m.grow,false,()=>{shrinking=false;if(ui.modal===m){ui.modal=null;render()}})){shrinking=true;return}
  ui.modal=m?.back||null;render();
}

/* ---------- main render ---------- */
/* Re-rendering replaces the page, so remember where the list (and an open sheet) was scrolled and put it back.
   A different tab starts at the top; a different sheet starts at its top. A chat opens at its newest message and stays
   there as messages arrive, unless you've scrolled up to read older ones. */
function keepScroll(){
  const m=document.querySelector('main'),sb=document.querySelector('.sheet .sb'),mk=ui.modal?ui.modal.type+':'+(ui.modal.id||''):'';
  const top=m&&keepScroll.tab===ui.tab?m.scrollTop:0,sbTop=sb&&keepScroll.modal===mk?sb.scrollTop:0;
  const ms=document.getElementById('msgs'),msTop=ms&&keepScroll.modal===mk&&ms.scrollHeight-ms.scrollTop-ms.clientHeight>60?ms.scrollTop:null;
  return ()=>{
    keepScroll.tab=ui.tab;keepScroll.modal=mk;
    const m2=document.querySelector('main'),sb2=document.querySelector('.sheet .sb');
    if(m2)m2.scrollTop=top;if(sb2&&sbTop)sb2.scrollTop=sbTop;
    const ms2=document.getElementById('msgs');if(ms2)ms2.scrollTop=msTop??ms2.scrollHeight;
  };
}
/* ifNew: leave the page alone when it already shows exactly this (so photos, the map and animations aren't restarted).
   Returns whether it drew. */
let drawn='';
function render(ifNew=false){
  const scr=document.getElementById('screen'),restore=keepScroll();
  const put=h=>{if(ifNew&&h===drawn)return false;scr.innerHTML=drawn=h;restore();return true};
  if(GONE18)return put(`<div class="ob">${LOGO}<h1 class="pt">Sorry, Overhere is for adults</h1><p class="sub">Overhere is only for people aged 18 and over, so we didn't create your account. We've deleted the sign-in details you gave us and kept nothing.</p><p class="small mute">If you entered your date of birth by mistake, you can sign up again.</p><button class="btn sec" data-a="gone18">Back to the start</button></div>`);
  if(!ONLINE||!ME||!loaded)return put(authHtml());
  if(AUTHU.phone&&!AUTHU.email)return put(emailStepHtml());
  if(!AUTHU.pw){if(ui.auth.mode!=='pwstep')ui.auth={mode:'pwstep'};return put(pwStepHtml())}
  if(!S.me||!S.me.obDone){if(!put(onboardHtml()+modalHtml()))return false;afterRender();return true}
  if(!S.me.terms&&ui.modal?.type!=='terms')ui.modal={type:'terms'};   // accounts made before the terms: agree once
  /* a hosted plan whose three attendance reminders went unanswered comes before anything else */
  else{const due=DUE.find(x=>x.overdue&&actOf(x.act)&&!actOf(x.act).attDone);if(due&&ui.modal?.type!=='verify'&&!(ui.modal?.type==='mustrate'&&ui.modal.id===due.act))ui.modal={type:'mustrate',id:due.act}}
  const unread=bellCount();
  const view={swipe:tabSwipe,discover:tabDiscover,acts:tabActs,reqs:tabReqs,profile:tabProfile,notes:tabNotes,chats:tabChats}[ui.tab]();
  const pend=S.reqs.filter(r=>r.status==='pending'&&actOf(r.act)?.host==='me').length;
  const TT=(k,l)=>`<button class="tt ${ui.tab===k?'on':''}" data-a="tab" data-t="${k}">${l}</button>`;
  const T=(k,ic,l)=>`<button class="${ui.tab===k?'on':''}" data-a="tab" data-t="${k}">${I(ic,20)}${l}</button>`;
  const fresh=put(`<header><div class="hb"><div class="logo"><button class="logob" data-a="tab" data-t="swipe" title="Home" aria-label="Overhere: go to Swipe"><span class="dots"><i></i><i></i></span>Overhere</button><button class="beta" data-a="fb" data-k="beta" title="Overhere is in beta. Tell us what you think">Beta</button></div>
  <div class="tnav">${TT('swipe','Swipe')}${TT('discover','Discover')}<button class="btn sm" data-a="newpost">${I('plus',15)} Create Activity</button>${TT('acts','Activities'+(pend?` (${pend})`:''))}${TT('reqs','Requests')}</div>
  <div class="hr"><button class="ib${ui.tab==='chats'?' on':''}" data-a="chats" title="Chats" aria-label="Chats" aria-pressed="${ui.tab==='chats'}">${I('messages-square',19)}${chatUnread()?'<span class="dot"></span>':''}</button><button class="ib${ui.tab==='notes'?' on':''}" data-a="bell" title="Notifications" aria-label="Notifications" aria-pressed="${ui.tab==='notes'}">${I('bell',19)}${unread?'<span class="dot"></span>':''}</button><button class="fbb" data-a="fb" data-k="header" title="Tell us what you think of Overhere">${I('message-heart',16)}<span>Feedback</span></button><button class="ib${ui.tab==='profile'?' on':''}" data-a="tab" data-t="profile" title="Your profile" aria-label="Your profile">${av('me')}</button></div></div></header>
  <main><div class="${ui.tab==='discover'?'wrap':'narrow'}">${view}</div></main>
  <nav>${T('swipe','flame','Swipe')}${T('discover','compass','Discover')}${T('acts','calendar-check','Activities'+(pend?` (${pend})`:''))}${T('reqs','mail','Requests')}</nav>${microHtml()}${modalHtml()}`);
  if(!fresh)return false;
  afterRender();if(ui.modal?.type==='post')fixTimes();
  return true;
}
/* Redraw after new data arrived: keep what you were typing (and the cursor) in fields that are still on screen.
   A live face check in progress is never redrawn, because that would stop the camera. */
function redraw(ifNew=false){
  if(ui.modal?.type==='verify'&&ui.modal.state==='scanning')return;
  const key=el=>el.id||((el.name||el.className)+'='+el.value);
  const box=document.getElementById('screen'),a=document.activeElement,vals=new Map();
  box.querySelectorAll('input,textarea,select').forEach(el=>{if(el.type==='file'||el.disabled)return;vals.set(key(el),el.type==='checkbox'||el.type==='radio'?el.checked:el.value)});
  const foc=a&&box.contains(a)&&a.id?{id:a.id,s:a.selectionStart,e:a.selectionEnd}:null;
  const scene=()=>[ui.tab,ui.auth?.mode,!!ME,loaded,!!S.me,S.me?.face,S.me?.obDone,ui.faceSkip,ui.modal?[ui.modal.type,ui.modal.id,ui.modal.tpl,ui.modal.k,ui.modal.state,ui.modal.edit,ui.modal.m].join(':'):''].join('|');
  const before=scene();
  if(!render(ifNew)||scene()!==before)return;
  box.querySelectorAll('input,textarea,select').forEach(el=>{const v=vals.get(key(el));if(v===undefined||el.type==='file')return;if(typeof v==='boolean')el.checked=v;else el.value=v});
  if(foc){const el=document.getElementById(foc.id);if(el){el.focus();try{if(foc.s!=null)el.setSelectionRange(foc.s,foc.e)}catch(e){}}}
  fbState();   // the values put back may have completed (or not) the feedback form
}
function afterRender(){
  bindDrag();
  drawMap();
}

/* ---------- actions ---------- */
const capNote=n=>`You + <b>${n}</b> = a group of <b>${n+1}</b>. Your card shows ${n} spots open.`;
const val=id=>document.getElementById(id)?.value?.trim()||'';
const pw=()=>document.getElementById('a_pw')?.value||'';
/* the email a new password mustn't contain: the one being typed, or the account's (the phone sign-up password step has no email field) */
const pwMail=()=>val('a_email')||AUTHU.mail||'';
/* where sign-in emails come back to: app.html, the address on Supabase's list of allowed redirects */
const here=APP_URL;
/* Supabase lets a number or an email address ask for a new code or link once a minute; the button counts down to match. */
const RESEND_MS=60000;let resendT=0;
function resendTimer(){
  clearInterval(resendT);
  resendT=setInterval(()=>{
    const b=document.getElementById('a_resend'),left=Math.ceil((ui.auth.sent+RESEND_MS-Date.now())/1000),what=['code','ecode'].includes(ui.auth.mode)?'code':'email';
    if(!b||!['code','check','ecode'].includes(ui.auth.mode)){clearInterval(resendT);return}
    b.disabled=left>0;b.textContent=left>0?`Resend ${what} in ${left}s`:`Resend ${what}`;
    if(left<=0)clearInterval(resendT);
  },1000);
}

const A={
  tab:d=>{if(ui.tab!==d.t)track('tab_view',{tab:d.t});ui.tab=d.t;ui.seen=null;ui.modal=null;ui.settings=false;render()},
  swipe:d=>swipe(d.d),
  swipeok:d=>{S.tips['swipe_'+d.d]=true;save();ui.modal=null;render();swipe(d.d)},
  detail:(d,e)=>{const g=growFrom(e?.target.closest?.('[data-a=detail]'),d.id);ui.modal={type:'detail',id:d.id,...(g?{grow:g}:{})};render();if(g)growPlan(g)},
  detailback:d=>{ui.modal={type:'detail',id:d.id,back:ui.modal};render()},   // from a profile: closing goes back to it
  hostview:d=>{ui.modal={type:'host',id:d.id};render()},
  chat:d=>{
    const n=chatNote(d.id);if(n){n.read=true;if(!n.id.startsWith('tmp'))call('read_notifications',{p_ids:[n.id]},true).catch(()=>{})}
    ui.modal={type:'chat',id:d.id};render()},
  /* The chats button toggles the chats tab, like the bell. */
  chats:()=>{if(ui.tab==='chats'&&!ui.modal){ui.tab=ui.prevTab||'swipe';render();return}if(ui.tab!=='chats'&&ui.tab!=='notes')ui.prevTab=ui.tab;ui.tab='chats';ui.modal=null;track('chats_opened');render()},
  close:()=>closeModal(),
  closebg:(d,e)=>{if(e.target.classList.contains('ov')&&!['verify','chat','terms','mustrate'].includes(ui.modal?.type))closeModal()},
  user:d=>{ui.modal={type:'user',id:d.id,back:ui.modal};render()},
  /* The bell opens the notifications, and tapping it again closes them. Opening doesn't mark anything read:
     a notification is read when you open it, or with "Mark all as read". */
  bell:()=>{
    if(ui.tab==='notes'&&!ui.modal){ui.tab=ui.prevTab||'swipe';ui.seen=null;render();return}
    noteSeenNow();
    if(ui.tab!=='notes')ui.prevTab=ui.tab;
    ui.tab='notes';ui.modal=null;render();
  },
  /* The feedback sheet opens over whatever you were doing. d.k says where it was opened from (header, beta, profile,
     card, meetup), which is sent with it. Opening it from the card counts as an answer to the card. */
  fb:d=>{
    const k=/^[a-z]{1,12}$/.test(d?.k||'')?d.k:'header';
    if(k==='card'){S.asked.fbNo=(S.asked.fbNo||0)+1;S.asked.fbNoAt=now();save()}
    track('feedback_opened',{from:k});ui.modal={type:'feedback',k};render();
  },
  sendfb:async()=>{
    const b=document.getElementById('fb_go'),r=+(document.querySelector('input[name=fb_r]:checked')?.value||0);
    if(!b||b.disabled||!r||!document.getElementById('fb_ok')?.checked)return fbState();
    const k=ui.modal?.k||'header';
    busyBtn(b,true);
    try{await sendFeedback({rating:r,improve:val('fb_t')||null,would_use:document.querySelector('input[name=fb_u]:checked')?.value||null,
      consent_quote:!!document.getElementById('fb_q')?.checked,consent_contact:!!document.getElementById('fb_c')?.checked,source:'app:'+k})}
    catch(e){busyBtn(b,false);return}
    S.asked.fbSent=now();save();track('feedback_sent',{from:k,rating:r});
    ui.modal=null;toast('Thank you! We read every one of these.');render();
  },
  fbnot:()=>{S.asked.fbNo=(S.asked.fbNo||0)+1;S.asked.fbNoAt=now();save();track('feedback_card_dismissed');render()},
  scan:()=>scan(),
  retry:()=>{ui.err='';render();refresh()},
  /* sign in */
  /* the email you typed carries over between sign in, create account and reset */
  /* was: the tab you came from (Sign in or Create account), so the phone screens can word things and go back to it */
  authmode:d=>{
    otpAbort?.abort();
    const old=ui.auth.mode,swap=old!==d.k&&['in','up'].includes(old)&&['in','up'].includes(d.k);
    ui.auth={mode:d.k,phone:ui.auth.phone,email:val('a_email')||ui.auth.email,was:['in','up'].includes(old)?old:ui.auth.was,anim:swap?old:''};render();
    /* Sign in <-> Create account: the screen is drawn with the pill on the old tab; slide it over once that's on screen */
    if(swap){const t=document.querySelector('.atab');ui.auth.anim='';if(t){void t.offsetWidth;t.classList.toggle('up',d.k==='up');t.querySelector('.on').focus({preventScroll:true})}}
    if(d.k==='phone')document.getElementById('a_phone')?.focus();
  },
  pwshow:d=>{
    const i=document.getElementById(d.id),b=i?.parentNode.querySelector('.pwt');if(!i)return;
    const show=i.type==='password';i.type=show?'text':'password';
    b.setAttribute('aria-pressed',show);b.setAttribute('aria-label',show?'Hide password':'Show password');b.innerHTML=I(show?'eye-off':'eye',18);
  },
  emailfix:d=>{const i=document.getElementById('a_email');i.value=d.v;fieldMsg('a_email','');mailHint();pwLive();document.getElementById('a_pw')?.focus()},
  /* EMAIL: every email Overhere sends is TRANSACTIONAL: sign-up confirmation, password reset and their resends,
     sent by Supabase Auth (templates in Supabase -> Authentication -> Emails). Keep them that way: no launch news,
     promotions or newsletters in these templates. Marketing email needs unsubscribe links, a postal address and a
     suppression list, and none of that exists here. */
  signin:()=>working(async()=>{
    if(!authCheck(false))return;
    const {error}=await withCaptcha(t=>SB.auth.signInWithPassword({email:val('a_email'),password:pw(),options:{captchaToken:t}}));
    if(error)return formErr(/confirm/i.test(error.message)?'Please confirm your email first: open the link we sent you.':/invalid/i.test(error.message)?'Wrong email or password.':friendly(error));
    return true;   // signed in: onAuthStateChange takes it from here
  }),
  signup:()=>working(async()=>{
    if(!authCheck(true)||!ageOk(true))return;
    const email=val('a_email'),{data,error}=await withCaptcha(t=>SB.auth.signUp({email,password:pw(),options:{emailRedirectTo:here(),captchaToken:t,data:{...NEW_ACCOUNT,pw_set:true}}}));
    const exists=['You already have an account with this email.',' <button type="button" class="lnk" data-a="authmode" data-k="in">Sign in instead</button>'];
    if(error)return /already (registered|exists)/i.test(error.message)?formErr(...exists):formErr(friendly(error));
    /* With email confirmation on, Supabase answers an address that already has an account with a user that has no identities, not an error. */
    if(data.user&&!data.user.identities?.length)return formErr(...exists);
    track('account_created');
    if(data.session)return true;
    ui.auth={mode:'check',email,kind:'signup',sent:Date.now()};render();resendTimer();return true;
  }),
  resendmail:async()=>{
    const {email,kind,sent}=ui.auth,wait=Math.ceil(((sent||0)+RESEND_MS-Date.now())/1000);
    if(!email)return;if(wait>0)return toast(`Please wait ${wait}s before asking again`);
    const {error}=await withCaptcha(t=>kind==='reset'?SB.auth.resetPasswordForEmail(email,{redirectTo:here(),captchaToken:t})
      :SB.auth.resend({type:'signup',email,options:{emailRedirectTo:here(),captchaToken:t}}));
    if(error)return toast(friendly(error));
    track('email_resent',{kind:kind||'signup'});
    ui.auth.sent=Date.now();render();resendTimer();toast('Sent again. Check your inbox.');
  },
  /* The first code comes from the form (its button spins); "Resend code" sends another to the same number. */
  sendcode:d=>d.k==='again'?sendCode(true):working(()=>sendCode(false)),
  checkcode:()=>working(async()=>{
    const i=document.getElementById('a_code'),token=(i?.value||'').replace(/\D/g,'');
    if(token.length!==6){fieldMsg('a_code',token?'Enter all 6 digits':'Enter the code from the SMS');i?.focus();return}
    /* checked by the otp-verify Edge Function, which pauses a number for an hour after 5 wrong codes and hands back the session */
    let error;
    if(OTP_GUARD){
      let r;try{r=await edge('otp-verify',{phone:ui.auth.phone,token})}catch(e){return codeWrong(friendly(e))}
      ({error}=await SB.auth.setSession(r.session));
    }else ({error}=await SB.auth.verifyOtp({phone:ui.auth.phone,token,type:'sms'}));
    if(error)return codeWrong(friendly(error));
    otpAbort?.abort();track('phone_signed_in');
    return true;   // signed in: onAuthStateChange takes it from here
  }),
  /* the email step for phone accounts (emailStepHtml) */
  emailstep:()=>{ui.auth={mode:'eadd',email:ui.auth.email};render();document.getElementById('a_email')?.focus()},
  addemail:()=>working(async()=>{
    const email=val('a_email');
    if(!email||!EMAIL_RE.test(email)){fieldMsg('a_email',!email?'Enter your email':'Enter a valid email, like name@example.com');document.getElementById('a_email')?.focus();return}
    const {error}=await SB.auth.updateUser({email});
    if(error)throw error;
    track('email_code_sent');
    ui.auth={mode:'ecode',email,sent:Date.now()};render();resendTimer();document.getElementById('a_code')?.focus();return true;
  }),
  resendecode:async()=>{
    const wait=Math.ceil(((ui.auth.sent||0)+RESEND_MS-Date.now())/1000);
    if(wait>0)return toast(`Please wait ${wait}s before asking for a new code`);
    const {error}=await SB.auth.resend({type:'email_change',email:ui.auth.email});
    if(error)return toast(friendly(error));
    ui.auth.sent=Date.now();render();resendTimer();toast('Sent again. Check your inbox.');
  },
  checkecode:()=>working(async()=>{
    const i=document.getElementById('a_code'),token=(i?.value||'').replace(/\D/g,'');
    if(token.length!==6){fieldMsg('a_code',token?'Enter all 6 digits':'Enter the code from the email');i?.focus();return}
    const {error}=await SB.auth.verifyOtp({email:ui.auth.email,token,type:'email_change'});
    if(error)return codeWrong(friendly(error));
    const {data}=await SB.auth.getUser();
    AUTHU.email=!!data?.user?.email_confirmed_at;AUTHU.mail=data?.user?.email||ui.auth.email||'';
    if(!AUTHU.email)return codeWrong('That code didn\'t confirm your email. Ask for a new one.');
    track('email_confirmed');ui.auth={mode:'in'};render();toast('Email confirmed');return true;
  }),
  /* the password step for phone accounts (pwStepHtml) */
  phonepw:()=>working(async()=>{
    if(!authCheck(true))return;
    const {data,error}=await SB.auth.updateUser({password:pw(),data:{pw_set:true}});
    if(error)return formErr(/different from the old/i.test(error.message)?'Choose a password different from your old one.':friendly(error));
    track('password_created');AUTHU.pw=true;ui.auth={mode:'in'};render();toast('Password saved');welcome(data?.user);return true;
  }),
  forgot:()=>working(async()=>{
    if(!authCheck(false))return;
    const email=val('a_email'),{error}=await withCaptcha(t=>SB.auth.resetPasswordForEmail(email,{redirectTo:here(),captchaToken:t}));
    if(error)return formErr(friendly(error));
    ui.auth={mode:'check',email,kind:'reset',sent:Date.now()};render();resendTimer();return true;
  }),
  setpw:()=>working(async()=>{
    if(!authCheck(true))return;
    const {error}=await SB.auth.updateUser({password:pw()});
    if(error)return formErr(/different from the old/i.test(error.message)?'Choose a password different from your old one.':friendly(error));
    toast('Password saved');ui.auth={mode:'in'};history.replaceState(null,'',here());start();return true;
  }),
  signout:async()=>{track('signed_out');try{await SB.auth.signOut()}catch(e){}location.reload()},
  /* browsing */
  fcat:d=>{ui.f.cat=d.k;track('filter',{type:'category'});render()},
  ftod:d=>{ui.f.tod=d.k;track('filter',{type:'time'});render()},
  fdate:d=>{const p=d.k&&datePresets()[d.k];ui.f.dfrom=p?p[1]:'';ui.f.dto=p?p[2]:'';if(p)track('filter',{type:'date',preset:d.k});render()},
  freset:()=>{ui.f={...freshF(),sort:ui.f.sort,view:ui.f.view};render()},
  filters:()=>{track('filters_opened');ui.modal={type:'filters'};render()},
  fclear:d=>{const f=ui.f,base=freshF();if(d.k==='date'){f.dfrom=f.dto=''}else f[d.k]=base[d.k];render()},
  sortmenu:()=>{ui.modal={type:'sort'};render()},
  fsort:d=>{ui.f.sort=d.k;ui.modal=null;track('sort',{by:d.k});render()},
  fdist:d=>{ui.f.dist=+d.k;track('filter',{type:'distance'});render()},
  fview:d=>{ui.f.view=d.k;if(d.k==='map')track('map_view');render()},
  saveal:()=>{const f=ui.f,al={id:'al'+Date.now().toString(36),cat:f.cat,tod:f.tod,dist:f.dist,label:alertLabel(f)};S.alerts.push(al);save();track('alert_saved');toast(`Alert saved: we'll tell you about new "${al.label}" plans.`);render()},
  rmalert:d=>{S.alerts=S.alerts.filter(x=>x.id!==d.id);save();toast('Alert removed');render()},
  readall:()=>{S.notes.forEach(n=>n.read=true);ui.seen=null;toast('All notifications marked as read');render();call('read_notifications',{p_ids:null},true).catch(()=>{})},
  opennote:d=>{
    const n=S.notes.find(x=>x.id===d.id);if(!n)return;
    if(!n.read){n.read=true;if(!n.id.startsWith('tmp'))call('read_notifications',{p_ids:[n.id]},true).catch(()=>{})}
    const a=n.act&&actOf(n.act);
    if(a)ui.modal=n.safe&&a.arrive==='asked'?{type:'safe',id:a.id}:n.chat&&S.chats[a.id]?{type:'chat',id:a.id}:n.check&&needRate(a)?{type:'rate',id:a.id}:{type:a.host==='me'?'host':'detail',id:a.id};
    render();
  },
  viewact:d=>{
    const a=actOf(d.id);if(!a)return toast('That activity is no longer available');
    ui.modal={type:a.host==='me'?'host':'detail',id:a.id};render();
  },
  venueother:()=>askArea(),
  citymenu:()=>{ui.modal={type:'city'};render()},
  /* Saved first, so the server sends that city's plans on the next read. */
  setcity:async d=>{
    ui.modal=null;S.city=d.k;clearTimeout(saveT);await pushState();
    mapView=null;await refresh();track('city_picked',{city:d.k});
    toast(viewCity()?`Showing plans in ${viewName()}`:`Showing plans near ${homeName()}`);
  },
  pickplace:async d=>{
    const i=document.getElementById(d.f);if(i){i.value=d.v;i.focus()}placeList(d.f,false);
    track(d.f==='f_venue'?'venue_picked':'area_picked');
    const ll=await placeResolve(d.v);   // a Google suggestion's spot (already known for the others)
    if(d.f==='f_area'&&ll)areaPicked(d.v);
  },
  /* "Use my current location": the browser asks first. A home area keeps only about 1 km of precision. */
  myloc:async(d,e)=>{
    const id=d.f,b=e.target.closest('button'),t=b.innerHTML;if(b.disabled)return;
    b.disabled=true;b.innerHTML=`${I('locate',15)}<span>Finding where you are…</span>`;
    try{
      const ll=await myPosition();
      if(!inIndia(ll))return toast('That location is outside India. Overhere is only in India for now.');
      const home=id==='o_hood'||id==='p_hood',spot=home?ll.map(x=>Math.round(x*100)/100):ll;
      const label=await placeName(ll,id==='f_venue'?'venue':'here')||`Near ${spot[0].toFixed(2)}, ${spot[1].toFixed(2)}`;
      PLACE_AT[label.toLowerCase()]=spot;
      const i=document.getElementById(id);if(i){i.value=label;placeList(id,false)}
      if(id==='f_area')areaPicked(label);
      track('location_used',{field:id});
    }catch(err){toast(err?.code===1?'Location is blocked for this site. Allow it in your browser settings, or search instead.':"Couldn't get your location. Search for the place instead.")}
    finally{if(b.isConnected){b.disabled=false;b.innerHTML=t}}
  },
  /* the "also seeing plans in <city>" note: closed for that city (profiles.state.tips, shared with the app) */
  citynoteoff:()=>{S.tips['city_'+VIEW.city]=true;save();render()},
  /* hosting */
  newpost:()=>safetyOnce(()=>gate(()=>{ui.modal={type:'post'};render()})),
  unlock:()=>gate(()=>{toast('Face check passed. Plans for your group now show too.');render()}),
  submitpost:async(d,e)=>{
    const desc=val('f_desc'),venue=val('f_venue'),when=whenValue();
    const gs=[...document.querySelectorAll('.f_g:checked')].map(x=>x.value),all=document.getElementById('f_all').checked||gs.length===GENDERS.length;
    const ed=ui.modal?.id&&actOf(ui.modal.id),cap=+(document.querySelector('[name=f_cap]:checked')?.value||2),rep=val('f_rep');
    if(!desc||!venue)return toast('Add a description and a venue');
    const bw=badWord(desc);if(bw){descWarn();document.getElementById('f_desc')?.focus();return toast(`"${bw}" isn't allowed in a plan. Please reword it.`)}
    const vll=await placeResolve(venue)||placeLL(venue,'f_venue');
    if(!vll){askArea();return toast('Pick which area the venue is in, so it shows on the map')}
    /* plans go up near your home area only (post_activity checks it too); an edit that keeps the venue is fine */
    if((!ed||venue!==ed.venue)&&kmBetween(homeLL(),vll)>NEAR_KM)return toast(`You can only post plans within ${NEAR_KM} km of ${homeName()}. To post somewhere else, change your home area in Profile.`);
    if(!(when>now()))return toast('Pick a future date and time');
    if(!all&&!gs.length)return toast('Choose Everyone or at least one identity');
    const tot=Math.max(0,Math.min(1e6,Math.round(+val('f_total')||0)));
    const p={cat:val('f_cat'),desc,cap,when,dur:+val('f_dur')||2,aud:all?null:gs,venue,lat:vll[0],lng:vll[1],cost:val('f_cost'),total:tot,repeat:rep};
    e.target.closest('button').disabled=true;
    if(ed){
      if(await run('edit_activity',{p_act:ed.id,p})===undefined){e.target.closest('button').disabled=false;return}
      track('activity_edited');ui.modal={type:'host',id:ed.id};toast('Changes saved'+(ed.members.length?'. Members see a note in the chat.':''));render();return;
    }
    const id=await run('post_activity',{p});
    if(id===undefined){e.target.closest('button').disabled=false;return}
    track('post_created',{cat:p.cat,repeat:!!rep,audience:all?'everyone':'limited',cost:p.cost,template:!!ui.modal?.tpl});S.asked.fbDid=true;save();askMicro('post');
    ui.modal=null;ui.tab='acts';toast('Posted. Now visible to eligible people.');render();
  },
  editact:d=>{ui.modal={type:'post',id:d.id};render()},
  postagain:d=>{ui.modal={type:'post',tpl:d.id};render()},
  acc:async d=>{if(await run('decide_request',{p_req:d.id,p_accept:true})!==undefined)toast('Accepted')},
  rej:async d=>{if(await run('decide_request',{p_req:d.id,p_accept:false})!==undefined)toast('Declined')},
  cancelact:d=>{ui.modal={type:'cancelconfirm',id:d.id};render()},
  docancel:async d=>{if(await run('cancel_activity',{p_act:d.id})!==undefined){track('activity_cancelled');ui.modal=null;render()}},
  /* joining */
  request:d=>{
    const note=val('r_note');
    safetyOnce(()=>gate(async()=>{
      const a=actOf(d.id);
      const st=await run('request_join',{p_act:d.id,p_note:note});
      if(st===undefined)return;
      if(a)learn(a.cat,1);
      track('request_sent',{note:!!note});S.asked.fbDid=true;save();askMicro('request');
      toast(st==='accepted'?`${uname(a?.host)} said yes! Say hi in the group chat.`:'Request sent to '+uname(a?.host)+'. Follow it in Requests.');
      ui.modal=null;
      if(ui.tab==='swipe'&&!deck().length){ui.tab='discover';toast("Request sent. You've seen everything nearby, here's Discover.")}
      render();
    }));
  },
  askreq:d=>{ui.modal={type:'confirm',id:d.id};render()},
  withdraw:async d=>{if(await run('withdraw_request',{p_act:d.id})!==undefined){track('request_withdrawn');toast('Request withdrawn')}},
  leave:d=>{ui.modal={type:'leave',id:d.id,back:ui.modal};render()},
  members:d=>{ui.modal={type:'members',id:d.id,back:ui.modal};render()},
  rmmember:d=>{ui.modal={type:'rmmember',id:d.id,u:d.u,back:ui.modal};render()},
  doremove:async d=>{const name=uname(d.u),why=pickedReason('rm');if(!why)return;if(await run('remove_member',{p_act:d.id,p_user:sid(d.u),p_reason:why})===undefined)return;track('member_removed');toast(`${name} was removed and has been told.`);ui.modal=ui.modal?.back||null;render()},
  doleave:async d=>{const a=actOf(d.id),why=pickedReason('lv');if(!why)return;if(await run('leave_activity',{p_act:d.id,p_reason:why})===undefined)return;track('left_activity');toast(`You left "${short(a.desc)}". ${uname(a.host)} has been told.`);ui.modal={type:'detail',id:d.id};render()},
  rate:d=>{ui.modal={type:'rate',id:d.id,back:ui.modal};render()},
  doattend:async d=>{
    const a=actOf(d.id);if(!a)return;
    const st=document.querySelector('input[name=at_star]:checked');if(!st)return toast('Tap the stars to rate the plan');
    const ok=document.querySelector('input[name=rt_ok]:checked')?.value||'yes',people={};
    for(const u of a.members.filter(x=>x!=='?')){const v=document.querySelector(`input[name="at_${u}"]:checked`)?.value;if(!v)return toast(`Mark whether ${uname(u)} came`);people[sid(u)]=v}
    if(await run('record_attendance',{p_act:a.id,p_ok:ok,p_stars:+st.value,p_people:people})===undefined)return;
    track('attendance_recorded',{stars:+st.value,ok,noshows:Object.values(people).filter(v=>v==='noshow').length});
    ui.modal=null;toast(ok==='no'?'Thanks for telling us. Our safety team will follow up with you.':'Thanks! Everyone you marked as there can now rate the plan.');render();
  },
  donoshow:async d=>{
    const t=val('ns_t'),dis=!!document.getElementById('ns_d')?.checked;
    if(!t&&!dis)return toast('Say what happened, or tick that you were there');
    if(await run('noshow_reply',{p_act:d.id,p_reply:t,p_dispute:dis})===undefined)return;
    track('noshow_replied',{dispute:dis});ui.modal=null;toast(dis?'Thanks. Our team will look into it.':'Thanks, the host has been told.');render();
  },
  relist:async d=>{
    const yes=d.k==='yes';if(await run('relist_spot',{p_act:d.id,p_relist:yes})===undefined)return;
    track('relist_answered',{relist:yes});toast(yes?'The spot is back up for others to request.':'Got it. The plan stays full with the people going.');
  },
  dorate:async d=>{
    const a=actOf(d.id);if(!a)return;
    const st=document.querySelector('input[name=rt_star]:checked');if(!st)return toast('Tap the stars to say how much you enjoyed it');
    const ok=document.querySelector('input[name=rt_ok]:checked')?.value||'yes',people={};
    const hs=document.querySelector('input[name=rt_host]:checked');if(!hs)return toast('Tap the stars to rate the host too');
    if(await run('rate_activity',{p_act:a.id,p_ok:ok,p_stars:+st.value,p_people:people,p_host_stars:+hs.value})===undefined)return;
    track('rating_submitted',{stars:+st.value,ok});
    /* the first time, ask about the app as well; after that, just the quick question */
    if(ok!=='no'&&!S.asked.fbSent&&!S.asked.fbMeet){S.asked.fbMeet=true;save();ui.modal={type:'feedback',k:'meetup'};track('feedback_opened',{from:'meetup'});render();return}
    askMicro('rating');
    ui.modal=null;toast(ok==='no'?'Thanks for telling us. Our safety team will follow up with you.':'Thanks! Your feedback helps keep meetups good and reliable.');render();
  },
  /* safety */
  report:d=>{ui.modal={type:'report',id:d.id,back:ui.modal};render()},
  dorep:async d=>{
    const r=document.querySelector('input[name=rp_r]:checked');if(!r)return toast('Pick what happened');
    const bl=!!document.getElementById('rp_block')?.checked;
    if(await run('report',{p_target:d.id,p_act:null,p_msg:null,p_reason:r.value,p_note:document.getElementById('rp_note').value.trim()})===undefined)return;
    if(bl)await run('block_user',{p_user:d.id});
    track('report_sent',{kind:'user',reason:r.value,block:bl});
    ui.modal=ui.modal?.back||null;toast('Report sent. Our safety team reviews reports within 24 hours.'+(bl?` ${uname(d.id)} is blocked.`:''));render();
  },
  block:async d=>{if(await run('block_user',{p_user:d.id})===undefined)return;track('block');toast(`Blocked ${uname(d.id)}. You won't see their activities and they can't request yours.`);render()},
  unblock:async d=>{if(await run('unblock_user',{p_user:d.id})!==undefined)toast(`Unblocked ${uname(d.id)}`)},
  share:d=>{track('share_opened',{kind:d.k});ui.modal={type:'share',id:d.id,k:d.k,back:ui.modal};render()},
  mapfit:()=>{mapPreview(null);mapFit(true)},
  maphome:()=>{mapPreview(null);liveMap?.flyTo(kmBetween(homeLL(),viewLL())<=NEAR_KM?homeLL():viewLL(),14)},
  mapclose:()=>mapPreview(null),
  save:d=>{const on=isSaved(d.id);if(!on)learn(actOf(d.id)?.cat,0.5);S.saved=on?S.saved.filter(x=>x!==d.id):[...S.saved,d.id].slice(-100);save();track(on?'unsave':'save_plan');toast(on?'Removed from saved':'Saved. Find it under Requests.');render()},
  follow:d=>{const on=S.following.includes(d.id);S.following=on?S.following.filter(x=>x!==d.id):[...S.following,d.id];save();track(on?'unfollow':'follow');toast(on?`Unfollowed ${uname(d.id)}`:`Following ${uname(d.id)}. You'll hear when they post.`);render()},
  acceptterms:async(d,e)=>{e.target.closest('button').disabled=true;if(await run('accept_terms')===undefined){e.target.closest('button').disabled=false;return}track('terms_accepted');ui.modal=null;render()},
  safetyok:()=>{const nx=ui.modal?.next;S.tips.safety1=true;save();track('safety_seen');ui.modal=null;if(nx)nx();else render()},
  /* saved filters: the current Discover filters under a name, one tap to apply again */
  savef:()=>{
    const f=ui.f,dk=Object.entries(datePresets()).find(([k,[l,a,b]])=>f.dfrom===a&&f.dto===b)?.[0]||'';
    const sf={id:'sf'+Date.now().toString(36),label:activeFilters(f).map(x=>x[1]).join(' · ').slice(0,60)||'All plans',f:{cat:f.cat,tod:f.tod,dist:f.dist,sort:f.sort,datep:dk}};
    if(S.savedF.some(x=>x.label===sf.label))return toast('Already saved');
    S.savedF.unshift(sf);S.savedF=S.savedF.slice(0,10);save();track('filters_saved');toast('Filters saved. Tap them above to use them again.');render()},
  applyf:d=>{const sf=S.savedF.find(x=>x.id===d.id);if(!sf)return;const base=freshF(),p=sf.f.datep&&datePresets()[sf.f.datep];
    ui.f={...base,view:ui.f.view,cat:sf.f.cat||'all',tod:sf.f.tod||'any',dist:+sf.f.dist||0,sort:sf.f.sort||base.sort,dfrom:p?p[1]:'',dto:p?p[2]:''};track('filters_applied');render()},
  rmf:d=>{S.savedF=S.savedF.filter(x=>x.id!==d.id);save();render()},
  delacct:()=>{ui.modal={type:'delacct'};render()},
  dodelacct:async(d,e)=>{
    if(val('del_ok').toUpperCase()!=='DELETE')return toast('Type DELETE to confirm');
    e.target.closest('button').disabled=true;
    try{await call('delete_my_account')}catch(err){e.target.closest('button').disabled=false;return}
    /* the database can't remove files: delete the photos with this login's token, which works until it expires */
    const mine=[S.me.photoPath,S.me.photo2Path].filter(Boolean);
    if(mine.length)await SB.storage.from('avatars').remove(mine).catch(()=>{});
    track('account_deleted');
    /* the login no longer exists, so only clear this device */
    try{await SB.auth.signOut({scope:'local'})}catch(err){}
    ME=null;S=blank();USERS={};loaded=false;ui=freshUi();toast('Your account has been deleted.');render();
  },
  mute:d=>{S.muted[d.id]=!S.muted[d.id];save();track('chat_mute',{on:S.muted[d.id]});toast(S.muted[d.id]?'Chat muted. You can still open it any time.':'Chat notifications on');render()},
  tipsok:d=>{S.tips[d.id]=true;save();render()},
  /* chat */
  newpoll:d=>{ui.modal={type:'poll',id:d.id,back:ui.modal};render()},
  dopoll:async d=>{
    const q=tidyWhen(val('pl_q')).slice(0,80),opts=[0,1,2,3].map(i=>tidyWhen(val('pl_o'+i)).slice(0,40)).filter(Boolean);
    if(!q||opts.length<2)return toast('Add a question and at least 2 options');
    if(await run('send_message',{p_act:d.id,p_body:null,p_poll:{q,opts}})===undefined)return;
    track('poll_created',{options:opts.length});ui.modal=ui.modal?.back||{type:'chat',id:d.id};render();
  },
  vote:d=>{const x=S.chats[d.id]?.[+d.m];if(!x?.poll)return;track('poll_vote');run('vote',{p_msg:x.id,p_opt:+d.o})},
  msgrep:d=>{ui.modal={type:'msgrep',id:d.id,m:+d.m,back:ui.modal};render()},
  domsgrep:async d=>{
    const x=S.chats[d.id]?.[+d.m],r=document.querySelector('input[name=mr_r]:checked');if(!x)return;if(!r)return toast('Pick what is wrong with it');
    const bl=!!document.getElementById('mr_block')?.checked;
    if(await run('report',{p_target:sid(x.from),p_act:d.id,p_msg:x.id,p_reason:r.value,p_note:''})===undefined)return;
    if(bl)await run('block_user',{p_user:sid(x.from)});
    track('report_sent',{kind:'message',reason:r.value,block:bl});ui.modal=ui.modal?.back||null;toast('Message reported. Our safety team reviews reports within 24 hours.');render();
  },
  /* the message shows at once, faded, until the database has it */
  send:async d=>{
    const inp=document.getElementById('c_in'),t=(inp?.value||'').trim();if(!t)return;
    inp.value='';SENDING.push({act:d.id,text:t});const mine=SENDING[SENDING.length-1],ok={};
    const toEnd=()=>{const ms=document.getElementById('msgs');if(ms)ms.scrollTop=ms.scrollHeight;document.getElementById('c_in')?.focus()};
    redraw();toEnd();
    const r=await call('send_message',{p_act:d.id,p_body:t,p_poll:null}).catch(()=>ok);
    SENDING.splice(SENDING.indexOf(mine),1);
    if(r===ok){redraw();const i2=document.getElementById('c_in');if(i2&&!i2.value)i2.value=t;return}
    await refresh();track('chat_message');toEnd();
  },
  sos:d=>{track('sos_opened');ui.modal={type:'sos',id:d.id,back:ui.modal?.type==='safe'?null:ui.modal,locState:'wait'};render();getLoc()},
  sosloc:()=>{ui.modal.locState='wait';render();getLoc()},
  safeok:d=>{const a=actOf(d.id);if(a){a.arrive='ok'}save();track('safe_checkin',{answer:'ok'});ui.modal=null;toast("Great, have fun! We'll check in again afterwards.");render()},
  /* "Hard" or "OK" asks why in one line; "Easy" and "Very easy" are done. */
  microans:d=>{const k=ui.micro;if(!k)return;track('micro_feedback',{moment:k,score:+d.n});S.asked[k]=true;save();
    if(+d.n<=2){ui.microWhy=+d.n;render();document.getElementById('mf_t')?.focus();return}
    ui.micro=null;toast('Thanks! That helps us improve.');render()},
  microx:()=>{const k=ui.micro;if(k&&!ui.microWhy){track('micro_dismissed',{moment:k});S.asked[k]=true}ui.micro=null;ui.microWhy=null;save();render()},
  microsend:async()=>{
    const k=ui.micro,b=document.getElementById('mf_go'),t=val('mf_t');
    if(!k||!b||b.disabled||!t||!document.getElementById('mf_ok')?.checked)return fbState();
    busyBtn(b,true);
    try{await sendFeedback({improve:t,source:'micro:'+k})}catch(e){busyBtn(b,false);return}
    track('micro_why_sent',{moment:k});ui.micro=null;ui.microWhy=null;toast('Thank you! That really helps.');render();
  },
  theme:d=>{try{localStorage.setItem('overhere_theme',d.k)}catch(e){}applyTheme(d.k);track('theme',{mode:d.k});render()},
  install:()=>{if(!installEvt)return;installEvt.prompt();installEvt.userChoice.then(c=>{track('pwa_install',{outcome:c.outcome});installEvt=null;render()}).catch(()=>{})},
  edittrusted:()=>{ui.modal.edit=true;render()},
  savetrusted:()=>{
    const name=val('t_name'),phone=val('t_phone');
    if(!name||phone.replace(/\D/g,'').length<7)return toast('Add a name and a valid phone number');
    if(ownPhone(phone))return toast("That's the number you signed in with. Add someone else's number");
    S.me.trusted={name:name.slice(0,40),phone:phone.slice(0,20)};save();toast('Trusted contact saved');
    if(ui.modal?.type==='share')ui.modal.edit=false;
    render();
  },
  copyshare:()=>{
    const t=document.getElementById('sh_txt');if(!t)return;
    const done=()=>toast('Copied');
    (navigator.clipboard?navigator.clipboard.writeText(t.value):Promise.reject()).then(done).catch(()=>{t.select();try{document.execCommand('copy');done()}catch(e){toast('Select the text and copy it')}});
  },
  nshare:()=>{const t=document.getElementById('sh_txt');if(t&&navigator.share)navigator.share({text:t.value}).catch(()=>{})},
  /* profile */
  saveprofile:async()=>{
    const name=val('p_name'),last=val('p_last'),dob=val('p_dob'),tn=val('t_name'),tp=val('t_phone');
    if(!name)return toast('Add your first name');
    if(!last)return toast('Add your last name');
    if(!dob||!(ageOf(dob)>=18))return toast('Check your date of birth: you must be 18 or over');
    if((tn||tp)&&(!tn||tp.replace(/\D/g,'').length<7))return toast('Add a name and a valid phone for your trusted contact, or leave both empty');
    if(tp&&ownPhone(tp))return toast("Your trusted contact can't be the number you signed in with");
    const hood=val('p_hood'),hll=await placeResolve(hood)||placeLL(hood,'p_hood');
    if(!hll)return toast('Pick your home area from the list, or use your current location');
    const p={name,dob,gender:val('p_gender'),hood,lat:hll[0],lng:hll[1],job:val('p_job'),bio:document.getElementById('p_bio').value.trim(),ints:many('p_int'),avail:many('p_avail'),last_name:last};
    /* fixed once given at sign-up (the database refuses a change), so only sent by an older account that never gave one */
    if(S.me.dob)delete p.dob;if(S.me.gender)delete p.gender;
    if(p.ints.length<MIN_INTS){const d=document.getElementById('ep_int');if(d){d.open=true;d.scrollIntoView({block:'start',behavior:'smooth'})}return toast(`Pick at least ${MIN_INTS} things you like doing`)}
    if(!p.avail.length)return toast("Pick when you're usually free");
    S.me.trusted=tn?{name:tn.slice(0,40),phone:tp.slice(0,20)}:null;save();
    if(await run('save_profile',{p})===undefined)return;
    track('profile_saved');ui.modal=null;toast('Profile saved');render();
  },
  settings:d=>{ui.settings=d.k!=='off';render();scrollTo(0,0)},
  editprofile:d=>{ui.modal={type:'editprofile'};render();if(d.k==='safety')document.getElementById('ep_safety')?.scrollIntoView({block:'start'})},
  /* No photo yet: go straight to the picker. Otherwise offer change/remove. */
  photo:()=>{photoMenu(document.getElementById('p_menu')?.hidden)},
  pickphoto:d=>{photoMenu(false);cropSlot=d.k==='2'&&S.me.photo?2:1;(document.getElementById('p_photo')||photoInput()).click()},
  changephoto:d=>{photoMenu(false);photoRules(d.k==='2'&&S.me.photo?2:1)},
  rmphoto:async()=>{photoMenu(false);if(!await setPhoto(null))return;if(!S.me.face)toast('Photos removed.');if(ui.modal?.type==='editprofile')render();else refreshMyPhoto()},
  /* onboarding */
  addphone:()=>{ui.modal={type:'addphone'};render();document.getElementById('ap_phone')?.focus()},
  apsend:async d=>{
    const again=d.k==='again',n=again?ui.modal.phone.slice(3):phoneDigits(val('ap_phone')),bad=phoneProblem(n);
    if(bad)return toast(bad);
    const wait=again?Math.ceil(((ui.modal.sent||0)+RESEND_MS-Date.now())/1000):0;
    if(wait>0)return toast(`Please wait ${wait}s before asking for a new code`);
    /* pw_set: this account already has a password (it signs in by email); without it, accounts from before 7 Nov
       would be asked to make one once their phone is confirmed */
    const {error}=await SB.auth.updateUser({phone:'+91'+n,data:{pw_set:true}});
    if(error)return toast(friendly(error));
    ui.modal={type:'addphone',step:'code',phone:'+91'+n,sent:Date.now()};render();document.getElementById('ap_code')?.focus();
    if(again)toast('Code sent again');
  },
  apconfirm:async()=>{
    const token=val('ap_code');
    if(!/^\d{6}$/.test(token))return toast('Enter the 6-digit code');
    const {data,error}=await SB.auth.verifyOtp({phone:ui.modal.phone,token,type:'phone_change'});
    if(error)return toast(friendly(error));
    if(data?.user)AUTHU=authOf(data.user);
    ui.modal=null;render();toast('Phone number added');track('phone_added');
  },
  /* sign-up screens 1-4 (startStepsHtml) */
  sunext:()=>{
    const d=suKeep(),st=Math.min(ui.su??suStep(d),SU_STEPS-1);
    if(st===0&&d.ints.length<MIN_INTS)return toast(`Pick at least ${MIN_INTS} things you like doing`);
    if(st===1&&!d.avail.length)return toast("Pick when you're usually free");
    if(st===2){
      const dob=val('s_dob');
      if(!dob)return toast('Add your date of birth');
      if(!(ageOf(dob)>=18)){
        /* signed in already (answered after signing in): the server removes the login, as before. Otherwise there's
           no account yet, so there's nothing to remove. */
        if(ME){ui.modal={type:'under18',dob};render();return}
        d.dob='';suSave(d);render();return toast("Overhere is only for people aged 18 and over, so you can't sign up.");
      }
      d.dob=dob;suSave(d);
    }
    if(st===3&&!d.gender)return toast('Pick your gender');
    if(st<SU_STEPS-1){ui.su=st+1;render();scrollTo(0,0);return}
    ui.su=null;track('signup_basics_done');
    /* no account yet: on to the phone number (screen 5), or the email form where there's no SMS */
    if(!ME)ui.auth=CFG.PHONE_LOGIN?{mode:'phone',was:'up',ok:ui.auth?.ok}:{mode:'up'};
    render();scrollTo(0,0);
  },
  suback:()=>{
    const d=suKeep(),st=Math.min(ui.su??suStep(d),SU_STEPS-1);
    if(st>0){ui.su=st-1;render();scrollTo(0,0);return}
    ui.su=null;ui.auth={mode:'in'};render();scrollTo(0,0);   // before screen 1: back to sign in / create account
  },
  sustep:d=>{obKeep();ui.su=+d.k;if(!ME)ui.auth={...ui.auth,mode:'up'};render();scrollTo(0,0)},   // back from the phone number or screen 9
  /* screen 9: saves the profile with the answers to screens 1-4 */
  ob2:async(d,e)=>{
    const f=obKeep(),s=suLoad(),hll=await placeResolve(f.hood)||placeLL(f.hood,'o_hood');
    if(!f.name)return toast('Add your first name');
    if(!f.last)return toast('Add your last name');
    if(!hll)return toast('Pick your home area from the list, or use your current location');
    if(!f.ok)return toast('Please agree to the Terms to continue');
    if(suStep(s)<SU_STEPS){ui.su=suStep(s);render();return}
    const p={name:f.name,last_name:f.last,dob:s.dob,gender:s.gender,hood:f.hood,lat:hll[0],lng:hll[1],ints:s.ints,avail:s.avail,job:f.job||'',bio:f.bio||'',
      consent:true,terms:true,usage_ok:f.usage};
    e.target.closest('button').disabled=true;
    let r;try{r=await call('save_profile',{p})}catch(err){e.target.closest('button').disabled=false;return}
    if(r?.error==='under18'){suClear();return gone18()}
    OBF={};suClear();
    await refresh();
    track('profile_created');
  },
  under18:async(d,e)=>{
    e.target.closest('button').disabled=true;
    try{await call('save_profile',{p:{dob:ui.modal.dob}})}catch(err){e.target.closest('button').disabled=false;return}
    gone18();
  },
  gone18:()=>{GONE18=false;render()},
  obface:()=>openVerify('face',()=>render()),
  obfaceskip:()=>{ui.faceSkip=true;track('face_skipped');render()},
  doface:()=>openVerify('face',()=>render()),
  /* sign-up finished (face check passed or skipped: onboardHtml calls this) */
  obdone:async()=>{
    if(await run('save_profile',{p:{onboarded:true}})===undefined){ui.obFin=false;ui.faceSkip=false;render();return}
    track('onboarding_done',{face:!!S.me?.face});ui.tab='swipe';render();
  }
};
document.addEventListener('click',e=>{
  if(!e.target.closest('.phw'))photoMenu(false);
  if(!e.target.closest('.vbox'))closePlaceLists();
  if(e.target.matches('input[type=checkbox]')&&e.target.id!=='d_fail'){
    if(e.target.id==='f_all'&&e.target.checked)document.querySelectorAll('.f_g').forEach(x=>x.checked=false);
    else if(e.target.classList.contains('f_g')&&e.target.checked){
      /* every identity ticked is the same as Everyone */
      const gs=document.querySelectorAll('.f_g'),on=[...gs].every(x=>x.checked);
      if(on)gs.forEach(x=>x.checked=false);
      document.getElementById('f_all').checked=on;
    }
  }
  const el=e.target.closest('[data-a]');if(!el)return;
  if(el.dataset.a==='closebg'){A.closebg(el.dataset,e);return}
  const fn=A[el.dataset.a];if(fn){e.stopPropagation();fn(el.dataset,e)}
});
document.addEventListener('input',e=>{
  if(e.target.name==='f_cap'){const c=document.getElementById('f_capx');if(c)c.innerHTML=capNote(+e.target.value)}
  if(e.target.id==='r_note'){const c=document.getElementById('r_cnt');if(c)c.textContent=e.target.value.length}
  if(e.target.id==='mf_t')fbState();
  if(e.target.id==='a_code'){
    const i=e.target,v=i.value.replace(/\D/g,'').slice(0,6);if(i.value!==v)i.value=v;
    if(v&&i.getAttribute('aria-invalid'))fieldMsg('a_code','');
    otpDraw();if(v.length===6)(ui.auth.mode==='ecode'?A.checkecode:A.checkcode)();  // typed, pasted, or filled in from the SMS
  }
  if(e.target.id==='a_phone'){
    const i=e.target,atEnd=i.selectionStart===i.value.length,n=phoneDigits(i.value);
    if(atEnd)i.value=fmtPhone(n);   // reformat only when typing at the end, so the cursor doesn't jump
    if(i.getAttribute('aria-invalid')&&!phoneProblem(n))fieldMsg('a_phone','');
  }
  if(PF[e.target.id])placeList(e.target.id,true);
  if(e.target.id==='a_email'){
    document.getElementById('a_email_hint')?.setAttribute('hidden','');
    if(e.target.getAttribute('aria-invalid')&&EMAIL_RE.test(e.target.value.trim()))fieldMsg('a_email','');
  }
  if(/^a_(email|pw2?)$/.test(e.target.id))pwLive();
  if(e.target.id==='f_desc')descWarn();
});
/* Sign-in forms: Enter, or the main button, runs the form's action. */
document.addEventListener('submit',e=>{const f=e.target.closest?.('form[data-submit]');if(!f)return;e.preventDefault();A[f.dataset.submit]?.(f.dataset,e)});
document.addEventListener('focusout',e=>{
  if(/^a_(email|pw2?)$/.test(e.target.id))authBlur(e);
  if(e.target.id==='a_phone'&&e.target.value.trim())fieldMsg('a_phone',phoneProblem(phoneDigits(e.target.value)));
});
/* the six code boxes: typing always goes on the end */
document.addEventListener('focusin',e=>{if(e.target.id==='a_code'){const i=e.target;setTimeout(()=>i.setSelectionRange(i.value.length,i.value.length),0)}});
document.addEventListener('keyup',e=>{if(e.target.classList?.contains('pwi'))capsWarn(e)});
/* Suggestions stay open while focus is in a search box or its list; clicking one keeps the focus in the box. */
document.addEventListener('mousedown',e=>{if(e.target.closest('.vopt'))e.preventDefault()});
document.addEventListener('focusout',e=>{const id=e.target.id,box=PF[id]&&e.target.closest('.vbox');if(box)setTimeout(()=>{if(!box.contains(document.activeElement))placeList(id,false)},200)});
/* The tap pulse on buttons (.btn.pulse in app.html), restarted on every tap, Enter or Space. Capture phase, so it
   starts before the tap's own action re-renders anything. */
document.addEventListener('click',e=>{const b=e.target.closest?.('.btn');if(!b||b.disabled)return;b.classList.remove('pulse');void b.offsetWidth;b.classList.add('pulse')},true);
document.addEventListener('animationend',e=>{if(e.animationName==='bring')e.target.classList.remove('pulse')});
document.addEventListener('change',e=>{
  if(e.target.name==='s_int'||e.target.name==='p_int'){const el=document.getElementById(e.target.name+'_n'),n=many(e.target.name).length;if(el){el.textContent=intCount(n);el.classList.toggle('ok',n>=MIN_INTS)}const sm=document.getElementById(e.target.name+'_s');if(sm)sm.innerHTML=intSum(many(e.target.name))}
  if(e.target.name==='rt_ok'){const w=document.getElementById('rt_wrong');if(w)w.hidden=e.target.value!=='no'}   // "Something went wrong": still in danger, or report it
  if(e.target.id==='d_from'||e.target.id==='d_to'){
    const f=ui.f;f[e.target.id==='d_from'?'dfrom':'dto']=e.target.value;
    if(f.dfrom&&f.dto&&f.dfrom>f.dto)[f.dfrom,f.dto]=[f.dto,f.dfrom];
    track('filter',{type:'date'});render()}
  if(e.target.id==='p_usage'){const on=e.target.checked;run('save_profile',{p:{usage_ok:on}}).then(r=>{if(r===undefined){e.target.checked=!on;return}toast(on?'Thanks! Usage statistics are on.':'Usage statistics are off, and what was collected is deleted.')})}
  if(e.target.name==='f_day'||e.target.id==='f_date')fixTimes();
  if(e.target.id==='f_tpl'&&ui.modal?.type==='post'){ui.modal.tpl=e.target.value||null;render()}
  if(e.target.name==='fb_r'||e.target.id==='fb_ok'||e.target.id==='mf_ok')fbState();
  if(e.target.id==='p_photo'){const f=e.target.files[0];e.target.value='';openCropper(f)}
});
document.addEventListener('keydown',e=>{
  if(e.target.classList?.contains('pwi'))capsWarn(e);
  if(PF[e.target.id]&&placeKey(e))return;
  const pm=document.getElementById('p_menu');
  if(e.key==='Escape'&&pm&&!pm.hidden){photoMenu(false);document.getElementById('p_pe')?.focus();return}
  if(e.key==='Enter'&&e.target.matches('[role=button][data-a]')){e.target.click();return}
  if(e.key==='Enter'&&e.target.id==='c_in'){const b=document.querySelector('[data-a=send]');if(b)b.click();return}
  if(e.key==='Escape'&&ui.modal&&ui.modal.type!=='verify'&&ui.modal.type!=='mustrate'){closeModal();return}
  if(ui.modal||ui.tab!=='swipe'||!S.me?.obDone||/INPUT|TEXTAREA|SELECT/.test(e.target.tagName))return;
  if(e.key==='ArrowLeft')swipe('left');
  else if(e.key==='ArrowRight')swipe('right');
});

/* ---------- start ---------- */
let starting=null;
/* Invite links open straight to the activity. When it isn't in your list, the server says why, so the message is right. */
const INVITE_MISS={past:'That activity has already happened.',audience:"That activity is for a different group, so it isn't open to you.",
  verify:'That activity is for a limited group. Do the face check (Profile) to see it.'};
async function openInvite(){
  const id=INVITE;if(!id||!S.me?.obDone)return;
  const a=actOf(id);
  if(a){ui.modal={type:a.host==='me'?'host':'detail',id:a.id};render();return}
  const why=await call('invite_info',{p_act:id},true).catch(()=>'gone');
  toast(INVITE_MISS[why]||'That activity is no longer available.');
}
/* A link tapped while the app is already open only changes the address, so load that plan too. */
window.addEventListener('hashchange',async()=>{
  const id=inviteId();if(!id||id===INVITE||!ME||!loaded)return;
  INVITE=id;await refresh();openInvite();
});
/* What sign-up still needs. Phone sign-ups add and confirm an email (emailStepHtml), then create a password
   (pwStepHtml): user_metadata.pw_set records that. Email sign-ups chose their password when they signed up. */
function authOf(u){
  const phone=!!(u.phone&&u.phone_confirmed_at);
  return {phone,email:!!u.email_confirmed_at,mail:u.email||'',pw:!phone||u.user_metadata?.pw_set===true,terms:u.user_metadata?.terms_ok===true};
}
/* WELCOME_FN: the address of the welcome-email Edge Function (supabase/functions/welcome-email), which sends "Welcome
   to Overhere" once a new account is complete; false turns it off. On live it was deployed from the dashboard, which
   gave it the address "smart-service" (the dashboard shows it as welcome-email). If it's redeployed with the CLI as
   welcome-email, change this and WELCOME_FN in app/src/app/_layout.tsx. It sends once per account (it checks), so
   calling it on every start is fine. */
const WELCOME_FN='smart-service';
function welcome(u){
  if(!WELCOME_FN||u?.app_metadata?.welcomed_at||!AUTHU.email||!AUTHU.pw)return;
  edge(WELCOME_FN,{}).catch(e=>console.warn('welcome email',e));
}
async function start(){
  if(starting)return starting;
  starting=(async()=>{
    /* the login check and the first read go out together: waiting for one and then the other doubled the wait */
    early=readState();early.catch(()=>{});
    const {data}=await SB.auth.getUser();
    if(!data?.user){ME=null;starting=null;early=null;render();return}
    ME=data.user.id;MYPHONE=(data.user.phone||'').replace(/\D/g,'').slice(-10);
    AUTHU=authOf(data.user);loaded=false;render();
    welcome(data.user);
    await refresh();
    loadPlaces();
    listen();
    track('app_open',{standalone:isStandalone(),embedded:window.parent!==window});
    openInvite();
  })();
  return starting;
}
applyTheme(themePref());
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change',()=>applyTheme(themePref()));
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();installEvt=e;if(ui.tab==='profile'&&!ui.modal)render()});
if('serviceWorker' in navigator&&(location.protocol==='https:'||location.hostname==='localhost'))addEventListener('load',()=>navigator.serviceWorker.register('sw.js').catch(()=>{}));
/* An installed app can stay open for days, running the code it started with. When you come back to it, check whether
   app.js changed and reload (GitHub Pages gives every file a new etag on every deploy, so app.js answers for all the parts), unless a form or sheet is open: then it checks again next time. */
const appTag=()=>fetch('app.js',{method:'HEAD',cache:'no-store'}).then(r=>r.ok&&(r.headers.get('etag')||r.headers.get('last-modified'))||null,()=>null);
let appTag0=null;appTag().then(t=>{appTag0=t});
document.addEventListener('visibilitychange',async()=>{
  if(document.visibilityState!=='visible'||!appTag0||ui.modal)return;
  const t=await appTag();
  if(t&&t!==appTag0&&!ui.modal&&!saveT)location.reload();
});
/* The welcome page already checked the number (and took the 18+ tick), so the code goes out without a second
   "Send code" tap: wait for the phone screen to be drawn, then press it. */
function autoSend(tries=0){
  delete ui.auth.auto;
  const go=document.getElementById('a_go');
  if(ui.auth.mode==='phone'&&go&&document.getElementById('a_phone'))return A.sendcode({});
  if(tries<40&&ui.auth.mode==='phone')setTimeout(()=>autoSend(tries+1),150);
}
/* What the welcome page's sign-up box passed on (site.js): read once, and only if it's from the last 10 minutes. */
function handoff(){
  let h=null;
  try{h=JSON.parse(sessionStorage.getItem('overhere_handoff'));sessionStorage.removeItem('overhere_handoff')}catch(e){}
  if(!h||!['up','in'].includes(h.mode)||!(Date.now()-h.at<6e5))return null;
  const ok=h.mode==='up'&&h.ok===true;
  if(h.via==='phone'&&CFG.PHONE_LOGIN&&/^\+91[6-9]\d{9}$/.test(h.phone||''))return {mode:'phone',was:h.mode,phone:h.phone,ok,auto:h.mode==='in'||ok};
  if(h.via==='email'&&typeof h.email==='string'&&h.email.length<=120)return {mode:h.mode,email:h.email,ok};
  return null;
}
/* You've been here: from now on the landing page sends you straight to the app (head.js). */
try{localStorage.setItem('overhere_seen','1')}catch(e){}
if(!ONLINE)render();
else{
  /* Opened from a password-reset email: ask for the new password before anything else. */
  if(/type=recovery/.test(location.hash))ui.auth={mode:'newpw'};
  /* The welcome page's sign-up box opens here with ?join or ?signin, and leaves the phone number or email it
     checked in sessionStorage: start on that step with it filled in. */
  else if(/[?&](join|signin)(&|$)/.test(location.search)){ui.auth=handoff()||{mode:/[?&]join(&|$)/.test(location.search)?'up':'in'};history.replaceState(null,'',here()+location.hash);if(ui.auth.auto)autoSend()}
  SB.auth.onAuthStateChange((ev,session)=>{
    /* don't call Supabase from inside this callback: do it just after */
    setTimeout(()=>{
      if(ev==='PASSWORD_RECOVERY'){ui.auth={mode:'newpw'};ME=null;render();return}
      if(ev==='SIGNED_OUT'){ME=null;MYPHONE='';AUTHU={};S=blank();USERS={};loaded=false;ui=freshUi();render();return}
      /* phone accounts start on the "Add your email" step (emailStepHtml) */
      if(session&&session.user.id!==ME&&ui.auth.mode==='code')ui.auth={mode:'eadd'};
      if(session&&session.user.id!==ME&&ui.auth.mode!=='newpw')start();
      else if(!session&&ev==='INITIAL_SESSION')render();
    },0);
  });
  setInterval(()=>{if(ME&&loaded&&document.visibilityState==='visible')refresh(true)},60000);
  setInterval(()=>{if(S.me&&loaded&&tick()&&!ui.modal)render()},30000);
  document.addEventListener('visibilitychange',()=>{if(ME&&loaded&&document.visibilityState==='visible')refresh(true)});
}
