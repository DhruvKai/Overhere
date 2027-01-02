"use strict";
/* Part of the app (app.html loads the parts in order, app.js last): choosing and cropping profile photos. */
/* ---------- profile photo: pick -> crop -> resize + compress -> stored on this device only ---------- */
const PHOTO_OUT=400,PHOTO_MAX_BYTES=60*1024,PHOTO_MAX_FILE=20*1024*1024,PHOTO_MIN_SIDE=200,PHOTO_MAX_ZOOM=4,PHOTO_WORK=3000;
let crop=null,cropRaf=0,cropSlot=1;   // which photo (1 or 2) the cropper is for

async function decodeImage(file){
  // createImageBitmap applies the EXIF orientation, so phone photos come out upright
  if(window.createImageBitmap){try{return await createImageBitmap(file,{imageOrientation:'from-image'})}catch(e){}}
  return new Promise((ok,no)=>{const u=URL.createObjectURL(file),im=new Image();im.onload=()=>{URL.revokeObjectURL(u);ok(im)};im.onerror=()=>{URL.revokeObjectURL(u);no(new Error('decode'))};im.src=u});
}
/* Copy src to a canvas no longer than max px on its long edge, optionally turned a quarter clockwise. */
function toCanvas(src,max,quarter=false){
  const w=src.naturalWidth||src.width,h=src.naturalHeight||src.height,k=Math.min(1,max/Math.max(w,h));
  const cw=Math.round(w*k),ch=Math.round(h*k),c=document.createElement('canvas'),x=c.getContext('2d');
  c.width=quarter?ch:cw;c.height=quarter?cw:ch;
  if(quarter){x.translate(ch,0);x.rotate(Math.PI/2)}
  x.imageSmoothingQuality='high';x.drawImage(src,0,0,cw,ch);
  return c;
}
/* Keep zoom in range and the image always covering the square. */
function clampCrop(){
  const c=crop,W=c.img.width,H=c.img.height;
  c.z=Math.min(PHOTO_MAX_ZOOM,Math.max(1,c.z));
  const half=Math.min(W,H)/(2*c.z);
  c.cx=Math.min(W-half,Math.max(half,c.cx));c.cy=Math.min(H-half,Math.max(half,c.cy));
}
function drawCrop(ctx,D){
  const {img,z,cx,cy}=crop,s=D/Math.min(img.width,img.height)*z;
  ctx.fillStyle='#fff';ctx.fillRect(0,0,D,D); // flatten transparent PNGs
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(img,D/2-cx*s,D/2-cy*s,img.width*s,img.height*s);
}
function paintCrop(){
  cancelAnimationFrame(cropRaf);
  cropRaf=requestAnimationFrame(()=>{
    const cv=document.getElementById('cr_cv');if(!cv||!crop)return;
    const D=Math.round(cv.clientWidth*(window.devicePixelRatio||1));
    if(cv.width!==D)cv.width=cv.height=D;
    clampCrop();drawCrop(cv.getContext('2d'),D);
    document.getElementById('cr_z').value=crop.z;
  });
}
/* JPEG, not WebP: the face check compares the live face with this photo, and AWS only reads JPEG and PNG. */
async function compressPhoto(canvas){
  const enc=q=>new Promise(r=>canvas.toBlob(r,'image/jpeg',q));
  let q=.85,b=await enc(q);
  while(b.size>PHOTO_MAX_BYTES&&q>.5){q-=.1;b=await enc(q)}
  return b;
}
async function openCropper(file){
  if(!file)return;
  if(file.type&&!file.type.startsWith('image/'))return toast('Pick an image file (JPG, PNG or WebP)');
  if(file.size>PHOTO_MAX_FILE)return toast('That photo is over 20 MB. Pick a smaller one.');
  let src;
  try{src=await decodeImage(file)}catch(e){return toast("Couldn't open that image. Try a JPG, PNG or WebP.")}
  const w=src.naturalWidth||src.width,h=src.naturalHeight||src.height;
  if(Math.min(w,h)<PHOTO_MIN_SIDE){src.close?.();return toast(`That photo is too small. Use one at least ${PHOTO_MIN_SIDE}×${PHOTO_MIN_SIDE} px.`)}
  const img=toCanvas(src,PHOTO_WORK);src.close?.();
  crop={img,z:1,cx:img.width/2,cy:img.height/2,ptrs:new Map(),pinch:null};
  showCropper();
}
function closeCropper(){crop=null;document.getElementById('cr_ov')?.remove()}
function showCropper(){
  document.getElementById('cr_ov')?.remove();
  const ov=document.createElement('div');ov.className='ov';ov.id='cr_ov';
  ov.innerHTML=`<div class="sheet" role="dialog" aria-modal="true" aria-labelledby="cr_t"><div class="sh"><h2 id="cr_t">Crop photo ${cropSlot} of 2</h2><button class="ib" id="cr_x" title="Close">${I('x',18)}</button></div>
  <div class="sb"><div class="crop" id="cr_box" tabindex="0" aria-label="Crop area. Drag or use arrow keys to move, plus and minus to zoom."><canvas id="cr_cv"></canvas></div>
  <p class="small mute" style="text-align:center;margin:0">Drag to reposition. Pinch, scroll or use the slider to zoom.</p>
  <div class="cz">${I('zoom-out',16)}<input type="range" id="cr_z" min="1" max="${PHOTO_MAX_ZOOM}" step="0.01" value="1" aria-label="Zoom">${I('zoom-in',16)}<button class="ib" id="cr_rot" title="Rotate">${I('rotate-cw',18)}</button></div>
  <div class="row"><button class="btn ghost" id="cr_pick">Choose another</button><button class="btn" id="cr_ok">Use photo</button></div>
  <p class="small mute" style="text-align:center;margin:12px 0 0">Your face must be clearly visible: just you, facing the camera, in good light. No filters, sunglasses or mirror selfies. Your face check is matched against it. Saved small (${PHOTO_OUT}×${PHOTO_OUT}) and shown on your profile.</p>
  ${S.me.face?'<p class="small" style="text-align:center;margin:8px 0 0;color:var(--warn)">You\'re verified. A new photo means doing the face check again, so it matches.</p>':''}</div></div>`;
  document.getElementById('shell').appendChild(ov);
  const box=document.getElementById('cr_box'),$$=id=>document.getElementById(id);
  const scale=()=>box.clientWidth/Math.min(crop.img.width,crop.img.height)*crop.z; // CSS px per image px
  box.onpointerdown=e=>{box.setPointerCapture(e.pointerId);crop.ptrs.set(e.pointerId,{x:e.clientX,y:e.clientY});crop.pinch=null};
  box.onpointermove=e=>{
    const p=crop?.ptrs.get(e.pointerId);if(!p)return;
    if(crop.ptrs.size===1){const k=scale();crop.cx-=(e.clientX-p.x)/k;crop.cy-=(e.clientY-p.y)/k}
    p.x=e.clientX;p.y=e.clientY;
    if(crop.ptrs.size===2){const [a,b]=[...crop.ptrs.values()],d=Math.hypot(a.x-b.x,a.y-b.y);if(crop.pinch)crop.z*=d/crop.pinch;crop.pinch=d}
    paintCrop();
  };
  box.onpointerup=box.onpointercancel=e=>{crop?.ptrs.delete(e.pointerId);if(crop)crop.pinch=null};
  box.addEventListener('wheel',e=>{e.preventDefault();crop.z*=Math.exp(-e.deltaY*.0015);paintCrop()},{passive:false});
  box.onkeydown=e=>{
    const k=scale(),mv={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];
    if(mv){crop.cx+=mv[0]*10/k;crop.cy+=mv[1]*10/k}
    else if(e.key==='+'||e.key==='=')crop.z*=1.1;
    else if(e.key==='-')crop.z/=1.1;
    else return;
    e.preventDefault();paintCrop();
  };
  $$('cr_z').oninput=e=>{crop.z=+e.target.value;paintCrop()};
  $$('cr_rot').onclick=()=>{const img=toCanvas(crop.img,PHOTO_WORK,true);Object.assign(crop,{img,z:1,cx:img.width/2,cy:img.height/2});paintCrop()};
  $$('cr_pick').onclick=()=>(document.getElementById('p_photo')||photoInput()).click();
  $$('cr_x').onclick=closeCropper;
  $$('cr_ok').onclick=commitCrop;
  ov.onclick=e=>{if(e.target===ov)closeCropper()};
  ov.onkeydown=e=>{e.stopPropagation();if(e.key==='Escape')closeCropper()};
  paintCrop();box.focus();
}
async function commitCrop(){
  const btn=document.getElementById('cr_ok');btn.disabled=true;btn.textContent='Saving…';
  const c=document.createElement('canvas');c.width=c.height=PHOTO_OUT;
  clampCrop();drawCrop(c.getContext('2d'),PHOTO_OUT);
  const blob=await compressPhoto(c);
  const rnd=Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>'0123456789abcdefghijklmnopqrstuvwxyz'[b%36]).join('');
  const path=`${ME}/${rnd}.jpg`;
  const {error}=await SB.storage.from('avatars').upload(path,blob,{contentType:'image/jpeg',upsert:false,cacheControl:'31536000'});
  if(error){btn.disabled=false;btn.textContent='Use photo';return toast(friendly(error))}
  if(!await setPhoto(path,cropSlot)){SB.storage.from('avatars').remove([path]).catch(()=>{});btn.disabled=false;btn.textContent='Use photo';return}
  track('avatar_photo');
  closeCropper();
  /* the edit sheet is swapped in place so typed changes are kept; anywhere else (sign-up steps, the face check
     sheet, Profile) re-renders, which moves on to the face check once both photos are there */
  if(ui.modal?.type==='editprofile'){
    refreshMyPhoto();
    const pp=document.getElementById('ep_photos');if(pp)pp.innerHTML=photoPair();
  }else render();
  toast(cropSlot===1&&!S.me.photo2?'Photo 1 saved. Now add photo 2.':`Photo ${cropSlot} saved (${Math.max(1,Math.round(blob.size/1024))} KB)`);
}
/* Swap my avatars in place so unsaved edits in the profile form are kept. */
function refreshMyPhoto(){
  document.querySelectorAll('.av[data-me]').forEach(el=>{el.outerHTML=av('me',[...el.classList].filter(c=>c!=='av').join(' '))});
}
/* The file input lives on the Profile tab; make one when uploading from elsewhere (the edit sheet). */
function photoInput(){const i=document.createElement('input');i.type='file';i.id='p_photo';i.accept='image/jpeg,image/png,image/webp,image/*';i.hidden=true;document.getElementById('screen').appendChild(i);return i}
function photoMenu(open){
  const mn=document.getElementById('p_menu'),pe=document.getElementById('p_pe');if(!mn)return;
  if(open)mn.innerHTML=`<button role="menuitem" data-a="${S.me.photo?'changephoto':'pickphoto'}" data-k="1">${I('camera',15)} ${S.me.photo?'Change photo 1':'Add photo 1'}</button>${S.me.photo?`<button role="menuitem" data-a="${S.me.photo2?'changephoto':'pickphoto'}" data-k="2">${I('camera',15)} ${S.me.photo2?'Change photo 2':'Add photo 2'}</button><button role="menuitem" class="bad" data-a="rmphoto">${I('trash',15)} Remove photos</button>`:''}`;
  mn.hidden=!open;pe?.setAttribute('aria-expanded',String(open));
  if(open)mn.querySelector('button')?.focus();
}

