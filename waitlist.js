"use strict";
/* The waitlist page: the form, the "check your inbox" screen, and the page the email's "Confirm my place" button opens
   (waitlist?confirm=...), which puts them on the list. Everything goes through the "waitlist" Edge Function, which checks
   it all again and sends both emails. */
const CFG=window.APP_CONFIG||{};
const FN=(CFG.SUPABASE_URL||'').replace(/\/+$/,'').replace(/\/rest\/v1$/,'')+'/functions/v1/waitlist';
const $=id=>document.getElementById(id);
const OFFLINE="We couldn't reach Overhere. Check your connection and try again.";

async function call(body){
  const headers={apikey:CFG.SUPABASE_ANON_KEY,'Content-Type':'application/json'};
  let r;try{r=await fetch(FN,{method:'POST',headers,body:JSON.stringify(body)})}catch(e){throw new Error(OFFLINE)}
  const j=await r.json().catch(()=>({}));
  if(!r.ok)throw Object.assign(new Error(j.error||'Something went wrong. Please try again.'),{field:j.field});
  return j;
}

/* ---------- checks: the same rules and words as supabase/functions/waitlist/index.ts ---------- */
const tidy=id=>$(id).value.normalize('NFC').replace(/\s+/g,' ').trim();
const PLACE=/^[\p{L}\p{N}][\p{L}\p{M}\p{N}‌‍ '‘’.,()\/&#:–—-]*$/u,TWICE=/(['‘’-])\1/;
const CHECKS={
  first_name:()=>{const v=tidy('first_name');return !v?'Please enter your first name.':!/^\p{L}[\p{L}\p{M}‌‍ '’.-]*$/u.test(v)||TWICE.test(v)||/\.\p{L}{2}/u.test(v)?'Please use letters only for your first name.':''},
  email:()=>/^[a-z0-9_](?:[a-z0-9_'+&-]|\.(?![.@])){0,63}@(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/i.test(tidy('email'))?'':'Please enter a valid email address.',
  city:()=>{const v=tidy('city');return v.length<2||!/\p{L}/u.test(v)?'Please add your city so we know when to invite you.':!PLACE.test(v)||TWICE.test(v)?'Please use letters, numbers and simple punctuation for your city.':''},
  area:()=>{const v=tidy('area');return v&&(!PLACE.test(v)||TWICE.test(v))?'Please use letters, numbers and simple punctuation for your area.':''},
  age_ok:()=>$('age_ok').checked?'':"Please confirm you're 18 or older to join.",
  privacy_ok:()=>$('privacy_ok').checked?'':'Please agree to the Privacy Policy to join.',
};
function show(id,msg){$(id+'_err').textContent=msg;if(msg)$(id).setAttribute('aria-invalid','true');else $(id).removeAttribute('aria-invalid');return !msg}
/* A field is checked when you leave it with something typed in it, and an error goes as soon as it's fixed. */
for(const id of Object.keys(CHECKS)){
  const el=$(id),box=el.type==='checkbox';
  if(!box)el.addEventListener('blur',()=>{if(el.value.trim())show(id,CHECKS[id]())});
  el.addEventListener(box?'change':'input',()=>{if(el.hasAttribute('aria-invalid')&&!CHECKS[id]())show(id,'')});
}

/* ---------- CAPTCHA (Cloudflare Turnstile), as in app.js: invisible unless Cloudflare wants a tap ---------- */
let tsP=null,tsId=null;
function tsLoad(){
  if(window.turnstile)return Promise.resolve();
  return tsP||(tsP=new Promise((ok,bad)=>{const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.async=true;
    s.onload=()=>ok();s.onerror=()=>{tsP=null;bad(new Error("The security check couldn't load. Check your connection and try again."))};document.head.appendChild(s)}));
}
async function captcha(){
  if(!CFG.TURNSTILE_SITE_KEY)return undefined;
  await tsLoad();
  let box=$('cf_box');
  if(!box){box=document.createElement('div');box.id='cf_box';document.body.appendChild(box)}
  return new Promise((ok,bad)=>{
    if(tsId!==null){try{window.turnstile.remove(tsId)}catch(e){}}
    const done=()=>box.classList.remove('show');
    tsId=window.turnstile.render(box,{sitekey:CFG.TURNSTILE_SITE_KEY,appearance:'interaction-only',
      'before-interactive-callback':()=>box.classList.add('show'),
      callback:t=>{done();ok(t)},'error-callback':()=>{done();bad(new Error('The security check failed. Please try again.'))},
      'timeout-callback':()=>{done();bad(new Error('The security check timed out. Please try again.'))}});
  });
}

/* ---------- the form ---------- */
let busy=false,joined=null;
const join=async()=>call({...joined,captcha:await captcha()});
$('f').addEventListener('submit',async e=>{
  e.preventDefault();
  if(busy)return;
  $('form_err').textContent='';
  const wrong=Object.keys(CHECKS).filter(id=>!show(id,CHECKS[id]()));
  if(wrong.length){$(wrong[0]).focus();return}
  const src=document.querySelector('input[name=source]:checked');
  joined={first_name:tidy('first_name'),email:tidy('email'),city:tidy('city'),area:tidy('area')||null,source:src?src.value:null,age_ok:true,privacy_ok:true};
  busy=true;$('go').setAttribute('aria-disabled','true');$('go').textContent='Joining…';
  try{done((await join()).mail)}
  catch(err){
    if(err.field&&$(err.field+'_err')){show(err.field,err.message);$(err.field).focus()}
    else $('form_err').textContent=err.message;
  }
  busy=false;$('go').removeAttribute('aria-disabled');$('go').textContent='Join the waitlist';
});

/* ---------- check your inbox ---------- */
const FAILED="We couldn't send your email just now. Please try again in a minute.";
function screen(id){for(const v of ['v_form','v_done','v_confirm'])$(v).hidden=v!==id;$(id).classList.add('in')}
function done(mail){
  const failed=mail==='failed';
  $('done_t').textContent=failed?`Almost there, ${joined.first_name}.`:`Check your inbox, ${joined.first_name}.`;
  $('done_p').textContent=failed?FAILED:"We've sent you an email. Click \u201cConfirm my place\u201d in it to join the waitlist.";
  $('done_to').textContent=joined.email;
  $('done_a').textContent=failed?'Your email:':'Sent to';
  $('done_b').textContent=failed?'You can':"Can't find it? Check your spam folder, or";
  screen('v_done');scrollTo(0,0);$('done_t').focus({preventScroll:true});
  if(!failed)wait();
}
/* one email a minute, the same as the database allows */
function wait(){
  const until=Date.now()+61000,b=$('again');
  b.disabled=true;
  const tick=()=>{
    const s=Math.ceil((until-Date.now())/1000);
    if(s>0){$('again_wait').textContent=` in ${Math.min(s,60)}s`;setTimeout(tick,1000)}
    else{b.disabled=false;$('again_wait').textContent=''}
  };
  tick();
}
$('again').addEventListener('click',async()=>{
  const b=$('again'),msg=$('again_msg');
  b.disabled=true;msg.textContent='Sending…';
  try{
    const {mail}=await join();
    if(mail==='failed'){msg.textContent=FAILED;b.disabled=false;return}
    if(mail==='sent')done(mail);else wait();
    msg.textContent=mail==='sent'?'Sent again.':"We've already sent it a few times. Please check your spam folder, or try again tomorrow.";
  }catch(e){msg.textContent=e.message;b.disabled=false}
});

/* ---------- the link in the email ---------- */
const token=new URLSearchParams(location.search).get('confirm');
async function confirm(){
  $('conf_retry').hidden=true;$('conf_t').textContent='Confirming your place…';$('conf_p').textContent='';
  try{
    const j=await call({confirm:token});
    $('conf_ok').hidden=!j.ok;$('conf_join').hidden=j.ok;
    $('conf_t').textContent=j.ok?`Yay! You're on the list, ${j.first_name}.`:"This link didn't work.";
    $('conf_p').textContent=j.ok?"Your place is confirmed. We'll email you when your zone opens.":'It may be incomplete. Open it from the email again, or join the waitlist to get a new one.';
    if(j.ok){document.title="You're on the Overhere waitlist";history.replaceState(null,'',location.pathname)}
  }catch(e){$('conf_t').textContent="We couldn't confirm your place.";$('conf_p').textContent=e.message;$('conf_retry').hidden=false}
  $('conf_t').focus({preventScroll:true});
}
$('conf_retry').addEventListener('click',confirm);
if(token!==null){screen('v_confirm');confirm()}
