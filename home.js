"use strict";
/* The home page's own parts, after site.js (which runs the header, the swipe pile, the sign-up box and feedback, and
   has $ and calm). */

/* ---------- the eyes ---------- */
/* They follow the mouse, the card you drag and the field you are in, and glance around when nothing moves. */
(function eyes(){
  const pupils=[...document.querySelectorAll('.pupil')],stacks=[...document.querySelectorAll('.stack')];
  let x=0,y=0,raf=0,seen=0;
  const draw=()=>{
    raf=0;
    const at=pupils.map(p=>p.parentElement.getBoundingClientRect());   // read all, then write all
    pupils.forEach((p,i)=>{
      const b=at[i],dx=x-b.left-b.width/2,dy=y-b.top-b.height/2,d=Math.hypot(dx,dy)||1,m=Math.min(1,d/b.width)*b.width*.18;
      const down=p.closest('.peek')?0:m;   // half hidden behind the sign-up box: never look down behind it
      p.style.transform=`translate(${(dx/d*m).toFixed(1)}px,${Math.min(dy/d*m,down).toFixed(1)}px)`;
    });
  };
  const look=(a,b)=>{x=a;y=b;if(!raf)raf=requestAnimationFrame(draw)};
  const lookAt=(el,fx=.5,fy=.5)=>{const r=el.getBoundingClientRect();look(r.left+r.width*fx,r.top+r.height*fy)};
  addEventListener('pointermove',e=>{seen=Date.now();look(e.clientX,e.clientY)},{passive:true});
  /* a card flies off to one side: watch it go, then look back at its pile */
  stacks.forEach(stack=>{
    const follow=dir=>{seen=Date.now();lookAt(stack,.5+dir*1.6);setTimeout(()=>lookAt(stack),calm?0:700)},box=stack.closest('.demo');
    box.querySelector('.rb.go').addEventListener('click',()=>follow(1));box.querySelector('.rb:not(.go)').addEventListener('click',()=>follow(-1));
    stack.addEventListener('keydown',e=>{if(e.key==='ArrowRight')follow(1);else if(e.key==='ArrowLeft')follow(-1)});
  });
  $('#join').addEventListener('focusin',e=>{seen=Date.now();lookAt(e.target,.3)});
  lookAt(stacks[0]);
  if(calm)return;
  let i=0;
  setInterval(()=>{
    if(document.hidden||Date.now()-seen<4000||$('#join').contains(document.activeElement))return;
    i++;if(scrollY<innerHeight)stacks[1].offsetWidth?lookAt(stacks[i%2]):lookAt(stacks[0],i%2?-.3:1.3);   // one pile on a phone: from side to side
    else lookAt($('#join .box'),i%2?-.6:1.6);
  },1800);
})();

/* ---------- what's on: a word, its hour and its photo ---------- */
/* Pick a word or slide the hour. Until you do, it goes through the day once while it's on screen. */
(function day(){
  const words=[...document.querySelectorAll('#words button')],shots=[...document.querySelectorAll('#shots img')],ticks=[...$('#ticks').children],hour=$('#hour'),plan=$('#plan');
  let at=0,timer=0,done=calm;
  const show=i=>{
    at=i;const w=words[i].dataset;
    words.forEach((b,n)=>b.setAttribute('aria-pressed',String(n===i)));
    shots.forEach((s,n)=>{s.classList.toggle('on',n===i);s.alt=n===i?s.dataset.alt:''});
    ticks.forEach((t,n)=>t.classList.toggle('on',n===i));
    $('#clock').textContent=w.time;plan.textContent=w.plan;
    hour.value=i;hour.setAttribute('aria-valuetext',w.time);
  };
  const stop=()=>{done=true;clearInterval(timer);timer=0;plan.setAttribute('aria-live','polite')};
  const pick=i=>{stop();if(i!==at)show(i)};
  words.forEach((b,i)=>{b.onclick=b.onfocus=()=>pick(i);b.onpointermove=e=>{if(e.pointerType==='mouse'&&(e.movementX||e.movementY))pick(i)}});   // a mouse that really moved, not the page scrolling under it
  hour.oninput=()=>pick(+hour.value);
  show(0);
  if(done||!('IntersectionObserver' in window))return;
  new IntersectionObserver(([e])=>{
    clearInterval(timer);timer=0;
    if(e.isIntersecting&&!done)timer=setInterval(()=>{show(at+1);if(at===words.length-1)stop()},3200);
  },{threshold:.5}).observe($('#words'));
})();
