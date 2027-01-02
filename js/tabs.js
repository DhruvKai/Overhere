"use strict";
/* Part of the app (app.html loads the parts in order, app.js last): the tabs, plan cards, map, chats list and notifications. */
/* ---------- render: cards & lists ---------- */
function cardHtml(a,cls){
  const h=profileOf(a.host);
  return `<div class="card ${cls}" style="background:${planBg(a)}"${cls==='top'?` data-a="detail" data-id="${a.id}" role="button" tabindex="0" aria-label="${esc(a.desc)}: view details"`:''}><div class="shade"></div><div class="stamp"></div>
  <div class="cp">${catPill(a.cat)}</div>${cls==='top'&&a.host!=='me'?`<button class="shb" data-a="share" data-k="invite" data-id="${a.id}" title="Share" aria-label="Share this plan">${I('share',16)}</button>`:''}
  <div class="body"><div class="who">${a.host==='me'?`${av('me','sm')}You`:`<button class="hlink" data-a="user" data-id="${a.host}" title="View ${esc(h.name)}'s profile">${av(a.host,'sm')}<span><span class="hname">${esc(h.name)}</span>, ${h.age}</span></button>`} ${vf(a.host)}</div>
  <h2>${esc(a.desc)}</h2>
  <div class="meta"><span>${I('calendar',14)}${whenStr(a.when)}</span><span>${I('map-pin',14)}${esc(placeLine(a))}</span><span>${I('users',14)}${spotTxt(a)}</span></div>
  <div class="tags">${tags(a).map(t=>`<span>${esc(t)}</span>`).join('')}</div></div></div>`;
}
const REQ_LBL={closed:'Closed',pending:'Requested',accepted:'Accepted',rejected:'Declined',left:'Left',removed:'Removed',no_action:'No response'};
const REQ_TONE={pending:'acc',accepted:'ok',rejected:'bad'};
function acCard(a){
  const rq=myReq(a.id),full=spots(a)<=0;
  return `<div class="ac" data-a="detail" data-id="${a.id}"><div class="media" style="background:${planBg(a)}">${catPill(a.cat)}${saveBtn(a)}</div>
  <div class="bd">${ui.f.sort==='for'&&reasons(a)[0]?`<div class="why">${I('sparkles',12)} ${esc(reasons(a)[0][0])}</div>`:''}<h4>${esc(a.desc)}</h4>
  <div class="meta2"><span>${I('calendar',13)}${whenStr(a.when)}</span><span>${I('map-pin',13)}${esc(placeLine(a))} · ${distKm(a)} km</span></div>
  <div class="tg"><span>${I('users',12)}${spotTxt(a)}</span>${tags(a).map(t=>`<span>${esc(t)}</span>`).join('')}</div>
  <div class="ft"><div class="hn">${av(a.host,'sm')}${hostName(a.host)} ${vf(a.host)}</div>
  ${rq?`<span class="chip ${REQ_TONE[rq.status]||''}">${REQ_LBL[rq.status]||esc(rq.status)}</span>`
    :full?'<span class="chip acc">Full</span>'
    :`<button class="btn xs" data-a="askreq" data-id="${a.id}">Request ${I('chevron-right',13)}</button>`}</div></div></div>`;
}
function liHtml(a,act,meta,chips,right){
  return `<div class="panel tap li" data-a="${act}" data-id="${a.id}" role="button" tabindex="0">${planThumb(a)}
  <div style="flex:1;min-width:0"><div class="t">${esc(a.desc)}</div><div class="meta2" style="margin:4px 0 8px">${meta}</div>${chips}</div>${right||`<span class="mute">${I('chevron-right',18)}</span>`}</div>`;
}
// host=true renders from the poster's side (e.g. "Left" instead of "You left")
const statusChip=(s,host)=>({closed:'<span class="chip">Closed</span>',pending:'<span class="chip warn">Pending</span>',accepted:'<span class="chip ok">Accepted</span>',rejected:'<span class="chip bad">Declined</span>',no_action:`<span class="chip">${host?'No response':'No action from poster'}</span>`,left:`<span class="chip">${host?'Left':'You left'}</span>`,removed:`<span class="chip bad">${host?'Removed':'Removed by host'}</span>`}[s]);
const actChip=s=>({open:'<span class="chip ok">Open</span>',full:'<span class="chip acc">Full</span>',past:'<span class="chip">Past</span>'}[s]);
const empty=(ic,t,sub,btn)=>`<div class="empty"><div class="big">${I(ic,30)}</div><h2>${t}</h2><p>${sub}</p>${btn||''}</div>`;

/* ---------- render: tabs ---------- */
/* Audience-limited plans (e.g. women-only) are only sent to people whose ID check passed. */
const lockedNote=()=>LOCKED&&!S.me.face?`<div class="dn" style="margin:0 0 14px;text-align:left">${I('shield-check',14)} ${LOCKED} ${LOCKED===1?'plan near you is':'plans near you are'} only open to certain groups, like women-only plans. <button class="lnk" data-a="unlock">Do the face check to see ${LOCKED===1?'it':'them'}</button></div>`:'';
const whereBar=()=>`<div class="wbar"><button class="where" data-a="citymenu" aria-haspopup="dialog" aria-label="Showing plans ${esc(whereTxt())}. Change city">${I('map-pin',14)}<span>${viewCity()?esc(viewName()):'Near '+esc(homeName())}</span>${I('chevron-down',14)}</button></div>
  ${VIEW.auto&&viewCity()&&!S.tips['city_'+VIEW.city]?`<div class="dn" style="margin:0 0 14px;text-align:left;display:flex;gap:6px;align-items:flex-start"><span style="flex:1">${I('compass',14)} Overhere is new in ${esc(homeName())}, so you're also seeing plans in ${esc(viewName())} (${Math.round(kmBetween(homeLL(),viewLL()))} km away). <button class="lnk" data-a="citymenu">Pick another city</button></span><button class="ib" style="width:30px;height:30px;flex:0 0 auto" data-a="citynoteoff" title="Close" aria-label="Close">${I('x',15)}</button></div>`:''}`;
function tabSwipe(){
  const d=deck();
  if(!d.length)return whereBar()+fbCard()+lockedNote()+empty('compass','Nothing new right now',`You have gone through all plans in the next 7 days ${esc(whereTxt())}. Check Discover for plans further out, or pick another city.`,'<button class="btn" data-a="tab" data-t="discover">Go to Discover</button>');
  return `<div class="deck">${whereBar()}${fbCard()}<h1 class="pt">What's happening this week?</h1><p class="sub">Activities in the next 7 days · Tap a card for details</p>${lockedNote()}
  <div class="stack">${d[1]?cardHtml(d[1],'back'):''}${cardHtml(d[0],'top')}</div>
  <div class="acts"><button class="rb" data-a="swipe" data-d="left" title="Skip">${I('x',24)}</button>
  <div class="cnt">1 of ${d.length}${S.tips.swiped?'':'<br>← dismiss · request →'}</div>
  <button class="rb go" data-a="swipe" data-d="right" title="Request to join">${I('heart',24)}</button></div>
  ${S.tips.swiped?'':'<p class="small mute kb" style="margin-top:6px">Use ← → arrow keys to navigate</p>'}</div>`;
}
/* Date range: YYYY-MM-DD strings, either end optional */
const dLbl=k=>new Date(k+'T12:00:00').toLocaleDateString([], {weekday:'short',day:'numeric',month:'short'});
const rangeLbl=f=>f.dfrom&&f.dto?(f.dfrom===f.dto?dLbl(f.dfrom):dLbl(f.dfrom)+' – '+dLbl(f.dto)):f.dfrom?'From '+dLbl(f.dfrom):'Until '+dLbl(f.dto);
function datePresets(){
  /* every preset starts today */
  const t=dayStart(),k=d=>dayKey(d.getTime()),plus=n=>{const d=new Date(t);d.setDate(d.getDate()+n);return d};
  const dow=t.getDay(),sat=dow===0?-1:6-dow;
  return {weekend:['This weekend',k(plus(Math.max(sat,0))),k(plus(sat+1))],week:['Next 7 days',k(t),k(plus(6))],month:['Next 30 days',k(t),k(plus(29))]};
}
/* Active filters, as removable chips: [key, label] */
function activeFilters(f){
  const a=[];
  if(f.cat!=='all')a.push(['cat',CATS[f.cat].label]);
  if(f.dfrom||f.dto)a.push(['date',rangeLbl(f)]);
  if(f.tod!=='any')a.push(['tod',f.tod[0].toUpperCase()+f.tod.slice(1)]);
  if(f.dist)a.push(['dist',`Within ${f.dist} km`]);
  return a;
}
const SEG=(act,cur,opts)=>`<span class="seg" role="radiogroup">${opts.map(([k,l,name])=>`<button role="radio" aria-checked="${cur===k}" class="${cur===k?'on':''}" data-a="${act}" data-k="${k}"${name?` aria-label="${name}" title="${name}"`:''}>${l}</button>`).join('')}</span>`;
function tabDiscover(){
  const all=feed(),f=ui.f,list=all.filter(a=>matchF(a,f)),act=activeFilters(f);
  if(f.sort==='for')list.sort((a,b)=>score(b)-score(a)||a.when-b.when);
  else if(f.sort==='near')list.sort((a,b)=>kmAway(a)-kmAway(b)||a.when-b.when);
  const alertable=act.some(([k])=>k!=='date'),saved=S.alerts.some(x=>x.label===alertLabel(f));
  return `${whereBar()}<div class="hd"><div><h1 class="pt">All upcoming plans</h1></div><button class="btn sm mobonly" data-a="newpost">${I('plus',15)} Post</button></div>
  ${lockedNote()}${fbCard()}${(()=>{return S.savedF.length?`<div class="alerts">${S.savedF.map(sf=>`<span class="alchip sf"><button class="lnk" data-a="applyf" data-id="${sf.id}">${I('filter',12)} ${esc(sf.label)}</button><button data-a="rmf" data-id="${sf.id}" aria-label="Remove saved filters ${esc(sf.label)}">${I('x',12)}</button></span>`).join('')}</div>`:''})()}${S.alerts.length?`<div class="alerts"><span class="small mute" style="display:inline-flex;align-items:center;gap:4px">${I('bell',13)} Your alerts</span>${S.alerts.map(al=>`<span class="alchip">${esc(al.label)}<button data-a="rmalert" data-id="${al.id}" aria-label="Remove alert ${esc(al.label)}">${I('x',12)}</button></span>`).join('')}</div>`:''}
  <div class="dtools"><button class="fbtn ${act.length?'on':''}" data-a="filters" aria-haspopup="dialog">${I('filter',14)} Filters${act.length?`<b aria-label="${act.length} active">${act.length}</b>`:''}</button>
  <button class="fbtn" data-a="sortmenu" aria-haspopup="dialog" aria-label="Sort by ${SORTS[f.sort][1]}">${I('arrow-up-down',14)} Sort: ${SORTS[f.sort][1]}</button>
  ${SEG('fview',f.view,[['list',I('list',13)+'<span class="tl">List</span>','List view'],['map',I('map',13)+'<span class="tl">Map</span>','Map view']])}</div>
  <div class="small mute fact"><span><b>${list.length}</b> ${list.length===1?'plan':'plans'}${act.length?` of ${all.length}`:''}</span>
  ${act.map(([k,l])=>`<span class="alchip">${esc(l)}<button data-a="fclear" data-k="${k}" aria-label="Remove filter ${esc(l)}">${I('x',12)}</button></span>`).join('')}
  ${act.length?`<button class="lnk" data-a="freset">Reset</button>`:''}${act.length&&!S.savedF.some(x=>x.label===activeFilters(f).map(y=>y[1]).join(' · ').slice(0,60))?`<button class="lnk" data-a="savef">${I('filter',13)} Save these filters</button>`:''}${alertable&&!saved?`<button class="lnk" data-a="saveal">${I('bell',13)} Alert me about new matches</button>`:''}</div>
  ${!list.length?empty('calendar',all.length?'No matches':'No plans yet',all.length?'Try different filters.':'Be the first to post one.',act.length&&all.length?'<button class="btn sec" data-a="freset">Reset filters</button>':'')
   :f.view==='map'?mapHtml(list):`<div class="grid">${list.map(a=>acCard(a)).join('')}</div>`}`;
}
/* Discover's map: Google Maps, or OpenStreetMap under Leaflet (see loadMap; loaded only when the map is first opened).
   Pins closer than a finger's width on screen merge into a numbered bubble: tapping it zooms in, or lists the plans
   when they're at the same spot. Tapping a pin shows a preview card on the map instead of leaving it. */
let mapList=[],mapView=null,liveMap=null;
function mapHtml(list){
  mapList=list;
  return `<div class="mapw"><div id="lmap" class="map" role="region" aria-label="Map of plans near you"></div>
    <div class="mctl"><button class="mcb" data-a="mapfit" title="Show all plans" aria-label="Show all plans">${I('layers',17)}</button><button class="mcb" data-a="maphome" title="Back to your area" aria-label="Back to your area">${I('locate',17)}</button></div>
    <div class="mprev" id="mprev" hidden></div></div>
  <p class="small mute" style="margin-top:8px">${kmBetween(homeLL(),viewLL())<=NEAR_KM?`The blue dot is the centre of ${esc(S.me.hood)}. `:''}A pin is at the place when the host picked it from the list, otherwise in the middle of the area the venue is in. A number means several plans close together: tap it to zoom in.</p>`;
}
/* The map engine (mapkit.js): Google Maps when CFG.GOOGLE_MAPS_KEY is set, Leaflet over OpenStreetMap otherwise.
   It's fetched the first time the map opens. If Google refuses the key, the map is drawn again with Leaflet. */
let mapKitP=null;
function loadMap(){
  mapKitP=mapKitP||(window.MapKit?Promise.resolve():new Promise((ok,bad)=>{
    const s=document.createElement('script');s.src='mapkit.js';s.onload=ok;s.onerror=()=>{mapKitP=null;bad()};document.head.appendChild(s);
  })).then(()=>{if(!loadMap.hooked){loadMap.hooked=1;MapKit.onFail(()=>{const el=document.getElementById('lmap');if(el){delete el.dataset.on;drawMap()}})}});
  return mapKitP.then(()=>MapKit.load(CFG.GOOGLE_MAPS_KEY||''));
}
/* Group the pins by where they land on screen at this zoom, and draw one marker per group. */
function drawPins(){
  const m=liveMap;if(!m)return;
  m.clearPins();
  const groups=[];
  mapList.forEach(a=>{const p=m.point(geo(a)),g=groups.find(g=>g.p.distanceTo(p)<40);if(g)g.items.push(a);else groups.push({p,items:[a]})});
  groups.forEach(({items})=>{
    if(items.length===1){
      const a=items[0],c=CATS[a.cat],label=`${short(a.desc)} · ${whenStr(a.when)} · ${distKm(a)} km`;
      m.pin(geo(a),{title:label,size:34,html:`<span class="lpin" style="--pc:${c.fg}">${I(c.icon,15)}</span>`,onClick:()=>mapPreview([a])});
      return;
    }
    const ll=items.map(geo),mid=[ll.reduce((s,x)=>s+x[0],0)/ll.length,ll.reduce((s,x)=>s+x[1],0)/ll.length];
    const size=items.length<10?38:items.length<50?44:50;
    const span=MapKit.meters([Math.min(...ll.map(x=>x[0])),Math.min(...ll.map(x=>x[1]))],[Math.max(...ll.map(x=>x[0])),Math.max(...ll.map(x=>x[1]))]);
    m.pin(mid,{title:`${items.length} plans here`,size,z:10,html:`<span class="lclu" style="width:${size}px;height:${size}px">${items.length}</span>`,onClick:()=>{
      /* the same spot, or as close as the map goes: list them; otherwise zoom in to pull them apart */
      if(m.zoom()>=17||span<30)mapPreview(items);
      else m.fit(ll,{maxZoom:17,fly:true,pad:0.4});
    }});
  });
}
/* The card on the map: one plan with its photo and buttons, or a short list when several share a spot. */
function mapPreview(items){
  const el=document.getElementById('mprev');if(!el)return;
  if(!items||!items.length){el.hidden=true;el.innerHTML='';return}
  const one=items.length===1,a=items[0];
  el.innerHTML=`<button class="ib mpx" data-a="mapclose" aria-label="Close preview">${I('x',16)}</button>`+(one
    ?`<div class="mp1" data-a="detail" data-id="${a.id}" role="button" tabindex="0">${planThumb(a)}<div style="min-width:0;flex:1">${catPill(a.cat,true)}<div class="t">${esc(a.desc)}</div>
        <div class="meta2"><span>${I('calendar',13)}${whenStr(a.when)}</span><span>${I('map-pin',13)}${distKm(a)} km</span><span>${I('users',13)}${spotTxt(a)}</span></div></div></div>
      <div class="row" style="gap:8px;margin-top:10px"><button class="btn sm" data-a="detail" data-id="${a.id}">View plan</button>${canSave(a)?`<button class="btn sm ghost" data-a="save" data-id="${a.id}" aria-pressed="${isSaved(a.id)}">${I('bookmark',14)} ${isSaved(a.id)?'Saved':'Save'}</button>`:''}</div>`
    :`<p class="small" style="margin:0 0 8px;font-weight:600">${items.length} plans at this spot</p><div class="mpl">${items.slice(0,8).map(x=>`<button class="mpr" data-a="detail" data-id="${x.id}">${planThumb(x)}<span><b>${esc(short(x.desc))}</b><small>${whenStr(x.when)}</small></span></button>`).join('')}</div>`);
  el.hidden=false;
}
async function drawMap(){
  const el=document.getElementById('lmap');if(!el)return;
  try{await loadMap()}catch(e){el.innerHTML='<p class="small mute" style="padding:16px">The map could not load. Check your connection, or switch to the list.</p>';return}
  if(!el.isConnected||el.dataset.on)return;
  el.dataset.on='1';
  if(liveMap){liveMap.remove();liveMap=null}   // the previous render's map
  const home=homeLL(),mid=viewLL(),homeIn=kmBetween(home,mid)<=NEAR_KM;
  const m=MapKit.create(el,{center:mapView?.c||mid,zoom:mapView?.z||13});
  liveMap=m;
  if(homeIn)m.dot(home,{size:18,html:'<span class="lyou"></span>'});
  m.on('zoom',drawPins);
  m.on('click',()=>mapPreview(null));
  m.on('move',()=>{mapView=m.view()});
  if(!mapView)mapFit(false);
  drawPins();
}
/* Fit every plan in view (with your area), or go back to your area. */
function mapFit(fly){
  const m=liveMap;if(!m)return;
  const home=homeLL(),mid=viewLL(),pts=[kmBetween(home,mid)<=NEAR_KM?home:mid,...mapList.map(geo)];
  m.fit(pts,{maxZoom:15,fly});
}
function tabActs(){
  const mine=S.acts.filter(a=>a.host==='me').sort((a,b)=>(a.status==='past')-(b.status==='past')||(a.status==='past'?b.when-a.when:a.when-b.when));
  return `<div class="hd"><div><h1 class="pt">My Activities</h1><p class="sub">Plans you are hosting</p></div>${mine.length?`<button class="btn sm" data-a="newpost">${I('plus',15)} Post</button>`:''}</div>`
    +(mine.length?mine.map(a=>{
      const p=S.reqs.filter(r=>r.act===a.id&&r.status==='pending').length;
      return liHtml(a,'hostview',`<span>${I('calendar',13)}${whenStr(a.when)}</span><span>${I('users',13)}${a.members.length}/${a.cap} accepted</span>`,
        `${actChip(a.status)} ${p?`<span class="chip warn">${p} pending</span>`:''} ${a.repeat&&a.status!=='past'?`<span class="chip">${REPEAT[a.repeat]}</span>`:''} ${a.status==='past'&&a.members.length&&!S.ratings[a.id]?'<span class="chip warn">Rate meetup</span>':''}`);
    }).join(''):empty('calendar-check','No plans yet','Post something you are already going to, and pick who joins.','<button class="btn" data-a="newpost">Post a plan</button>'));
}
function tabReqs(){
  const mine=S.reqs.filter(r=>r.user==='me'&&actOf(r.act));
  /* saved from Discover, until you ask to join, the plan starts or it's gone */
  const saved=S.saved.map(actOf).filter(a=>a&&a.status!=='past'&&!myReq(a.id)).sort((a,b)=>a.when-b.when);
  return `<h1 class="pt">My Requests</h1><p class="sub">Plans you asked to join</p>`
    +(saved.length?`<h3 class="sech">${I('bookmark',15)} Saved for later</h3>`+saved.map(a=>liHtml(a,'detail',`<span>${I('calendar',13)}${whenStr(a.when)}</span><span>by ${esc(uname(a.host))}</span>`,'',
      `<button class="ib" style="flex:0 0 auto" data-a="save" data-id="${a.id}" aria-label="Remove from saved" title="Remove from saved">${I('x',16)}</button>`)).join('')+`<h3 class="sech">${I('mail',15)} Requests</h3>`:'')
    +(mine.length?mine.map(r=>{
    const a=actOf(r.act);
    const past=isPast(a);
    return liHtml(a,'detail',`<span>${I('calendar',13)}${whenStr(a.when)}</span><span>by ${esc(uname(a.host))}</span>`,statusChip(r.status),
      r.status==='accepted'&&!past?`<button class="btn sm sec" style="flex:0 0 auto" data-a="chat" data-id="${a.id}">${I('message-circle',14)} Chat</button>`
      :r.status==='accepted'&&past&&!S.ratings[a.id]?`<button class="btn sm" style="flex:0 0 auto" data-a="rate" data-id="${a.id}">${I('star',14)} Rate</button>`:'');
  }).join(''):empty('mail','No requests yet','Swipe right on a plan or request one from Discover.'));
}
/* One compact row per notification: tap opens it and marks it read. Notifications are never deleted. */
function noteHtml(n){
  const k=NK[n.kind]||NK.update;
  const fresh=!n.read||ui.seen?.has(n.id);
  return `<div class="nr ${fresh?'new':''}" data-a="opennote" data-id="${n.id}" role="button" tabindex="0"><div class="nic" style="background:${k.bg};color:${k.fg}">${I(k.ic,17)}</div>
  <div class="nm"><div class="nt">${esc(n.title||'Update')}</div><div class="nx">${esc(n.text)}</div><div class="tm">${ago(n.at)}</div></div>
  ${fresh?'<span class="udot" aria-label="New"></span>':''}</div>`;
}
/* ---------- chats: every group chat you're in (hosting, or accepted), newest message first ---------- */
/* The bell counts unread notifications that came after you last opened them, so opening the list clears it even
   before you read each one (the same as the app's bell). */
const bellCount=()=>S.notes.filter(n=>!n.read&&(+n.at||0)>(S.noteSeen||0)).length;
function noteSeenNow(){const t=Math.max(0,...S.notes.map(n=>+n.at||0));if(t>(S.noteSeen||0)){S.noteSeen=t;save()}}
const chatNote=id=>S.notes.find(n=>n.key==='chat:'+id&&!n.read);
function myChats(){
  return S.acts.filter(a=>(a.host==='me'||myReq(a.id)?.status==='accepted')&&(S.chats[a.id]||[]).length)
    .map(a=>{const ms=S.chats[a.id];return {a,last:ms[ms.length-1]}}).sort((x,y)=>(y.last.at||0)-(x.last.at||0));
}
const chatUnread=()=>myChats().filter(({a})=>chatNote(a.id)).length;
function tabChats(){
  const list=myChats();
  const who=x=>x.from==='sys'?'':(x.from==='me'?'You':uname(x.from))+': ';
  return `<div class="nh"><h1 class="pt" style="font-size:22px;flex:1;margin:0">Chats</h1></div>
  ${list.length?`<div class="chl">${list.map(({a,last})=>{const un=!!chatNote(a.id);return `<button class="chi${un?' un':''}" data-a="chat" data-id="${a.id}">${planThumb(a)}
    <span class="chb"><span class="cht"><b>${esc(short(a.desc))}</b><span class="tm">${ago(last.at)}</span></span>
    <span class="chm">${esc(who(last)+(last.poll?'Poll: '+last.poll.q:last.text))}</span>
    <span class="small mute">${isPast(a)?'Ended':whenStr(a.when)} · ${a.members.length+1} in the group${S.muted[a.id]?' · muted':''}</span></span>
    ${un?'<span class="udot" aria-label="Unread"></span>':''}</button>`}).join('')}</div>`
  :empty('messages-square','No chats yet','When you host a plan and accept someone, or a host accepts your request, the group chat shows up here.','<button class="btn" data-a="tab" data-t="discover">Find a plan</button>')}`;
}
function tabNotes(){
  noteSeenNow();   // ones that arrive while the list is open count as seen too
  const N=S.notes,unread=N.filter(n=>!n.read).length;
  const sec=(title,list)=>list.length?`<h3 class="nsh">${title}</h3><div class="nl">${list.map(noteHtml).join('')}</div>`:'';
  return `<div class="nh"><h1 class="pt" style="font-size:22px;flex:1;margin:0">Notifications</h1>${unread?`<button class="lnk" data-a="readall">Mark all read</button>`:''}</div>
  ${N.length?sec('Notifications',N.filter(n=>n.kind!=='req'))+sec('Requests',N.filter(n=>n.kind==='req'))
    :empty('bell','Nothing yet','Join requests, replies and reminders about your plans show up here.')}`;
}
function tabProfile(){
  if(ui.settings)return settingsHtml();
  const m=S.me;
  const soft=(arr,none,tm)=>arr&&arr.length?`<div class="soft${tm?' tm':''}">${arr.map(x=>`<span>${tm?I('clock',13):''}${esc(x)}</span>`).join('')}</div>`:`<p class="small mute">${none}</p>`;
  return `<div class="panel"><div class="ph">${I('user',15)} Your profile<span class="row" style="gap:8px;margin-left:auto"><button class="btn sm sec" data-a="editprofile">${I('pencil',14)} Edit profile</button><button class="ib bd" data-a="settings" title="Settings" aria-label="Settings">${I('settings',18)}</button></span></div>
  <div class="pt2"><div class="phw" data-a="photo">${av('me','lg')}<button class="pe" id="p_pe" title="Change profile picture" aria-label="Change profile picture" aria-haspopup="menu" aria-expanded="false">${I('camera',14)}</button>
  <div class="pmenu" id="p_menu" role="menu" hidden></div></div><div><div class="pn">${esc(m.name)} ${isVer('me')?`<span class="vf">${I('badge-check',14)} Verified</span>`:''}</div><div class="small mute">${esc(m.hood)}</div><div class="small" style="margin-top:4px">${trustTxt('me')}</div></div></div>
  <input type="file" id="p_photo" accept="image/jpeg,image/png,image/webp,image/*" hidden>
  <div class="facts"><span>${ageOf(m.dob)} yrs</span><span>${esc(m.gender)}</span>${m.job?`<span>${I('briefcase',14)}${esc(m.job)}</span>`:''}</div>
  <p>${m.bio?esc(m.bio):'<span class="mute">Add a short bio so hosts know who you are. Tap Edit profile.</span>'}</p></div>
  <div class="panel"><div class="ph">${I('star',15)} Interests</div>${soft(m.ints,'Add what you like doing in Edit profile.')}</div>
  <div class="panel"><div class="ph">${I('clock',15)} Usually free</div>${soft(m.avail,'Add when you are usually free in Edit profile.',true)}</div>
  <div class="panel"><div class="ph">${I('calendar-check',15)} Past activities</div>${pastHtml(pastList('me'),'Plans you host or join show up here.')}</div>
  ${suPct()<100?progressPanel():''}
  ${S.following.length?`<div class="panel"><div class="ph">${I('user-plus',15)} Following</div>${S.following.map(u=>`<div class="blk">${av(u,'sm')}<button class="hlink" data-a="user" data-id="${u}">${esc(uname(u))}</button><button class="lnk" data-a="follow" data-id="${u}">Unfollow</button></div>`).join('')}</div>`:''}

`;
}
/* What's left of sign-up, the same score as the bar during sign-up (suItems) and the card on the app's Profile. */
function progressPanel(){
  const p=suPct(),edit='<button class="lnk" data-a="editprofile">Add</button>';
  const go={phone:'<button class="lnk" data-a="addphone">Add</button>',details:edit,job:edit,bio:edit,photos:edit,face:'<button class="btn sm" data-a="doface">Start</button>'};
  return `<div class="panel"><div class="ph">${I('circle-check',15)} Finish your profile <span class="r">${p}%</span></div>${pctBar(p,false)}
  ${suItems().filter(x=>!x.done).map(x=>`<div class="pgl"><span class="t">${esc(x.label)} <small>+${x.pts}%</small></span>${go[x.key]||''}</div>`).join('')}
  ${S.me.face?'':'<p class="small mute" style="margin-bottom:0">You need the face check to post plans and ask to join.</p>'}</div>`;
}
/* Settings, from the gear on Profile: feedback, the app, safety and the account (the app's settings.tsx). */
function settingsHtml(){
  const m=S.me,th=themePref(),ios=/iphone|ipad|ipod/i.test(navigator.userAgent);
  return `<div class="nh"><button class="ib" data-a="settings" data-k="off" title="Back to profile" aria-label="Back to profile">${I('chevron-left',20)}</button><h1 class="pt" style="font-size:22px;flex:1;margin:0">Settings</h1></div>
  <div class="panel fbp"><div class="ph">${I('message-heart',15)} Help shape Overhere</div>
  <p class="small mute" style="margin-top:0">Tell us what's working and what isn't. It takes about 20 seconds.</p>
  <button class="btn sm" data-a="fb" data-k="profile">${I('message-heart',14)} Send feedback</button>${S.asked.fbSent?`<span class="small mute" style="margin-left:10px">Last sent ${new Date(S.asked.fbSent).toLocaleDateString([], {day:'numeric',month:'short'})}. Thank you!</span>`:''}</div>
  <div class="panel"><div class="ph">${I('sun',15)} App</div>
  <label style="margin-top:0">Appearance</label><span class="seg" role="radiogroup" aria-label="Appearance">${[['system','System'],['light','Light'],['dark','Dark']].map(([k,l])=>`<button role="radio" aria-checked="${th===k}" class="${th===k?'on':''}" data-a="theme" data-k="${k}">${l}</button>`).join('')}</span>
  <label>Install</label>${isStandalone()?'<p class="small mute" style="margin:0">Overhere is installed on this device.</p>':installEvt?`<button class="btn sm sec" data-a="install">${I('download',14)} Install Overhere</button>`:ios?'<p class="small mute" style="margin:0">On iPhone: tap Share, then “Add to Home Screen”.</p>':'<p class="small mute" style="margin:0">In Chrome or Edge, use “Install app” in the address bar.</p>'}
  <label>Usage statistics</label><label class="chk top" style="margin-top:0"><input type="checkbox" id="p_usage" ${m.usageOk?'checked':''}> <span>Share which features I use (never my messages) to help improve Overhere. Turning this off deletes what was collected.</span></label></div>
  <div class="panel"><div class="ph">${I('shield-check',15)} Safety</div>
  <label style="margin-top:0">Trusted contact</label><p class="small mute" style="margin-top:0">Send them your plans, or alert them with SOS, in one tap. Only you see this.</p>
  ${m.trusted?`<div class="blk">${I('phone',15)}<span><b>${esc(m.trusted.name)}</b> · ${esc(m.trusted.phone)}</span><button class="lnk" data-a="editprofile" data-k="safety">Change</button></div>`:`<button class="btn sm sec" data-a="editprofile" data-k="safety">${I('user-plus',14)} Add a trusted contact</button>`}
  <label>Blocked people</label>${S.blocked.length?S.blocked.map(u=>`<div class="blk">${av(u,'sm')}${esc(uname(u))}<button class="lnk" data-a="unblock" data-id="${u}">Unblock</button></div>`).join(''):'<p class="small mute" style="margin:0">No one.</p>'}</div>
  <div class="panel"><div class="ph">${I('user',15)} Account</div>
  <p class="small mute" style="margin-top:0"><a href="terms" target="_blank" rel="noopener" style="color:inherit">Terms</a> · <a href="guidelines" target="_blank" rel="noopener" style="color:inherit">Community guidelines</a> · <a href="privacy" target="_blank" rel="noopener" style="color:inherit">Privacy policy</a> · <a href="copyright" target="_blank" rel="noopener" style="color:inherit">Copyright</a> · <a href="credits" target="_blank" rel="noopener" style="color:inherit">Credits</a></p>
  <div class="row" style="gap:8px"><button class="btn sm ghost" data-a="signout">${I('log-out',14)} Sign out</button><button class="btn sm ghost" style="color:var(--bad)" data-a="delacct">${I('trash',14)} Delete my account</button></div></div>
`;
}

