"use strict";
/* Part of the app (app.html loads the parts in order, app.js last): sign-in, sign-up and their checks. */
/* ---------- render: sign-in and onboarding ---------- */
const LOGO='<div class="logo" style="font-size:22px;margin-bottom:14px"><span class="dots"><i></i><i></i></span>Overhere</div>';
/* Sign-in fields: an icon in front and a message line under each. Password boxes also get a show/hide button and a Caps Lock warning. */
const emailField=()=>`<label for="a_email">Email</label><div class="fi">${I('mail',18)}<input id="a_email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" maxlength="120" placeholder="you@example.com" value="${esc(ui.auth.email||'')}" aria-describedby="a_email_err a_email_hint"></div>
  <p class="ferr" id="a_email_err" aria-live="polite"></p><p class="fhint" id="a_email_hint" aria-live="polite" hidden></p>`;
const pwField=(id,label,ac,side='')=>`<div class="lrow"><label for="${id}">${label}</label>${side}</div><div class="fi">${I('lock',18)}<input id="${id}" class="pwi" type="password" autocomplete="${ac}" maxlength="72" autocapitalize="off" spellcheck="false" aria-describedby="${id}_err ${id}_caps"><button type="button" class="pwt" data-a="pwshow" data-id="${id}" aria-label="Show password" aria-pressed="false">${I('eye',18)}</button></div>
  <p class="caps" id="${id}_caps" hidden>${I('alert-triangle',14)} Caps Lock is on</p><p class="ferr" id="${id}_err" aria-live="polite"></p>`;
const pwMeter=()=>`<div class="pws" id="a_pws" data-s="0">
  <p class="pwl"><span>Password strength</span><b id="a_pwl" aria-live="polite"></b></p><div class="pwbar"><i></i><i></i><i></i><i></i></div>
  <p class="pwtip" id="a_pwtip" aria-live="polite" hidden></p>
  <ul class="pwr">${PW_RULES.map(([t])=>`<li><span class="pwc">${I('check',11)}</span>${t}</li>`).join('')}</ul></div>`;
const ERRBOX='<p class="fbad" id="a_formerr" role="alert" hidden></p>';
const goBtn=t=>`<button class="btn" id="a_go" type="submit"><span class="spin" aria-hidden="true"></span>${t}</button>`;
/* "Open Gmail" and the like on the check-your-email screen, for the big providers. */
const INBOX=[[/^(gmail|googlemail)\.com$/,'Gmail','https://mail.google.com/'],[/^(outlook|hotmail|live|msn)\.[a-z.]+$/,'Outlook','https://outlook.live.com/mail/'],
  [/^(yahoo|ymail)\.[a-z.]+$/,'Yahoo Mail','https://mail.yahoo.com/'],[/^(icloud|me|mac)\.com$/,'iCloud Mail','https://www.icloud.com/mail'],
  [/^rediffmail\.com$/,'Rediffmail','https://mail.rediff.com/'],[/^(proton\.me|protonmail\.com)$/,'Proton Mail','https://mail.proton.me/']];
const inboxOf=email=>{const d=(email.split('@')[1]||'').toLowerCase(),m=INBOX.find(([re])=>re.test(d));return m?[m[1],m[2]]:null};
function authHtml(){
  if(!ONLINE)return `<div class="ob">${LOGO}<h1 class="pt">Open the live site</h1><p class="sub">Overhere keeps plans, requests and chats in its online database, so it only works from the published site (an https:// address), not from a file on your computer.</p></div>`;
  if(ME&&!loaded)return `<div class="ob">${LOGO}<p class="mute">${ui.err?esc(ui.err)+' <button class="lnk" data-a="retry">Try again</button> · <button class="lnk" data-a="signout">Sign out</button>':'Loading…'}</p></div>`;
  const md=ui.auth.mode;
  /* a new account answers sign-up screens 1-4 first, then gives its phone number (screen 5; the email form where there's no SMS) */
  if(md==='up'&&suOn())return startStepsHtml();
  if(md==='up'&&CFG.PHONE_LOGIN){ui.auth={...ui.auth,mode:'phone',was:'up'};return authHtml()}
  if(md==='check'){
    const email=ui.auth.email||'',reset=ui.auth.kind==='reset',left=Math.ceil(((ui.auth.sent||0)+RESEND_MS-Date.now())/1000),box=inboxOf(email);
    return `<div class="ob">${LOGO}<div class="mailic">${I('mail',30)}</div><h1 class="pt">Check your email</h1><p class="sub">We sent a link to <b>${esc(email)}</b>. Open it on this device to ${reset?'choose a new password':'confirm your account, then sign in'}. It can take a minute, and sometimes lands in spam.</p>
    ${box?`<a class="btn" href="${box[1]}" target="_blank" rel="noopener">${I('mail',16)} Open ${box[0]}</a><div style="height:8px"></div>`:''}
    <button class="btn ${box?'ghost':'sec'}" data-a="authmode" data-k="in">Back to sign in</button>
    <p class="small" style="text-align:center;margin-top:14px">Didn't get it? <button class="lnk" id="a_resend" data-a="resendmail"${left>0?' disabled':''}>${left>0?`Resend email in ${left}s`:'Resend email'}</button>${reset?'':' · <button class="lnk" data-a="authmode" data-k="up">Use a different email</button>'}</p></div>`;
  }
  if(md==='reset')return `<div class="ob">${LOGO}<h1 class="pt">Reset your password</h1><p class="sub">We'll email you a link to choose a new one.</p>
    <form id="a_form" data-submit="forgot" novalidate>${emailField()}<div style="height:16px"></div>${ERRBOX}${goBtn('Send reset link')}</form>
    <div style="height:8px"></div><button class="btn ghost" data-a="authmode" data-k="in">Back</button></div>`;
  if(md==='newpw')return `<div class="ob">${LOGO}<h1 class="pt">Choose a new password</h1><p class="sub">Pick one you don't use anywhere else.</p>
    <form id="a_form" data-submit="setpw" novalidate>${pwField('a_pw','New password','new-password')}${pwMeter()}${pwField('a_pw2','Confirm new password','new-password')}
    <div style="height:16px"></div>${ERRBOX}${goBtn('Save password')}</form></div>`;
  /* Phone: one flow for new and returning people. The code signs you in, and makes the account the first time. */
  if(md==='phone'){
    const up=ui.auth.was==='up';
    return `<div class="ob">${LOGO}${up?suBar():''}<div class="mailic">${I('phone',28)}</div><h1 class="pt">${up?'Sign up with phone':'Sign in with phone'}</h1><p class="sub">We'll text you a 6-digit code to confirm it's you.${up?" Next you'll add your email and a password.":''}</p>
    <form id="a_form" data-submit="sendcode" novalidate><label for="a_phone">Mobile number</label>
    <div class="fi tel"><span class="cc">${I('phone',16)}+91</span><input id="a_phone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="16" placeholder="98765 43210" value="${esc(ui.auth.phone?fmtPhone(ui.auth.phone.slice(3)):'')}" aria-describedby="a_phone_err a_phone_note"></div>
    <p class="ferr" id="a_phone_err" aria-live="polite"></p><p class="fhint" id="a_phone_note">Indian mobile numbers only.</p>
    ${up?agebox():''}<div style="height:18px"></div>${ERRBOX}${goBtn('Send code')}</form>
    <div style="height:8px"></div><button class="btn ghost" ${up?'data-a="sustep" data-k="3"':'data-a="authmode" data-k="in"'}>Back</button>
    <p class="small mute" style="text-align:center;margin-top:12px">${up?'':'By signing in you agree to our <a href="terms" target="_blank" rel="noopener" style="color:inherit">Terms</a> and <a href="privacy" target="_blank" rel="noopener" style="color:inherit">Privacy policy</a>. '}Standard SMS rates may apply.</p></div>`;
  }
  if(md==='code'){
    const left=Math.ceil((ui.auth.sent+RESEND_MS-Date.now())/1000);
    return `<div class="ob">${LOGO}${ui.auth.was==='up'?suBar():''}<div class="mailic">${I('message-circle',28)}</div><h1 class="pt">Enter the code</h1><p class="sub">We sent a 6-digit code to <b>+91 ${esc(fmtPhone(ui.auth.phone.slice(3)))}</b>. <button class="lnk" style="padding:0" data-a="authmode" data-k="phone">Edit</button></p>
    <form id="a_form" data-submit="checkcode" novalidate><label for="a_code">Verification code</label>
    <div class="otp"><input id="a_code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*" spellcheck="false" aria-describedby="a_code_err"><div class="otpc" aria-hidden="true">${'<span></span>'.repeat(6)}</div></div>
    <p class="ferr" id="a_code_err" aria-live="polite"></p>
    <div style="height:18px"></div>${ERRBOX}${goBtn('Verify')}</form>
    <p class="small" style="text-align:center;margin-top:14px">Didn't get it? <button class="lnk" id="a_resend" data-a="sendcode" data-k="again"${left>0?' disabled':''}>${left>0?`Resend code in ${left}s`:'Resend code'}</button> · <button class="lnk" data-a="authmode" data-k="phone">Change number</button></p></div>`;
  }
  /* anim: the tab you just left. The pill starts there and authmode slides it across. */
  const up=md==='up',was=ui.auth.anim;
  return `<div class="ob">${LOGO}<p class="mute">Do things in your city with company. Post a plan you are already making, pick who joins. Not a dating app.</p>
    <div class="seg atab${(was?was==='up':up)?' up':''}"><button type="button" class="${up?'':'on'}" aria-pressed="${!up}" data-a="authmode" data-k="in">Sign in</button><button type="button" class="${up?'on':''}" aria-pressed="${up}" data-a="authmode" data-k="up">Create account</button></div>
    <div class="aswap${was?' in':''}"><h1 class="pt" style="margin-bottom:18px">${up?'Create your account':'Welcome back'}</h1>
    ${CFG.PHONE_LOGIN?`<button class="btn out" data-a="authmode" data-k="phone">${I('phone',16)} Continue with phone</button>
    <div class="or">or with email</div>`:''}
    <form id="a_form" data-submit="${up?'signup':'signin'}" novalidate>${emailField()}
    ${pwField('a_pw','Password',up?'new-password':'current-password',up?'':'<button type="button" class="lnk" data-a="authmode" data-k="reset">Forgot password?</button>')}
    ${up?pwMeter()+pwField('a_pw2','Confirm password','new-password')+agebox():''}
    <div style="height:18px"></div>${ERRBOX}${goBtn(up?'Create account':'Sign in')}</form>
    <p class="small" style="text-align:center;margin-top:14px">${up?'Already have an account? <button class="lnk" data-a="authmode" data-k="in">Sign in</button>'
      :'New here? <button class="lnk" data-a="authmode" data-k="up">Create an account</button>'}</p>
    <p class="small mute" style="text-align:center;margin-top:10px"><a href="terms" target="_blank" rel="noopener" style="color:inherit">Terms</a> · <a href="guidelines" target="_blank" rel="noopener" style="color:inherit">Community guidelines</a> · <a href="privacy" target="_blank" rel="noopener" style="color:inherit">Privacy policy</a> · <a href="copyright" target="_blank" rel="noopener" style="color:inherit">Copyright</a> · <a href="credits" target="_blank" rel="noopener" style="color:inherit">Credits</a></p></div></div>`;
}
/* Phone accounts also need a confirmed email: add it, then type the code Supabase emails ("Change email address"
   template, supabase/templates/change-email.html). Comes before onboarding, and once for older phone accounts. */
function emailStepHtml(){
  if(ui.auth.mode==='ecode'){
    const left=Math.ceil(((ui.auth.sent||0)+RESEND_MS-Date.now())/1000),box=inboxOf(ui.auth.email||'');
    return `<div class="ob">${LOGO}${suBar()}<div class="mailic">${I('mail',30)}</div><h1 class="pt">Enter the code</h1><p class="sub">We sent a 6-digit code to <b>${esc(ui.auth.email)}</b>. <button class="lnk" style="padding:0" data-a="emailstep">Edit</button> It can take a minute, and sometimes lands in spam.</p>
    <form id="a_form" data-submit="checkecode" novalidate><label for="a_code">Code from the email</label>
    <div class="otp"><input id="a_code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" pattern="[0-9]*" spellcheck="false" aria-describedby="a_code_err"><div class="otpc" aria-hidden="true">${'<span></span>'.repeat(6)}</div></div>
    <p class="ferr" id="a_code_err" aria-live="polite"></p>
    <div style="height:18px"></div>${ERRBOX}${goBtn('Confirm email')}</form>
    ${box?`<div style="height:8px"></div><a class="btn ghost" href="${box[1]}" target="_blank" rel="noopener">${I('mail',16)} Open ${box[0]}</a>`:''}
    <p class="small" style="text-align:center;margin-top:14px">Didn't get it? <button class="lnk" id="a_resend" data-a="resendecode"${left>0?' disabled':''}>${left>0?`Resend code in ${left}s`:'Resend code'}</button> · <button class="lnk" data-a="emailstep">Use a different email</button></p></div>`;
  }
  return `<div class="ob">${LOGO}${suBar()}<div class="mailic">${I('mail',30)}</div><h1 class="pt">Add your email</h1><p class="sub">Your phone number is confirmed. Now add your email and confirm it with a code. It's for account emails only, and nobody else sees it.</p>
    <form id="a_form" data-submit="addemail" novalidate>${emailField()}<div style="height:16px"></div>${ERRBOX}${goBtn('Send code')}</form>
    <p class="small mute" style="text-align:center;margin-top:14px"><button class="lnk" data-a="signout">Sign out</button></p></div>`;
}
/* Phone sign-ups, after the email: choose a password. Then they can also sign in with that email and password.
   Older phone accounts see this once too. */
function pwStepHtml(){
  return `<div class="ob">${LOGO}${suBar()}<div class="mailic">${I('lock',30)}</div><h1 class="pt">Create a password</h1><p class="sub">Your email is confirmed. Now choose a password, so you can also sign in with <b>${esc(AUTHU.mail)}</b> and this password.</p>
    <form id="a_form" data-submit="phonepw" novalidate><input type="email" name="username" autocomplete="username" value="${esc(AUTHU.mail)}" readonly hidden>
    ${pwField('a_pw','Password','new-password')}${pwMeter()}${pwField('a_pw2','Confirm password','new-password')}
    <div style="height:16px"></div>${ERRBOX}${goBtn('Save password')}</form>
    <p class="small mute" style="text-align:center;margin-top:14px"><button class="lnk" data-a="signout">Sign out</button></p></div>`;
}
/* ---------- sign-up, in the order of the 19 Nov spec (the same as the app's lib/signup.ts) ----------
     1 interests · 2 when you're free · 3 date of birth · 4 gender   (before the account exists: kept in this browser)
     5 phone · 6 SMS code · 7 email · 8 email code · 8b password     (authHtml 'phone' and 'code', emailStepHtml, pwStepHtml)
     9 name, what you do, about you, home area                       (onboardHtml: saves the profile with 1-4)
     10 two photos · 11 face check                                   (onboardHtml: both can be skipped)
   From screen 5 a bar shows how much is done (suPct), the same score as the card on Profile. ui.su is the screen of
   1-4 on show, or null to show the first one still unanswered (if any). */
const SU_KEY='overhere_signup',SU_STEPS=4;
function suLoad(){
  try{const d=JSON.parse(localStorage.getItem(SU_KEY)||'null')||{};
    return {ints:Array.isArray(d.ints)?d.ints.filter(x=>typeof x==='string').slice(0,60):[],avail:Array.isArray(d.avail)?d.avail.filter(x=>typeof x==='string').slice(0,10):[],
      dob:/^\d{4}-\d{2}-\d{2}$/.test(d.dob||'')?d.dob:'',gender:GENDERS.includes(d.gender)?d.gender:''}}
  catch(e){return {ints:[],avail:[],dob:'',gender:''}}
}
function suSave(d){try{localStorage.setItem(SU_KEY,JSON.stringify(d))}catch(e){}}
function suClear(){try{localStorage.removeItem(SU_KEY)}catch(e){}}
const suStep=d=>d.ints.length<MIN_INTS?0:!d.avail.length?1:!d.dob?2:!d.gender?3:4;
const suOn=()=>ui.su!=null||suStep(suLoad())<SU_STEPS;
/* 30 for screens 1-4, then phone, email, the details, two photos and the face check: 100 with everything */
function suItems(){
  const m=S.me;
  return [['about','Interests, free times, age and gender',30,!!m||suStep(suLoad())===SU_STEPS],['phone','Phone number',10,!!AUTHU.phone],['email','Email',10,!!AUTHU.email],
    ['details','Name and home area',10,!!m],['job','What you do',5,!!m?.job?.trim()],['bio','About you',5,!!m?.bio?.trim()],['photos','Two photos',15,twoPhotos()],['face','Face check',15,!!m?.face]]
    .map(([key,label,pts,done])=>({key,label,pts,done}));
}
const suPct=()=>suItems().reduce((n,x)=>n+(x.done?x.pts:0),0);
const pctBar=(p,label=true)=>`<div class="supb" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${p}" aria-label="Profile ${p}% done"><div class="supt"><i style="width:${p}%"></i></div>${label?`<span>${p}% done</span>`:''}</div>`;
const suBar=()=>pctBar(suPct());
/* Screens 1-4. Each answer is kept in this browser as it's given (suKeep), so leaving and coming back keeps them. */
function startStepsHtml(){
  const d=suLoad(),st=Math.min(ui.su??suStep(d),SU_STEPS-1),today=new Date().toISOString().slice(0,10);
  ui.su=st;   // the screen on show stays put while its answers change, until Next or Back
  const bars=`<div class="obbar" role="img" aria-label="Step ${st+1} of ${SU_STEPS}">${Array.from({length:SU_STEPS},(_,k)=>`<i class="${k<=st?'on':''}"></i>`).join('')}</div>`;
  const body=st===0?`<h1 class="pt">What do you like doing?</h1><p class="sub">Pick at least ${MIN_INTS}. We use them to show you plans you'll like.</p>${intOpts('s_int',d.ints)}`
    :st===1?`<h1 class="pt">When are you usually free?</h1><p class="sub">Pick all that fit.</p>${opts('s_avail',TIMES,d.avail)}`
    :st===2?`<h1 class="pt">When were you born?</h1><p class="sub">Overhere is for people aged 18 and over. People see your age, never the date. <b>You can't change it later.</b></p>
      <label for="s_dob">Date of birth</label><input id="s_dob" type="date" max="${today}" value="${esc(d.dob)}">`
    :`<h1 class="pt">What's your gender?</h1><p class="sub">Hosts can open a plan to some genders only. <b>You can't change it later.</b></p>
      <div class="opts" role="radiogroup" aria-label="Gender">${GENDERS.map(g=>`<label class="opt"><input type="radio" name="s_gender" value="${g}" ${d.gender===g?'checked':''}>${g}</label>`).join('')}</div>`;
  const back=st>0||!ME?'<div style="height:8px"></div><button class="btn sec" data-a="suback">Back</button>':'';
  return `<div class="ob">${LOGO}${bars}${body}<div style="height:18px"></div><button class="btn" data-a="sunext">Next</button>${back}
    ${ME?'<p class="small" style="text-align:center;margin-top:14px"><button class="lnk" data-a="signout">Sign out</button></p>':''}</div>`;
}
/* what's on screen 1-4 right now, into the draft */
function suKeep(){
  const d=suLoad();
  if(document.getElementById('s_int_n'))d.ints=many('s_int');
  if(document.querySelector('input[name=s_avail]'))d.avail=many('s_avail');
  if(document.querySelector('input[name=s_gender]'))d.gender=document.querySelector('input[name=s_gender]:checked')?.value||'';
  suSave(d);return d;
}
/* Screen 9's answers between redraws (a place picked, a failed save), starting empty. */
let OBF={};
function obKeep(){
  const d=OBF;
  if(document.getElementById('o_name')){d.name=val('o_name');d.last=val('o_last');d.job=val('o_job');d.bio=(document.getElementById('o_bio')?.value||'').trim();d.hood=val('o_hood');
    d.ok=AUTHU.terms||!!document.getElementById('o_ok')?.checked;d.usage=!!document.getElementById('o_usage')?.checked}
  return d;
}
function onboardHtml(){
  let body;
  const out='<p class="small" style="text-align:center;margin-top:14px"><button class="lnk" data-a="signout">Sign out</button></p>';
  if(!S.me){
    if(suOn())return startStepsHtml();
    const d=OBF,tgt='target="_blank" rel="noopener" style="color:inherit"';
    body=`${LOGO}${suBar()}<h1 class="pt">About you</h1>
    <label for="o_name">First name</label><input id="o_name" maxlength="40" autocomplete="given-name" value="${esc(d.name||'')}">
    <label for="o_last">Last name</label><input id="o_last" maxlength="40" autocomplete="family-name" value="${esc(d.last||'')}">
    <label for="o_job">What you do</label><input id="o_job" maxlength="40" placeholder="e.g. Designer, student" value="${esc(d.job||'')}">
    <label for="o_bio">About you</label><textarea id="o_bio" maxlength="300" placeholder="Hosts see this when you ask to join">${esc(d.bio||'')}</textarea>
    <label for="o_hood">Home area</label>${placeBox('o_hood','Search your area or city, e.g. Indiranagar, Bengaluru',d.hood,'Areas in India')}
    ${locBtn('o_hood','Use my current location')}<p class="small mute" style="margin-top:6px">You'll see plans within ${NEAR_KM} km.</p>
    ${AUTHU.terms?'':`<label class="chk top" style="margin-top:18px"><input type="checkbox" id="o_ok" ${d.ok?'checked':''}> <span>I agree to the <a href="terms" ${tgt}>Terms</a> and <a href="privacy" ${tgt}>Privacy policy</a></span></label>`}
    <label class="chk top" style="margin-top:${AUTHU.terms?18:10}px"><input type="checkbox" id="o_usage" ${d.usage?'checked':''}> <span>Share usage statistics to help improve Overhere (optional)</span></label>
    <div style="height:18px"></div><button class="btn" data-a="ob2">Continue</button><div style="height:8px"></div><button class="btn sec" data-a="sustep" data-k="3">Back</button>${out}`;
  }else if(S.me.face||ui.faceSkip){
    /* face check passed, or skipped: sign-up is finished, which opens the app */
    if(!ui.obFin){ui.obFin=true;setTimeout(()=>A.obdone(),0)}
    body=`${LOGO}<p class="mute">Loading…</p>`;
  }else if(!twoPhotos())body=`${LOGO}${suBar()}<h1 class="pt">Add two photos of you</h1><p class="sub">The first is your profile picture. The face check compares your face with both.</p>${photoPair()}
    <div style="height:8px"></div><button class="btn sec" data-a="obfaceskip">Skip for now</button>
    <p class="small mute" style="text-align:center;margin-top:10px">You can skip this and browse. Posting and joining plans need the photos and the face check.</p>${out}`;
  else body=`${LOGO}${suBar()}<h1 class="pt">Quick face check</h1><p class="sub">Shows people you're real and the person in your photos. You need it to post or join plans.</p><div class="ob-av">${av('me','lg')}</div><button class="btn" data-a="obface">Start face check</button>
    <div style="height:8px"></div><button class="btn sec" data-a="obfaceskip">Skip for now</button>${out}`;
  return `<div class="ob">${body}</div>`;
}

/* Under 18: the server has deleted the login (save_profile). Clear this device too and say what happened. */
async function gone18(){GONE18=true;ui.modal=null;try{localStorage.removeItem(photoKey())}catch(e){}try{await SB.auth.signOut({scope:'local'})}catch(e){}render()}
/* ---------- sign-in form checks ---------- */
const EMAIL_RE=/^[^@\s]+@[^@\s]+\.[^@\s]+$/;
const PW_RULES=[['8+ characters',p=>p.length>=8],['A letter',p=>/[a-z]/i.test(p)],['A number',p=>/\d/.test(p)],['A capital letter (stronger)',p=>/[A-Z]/.test(p)],['A symbol (stronger)',p=>/[^A-Za-z0-9]/.test(p)]];
const COMMON_PW=new Set(['password','password1','password12','password123','passw0rd','12345678','123456789','1234567890','87654321','11111111','00000000',
  'qwerty12','qwerty123','qwertyuiop','asdfghjkl','1q2w3e4r','zaq12wsx','abc12345','abcd1234','iloveyou','letmein1','welcome1','welcome123','admin123',
  'sunshine','princess','football','baseball','superman','monkey123','india123','india@123','overhere','overhere1']);
/* Words people build passwords around. Matched anywhere, after undoing look-alike swaps, so "P@ssw0rd" is still "password". */
const WEAK_WORDS=['password','passwd','pass','welcome','qwerty','admin','india','bharat','love','letmein','hello','secret','monkey','dragon',
  'cricket','football','baseball','soccer','sunshine','princess','master','login','user','test','overhere','tagalong','angel','shadow','super',
  'batman','killer','computer','internet','google','facebook','summer','winter','flower','freedom','whatever','trustno','starwars','pokemon',
  'naruto','cheese','chocolate','money','family','friend','happy','lucky','apple','orange','banana','mother','father','baby','delhi','mumbai',
  'punjab','chandigarh','krishna','ganesh','sairam','hunter','charlie','michael','jordan','iloveyou','pakistan']
  .sort((a,b)=>b.length-a.length);
const LEET={'@':'a','4':'a','0':'o','1':'i','!':'i','|':'l','3':'e','5':'s','$':'s','7':'t'};
const KEYS=['qwertyuiop','asdfghjkl','zxcvbnm','1qaz2wsx3edc4rfv'];
/* 0 to 4, from a rough count of how many guesses the password would take. Each character you'd have to guess adds a lot;
   a common word, a year, a run like 123 or qwerty, or a repeat adds only a little, however it's dressed up with capitals
   and symbols. Also says what made it weak (why, and the part it found), for the hint under the field. */
function pwScore(p,email){
  const lo=p.toLowerCase(),n=[...lo].map(c=>LEET[c]||c).join(''),user=(email.split('@')[0]||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  if(COMMON_PW.has(lo)||COMMON_PW.has(n)||/^(.)\1+$/.test(p))return {s:0,why:'common'};
  const used=Array(p.length).fill(false),found=[];let bits=0;
  /* claim p[i..j) for a weak part, if none of it is claimed yet */
  const take=(i,j,cost,why)=>{for(let k=i;k<j;k++)if(used[k])return;for(let k=i;k<j;k++)used[k]=true;bits+=cost;found.push({why,hit:p.slice(i,j)})};
  const each=(s,w,fn)=>{for(let i=s.indexOf(w);i>=0;i=s.indexOf(w,i+1))fn(i)};
  if(user.length>=3)each(n,user,i=>take(i,i+user.length,6,'email'));
  WEAK_WORDS.forEach(w=>each(n,w,i=>take(i,i+w.length,10+(/[A-Z]/.test(p.slice(i,i+w.length)))+(lo.slice(i,i+w.length)!==w),'word')));
  KEYS.forEach(r=>{for(let len=r.length;len>=4;len--)for(let a=0;a+len<=r.length;a++){const w=r.slice(a,a+len);each(lo,w,i=>take(i,i+len,5,'keys'));each(lo,[...w].reverse().join(''),i=>take(i,i+len,5,'keys'))}});
  for(const m of p.matchAll(/(19|20)\d\d/g))take(m.index,m.index+4,5,'year');
  /* runs like abc, 123, 987: each step one letter or digit up, or down */
  for(let i=0;i<lo.length-2;){
    const d=lo.charCodeAt(i+1)-lo.charCodeAt(i);let j=i+1;
    if(Math.abs(d)===1&&/[a-z0-9]/.test(lo[i]))while(j<lo.length&&lo.charCodeAt(j)-lo.charCodeAt(j-1)===d&&/[a-z0-9]/.test(lo[j]))j++;
    if(j-i>=3){take(i,j,4,'run');i=j}else i++;
  }
  for(const m of p.matchAll(/(.)\1{2,}/g))take(m.index,m.index+m[0].length,6,'repeat');
  for(const m of p.matchAll(/(.{2,}?)\1+/g))take(m.index+m[1].length,m.index+m[0].length,2,'repeat');
  const pool=(/[a-z]/.test(p)?26:0)+(/[A-Z]/.test(p)?26:0)+(/\d/.test(p)?10:0)+(/[^A-Za-z0-9]/.test(p)?33:0);
  bits+=used.filter(u=>!u).length*Math.log2(pool||1);
  return {s:bits<30?1:bits<40?2:bits<55?3:4,...(found[0]||{})};
}
/* What to say about a weak password: names the part that gives it away. */
function pwHint({why,hit}){
  return why==='common'?'This is one of the first passwords attackers try. Pick something less common'
    :why==='email'?"Leave your email name out of your password"
    :why==='word'?`Common words like "${hit}" are easy to guess, even with symbols swapped in`
    :why==='keys'?`Keyboard patterns like "${hit}" are easy to guess`
    :why==='run'?`Runs like "${hit}" are easy to guess`
    :why==='year'?`Years like ${hit} are easy to guess`
    :why==='repeat'?'Repeated characters add little. Mix it up'
    :'Longer is stronger: try three or four random words together';
}
/* The hard rules (the spec's): 8+ characters, a letter and a number, no part of your email, not a common password.
   On top of those, anything the strength score calls weak gets a hint and has to change. Same rules in app/src/lib/password.ts. */
function pwProblem(p,email){
  if(p.length<8)return 'Use at least 8 characters';
  if(!/[a-z]/i.test(p)||!/\d/.test(p))return 'Use at least one letter and one number';
  const lo=p.toLowerCase(),n=[...lo].map(c=>LEET[c]||c).join(''),user=(email.split('@')[0]||'').toLowerCase().replace(/[^a-z0-9]/g,'');
  if(email&&(lo.includes(email.toLowerCase())||user.length>=3&&(lo.replace(/[^a-z0-9]/g,'').includes(user)||n.includes(user))))return 'Leave your email out of your password';
  const r=pwScore(p,email);
  return r.s<2?pwHint(r):'';
}
/* Typos in the big email providers ("gmial.com") get a "Did you mean" under the field. Short domains only match one letter off. */
const MAIL_DOMAINS=['gmail.com','googlemail.com','yahoo.com','yahoo.co.in','ymail.com','rediffmail.com','outlook.com','outlook.in','hotmail.com','live.com','msn.com','icloud.com','me.com','mail.com','aol.com','proton.me','protonmail.com','zoho.com'];
function editDist(a,b){
  const r=Array.from({length:b.length+1},(_,j)=>j);
  for(let i=1;i<=a.length;i++){let d=r[0];r[0]=i;for(let j=1;j<=b.length;j++){const t=r[j];r[j]=Math.min(r[j]+1,r[j-1]+1,d+(a[i-1]===b[j-1]?0:1));d=t}}
  return r[b.length];
}
function mailFix(email){
  const m=email.toLowerCase().match(/^([^@\s]+)@([^@\s]+)$/);if(!m||MAIL_DOMAINS.includes(m[2]))return '';
  let best='',bd=9;for(const d of MAIL_DOMAINS){const k=editDist(m[2],d);if(k<bd&&k<=(d.length>=9?2:1)){bd=k;best=d}}
  if(!best&&/\.(con|cmo|ocm|vom|xom|comm)$/.test(m[2]))best=m[2].replace(/\.[a-z]+$/,'.com');
  return best?m[1]+'@'+best:'';
}
function mailHint(){
  const h=document.getElementById('a_email_hint');if(!h)return;
  const fix=mailFix(val('a_email'));
  h.hidden=!fix;h.innerHTML=fix?`Did you mean <button type="button" class="lnk" data-a="emailfix" data-v="${esc(fix)}">${esc(fix)}</button>?`:'';
}
/* The line under a field: an error (red, and the field is marked invalid), a good sign (green), or nothing. */
function fieldMsg(id,msg,ok){
  const i=document.getElementById(id),m=document.getElementById(id+'_err');if(!i||!m)return;
  if(msg&&!ok)i.setAttribute('aria-invalid','true');else i.removeAttribute('aria-invalid');
  m.className='ferr'+(ok?' ok':'');m.innerHTML=msg?I(ok?'circle-check':'alert-triangle',14)+esc(msg):'';
}
/* A problem with the whole form (wrong password, account already exists...), shown above its button. */
/* New accounts tick one box: 18 or older (the database refuses the login without it, _before_user_created) and the
   Terms (terms_ok, so onboarding doesn't ask again). Signing in doesn't ask: they agreed when they signed up. */
/* ticked already when the welcome page's box was ticked */
const agebox=()=>'<label class="chk top" style="margin-top:14px"><input type="checkbox" id="a_age"'+(ui.auth?.ok?' checked':'')+'> <span>I\'m 18 or older and agree to the <a href="terms" target="_blank" rel="noopener">Terms</a> and <a href="privacy" target="_blank" rel="noopener">Privacy policy</a></span></label>';
const NEW_ACCOUNT={age_18:true,terms_ok:true};
function ageOk(inForm){
  const c=document.getElementById('a_age');if(!c||c.checked)return true;
  const m="Tick the box to confirm you're 18 or older and agree to the Terms.";if(inForm)formErr(m);else toast(m);c.focus();return false;
}
function formErr(msg,more=''){
  const b=document.getElementById('a_formerr');if(!b){if(msg)toast(msg);return}
  b.hidden=!msg;b.innerHTML=msg?I('alert-triangle',16)+`<span>${esc(msg)}${more}</span>`:'';
}
/* Check every field on submit, mark what's wrong, and put the cursor in the first one. up: a new password, so it must be strong enough. */
function authCheck(up){
  const email=val('a_email'),p=pw(),p2=document.getElementById('a_pw2')?.value||'';
  const errs=[['a_email',!email?'Enter your email':!EMAIL_RE.test(email)?'Enter a valid email, like name@example.com':''],
    ['a_pw',!p?(up?'Choose a password':'Enter your password'):up?pwProblem(p,pwMail()):''],
    ['a_pw2',!p2?'Type your password again':p2!==p?"Passwords don't match":'']].filter(([id])=>document.getElementById(id));
  errs.forEach(([id,m])=>id==='a_pw2'&&!m?fieldMsg(id,'Passwords match',true):fieldMsg(id,m));
  const bad=errs.find(([,m])=>m);
  if(bad)document.getElementById(bad[0]).focus();
  return !bad;
}
/* As you type: the strength meter, and whether the two passwords match. Errors only clear here; they appear when you leave a field or submit. */
function pwLive(){
  const p=pw(),email=pwMail(),box=document.getElementById('a_pws'),up=ui.auth.mode!=='in';
  if(box){
    const r=pwScore(p,email),s=r.s,tip=document.getElementById('a_pwtip');
    box.dataset.s=!p?0:p.length<8?1:Math.max(s,1);
    document.getElementById('a_pwl').textContent=!p?'':p.length<8?'Too short':s===0?'Too common':['','Weak','Fair','Good','Strong'][s];
    /* a tip while you type: what gives it away, or a nod once it's strong */
    const t=!p||p.length<8||s===3?'':s===4?"Nice, that's hard to guess":pwHint(r);
    tip.hidden=!t;tip.className='pwtip'+(s===4?' ok':'');tip.innerHTML=t?I(s===4?'shield-check':'lightbulb',14)+`<span>${esc(t)}</span>`:'';
    box.querySelectorAll('li').forEach((li,k)=>li.classList.toggle('y',PW_RULES[k][1](p)));
  }
  if(p&&document.getElementById('a_pw')?.getAttribute('aria-invalid')&&!(up&&pwProblem(p,email)))fieldMsg('a_pw','');
  const c=document.getElementById('a_pw2');if(!c)return;
  const v=c.value;
  if(v&&v===p)fieldMsg('a_pw2','Passwords match',true);
  else if(v&&(c.dataset.left||v.length>=p.length))fieldMsg('a_pw2',"Passwords don't match");
  else if(v||document.getElementById('a_pw2_err')?.classList.contains('ok'))fieldMsg('a_pw2','');
}
/* Leaving a field checks it, except when you only went to its show/hide button. */
function authBlur(e){
  const el=e.target;if(e.relatedTarget?.classList?.contains('pwt'))return;
  if(el.id==='a_email'&&el.value.trim()){fieldMsg('a_email',EMAIL_RE.test(el.value.trim())?'':'Enter a valid email, like name@example.com');mailHint()}
  if(el.id==='a_pw'&&el.value&&ui.auth.mode!=='in')fieldMsg('a_pw',pwProblem(el.value,pwMail()));
  if(el.id==='a_pw2'&&el.value){el.dataset.left=1;pwLive()}
  if(el.classList.contains('pwi'))document.getElementById(el.id+'_caps')?.setAttribute('hidden','');
}
function capsWarn(e){const w=document.getElementById(e.target.id+'_caps');if(w&&e.getModifierState)w.hidden=!e.getModifierState('CapsLock')}
/* ---------- CAPTCHA (Cloudflare Turnstile) ----------
   Off until config.js has TURNSTILE_SITE_KEY. Switch it on in Supabase (Authentication -> Attack Protection) at the same
   time, because then Supabase refuses sign-ins that don't carry a token. Each token works once, so every send asks again.
   It stays invisible unless Cloudflare wants a tap. */
let tsP=null,tsId=null;
function tsLoad(){
  if(window.turnstile)return Promise.resolve();
  return tsP||(tsP=new Promise((ok,bad)=>{const s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.async=true;
    s.onload=()=>ok();s.onerror=()=>{tsP=null;bad(new Error("The security check couldn't load. Check your connection and try again."))};document.head.appendChild(s)}));
}
async function captcha(){
  if(!CFG.TURNSTILE_SITE_KEY)return undefined;
  await tsLoad();
  let box=document.getElementById('cf_box');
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
/* runs an auth call with a fresh token; a failed check comes back as an error instead of throwing */
async function withCaptcha(fn){
  let t;try{t=await captcha()}catch(e){return {error:e}}
  return fn(t);
}
const fmtPhone=d=>d.length>5?d.slice(0,5)+' '+d.slice(5):d;
/* OTP_GUARD: phone codes go through the otp-verify Edge Function (5 wrong codes pause the number for an hour and
   email the team). Off until that function is deployed on live: then codes go straight to Supabase, as before. */
const OTP_GUARD=false;
const otpPaused=until=>`Too many wrong codes for this number, so phone sign-in is paused until ${new Date(until).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}. Please try again then, or use email.`;
async function sendCode(again){
  const n=again?ui.auth.phone.slice(3):phoneDigits(val('a_phone'));
  if(!again){const m=phoneProblem(n);fieldMsg('a_phone',m);if(m){document.getElementById('a_phone')?.focus();return}if(!ageOk(true))return}
  const wait=again?Math.ceil((ui.auth.sent+RESEND_MS-Date.now())/1000):0;
  if(wait>0)return toast(`Please wait ${wait}s before asking for a new code`);
  /* paused after 5 wrong codes (otp-verify): don't send a code that can't be used. If the check fails, send anyway. */
  const p=OTP_GUARD?await edge('otp-verify',{phone:'+91'+n,check:true}).catch(()=>({})):{};
  if(p?.until)return again?toast(otpPaused(p.until)):formErr(otpPaused(p.until));
  const up=ui.auth.was==='up';
  const {error}=await withCaptcha(t=>SB.auth.signInWithOtp({phone:'+91'+n,options:{captchaToken:t,...(up?{data:NEW_ACCOUNT}:{})}}));
  /* signing in with a number that has no account: the database refuses it (no "18 or older"), so offer sign-up */
  if(error&&!up&&/aged 18/i.test(error.message||'')){
    ui.auth={mode:'phone',was:'up',phone:'+91'+n};render();
    return formErr("There's no account with this number yet. Tick the box to create one.");
  }
  if(error)return again?toast(friendly(error)):formErr(friendly(error));
  track('phone_code_sent',{again,signup:ui.auth.was==='up'});
  ui.auth={mode:'code',phone:'+91'+n,sent:Date.now(),was:ui.auth.was};render();resendTimer();
  if(again)toast('New code sent');
  document.getElementById('a_code')?.focus();webOtp();
  return true;
}
/* The code field is one real input (so paste and the phone's autofill work) drawn as six boxes. */
function otpDraw(){
  const i=document.getElementById('a_code'),cs=document.querySelectorAll('.otpc span');if(!i)return;
  cs.forEach((c,k)=>{c.textContent=i.value[k]||'';c.classList.toggle('on',k===Math.min(i.value.length,5))});
}
function codeWrong(msg){
  const i=document.getElementById('a_code'),box=i?.closest('.otp');if(!i)return;
  fieldMsg('a_code',msg);i.value='';otpDraw();i.focus();
  box.classList.remove('shake');void box.offsetWidth;box.classList.add('shake');
}
/* Android Chrome reads the code straight from the SMS when the message ends with "@overhere.social #123456"
   (needs that SMS template: twilio.md). Elsewhere, and with other templates, this does nothing. */
let otpAbort=null;
function webOtp(){
  otpAbort?.abort();otpAbort=null;if(!('OTPCredential' in window))return;
  const ac=otpAbort=new AbortController();
  navigator.credentials.get({otp:{transport:['sms']},signal:ac.signal}).then(o=>{
    const i=document.getElementById('a_code');
    if(o?.code&&i&&ui.auth.mode==='code'){i.value=o.code.replace(/\D/g,'').slice(0,6);otpDraw();A.checkcode()}
  }).catch(()=>{});
}
/* The form's main button spins while its request is out, so it can't be sent twice. The action returns true when it
   worked and the screen is about to change, so the spinner stays until then. */
async function working(fn){
  const b=document.getElementById('a_go');if(b?.disabled)return;
  formErr('');if(b){b.disabled=true;b.classList.add('busy');b.setAttribute('aria-busy','true')}
  let done=false;
  try{done=await fn()===true}catch(e){formErr(friendly(e))}
  finally{if(b&&!done){b.disabled=false;b.classList.remove('busy');b.removeAttribute('aria-busy')}}
}
