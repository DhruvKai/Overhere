"use strict";
/* Part of the app (app.html loads the parts in order, app.js last): the pop-ups. */
/* ---------- render: modals ---------- */
const sheet=(title,body,cls='')=>`<div class="ov" data-a="closebg"><div class="sheet ${cls}" data-stop="1"><div class="sh"><h2>${title}</h2><button class="ib" data-a="close" title="Close">${I('x',18)}</button></div>${body}</div></div>`;
/* One function for each pop-up, named after its ui.modal.type. */
const SHEETS={
  feedback(m){
    const meet=m.k==='meetup';
    return sheet(meet?'And Overhere itself?':'Send feedback',`<div class="sb">
      <p class="small mute" style="margin-top:0">${meet?'Thanks for rating your meetup. One more quick one, about the app this time.':"Overhere is in beta and we're a small team. We read every message."}</p>
      <label style="margin-top:0" id="fb_rl">How's Overhere working for you?</label>
      <div class="faces" role="radiogroup" aria-labelledby="fb_rl">${FACES.map(([e,l],i)=>`<label><input type="radio" name="fb_r" value="${i+1}"><span aria-hidden="true">${e}</span>${l}</label>`).join('')}</div>
      <label for="fb_t">What's one thing we should change? <span class="mute" style="font-weight:400">(optional)</span></label>
      <textarea id="fb_t" maxlength="1000" placeholder="Something confusing, missing, or that you'd love to see"></textarea>
      <label>Would you use Overhere in your city? <span class="mute" style="font-weight:400">(optional)</span></label><div class="opts">${['Yes','Maybe','No'].map(v=>`<label class="opt"><input type="radio" name="fb_u" value="${v}">${v}</label>`).join('')}</div>
      <div style="height:12px"></div>
      <label class="chk top"><input type="checkbox" id="fb_q"> <span>Optional: you may quote this publicly, without my name.</span></label>
      <label class="chk top"><input type="checkbox" id="fb_c"> <span>Optional: you may contact me with follow-up questions.</span></label>
      <label class="chk top fbreq"><input type="checkbox" id="fb_ok"> <span><b>Required:</b> I agree my feedback is stored and used to improve Overhere (<a href="privacy" target="_blank" rel="noopener">Privacy policy</a>).</span></label>
      <div style="height:12px"></div><button class="btn" id="fb_go" data-a="sendfb" disabled><span class="spin" aria-hidden="true"></span>Send feedback</button>
      <p class="small mute" id="fb_why" aria-live="polite" style="text-align:center;margin:8px 0 0">Pick a face and tick the required box to send.</p></div>`);
  },
  verify(m){
    const face=m.kind==='face',v=VER[m.kind]||{fails:0,attempts:0,max:5},left=Math.max(0,(v.max||5)-(v.attempts||0)),ic=face?'scan-face':'id-card',live=MODE[m.kind]==='live';
    let inner;
    if(m.state==='flagged'||v.review)inner=`<div class="scan">${I('shield-check',56)}</div><p style="text-align:center"><strong>Check paused for 24 hours</strong></p><p class="mute" style="text-align:center">You have used all ${v.max||5} tries, so the check is paused${v.until?' until '+esc(new Date(v.until).toLocaleString([], {weekday:'short',hour:'numeric',minute:'2-digit'})):''}. Then you get ${v.max||5} new tries. A person on our team will also look at it, and you will get a notification if they approve it.</p>
      ${reviewMail(m.kind)}`;
    /* the quiet wait after the first round of tries: no end time on purpose (see _verify_wait in schema-app.sql) */
    else if(m.state==='wait'||v.wait)inner=`<div class="scan">${I('clock',56)}</div><p style="text-align:center"><strong>Try again later</strong></p><p class="mute" style="text-align:center">You've used all your tries for now. Please try again in a few hours, in good light, with your face filling the oval.</p>`;
    else if(face&&!twoPhotos())inner=`<p style="text-align:center;margin-top:0"><strong>First, add two photos of you</strong></p>
      <p class="mute" style="text-align:center">The face check compares your face with both, so people know the photos are really you. The first is your profile picture.</p>
      ${photoPair()}`;
    else if(m.state==='scanning')inner=(live&&face?'<div id="face_box" class="facebox"></div>':`<div class="scan go">${I(ic,56)}</div>`)+`<p style="text-align:center" class="mute">${face?'Checking liveness…':'Reading your ID…'}</p>`;
    else if(!left)inner=v.waited?`<div class="scan">${I('shield-check',56)}</div><p style="text-align:center"><strong>No tries left</strong></p><p class="mute" style="text-align:center">You have used all ${v.max||5} tries. The check is now paused for 24 hours, and a person on our team will look at it.</p>
      <button class="btn" data-a="scan">Send for review</button>`
      :`<div class="scan">${I('clock',56)}</div><p style="text-align:center"><strong>No tries left</strong></p><p class="mute" style="text-align:center">You've used all your tries for now.</p>
      <button class="btn" data-a="scan">Continue</button>`;   // the call starts the quiet wait (no scan)
    else inner=`<div class="scan">${I(ic,56)}</div>
      <p style="text-align:center" class="mute">${face?'A few seconds of video selfie confirm you are a real person, and the person in your two photos. You need it to post a plan or ask to join one.':'Government ID check. Needed once, the first time you post or request. It unlocks both.'}</p>
      ${m.state==='fail'?`<p style="text-align:center;color:var(--bad)"><strong>${esc(m.err||'Verification failed.')}</strong> Please try again.</p>`:''}
      <label class="chk top"><input type="checkbox" id="v_ok"> <span>${face?'I agree to a face scan. The video goes only to our verification provider to check that I am a real person and match my two photos, and is not kept. Overhere stores whether it passed and the provider\'s scores. If a scan fails, one still frame from it is kept privately so our team can compare it with my photos, and deleted once they have reviewed it or I pass.':'I agree to an ID check. Overhere stores only whether it passed, never my ID number or ID photo.'}</span></label>
      ${live?'':'<div class="dn">Demo: this check is simulated. No camera or ID is used.</div>'}
      <button class="btn" data-a="scan">${m.state==='fail'?'Try again':(face?'Start face check':'Start ID check')}</button>`;
    return sheet(face?'Face verification':'Identity verification',`<div class="sb">${inner}</div>`);
  },
  post(m){
    const e=m.id&&actOf(m.id),t=!e&&m.tpl&&actOf(m.tpl),src=e||t,minCap=Math.max(2,e?e.members.length:0),cap0=Math.max(minCap,src?src.cap:2),aud=src?src.aud:'everyone';
    const tplWhen=t?(()=>{let w=t.when;while(w<now()+3600e3)w+=7*864e5;return w})():0;
    const past=[...new Map(S.acts.filter(a=>a.host==='me').sort((a,b)=>b.when-a.when).map(a=>[a.desc,a])).values()].slice(0,8);
    return sheet(e?'Edit activity':'Create Activity',`<div class="sb">
      ${e&&e.members.length?`<div class="dn" style="margin-top:0">${e.members.length} ${e.members.length===1?'person is':'people are'} already going. They'll see a note about your changes in the group chat.</div>`:''}
      ${!e&&past.length?`<label style="margin-top:0" for="f_tpl">Start from a past plan <span class="mute" style="font-weight:400">(optional)</span></label><select id="f_tpl"><option value="">Start fresh</option>${past.map(a=>`<option value="${a.id}" ${t&&t.id===a.id?'selected':''}>${esc(short(a.desc))}</option>`).join('')}</select>`:''}
      <label ${!e&&past.length?'':'style="margin-top:0"'}>Category</label><select id="f_cat">${Object.entries(CATS).map(([k,c])=>`<option value="${k}" ${src&&src.cat===k?'selected':''}>${c.label}</option>`).join('')}</select>
      <label>What is the plan?</label><textarea id="f_desc" maxlength="160" placeholder="Short description of what you are doing">${src?esc(src.desc):''}</textarea>
      <p class="ferr" id="f_desc_err" aria-live="polite"></p>
      <label id="f_capl">How many people can join you?</label><div class="capg" role="radiogroup" aria-labelledby="f_capl">${[2,3,4,5,6,7,8,9,10].filter(n=>n>=minCap).map(n=>`<label><input type="radio" name="f_cap" value="${n}" ${n===cap0?'checked':''}><span>${n}</span></label>`).join('')}</div>
      <p class="small mute capx" id="f_capx">${capNote(cap0)}</p>
      ${whenPicker(e?e.when:t?tplWhen:defaultWhen())}
      <label for="f_dur">How long does it usually take?</label><select id="f_dur">${Array.from({length:24},(_,i)=>i+1).map(h=>`<option value="${h}" ${h===(src?.dur||2)?'selected':''}>${durTxt(h)}</option>`).join('')}</select>
      <p class="small mute" style="margin-top:6px">When it's over, we'll ask you who came.</p>
      <label>Repeats</label><select id="f_rep"><option value="">Does not repeat</option>${Object.entries(REPEAT).map(([k,v])=>`<option value="${k}" ${src&&src.repeat===k?'selected':''}>${v}</option>`).join('')}</select>
      <p class="small mute" style="margin-top:6px">The next one is posted automatically when this one ends.</p>
      <label>Who can see and request this?</label>
      <label class="chk"><input type="checkbox" id="f_all" ${aud==='everyone'?'checked':''}> Everyone</label>
      ${GENDERS.map(g=>`<label class="chk"><input type="checkbox" class="f_g" value="${g}" ${aud!=='everyone'&&aud.includes(g)?'checked':''}> ${g}</label>`).join('')}
      <label for="f_venue">Venue</label>${placeBox('f_venue','Search a place, e.g. Blue Tokai, Indiranagar',src?src.venue:'','Places in India')}
      ${locBtn('f_venue',"I'm at the venue: use my location")}
      <p class="small mute" style="margin-top:6px">Search any place in India and pick it from the list. Not listed? Type its name, choose “Not listed”, then pick its area.</p>
      ${m.other?areaPicker():''}
      <label>How will costs work? (informational only)</label><select id="f_cost">${Object.entries(COST).map(([k,v])=>`<option value="${k}" ${src&&src.cost===k?'selected':''}>${v}</option>`).join('')}</select>
      <label for="f_total">Estimated total cost <span class="mute" style="font-weight:400">(₹, optional)</span></label><input id="f_total" type="number" min="0" max="1000000" step="50" inputmode="numeric" placeholder="e.g. 1200" value="${src?.total||''}">
      <p class="small mute" style="margin-top:6px">We show each person's rough share. Payments stay between you.</p>
      <div style="height:16px"></div><button class="btn" data-a="submitpost">${e?'Save changes':'Post activity'}</button></div>`,'full wide');
  },
  detail(m){
    const a=actOf(m.id);if(!a)return '';
    const h=profileOf(a.host),rq=myReq(a.id),past=isPast(a);
    const open=a.host!=='me'&&!past&&(a.status==='open'||a.status==='full')&&audOK(a)&&!isBlocked(a.host)&&!rq;
    const can=open&&a.status==='open'&&spots(a)>0;
    /* the detail view (layout A): the photo, the title, who hosts it, then one line each for when, where, spots and cost */
    const [day,tm]=whenParts(a.when),n=a.members.length,left=spots(a),tr=trust(a.host);
    const fact=(ic,txt,sub)=>`<div class="dfact">${I(ic,19)}<span>${txt}${sub?`<span class="mute"> · ${sub}</span>`:''}</span></div>`;
    const extra=[...(a.aud==='everyone'?[]:[esc(a.aud.join(' / '))+' only']),...(a.repeat?[REPEAT[a.repeat]]:[])];
    const hostrow=a.host==='me'?`<div class="dhost">${av('me')}<div><b>You</b><span class="hs">You host this plan</span></div></div>`
      :`<div class="dhost"><button class="hlink" data-a="user" data-id="${a.host}" title="View ${esc(h.name)}'s profile">${av(a.host)}<div><b>${esc(h.name)}, ${h.age} ${vf(a.host)}</b><span class="hs">Host${tr.met?` · ${tr.shows}/${tr.met} meetups showed up`:''}</span></div></button></div>`;
    const hero=`<div class="dphoto" style="background:${planBg(a)}"></div>
      <div style="margin-top:14px">${catPill(a.cat,true)}</div><h3 class="dtitle">${esc(a.desc)}</h3>${hostrow}
      <div class="dfacts">${fact('calendar',`${day} · ${tm}`,durTxt(a.dur||2))}${fact('map-pin',esc(placeLine(a)),a.host==='me'?'':`${distKm(a)} km`)}
      ${fact('users',left>0&&a.status!=='full'?`${left} of ${a.cap} spots open`:'Full',n?`${n} going`:'')}${fact('wallet',COST_S[a.cost],costSub(a))}</div>
      ${extra.length?`<div class="tg" style="margin-top:12px">${extra.map(x=>`<span>${x}</span>`).join('')}</div>`:''}${photoCredit(a)}`;
    /* asking: just enough to know which plan it is (the detail view has the rest), the note, and one short warning */
    const mini=`<div class="jmini">${planThumb(a)}<div style="min-width:0"><div class="t">${esc(a.desc)}</div>
      <div class="meta2"><span>${I('calendar',13)}${whenStr(a.when)}</span><span>${I('map-pin',13)}${esc(placeLine(a))}</span></div></div></div>`;
    const warn=S.me.face?'':'Quick 1-min face check first.';
    if(m.type==='confirm'&&can)return sheet('Ask to join',`<div class="sb">${mini}
      <label for="r_note" style="font-size:14px;margin-top:16px">Say hi to ${esc(h.name)} <span class="mute" style="font-weight:400">(optional)</span></label>
      <textarea id="r_note" maxlength="100" placeholder="Hey! I'd love to join, happy to be on time."></textarea>
      ${warn?`<div class="warnbox">${I('alert-triangle',16)}<span>${warn}</span></div>`:'<div style="height:14px"></div>'}
      <button class="btn" data-a="request" data-id="${a.id}">${I('send',16)} ${S.me.face?'Send request':'Verify &amp; send request'}</button>
      <div style="height:8px"></div><button class="btn ghost" data-a="close">Not now</button></div>`);
    const acc=rq?.status==='accepted';
    return sheet(backB(m)+'Activity',`<div class="sb">${hero}
      ${rq?`<p style="margin-top:14px">Your request: ${statusChip(rq.status)}</p>${rq.note?`<p class="small mute">Your note: ${esc(rq.note)}</p>`:''}`:''}
      ${can?`<div style="height:16px"></div><button class="btn" data-a="askreq" data-id="${a.id}">Request to join</button>`
      :(!rq?`<p class="mute" style="margin-top:14px">${a.host==='me'?'This is your activity.':past?'This activity has ended.':a.status==='full'||spots(a)<=0?'This plan is full.':'No request available.'}</p>`:'')}
      ${acc&&!past?`<div style="height:8px"></div><button class="btn sec" data-a="chat" data-id="${a.id}">${I('message-circle',16)} Open group chat</button>
        <div style="height:8px"></div><button class="btn ghost" data-a="share" data-k="trust" data-id="${a.id}">${I('shield-check',16)} Share plan with trusted contact</button>`:''}
      ${needRate(a)?`<div style="height:12px"></div><button class="btn" data-a="rate" data-id="${a.id}">${I('star',16)} ${needRate(a)==='noshow'?'Tell the host what happened':'Rate the meetup'}</button>`:attended(a)&&past&&S.ratings[a.id]?`<p class="small mute" style="margin-top:14px">${I('circle-check',14)} You rated this meetup. Thanks!</p>`:''}
      <div class="dlinks">${canSave(a)?`<button class="lnk" data-a="save" data-id="${a.id}" aria-pressed="${isSaved(a.id)}">${I('bookmark',13)} ${isSaved(a.id)?'Saved':'Save for later'}</button>`:''}${!past&&(a.status==='open'||a.status==='full')?`<button class="lnk" data-a="share" data-k="invite" data-id="${a.id}">${I('share',13)} Share</button>`:''}${rq?.status==='pending'?`<button class="lnk m" data-a="withdraw" data-id="${a.id}">${I('x',13)} Withdraw request</button>`:''}${acc&&!past?`<button class="lnk m" data-a="leave" data-id="${a.id}">Leave activity</button>`:''}${a.host!=='me'?`<a class="lnk m" href="copyright#notice" target="_blank" rel="noopener">Report copyright infringement</a>`:''}</div>
      </div>`);
  },
  /* asking to join: the same plan, shorter */
  confirm:m=>SHEETS.detail(m),
  terms(m){
  return `<div class="ov"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="tm_t"><div class="sh"><h2 id="tm_t">Our terms and community guidelines</h2></div><div class="sb">
      <p style="margin-top:0">To keep using Overhere, please read and agree to our <a href="terms" target="_blank" rel="noopener" style="color:var(--acch)">Terms</a> and <a href="guidelines" target="_blank" rel="noopener" style="color:var(--acch)">Community guidelines</a>. In short:</p>
      <ul class="small" style="padding-left:20px;margin:0 0 12px"><li>You're 18 or over, and you are who you say you are.</li><li>Be respectful, show up, and cancel early if you can't.</li><li>Not a dating app: no sexual messages, pressure, selling or spam.</li><li>Overhere introduces people but doesn't check everyone or run the meetups. Meet in public and look after yourself.</li></ul>
      <button class="btn" data-a="acceptterms">I agree</button><div style="height:8px"></div><button class="btn ghost" data-a="signout">Sign out</button></div></div></div>`;
  },
  safety1(m){
  return sheet('Before your first meetup',`<div class="sb">
      <p style="margin-top:0">You'll be meeting people you don't know yet. A few things that keep meetups good:</p>
      <ul style="padding-left:20px;margin:0 0 12px"><li>Meet in a busy public place, and make your own way there and back.</li><li>Tell someone you trust where you'll be. You can send them your plan in one tap.</li><li>Keep your home address and workplace to yourself until you know people.</li><li>Never send money to someone you met here.</li><li>Leave whenever you like. In an emergency call 112, or tap SOS in the group chat.</li></ul>
      <p class="small mute">The face check confirms a real person made each account. It doesn't tell you what they're like. More in the <a href="terms#safety" target="_blank" rel="noopener" style="color:inherit">Terms</a>.</p>
      <button class="btn" data-a="safetyok">I understand, continue</button></div>`);
  },
  swipeask(m){
    const a=actOf(m.id);if(!a)return '';
    return sheet('Skip this plan?',`<div class="sb">
      <p style="margin-top:0">Swiping left skips <b>${esc(a.desc)}</b>. You won't see it here again.</p>
      <button class="btn" data-a="swipeok" data-d="left">OK</button><div style="height:8px"></div><button class="btn ghost" data-a="close">Cancel</button></div>`);
  },
  under18(m){
  return sheet('Overhere is for adults',`<div class="sb">
      <p style="margin-top:0">The date of birth you entered means you're under 18. Overhere is only for people aged 18 and over.</p>
      <p class="small mute">If that's right, we won't create your account, and we'll delete the sign-in details you've given us straight away. If you made a mistake, go back and fix it.</p>
      <button class="btn" data-a="close">Fix my date of birth</button><div style="height:8px"></div><button class="btn ghost" data-a="under18">That's right, delete my details</button></div>`);
  },
  delacct(m){
  return sheet('Delete your account',`<div class="sb">
      <p style="margin-top:0">This permanently deletes your account, profile, plans, requests, notifications and ratings. Plans you host are cancelled and their members are told. Your chat messages stay in those groups without your name. This can't be undone.</p>
      <label for="del_ok">Type DELETE to confirm</label><input id="del_ok" autocomplete="off" autocapitalize="characters">
      <div style="height:14px"></div><button class="btn bad" data-a="dodelacct">${I('trash',16)} Delete my account</button>
      <div style="height:8px"></div><button class="btn ghost" data-a="close">Keep my account</button></div>`);
  },
  user(m){
    const p=USERS[m.id];if(!p)return '';
    const ups=S.acts.filter(a=>a.host===m.id&&visible(a)).sort((a,b)=>a.when-b.when),bl=isBlocked(m.id),t=trust(m.id);
    const pics=[p.photo,p.photo2].filter(Boolean);
    return sheet(backB(m)+'Profile',`<div class="sb">
      ${pics.length>1?`<div class="gal" tabindex="0" aria-label="Photos of ${esc(p.name)}. Swipe for more.">${pics.map((ph,i)=>`<img src="${esc(ph)}" alt="Photo ${i+1} of ${esc(p.name)}" loading="lazy" decoding="async">`).join('')}</div>`:''}
      <div class="pt2">${av(m.id,'lg')}<div><div class="pn">${esc(p.name)} ${vf(m.id,true)}</div><div class="small mute">${esc(p.gender)}, ${p.age}${p.job?' · '+esc(p.job):''}</div></div></div>
      ${p.bio?`<p style="margin:16px 0 0">${esc(p.bio)}</p>`:''}
      <div class="tstats"><div><b>${t.met}</b><span>meetups</span></div><div><b>${t.shows}</b><span>showed up</span></div><div><b>${t.noshows}</b><span>no-shows</span></div></div>
      ${signals(m.id)}
      <div style="height:12px"></div><button class="btn ${S.following.includes(m.id)?'ghost':'sec'}" data-a="follow" data-id="${m.id}" aria-pressed="${S.following.includes(m.id)}">${S.following.includes(m.id)?I('circle-check',16)+' Following':I('user-plus',16)+' Follow'}</button>
      <p class="small mute" style="margin:6px 0 0;text-align:center">${S.following.includes(m.id)?`You'll hear when ${esc(p.name)} posts a new plan.`:`Get notified when ${esc(p.name)} posts a new plan.`}</p>
      ${isVer(m.id)?'':`<div class="warnbox">${I('alert-triangle',16)}<span>${esc(p.name)} hasn't done the face check yet. Meet in busy public places and share your plan with someone you trust.</span></div>`}
      <h3>Upcoming activities${ups.length?` (${ups.length})`:''}</h3>
      ${ups.length?ups.map(a=>{const rq=myReq(a.id);return liHtml(a,'detailback',`<span>${I('calendar',13)}${whenStr(a.when)}</span><span>${I('map-pin',13)}${esc(placeLine(a))} · ${distKm(a)} km</span>`,
        rq?`<span class="chip ${REQ_TONE[rq.status]||''}">${REQ_LBL[rq.status]||esc(rq.status)}</span>`:`<span class="chip">${spotTxt(a)}</span>`)}).join('')
        :`<p class="small mute">No upcoming activities near you right now.</p>`}
      <h3>Past activities</h3>${pastHtml(pastList(m.id),'No past activities yet.')}
      <div class="row" style="margin-top:12px">${bl?`<button class="btn sec" data-a="unblock" data-id="${m.id}">Unblock ${esc(p.name)}</button>`
        :`<button class="btn ghost" data-a="report" data-id="${m.id}">${I('alert-triangle',15)} Report</button><button class="btn bad" data-a="block" data-id="${m.id}">Block</button>`}</div>
      ${bl?`<p class="small mute">You blocked ${esc(p.name)}. You won't see their activities and they can't request yours.</p>`:''}</div>`);
  },
  report(m){
    const p=USERS[m.id];if(!p)return '';
    return sheet(backB(m)+'Report '+esc(p.name),`<div class="sb">
      <p class="small mute" style="margin-top:0">Reports are confidential: ${esc(p.name)} won't know who reported them. If you are in danger right now, call local emergency services.</p>
      <label>What happened?</label>${REPORT_REASONS.map(x=>`<label class="chk"><input type="radio" name="rp_r" value="${esc(x)}"> ${esc(x)}</label>`).join('')}
      <label for="rp_note">Details <span class="mute" style="font-weight:400">(optional)</span></label><textarea id="rp_note" maxlength="500" placeholder="What happened, and when?"></textarea>
      ${isBlocked(m.id)?'':`<label class="chk"><input type="checkbox" id="rp_block" checked> Also block ${esc(p.name)}</label>`}
      <div style="height:12px"></div><button class="btn bad" data-a="dorep" data-id="${m.id}">Send report</button></div>`);
  },
  mustrate(m){
    const a=actOf(m.id);if(!a)return '';
    /* three reminders went unanswered: the app waits for this before anything else (no close button) */
    return `<div class="ov"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="mr_t"><div class="sh"><h2 id="mr_t">Rate your plan to carry on</h2></div><div class="sb">
      <div class="dn" style="margin-top:0">"${esc(short(a.desc))}" ended ${ago(endOf(a))}, and we've sent three reminders. Marking who came keeps everyone's reliability record fair. It takes a minute.</div>${attendForm(a)}</div></div></div>`;
  },
  rate(m){
  if(needRate(actOf(m.id))==='noshow'){
    const a=actOf(m.id);
    return sheet(backB(m)+'We missed you',`<div class="sb"><p style="margin-top:0">${esc(uname(a.host))} marked you as not there at <b>"${esc(short(a.desc))}"</b>. That's OK, plans change. If something came up, let them know. If you were there, say so and our team will look into it.</p>
      <label for="ns_t">What happened? <span class="mute" style="font-weight:400">(${esc(uname(a.host))} sees this)</span></label><textarea id="ns_t" maxlength="300" placeholder="e.g. I got stuck at work and couldn't message in time. Sorry!"></textarea>
      <label class="chk"><input type="checkbox" id="ns_d"> I was there. This mark isn't right.</label>
      <div style="height:12px"></div><button class="btn" data-a="donoshow" data-id="${a.id}">Send</button></div>`);
  }
  if(actOf(m.id)?.host==='me')return sheet(backB(m)+'Rate and record attendance',`<div class="sb">${attendForm(actOf(m.id))}</div>`);
    const a=actOf(m.id);if(!a)return '';
    const ppl=[a.host,...a.members].filter(x=>x!=='me'),prev=S.ratings[a.id];
    return sheet(backB(m)+'How did it go?',`<div class="sb">
      <div class="sum">${planThumb(a)}<div style="min-width:0"><div class="t">${esc(a.desc)}</div><div class="meta2"><span>${I('calendar',13)}${whenStr(a.when)}</span><span>${I('map-pin',13)}${esc(placeLine(a))}</span></div></div></div>
      <label>Did everything go OK?</label><div class="opts"><label class="opt"><input type="radio" name="rt_ok" value="yes" ${prev?.ok!=='no'?'checked':''}>Yes, all good</label><label class="opt"><input type="radio" name="rt_ok" value="no" ${prev?.ok==='no'?'checked':''}>Something went wrong</label></div>
      <div class="wrongbox" id="rt_wrong"${prev?.ok==='no'?'':' hidden'}><b>Are you still in a bad situation?</b>
        <button class="btn bad" data-a="sos" data-id="${a.id}">${I('alert-triangle',16)} Yes, I need help now</button>
        <p class="small" style="margin:10px 0 6px">It already happened? Report what happened, and we'll follow up. A person on our team reads every report.</p>
        <div class="row" style="flex-wrap:wrap;gap:6px">${ppl.filter(u=>u!=='?'&&USERS[u]).map(u=>`<button class="btn sm ghost" data-a="report" data-id="${u}">${I('flag',13)} Report ${esc(uname(u))}</button>`).join('')}<a class="btn sm ghost" href="mailto:${esc(CFG.CONTACT_EMAIL||'admin@overhere.social')}?subject=${encodeURIComponent('Something went wrong at a plan')}">${I('mail',13)} Email us</a></div></div>
      <label>How much did you enjoy it?</label><div class="rstars" role="radiogroup" aria-label="How much you enjoyed it">${[5,4,3,2,1].map(n=>`<label title="${n} star${n>1?'s':''}"><input type="radio" name="rt_star" value="${n}" aria-label="${n} star${n>1?'s':''}" ${prev?.stars===n?'checked':''}><span>★</span></label>`).join('')}</div>
      <label>How was ${esc(uname(a.host))} as a host?</label><div class="rstars" role="radiogroup" aria-label="How the host was">${[5,4,3,2,1].map(n=>`<label title="${n} star${n>1?'s':''}"><input type="radio" name="rt_host" value="${n}" aria-label="${n} star${n>1?'s':''}" ${prev?.host_stars===n?'checked':''}><span>★</span></label>`).join('')}</div>
      <p class="small mute">Only our team sees ratings. Tap a name above to report someone.</p>
      <div style="height:6px"></div><button class="btn" data-a="dorate" data-id="${a.id}">Submit</button></div>`);
  },
  share(m){
    const a=actOf(m.id);if(!a)return '';
    const tr=m.k==='trust',t=S.me.trusted;
    if(tr&&(!t||m.edit))return sheet(backB(m)+'Trusted contact',`<div class="sb"><p class="small mute" style="margin-top:0">Pick someone you trust. When you join a plan you can send them where you'll be and who with. Only you see this.</p>
      <label>Name</label><input id="t_name" value="${esc(t?.name||'')}" placeholder="e.g. Mum, Riya">
      <label>Phone</label><input id="t_phone" type="tel" value="${esc(t?.phone||'')}" placeholder="+91 98765 43210">
      <div style="height:16px"></div><button class="btn" data-a="savetrusted">Save and continue</button></div>`);
    const who=a.members.filter(x=>x!=='me').map(uname).join(', ');
    const text=tr?`Hi ${t.name}, sharing my plan: "${a.desc}" on ${fmt(a.when)} at ${a.venue}. Hosted by ${uname(a.host)}${who?`, also going: ${who}`:''}. I'll message you when I'm done. (Sent from Overhere)`
      :`Want to come along? "${a.desc}", ${fmt(a.when)} at ${a.venue}. ${spotTxt(a)} on Overhere: ${actLink(a)}`;
    const enc=encodeURIComponent(text),ph=tr?t.phone.replace(/[^\d+]/g,''):'';
    return sheet(backB(m)+(tr?'Share with trusted contact':'Invite a friend'),`<div class="sb">
      ${tr?`<div class="hostline" style="margin-top:0">${I('shield-check',15)} To <b style="color:var(--ink)">${esc(t.name)}</b> · ${esc(t.phone)} <button class="lnk" data-a="edittrusted">Change</button></div>`
        :'<p class="small mute" style="margin-top:0">The link opens this activity so your friend can request to join too.</p>'}
      <textarea id="sh_txt" readonly style="margin-top:10px">${esc(text)}</textarea>
      <div style="height:12px"></div>
      ${tr?`<a class="btn" href="sms:${esc(ph)}?&amp;body=${enc}">${I('message-circle',16)} Send as SMS</a><div style="height:8px"></div><a class="btn sec" href="https://wa.me/${esc(ph.replace('+',''))}?text=${enc}" target="_blank" rel="noopener">Send on WhatsApp</a>`
        :`${navigator.share?`<button class="btn" data-a="nshare">${I('send',16)} Share…</button><div style="height:8px"></div>`:''}<a class="btn sec" href="https://wa.me/?text=${enc}" target="_blank" rel="noopener">Send on WhatsApp</a>`}
      <div style="height:8px"></div><button class="btn ghost" data-a="copyshare">Copy message</button></div>`);
  },
  leave(m){
    const a=actOf(m.id);if(!a)return '';
    return sheet(backB(m)+'Leave this plan?',`<div class="sb"><p style="margin-top:0">You'll leave <b>"${esc(short(a.desc))}"</b> and its group chat, and can't ask to join it again. ${esc(uname(a.host))} and the group see your reason.</p>
      <label>Why are you leaving?</label>${reasonList('lv',OPT_OUT)}
      <p class="small mute">"Feel uncomfortable with the group" and "Feel unsafe" stay private: the group only sees that you left, and our team looks at the plan. In danger right now? Call 112.</p>
      <button class="btn bad" data-a="doleave" data-id="${a.id}">Leave the plan</button><div style="height:8px"></div><button class="btn ghost" data-a="close">Stay</button></div>`);
  },
  cancelconfirm(m){
    const a=actOf(m.id);if(!a)return '';
    const n=a.members.length,p=S.reqs.filter(r=>r.act===a.id&&r.status==='pending').length;
    return sheet('Cancel activity?',`<div class="sb">
      <div class="warnbox" style="margin-top:0;background:var(--badbg);border-color:#FECACA;color:var(--bad)">${I('alert-triangle',16)}<span>You're about to cancel <b>"${esc(short(a.desc))}"</b> on ${whenStr(a.when)}. This can't be undone.</span></div>
      <p class="small mute">${n?`${n} accepted ${n===1?'member':'members'} will be notified and the group chat will be closed.`:'No one has been accepted yet.'}${p?` ${p} pending ${p===1?'request':'requests'} will be dropped.`:''}</p>
      <div style="height:12px"></div><button class="btn bad" data-a="docancel" data-id="${a.id}">Yes, cancel activity</button>
      <div style="height:8px"></div><button class="btn ghost" data-a="hostview" data-id="${a.id}">Keep activity</button></div>`);
  },
  host(m){
    const a=actOf(m.id);if(!a)return '';
    const reqs=S.reqs.filter(r=>r.act===a.id),pend=reqs.filter(r=>r.status==='pending'),done=reqs.filter(r=>r.status!=='pending'),past=isPast(a);
    const person=r=>{const p=profileOf(r.user);return `<div class="panel" style="background:var(--bg);box-shadow:none"><div class="hn">${av(r.user)}<div><button class="hlink" data-a="user" data-id="${r.user}"><strong>${esc(p.name)}</strong></button> ${vf(r.user)}<div class="mute small">${esc(p.gender)}, ${p.age}${p.job?' · '+esc(p.job):''}</div><div class="small" style="margin-top:2px">${trustTxt(r.user)}</div></div></div>${signals(r.user)}<p class="small mute" style="margin:8px 0 4px">${esc(p.bio)}</p>${r.note?`<div class="dn">Note: ${esc(r.note)}</div>`:'<p class="small mute">No note attached</p>'}`;};
    return sheet('Manage activity',`<div class="sb"><div class="sum">${planThumb(a)}<div style="min-width:0"><div class="t">${esc(a.desc)}</div><div class="meta2" style="margin-bottom:6px"><span>${I('calendar',13)}${whenStr(a.when)}</span><span>${I('map-pin',13)}${esc(placeLine(a))}</span></div>${actChip(a.status)} <span class="chip">${a.members.length}/${a.cap} accepted</span></div></div>
      <div style="height:12px"></div>
      ${a.members.length?`<button class="btn sec" data-a="chat" data-id="${a.id}">${I('message-circle',16)} Open group chat</button>`:'<p class="small mute">Chat opens when you accept the first member.</p>'}
      ${past?`<div class="row" style="margin-top:8px"><button class="btn sm ghost" data-a="postagain" data-id="${a.id}">${I('repeat',14)} Post again</button></div>`+(a.members.length?(a.attDone?`<p class="small mute">${I('circle-check',14)} You recorded attendance. Thanks!</p>`:hasEnded(a)?`<div style="height:8px"></div><button class="btn" data-a="rate" data-id="${a.id}">${I('star',16)} Rate and record attendance</button>`:`<p class="small mute">You can record who came once it ends, ${whenStr(endOf(a)).replace(/^(Today|Tomorrow)/,w=>w.toLowerCase())}.</p>`):'')
        :`<div class="row" style="margin-top:8px"><button class="btn sm ghost" data-a="editact" data-id="${a.id}">${I('pencil',14)} Edit details</button><button class="btn sm ghost" data-a="share" data-k="invite" data-id="${a.id}">${I('send',14)} Invite a friend</button></div>`}
      ${a.relist&&!past?`<div class="panel" style="background:var(--infobg);box-shadow:none;margin-top:12px"><b>A spot opened up</b><p class="small" style="margin:4px 0 10px">Someone left while the plan was full. Put the spot back up so others can ask to join, or keep the group as it is?</p>
        <div class="row"><button class="btn sm ghost" data-a="relist" data-id="${a.id}" data-k="no">Keep the group</button><button class="btn sm ok" data-a="relist" data-id="${a.id}" data-k="yes">Relist the spot</button></div></div>`:''}
      <h3>Pending requests (${pend.length})</h3>
      ${pend.length?pend.map(r=>person(r)+`<div class="row" style="margin-top:10px"><button class="btn sm bad" data-a="rej" data-id="${r.id}">Decline</button><button class="btn sm ok" data-a="acc" data-id="${r.id}">Accept</button></div></div>`).join(''):'<p class="mute small">No pending requests yet. Invite a friend to get the word out.</p>'}
      ${done.length?`<h3>Decided</h3>`+done.map(r=>`<div class="panel row" style="padding:12px 16px"><div class="hn">${av(r.user,'sm')}${esc(uname(r.user))}</div><div style="text-align:right">${statusChip(r.status,true)}</div></div>`).join(''):''}
      ${past?'':`<div style="height:10px"></div><button class="btn bad" data-a="cancelact" data-id="${a.id}">Cancel this activity</button>`}</div>`,'full wide');
  },
  city(m){
    const h=homeLL(),cur=VIEW.city||'home',covered=CITIES.some(c=>kmBetween(h,[c[2],c[3]])<=NEAR_KM);
    const opt=(k,ic,t,sub)=>`<button class="sorto ${cur===k?'on':''}" role="radio" aria-checked="${cur===k}" data-a="setcity" data-k="${k}">${I(ic,18)}<span><b>${esc(t)}</b><small>${sub}</small></span>${cur===k?I('check',18):''}</button>`;
    const list=CITIES.map(c=>[c,kmBetween(h,[c[2],c[3]])]).sort((a,b)=>a[1]-b[1]);
    return sheet('Show plans in',`<div class="sb sortl" role="radiogroup" aria-label="Show plans in">
      ${opt('home','locate','Near '+homeName(),covered?`Within ${NEAR_KM} km of your home area`:'Only what people post near you, for now')}
      ${list.map(([c,km])=>opt(c[0],'map-pin',c[1],km<=NEAR_KM?'Your city':`${Math.round(km).toLocaleString('en-IN')} km from ${esc(homeName())}`+(VIEW.auto&&VIEW.city===c[0]?' · nearest to you':''))).join('')}
      <p class="small mute" style="margin:6px 2px 0">Your home area stays ${esc(S.me.hood)}. You can change it in Profile.</p></div>`);
  },
  sort(m){
    const cur=ui.f.sort;
    return sheet('Sort by',`<div class="sb sortl" role="radiogroup" aria-label="Sort by">${Object.entries(SORTS).map(([k,[ic,l,sub]])=>`<button class="sorto ${cur===k?'on':''}" role="radio" aria-checked="${cur===k}" data-a="fsort" data-k="${k}">${I(ic,18)}<span><b>${l}</b><small>${sub}</small></span>${cur===k?I('check',18):''}</button>`).join('')}</div>`);
  },
  filters(m){
    const f=ui.f,n=feed().filter(a=>matchF(a,f)).length,any=activeFilters(f).length;
    const C=(k,l)=>`<button class="fc ${f.cat===k?'on':''}" data-a="fcat" data-k="${k}" aria-pressed="${f.cat===k}">${l}</button>`;
    const T=(k,l)=>`<button class="fc ${f.tod===k?'on':''}" data-a="ftod" data-k="${k}" aria-pressed="${f.tod===k}">${l}</button>`;
    return `<div class="ov" data-a="closebg"><div class="sheet" role="dialog" aria-modal="true" aria-labelledby="fl_t"><div class="sh"><h2 id="fl_t">Filters</h2><button class="ib" data-a="close" title="Close">${I('x',18)}</button></div>
      <div class="sb fsec">
      <h3>Category</h3><div class="fchips">${C('all','All')}${Object.entries(CATS).map(([k,c])=>C(k,c.label)).join('')}</div>
      <h3>Date</h3><div class="fchips"><button class="fc ${!f.dfrom&&!f.dto?'on':''}" data-a="fdate" aria-pressed="${!f.dfrom&&!f.dto}">${I('calendar',13)} Any date</button>${Object.entries(datePresets()).map(([k,[l,a,b]])=>{const on=f.dfrom===a&&f.dto===b;return `<button class="fc ${on?'on':''}" data-a="fdate" data-k="${k}" aria-pressed="${on}">${l}</button>`}).join('')}</div>
      <div class="row drange"><div><label for="d_from">From</label><input type="date" id="d_from" value="${esc(f.dfrom)}" min="${dayKey(now())}" ${f.dto?`max="${f.dto}"`:''}></div><div><label for="d_to">To</label><input type="date" id="d_to" value="${esc(f.dto)}" min="${f.dfrom||dayKey(swipeEnd())}"></div></div>
      <h3>Time of day</h3><div class="fchips">${T('any',I('clock',13)+' Any time')}${T('morning','Morning')}${T('afternoon','Afternoon')}${T('evening','Evening')}${T('night','Night')}</div>
      <h3>Distance</h3><div class="fchips"><button class="fc ${!f.dist?'on':''}" data-a="fdist" data-k="0" aria-pressed="${!f.dist}">${I('map-pin',13)} Any distance</button>${DISTS.map(k=>`<button class="fc ${f.dist===k?'on':''}" data-a="fdist" data-k="${k}" aria-pressed="${f.dist===k}">Within ${k} km</button>`).join('')}</div>
      </div>
      <div class="sfoot">${any?'<button class="btn ghost" data-a="freset">Reset</button>':''}<button class="btn" data-a="close">Show ${n} ${n===1?'activity':'activities'}</button></div></div></div>`;
  },
  editprofile(m){
    const me=S.me;
    return sheet('Edit profile',`<div class="sb">
      <h3 style="margin-top:0">Your photos</h3>
      <p class="small mute" style="margin:0 0 10px">Photo 1 is your profile picture.</p>
      <div id="ep_photos">${photoPair()}</div>
      ${me.photo?`<button class="btn sm bad" data-a="rmphoto">${I('trash',14)} Remove photos</button>`:''}
      <h3>About you</h3>
      <label for="p_name" style="margin-top:0">First name</label><input id="p_name" maxlength="40" autocomplete="given-name" value="${esc(me.name)}">
      <label for="p_last">Last name</label><input id="p_last" maxlength="40" autocomplete="family-name" value="${esc(me.last||'')}">
      <label for="p_dob">Date of birth</label><input id="p_dob" type="date" value="${esc(me.dob)}" ${me.dob?'disabled':''}>
      <label for="p_gender">Gender identity</label><select id="p_gender" ${me.gender?'disabled':''}>${GENDERS.map(g=>`<option ${g===me.gender?'selected':''}>${g}</option>`).join('')}</select>
      <p class="small mute" style="margin-top:6px">${me.dob&&me.gender?`These can't be changed. If one is wrong, email ${esc(CFG.CONTACT_EMAIL||'the beta team')}.`:'Decides which audience-limited plans you can see.'}</p>
      <label for="p_hood">Home area</label>${placeBox('p_hood','Search your area or city',me.hood,'Areas in India')}
      ${locBtn('p_hood','Use my current location')}
      <p class="small mute" style="margin-top:6px">Anywhere in India. You see plans within ${NEAR_KM} km of here, and distances are measured from it. With your current location, only the area is saved (to about 1 km), never your exact spot.</p>
      <label for="p_job">Profession</label><input id="p_job" maxlength="40" value="${esc(me.job||'')}" placeholder="e.g. Designer">
      <label for="p_bio">Bio</label><textarea id="p_bio" maxlength="300" placeholder="A line or two so hosts know who you are">${esc(me.bio||'')}</textarea>
      <details class="epx" id="ep_int"><summary><span class="epxt"><b>Interests</b><span id="p_int_s">${intSum(me.ints)}</span></span>${I('chevron-down',18)}</summary>
        <div class="epxb">${intOpts('p_int',me.ints)}</div></details>
      <label>When are you usually free?</label>${opts('p_avail',TIMES,me.avail)}
      <h3 id="ep_safety">Safety</h3>
      <p class="small mute" style="margin-top:0">Trusted contact: someone you can send your plans to, or alert with SOS. Leave both empty to remove.</p>
      <div class="row"><input id="t_name" placeholder="Name" aria-label="Trusted contact name" value="${esc(me.trusted?.name||'')}"><input id="t_phone" type="tel" placeholder="Phone" aria-label="Trusted contact phone" value="${esc(me.trusted?.phone||'')}"></div>
      <div style="height:18px"></div><button class="btn" data-a="saveprofile">Save changes</button>
      <div style="height:8px"></div><button class="btn ghost" data-a="close">Cancel</button></div>`,'full wide');
  },
  chat(m){
    const a=actOf(m.id);if(!a)return '';
    const muted=!!S.muted[a.id],closed=chatClosed(a),msgs=(S.chats[a.id]||[]).map((x,i)=>msgHtml(a,x,i)).join('')+SENDING.filter(x=>x.act===a.id).map(x=>`<div class="msg me" style="opacity:.6">${esc(x.text)}</div>`).join('');
    const tips=S.tips[a.id]?'':`<div class="tips"><b>${I('shield-check',15)} Meeting new people? A few tips</b><ul><li>Meet in a busy public place and make your own way there.</li><li>Tell someone you trust where you'll be. <button class="lnk" data-a="share" data-k="trust" data-id="${a.id}">Share plan</button></li><li>Leave whenever you like. Tap SOS if you ever feel unsafe.</li><li>Tap ${I('flag',11)} next to a name to report a message.</li></ul><button class="btn sm sec" data-a="tipsok" data-id="${a.id}">Got it</button></div>`;
    return `<div class="ov"><div class="sheet full chat"><div class="sh"><h2 style="font-size:15px">${esc(a.desc.slice(0,34))}</h2>
      <button class="ib" data-a="members" data-id="${a.id}" title="Members" aria-label="Members">${I('users',17)}</button>
      <button class="ib" data-a="mute" data-id="${a.id}" title="${muted?'Unmute':'Mute'} chat notifications" aria-label="${muted?'Unmute':'Mute'} chat notifications" aria-pressed="${muted}">${I(muted?'bell-off':'bell',17)}</button>
      <button class="sosb" data-a="sos" data-id="${a.id}" aria-label="SOS: get help now">SOS</button>
      <button class="ib" data-a="close" title="Close">${I('x',18)}</button></div>
      <p class="small mute" style="padding:8px 18px;margin:0">Members: ${esc([a.host,...a.members].map(uname).join(', '))} · full history visible to everyone${muted?' · notifications muted':''}</p>
      <div class="msgs" id="msgs">${closed?'':tips}${msgs}</div>${closed?`<div class="cin closed" role="status">${I('lock',15)}<span>This chat closed an hour after the plan ended. You can still read it.</span></div>`:`<div class="cin"><button class="ib" data-a="newpoll" data-id="${a.id}" title="Create a poll" aria-label="Create a poll">${I('bar-chart',18)}</button><input id="c_in" placeholder="Message the group" autocomplete="off" aria-label="Message the group"><button class="btn sm" data-a="send" data-id="${a.id}" aria-label="Send">${I('send',15)}</button></div>`}</div></div>`;
  },
  members(m){
    const a=actOf(m.id);if(!a)return '';
    const host=a.host==='me',past=isPast(a);
    const row=(u,right)=>`<div class="panel row" style="padding:12px 16px"><div class="hn">${av(u,'sm')}<button class="hlink" data-a="user" data-id="${u}">${esc(u==='me'?'You':uname(u))}</button></div><div style="text-align:right">${right}</div></div>`;
    return sheet(backB(m)+`Members (${a.members.length+1})`,`<div class="sb">
      ${row(a.host,'<span class="chip acc">Host</span>')}
      ${a.members.map(u=>row(u,host&&!past&&u!=='?'?`<button class="btn sm bad" data-a="rmmember" data-id="${a.id}" data-u="${u}">Remove</button>`:'')).join('')}
      ${!host&&!past&&a.members.includes('me')?`<div style="height:10px"></div><button class="btn bad" data-a="leave" data-id="${a.id}">${I('log-out',16)} Leave the plan</button>`:''}</div>`);
  },
  rmmember(m){
    const a=actOf(m.id);if(!a)return '';
    return sheet(backB(m)+'Remove member?',`<div class="sb"><p style="margin-top:0"><b>${esc(uname(m.u))}</b> will be taken out of <b>"${esc(short(a.desc))}"</b> and its group chat, and can't ask to join it again. They and the group see your reason.</p>
      <label>Why?</label>${reasonList('rm',RM_REASONS)}
      <button class="btn bad" data-a="doremove" data-id="${a.id}" data-u="${m.u}">Yes, remove</button><div style="height:8px"></div><button class="btn ghost" data-a="close">Keep them</button></div>`);
  },
  poll(m){
    return sheet(backB(m)+'New poll',`<div class="sb"><label for="pl_q" style="margin-top:0">Question</label><input id="pl_q" maxlength="80" placeholder="e.g. Which time works best?">
      <label>Options <span class="mute" style="font-weight:400">(at least 2)</span></label>${[0,1,2,3].map(i=>`<input id="pl_o${i}" maxlength="40" placeholder="Option ${i+1}${i>1?' (optional)':''}" aria-label="Option ${i+1}" style="margin-bottom:8px">`).join('')}
      <div style="height:8px"></div><button class="btn" data-a="dopoll" data-id="${m.id}">Post poll</button></div>`);
  },
  msgrep(m){
    const x=S.chats[m.id]?.[m.m];if(!x)return '';
    return sheet(backB(m)+'Report message',`<div class="sb"><div class="dn" style="margin-top:0"><b>${esc(uname(x.from))}:</b> ${esc(x.text)}</div>
      <label>What's wrong with it?</label>${CHAT_REASONS.map(r=>`<label class="chk"><input type="radio" name="mr_r" value="${esc(r)}"> ${esc(r)}</label>`).join('')}
      ${isBlocked(x.from)?'':`<label class="chk"><input type="checkbox" id="mr_block"> Also block ${esc(uname(x.from))}</label>`}
      <p class="small mute">Reports are confidential. Our safety team reviews them within 24 hours.</p>
      <button class="btn bad" data-a="domsgrep" data-id="${m.id}" data-m="${m.m}">Send report</button></div>`);
  },
  /* email accounts from before phones were part of sign-up add their number here (the app's add-phone.tsx) */
  addphone(m){
    if(m.step==='code')return sheet('Add your phone number',`<div class="sb"><p class="small" style="margin-top:0">Enter the code we sent to <b>+91 ${esc(fmtPhone(m.phone.slice(3)))}</b>.</p>
      <label for="ap_code">Code</label><input id="ap_code" type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6">
      <div style="height:12px"></div><button class="btn" data-a="apconfirm">Confirm number</button>
      <p class="small" style="text-align:center;margin-top:12px"><button class="lnk" data-a="apsend" data-k="again">Resend code</button> · <button class="lnk" data-a="addphone">Change number</button></p></div>`);
    return sheet('Add your phone number',`<div class="sb"><p class="small mute" style="margin-top:0">We'll text a 6-digit code to confirm it. Nobody else sees your number.</p>
      <label for="ap_phone">Mobile number</label><div class="fi tel"><span class="cc">${I('phone',16)}+91</span><input id="ap_phone" type="tel" inputmode="numeric" autocomplete="tel-national" maxlength="16" placeholder="98765 43210"></div>
      <div style="height:12px"></div><button class="btn" data-a="apsend">Send code</button></div>`);
  },
  sos(m){
    const a=actOf(m.id),t=S.me.trusted,loc=m.loc;
    const where=loc?`https://maps.google.com/?q=${loc.lat.toFixed(5)},${loc.lng.toFixed(5)}`:'';
    /* the same message as the app's SOS screen, one line per part */
    const at=a?(a.host==='me'?`I'm hosting an activity at ${a.venue}.`:`I'm attending an activity with ${uname(a.host)} at ${a.venue}.`):'';
    const text=[`SOS from Overhere: I need help.${at?' '+at:''}`,where?'My location: '+where:'','Please call me now.'].filter(Boolean).join('\n');
    const enc=encodeURIComponent(text),ph=t?t.phone.replace(/[^\d+]/g,''):'';
    const st=m.locState==='wait'?'Finding your location…':loc?`${I('map-pin',13)} Location found (within about ${Math.max(5,Math.round(loc.acc))} m)`:`${I('alert-triangle',13)} Couldn't get your location, so the message names the venue instead. <button class="lnk" data-a="sosloc">Try again</button>`;
    return sheet(backB(m)+'Get help',`<div class="sb">
      <a class="btn" style="background:var(--bad);color:#fff" href="tel:112">${I('phone',16)} Call emergency services (112)</a>
      <h3>Alert your trusted contact</h3>
      ${t?`<p class="small" style="margin-top:0">${st}</p>
        <a class="btn" href="sms:${esc(ph)}?&amp;body=${enc}">${I('message-circle',16)} Text ${esc(t.name)}${loc?' my location':''}</a><div style="height:8px"></div>
        <a class="btn sec" href="https://wa.me/${esc(ph.replace('+',''))}?text=${enc}" target="_blank" rel="noopener">WhatsApp ${esc(t.name)}</a><div style="height:8px"></div>
        <a class="btn ghost" href="tel:${esc(ph)}">${I('phone',16)} Call ${esc(t.name)}</a>`
      :`<p class="small mute" style="margin-top:0">Add someone now so you can alert them in one tap.</p><label>Name</label><input id="t_name" placeholder="e.g. Mum, Riya"><label>Phone</label><input id="t_phone" type="tel" placeholder="+91 98765 43210"><div style="height:12px"></div><button class="btn" data-a="savetrusted">Save contact</button>`}
      <p class="small mute" style="margin-top:14px">Demo: nothing is sent until you press send in your own SMS or WhatsApp app.</p></div>`);
  },
  safe(m){
    const a=actOf(m.id);if(!a)return '';
    return sheet('Arrived safely?',`<div class="sb"><p style="margin-top:0">"${esc(a.desc)}" at ${esc(a.venue)} started ${ago(a.when)}. Let us know you're OK.</p>
      <button class="btn" data-a="safeok" data-id="${a.id}">${I('circle-check',16)} Yes, I'm OK</button><div style="height:8px"></div>
      <button class="btn bad" data-a="sos" data-id="${a.id}">${I('alert-triangle',16)} I need help</button>
      <p class="small mute" style="margin-top:12px">No answer within 30 minutes? We'll remind you and offer to alert ${S.me.trusted?esc(S.me.trusted.name):'your trusted contact'}.</p></div>`);
  },
};
function modalHtml(){
  const m=ui.modal;
  return m&&Object.hasOwn(SHEETS,m.type)?SHEETS[m.type](m):'';
}

/* After the last try: email the team to get the check done by hand (CONTACT_EMAIL in config.js). The account id goes
   in the email so the team can find it in /addmin; it's not secret. */
function reviewMail(kind){
  const to=CFG.CONTACT_EMAIL||'admin@overhere.social',what=kind==='face'?'face check':'ID check';
  const href=`mailto:${to}?subject=${encodeURIComponent('Manual '+what+' for '+(S.me?.name||'my account'))}&body=${encodeURIComponent(`Hi Overhere team,\n\nMy ${what} didn't pass after ${VER[kind]?.max||5} tries. Please check it by hand.\n\nAccount: ${ME}\nSigned in with: ${MYPHONE?'+91 '+MYPHONE:'email'}\n`)}`;
  return `<p class="small" style="text-align:center;margin:14px 0 8px">Want it sorted sooner? Email us and we'll verify you by hand.</p>
    <a class="btn sec" href="${esc(href)}">${I('mail',16)} Email ${esc(to)}</a>`;
}

