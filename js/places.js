"use strict";
/* Part of the app (app.html loads the parts in order, app.js last): where plans are, and place search. */
/* ---------- where plans are ---------- */
/* Real coordinates from OpenStreetMap, looked up once. A plan is pinned at its landmark, else at the centre of the
   sector its venue names, else at the centre of its neighbourhood. That is approximate on purpose: hosts share the
   exact spot only once you're accepted. */
const SECTOR_LL={1:[30.76116,76.80215],2:[30.76379,76.79137],3:[30.75829,76.79616],4:[30.75186,76.80141],5:[30.74556,76.80678],6:[30.73903,76.81245],7:[30.73587,76.80428],8:[30.7417,76.79945],9:[30.7474,76.79393],10:[30.75419,76.78896],11:[30.75987,76.7845],12:[30.7644,76.77885],14:[30.75985,76.76683],15:[30.75299,76.77265],16:[30.74676,76.77752],17:[30.74007,76.78259],18:[30.7345,76.78825],19:[30.7283,76.79306],20:[30.72118,76.78158],21:[30.7269,76.77654],22:[30.73343,76.77135],23:[30.73992,76.7662],24:[30.74578,76.76173],25:[30.75165,76.75673],26:[30.73001,76.80911],27:[30.72275,76.79842],28:[30.71719,76.80372],29:[30.71026,76.79242],30:[30.71568,76.78697],31:[30.70288,76.78109],32:[30.70839,76.77529],33:[30.71413,76.77014],34:[30.71992,76.76521],35:[30.72612,76.75989],36:[30.73247,76.75491],37:[30.73853,76.75034],38:[30.74468,76.74577],39:[30.74374,76.73028],40:[30.73798,76.7354],41:[30.73254,76.7378],42:[30.72608,76.74315],43:[30.71909,76.74879],44:[30.7129,76.75411],45:[30.70659,76.75693],46:[30.7014,76.76423],47:[30.69581,76.76905],48:[30.68794,76.75732],49:[30.69403,76.75214],50:[30.7,76.74775],51:[30.70562,76.74276],52:[30.71217,76.73725],53:[30.71924,76.73215],54:[30.72608,76.72921],55:[30.73008,76.72283],56:[30.73665,76.7189],61:[30.70889,76.73076],63:[30.69297,76.73648]};
const PLACE_LL=[
  [/sukhna/,[30.74198,76.81767]],
  [/rock garden/,[30.7532,76.80663]],
  [/rose garden/,[30.74582,76.78148]],
  [/capitol|le corbusier/,[30.76099,76.80322]],
  [/leisure valley/,[30.7536,76.7938]],
  [/museum/,[30.74895,76.78744]],
  [/panjab university/,[30.76024,76.76649]],
  [/elante/,[30.70544,76.80096]],
  [/tagore theatre/,[30.73323,76.78954]],
  [/kala bhawan/,[30.74676,76.77752]],
  [/piccadily/,[30.72352,76.76759]],
  [/indian coffee house/,[30.74022,76.7806]]];
/* Areas of Chandigarh outside the numbered sectors (also looked up on OpenStreetMap). */
const LOCALITY_LL={'Manimajra':[30.71275,76.83294],'Industrial Area Phase 1':[30.7054,76.80096],'Industrial Area Phase 2':[30.69813,76.78801],'IT Park':[30.72732,76.84352],'Daria':[30.69838,76.81428],'Dhanas':[30.769,76.75515],'Hallomajra':[30.6923,76.79997],'Kaimbwala':[30.75847,76.82606],'Khuda Lahora':[30.77582,76.77184],'Kishangarh':[30.73443,76.82821],'Maloya':[30.75315,76.71713],'Mauli Jagran':[30.69703,76.82901],'Sarangpur':[30.78087,76.7576]};
const hoodLL=h=>SECTOR_LL[(/\d+/.exec(h||'')||[17])[0]]||SECTOR_LL[17];
/* Your home area: anywhere in India, saved with its centre. Profiles from the Chandigarh-only beta may lack the centre. */
const homeLL=()=>S.me?.ll||hoodLL(S.me?.hood);
const homeName=()=>(S.me?.hood||'').split(',')[0];
const NEAR_KM=50;   // the server sends plans within this distance of your home area (_near in schema-app.sql)
const nearChd=()=>kmBetween(homeLL(),SECTOR_LL[17])<40;
/* Cities with sample plans (CITIES, from app_state: [key, name, lat, lng]). Besides plans near your home area you see
   one city's: the one you picked, or the nearest one when none is near home (VIEW.auto). */
const viewCity=()=>VIEW.city&&CITIES.find(c=>c[0]===VIEW.city);
const viewLL=()=>{const c=viewCity();return c?[c[2],c[3]]:homeLL()};
const viewName=()=>viewCity()?.[1]||homeName();
const whereTxt=()=>!viewCity()?`within ${NEAR_KM} km of ${homeName()}`:VIEW.auto?`in ${viewName()} and near ${homeName()}`:`in ${viewName()}`;
/* A city you picked shows only that city; the automatic one comes with whatever is posted near home. */
const inView=a=>!viewCity()||VIEW.auto||kmBetween(viewLL(),geo(a))<=NEAR_KM;
/* A Chandigarh venue's spot, for plans posted before venues had coordinates: a landmark it names, else the sector it
   names, else the area it names. */
const spotOf=t=>{t=(t||'').toLowerCase();const p=PLACE_LL.find(([re])=>re.test(t));if(p)return p[1];
  const s=/sector[\s-]*(\d{1,2})\b/.exec(t);if(s&&SECTOR_LL[+s[1]])return SECTOR_LL[+s[1]];
  const l=Object.keys(LOCALITY_LL).find(n=>t.includes(n.toLowerCase()));return l&&LOCALITY_LL[l]};
function geo(a){
  const exact=a.ll||PLACE_AT[(a.venue||'').trim().toLowerCase()],base=exact||spotOf(a.venue)||spotOf(a.desc)||hoodLL(a.hood);
  /* plans at the same spot are spread out a little (up to about 270 m, or 45 m at a known place) so their pins don't hide each other */
  let h=2166136261;for(const c of a.id){h^=c.charCodeAt(0);h=Math.imul(h,16777619)}h>>>=0;
  const ang=(h%360)*Math.PI/180,r=(0.25+((h>>>9)%75)/100)*(exact?0.0004:0.0025);
  return [base[0]+r*Math.sin(ang),base[1]+r*Math.cos(ang)];
}
function kmBetween([a1,o1],[a2,o2]){const r=Math.PI/180,x=Math.sin((a2-a1)*r/2)**2+Math.cos(a1*r)*Math.cos(a2*r)*Math.sin((o2-o1)*r/2)**2;return 12742*Math.asin(Math.sqrt(x))}
/* distance from the centre of your home area (your live location is only read when you tap "Use my current location") */
const kmAway=a=>{const g=geo(a),h=kmBetween(homeLL(),g);return h<=NEAR_KM||!viewCity()?h:kmBetween(viewLL(),g)};   // from the city you browse, for its plans
const distKm=a=>kmAway(a).toFixed(1);

/* ---------- place search: venues, their areas, and your home area ---------- */
/* Two sources. places.json: Chandigarh's named meetup places from OpenStreetMap (tools/update-places.py rebuilds it),
   searched in the browser. And Photon (CFG.GEO_URL), a search over OpenStreetMap for all of India: what you type is
   sent there a moment after you stop typing. PLACE_AT remembers the spot of every name offered, so a form knows where
   a typed name is once it matches one. */
let PLACES=null,placesP=null,PLACE_AT={},vPick=-1;
Object.entries(SECTOR_LL).forEach(([n,ll])=>{PLACE_AT[`sector ${n}, chandigarh`]=ll});
Object.entries(LOCALITY_LL).forEach(([n,ll])=>{PLACE_AT[n.toLowerCase()+', chandigarh']=ll});
const GEO_URL=(CFG.GEO_URL||'https://photon.komoot.io').replace(/\/+$/,'');
const inIndia=([la,lo])=>la>=6&&la<=37.5&&lo>=68&&lo<=97.5;   // the same bounds the database checks
const normTxt=s=>String(s||'').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
function loadPlaces(){
  return placesP||(placesP=fetch('places.json').then(r=>{if(!r.ok)throw new Error(r.status);return r.json()}).then(d=>{
    PLACES=d.places.map(([label,kind,lat,lon])=>({label,kind,ll:[lat,lon],key:' '+normTxt(label+' '+kind)}));
    PLACES.forEach(p=>{PLACE_AT[p.label.toLowerCase()]=p.ll});
    if(loaded)redraw();   // pins and distances for picked venues become exact
  }).catch(()=>{placesP=null}));
}
/* Chandigarh's list, for people based there: every word typed must start a word of the place's name, sector or kind
   ("cafe sector 17" works). Names that start with what was typed come first, then the nearest to your home area. */
function findPlaces(q){
  const whole=normTxt(q),w=whole.split(' ').filter(Boolean),home=homeLL();
  if(!w.length||!PLACES||!nearChd())return [];
  return PLACES.filter(p=>w.every(x=>p.key.includes(' '+x)))
    .map(p=>[normTxt(p.label).startsWith(whole)?0:1,kmBetween(home,p.ll),p]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]).slice(0,6).map(x=>x[2]);
}
/* A Photon result as {label, kind, ll}. A venue reads "Name, Locality, City"; an area "Area, City". */
const kindOf=v=>(v||'place').replace(/_/g,' ').replace(/^./,c=>c.toUpperCase());
function geoItem(f,mode){
  const p=f.properties||{},[lo,la]=f.geometry?.coordinates||[],town=p.city||p.county,areaT=['locality','district','city','county','state'].includes(p.type);
  const parts=mode==='venue'?[p.name||p.street,p.locality||p.district||(p.name?p.street:''),town||p.state]
    :mode==='here'?[p.locality||p.district||(areaT?p.name:''),town,town?'':p.state]
    :[p.name,town,town?'':p.state];
  /* each comma-separated piece once, so a name that already ends in its city ("Sector 17, Chandigarh") doesn't repeat it */
  const seen=new Set(),label=parts.flatMap(x=>String(x||'').split(/\s*,\s*/)).filter(x=>x&&!seen.has(x.toLowerCase())&&seen.add(x.toLowerCase())).join(', ').slice(0,mode==='venue'?120:80);
  if(!label||la==null||!inIndia([la,lo]))return null;
  PLACE_AT[label.toLowerCase()]=[la,lo];
  return {label,ll:[la,lo],kind:p.osm_key==='boundary'?'Area':kindOf(p.osm_value),state:p.state||''};
}
function geoFetch(path,params,mode){
  const u=new URL(GEO_URL+path);Object.entries(params).forEach(([k,v])=>[].concat(v).forEach(x=>u.searchParams.append(k,x)));
  return fetch(u,{referrerPolicy:'no-referrer'}).then(r=>{if(!r.ok)throw new Error(r.status);return r.json()})
    .then(d=>(d.features||[]).filter(f=>f.properties?.countrycode==='IN').map(f=>geoItem(f,mode)).filter(Boolean));
}
/* Search results by query: a list once back, null while waiting, 'fail' when the search couldn't be reached. */
const GEO_HITS=new Map();let geoT=null;
const geoKey=(q,area)=>(area?'a|':'v|')+normTxt(q);
function geoSearch(q,area){
  const k=geoKey(q,area),h=S.me?homeLL():null;
  GEO_HITS.set(k,null);
  const photon=()=>{
    const par={q,limit:8,lang:'en',bbox:'68,6,97.5,37.5',...(h?{lat:h[0].toFixed(3),lon:h[1].toFixed(3)}:{}),...(area?{osm_tag:['place','boundary:administrative']}:{})};
    return geoFetch('/api/',par,area?'area':'venue').then(list=>{
      const seen=new Set();GEO_HITS.set(k,list.filter(p=>!seen.has(p.label)&&seen.add(p.label)));
    },()=>GEO_HITS.set(k,'fail'));
  };
  if(GOOGLE_OFF)return photon();
  const s=area?'a':'v';
  return gplaces({q,mode:area?'area':'venue',near:h,session:gsess(s)}).then(d=>{
    const by=d.via==='ola'?'Ola Maps':'Google Maps';
    GEO_HITS.set(k,(d.hits||[]).map(p=>{const key=p.label.toLowerCase();PLACE_ID[key]={id:p.id,s};if(Array.isArray(p.ll))PLACE_AT[key]=p.ll;
      return {label:p.label,kind:p.kind,state:p.state||'',km:p.km,ll:Array.isArray(p.ll)?p.ll:undefined,by}}));
  },photon);
}
/* Ola Maps or Google place search, through the places Edge Function (supabase/functions/places), which holds the keys.
   Ola's suggestions come with their spot; a Google one has none until it's picked: placeResolve() then asks, once. Until the function is set
   up (it answers {off:true}), or whenever it can't be reached, Photon is used as before. GSESS: one random id per
   search box kind from the first letter typed until a pick, so Google bills the typing and the pick as one. */
let GOOGLE_OFF=!ONLINE;
const PLACE_ID={},PLACE_WAIT={},GSESS={};
const gsess=k=>GSESS[k]||(GSESS[k]=(crypto.randomUUID?crypto.randomUUID():Date.now().toString(36)+Math.random().toString(36).slice(2,12)));
async function gplaces(body){
  const {data,error}=await SB.functions.invoke('places',{body});
  if(error){let j=null;try{j=await error.context?.json()}catch(e){}if(j?.off||error.context?.status===404||error.name==='FunctionsFetchError')GOOGLE_OFF=true;   /* not set up, not deployed, or unreachable: Photon until the page reloads */throw new Error(j?.error||error.message)}
  return data;
}
/* The spot of a Google suggestion, fetched when it's picked (or typed out in full). null if it can't be placed. */
function placeResolve(v){
  const k=(v||'').trim().toLowerCase(),g=PLACE_ID[k];
  if(PLACE_AT[k]||!g)return Promise.resolve(PLACE_AT[k]||null);
  return PLACE_WAIT[k]||(PLACE_WAIT[k]=gplaces({id:g.id,session:GSESS[g.s]||''})
    .then(d=>{PLACE_AT[k]=d.ll;return d.ll},()=>null)
    .finally(()=>{delete PLACE_WAIT[k];delete GSESS[g.s]}));
}
/* The name of where you are (from "Use my current location"): Google when it's set up, else Photon. */
async function placeName(ll,mode){
  if(!GOOGLE_OFF){try{const d=await gplaces({at:ll,mode});if(d?.label)return d.label}catch(e){}}
  const r=await geoFetch('/reverse',{lat:ll[0].toFixed(5),lon:ll[1].toFixed(5),lang:'en',limit:1},mode).catch(()=>[]);
  return r[0]?.label||'';
}
/* The search boxes: a plan's venue, the venue's area when it isn't listed, and your home area. */
const PF={f_venue:{area:false},f_area:{area:true},o_hood:{area:true},p_hood:{area:true}};
const placeBox=(id,ph,v,aria)=>`<div class="vbox"><input id="${id}" maxlength="${PF[id].area?80:120}" autocomplete="off" role="combobox" aria-autocomplete="list" aria-expanded="false" aria-controls="${id}_l" placeholder="${ph}" value="${esc(v||'')}"><div id="${id}_l" class="vlist" role="listbox" aria-label="${aria}" hidden></div></div>`;
const locBtn=(id,t)=>`<button type="button" class="locbtn" data-a="myloc" data-f="${id}">${I('locate',15)}<span>${t}</span></button>`;
function placeList(id,show){
  const inp=document.getElementById(id),box=document.getElementById(id+'_l');if(!inp||!box)return;
  const area=PF[id].area,q=inp.value.trim();
  if(!show||q.length<2){box.hidden=true;box.innerHTML='';vPick=-1;inp.setAttribute('aria-expanded','false');inp.removeAttribute('aria-activedescendant');return}
  if(!area&&!PLACES)loadPlaces().then(()=>{if(document.activeElement===inp)placeList(id,true)});
  const k=geoKey(q,area),hits=GEO_HITS.get(k);
  if(hits===undefined){clearTimeout(geoT);geoT=setTimeout(()=>geoSearch(q,area).then(()=>{if(document.activeElement===inp&&inp.value.trim()===q)placeList(id,true)}),300)}
  /* the Chandigarh list only backs up Photon: Ola and Google already know those places, and where they are more exactly */
  const local=area||!GOOGLE_OFF?[]:findPlaces(q),seen=new Set(local.map(p=>p.label.toLowerCase()));
  const remote=Array.isArray(hits)?hits.filter(p=>!seen.has(p.label.toLowerCase())):[];
  const list=[...local,...remote].slice(0,8),waiting=hits===undefined||hits===null,home=S.me?homeLL():null;
  const km=p=>p.ll?kmBetween(home,p.ll):p.km;
  const sub=p=>area?esc(p.kind+(p.state?' · '+p.state:'')):esc(p.kind)+(home&&km(p)!=null?` · ${km(p).toFixed(1)} km from ${esc(homeName())}`:'');
  /* a venue's last option is the name as typed: used as it is if the map already knows it, otherwise you pick its area */
  const n=list.length,exact=list.some(p=>p.label.toLowerCase()===q.toLowerCase()),known=placeLL(q,id);
  const other=area||exact?'':known
    ?`<button type="button" class="vopt vother" role="option" id="${id}_o${n}" aria-selected="false" data-a="pickplace" data-f="${id}" data-v="${esc(q)}"><b>Use “${esc(q)}”</b><span>As typed. It shows on the map in that area.</span></button>`
    :`<button type="button" class="vopt vother" role="option" id="${id}_o${n}" aria-selected="false" data-a="venueother"><b>Not listed? Use “${esc(q)}”</b><span>Then pick its area, so it shows on the map</span></button>`;
  const note=waiting&&!n?'<div class="vnote">Searching…</div>'
    :hits==='fail'&&!n?`<div class="vnote">Couldn't search places right now. Check your connection${area?', or use your current location':''}.</div>`
    :!n&&area?'<div class="vnote">No places found. Try the city name, or use your current location.</div>':'';
  box.innerHTML=note+list.map((p,i)=>`<button type="button" class="vopt" role="option" id="${id}_o${i}" aria-selected="false" data-a="pickplace" data-f="${id}" data-v="${esc(p.label)}"><b>${esc(p.label)}</b><span>${sub(p)}</span></button>`).join('')+other
    +(remote.length?`<div class="vnote vsrc">${remote[0].by?'Results from '+remote[0].by:'Search by Photon · © OpenStreetMap'}</div>`:'');
  vPick=-1;box.hidden=false;inp.setAttribute('aria-expanded','true');inp.removeAttribute('aria-activedescendant');
}
const closePlaceLists=except=>Object.keys(PF).forEach(id=>{if(id!==except)placeList(id,false)});
/* Where a name typed in a search box is: one that was offered or picked, else (for a venue in Chandigarh) a sector,
   landmark or area it names. Home areas must be picked, so "Sector 62" in Noida never lands in Chandigarh. */
const placeLL=(v,id)=>PLACE_AT[(v||'').trim().toLowerCase()]||(id==='f_venue'&&nearChd()&&spotOf(v))||null;
/* The area picker, shown after "Not listed?" (or when a venue can't be placed on the map). */
const areaPicker=()=>`<div class="varea"><label for="f_area">Which area is it in?</label>${placeBox('f_area','Search the area or city, e.g. Indiranagar, Bengaluru','','Areas in India')}
  ${locBtn('f_area',"I'm there now: use my location")}
  <p class="small mute" style="margin-top:6px">The pin goes in the middle of that area, so people can see roughly where it is.</p></div>`;
function askArea(){if(ui.modal?.type!=='post')return;ui.modal.other=true;closePlaceLists();redraw();document.getElementById('f_area')?.focus()}
/* An area picked for an unlisted venue: the venue becomes "Name, Area, City" and is pinned in that area. */
function areaPicked(area){
  const i=document.getElementById('f_venue'),ll=PLACE_AT[area.toLowerCase()],m=ui.modal;if(!i||!ll||!m)return;
  const nm=(m.tail&&i.value.endsWith(m.tail)?i.value.slice(0,-m.tail.length):i.value).trim();
  m.tail=', '+area;i.value=((nm?nm+m.tail:area)).slice(0,120);PLACE_AT[i.value.toLowerCase()]=ll;
}
/* Your current position, once you allow it. Only asked when you tap "Use my current location". */
const myPosition=()=>new Promise((ok,no)=>navigator.geolocation
  ?navigator.geolocation.getCurrentPosition(p=>ok([p.coords.latitude,p.coords.longitude]),no,{enableHighAccuracy:true,timeout:15000,maximumAge:120000})
  :no({code:0}));
/* Arrow keys move through the suggestions, Enter picks one, Escape closes them (and not the whole form). */
function placeKey(e){
  const id=e.target.id,box=document.getElementById(id+'_l'),opts=box&&!box.hidden?[...box.querySelectorAll('.vopt')]:[];
  if(!opts.length||!['ArrowDown','ArrowUp','Enter','Escape'].includes(e.key))return false;
  e.preventDefault();
  if(e.key==='Escape'){placeList(id,false);return true}
  if(e.key==='Enter'){opts[Math.max(vPick,0)].click();return true}
  vPick=(vPick+(e.key==='ArrowDown'?1:-1)+opts.length)%opts.length;
  opts.forEach((o,i)=>{o.classList.toggle('on',i===vPick);o.setAttribute('aria-selected',String(i===vPick))});
  opts[vPick].scrollIntoView({block:'nearest'});e.target.setAttribute('aria-activedescendant',opts[vPick].id);
  return true;
}
