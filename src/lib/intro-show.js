/* The loading intro. It's put in the page as text (see src/lib/intro.ts) and runs before React, so it's the first thing on screen.
   Plain JavaScript only, and nothing in here may contain a closing script tag. */
(function(){
"use strict";
const box=document.getElementById("wc-intro"),after=[];
const intro=window.wcIntro={done:true,ready(){},after(fn){if(intro.done)fn();else after.push(fn)}};
const LONGEST=12000;                       // never keep anybody out longer than this, whatever goes wrong
// The iPhone app has its own copy of this and plays it the moment it opens. Tell it when there's a page to show; it answers once it's done.
const phone=window.webkit&&window.webkit.messageHandlers&&window.webkit.messageHandlers.wontchange;
if(phone&&!window.wcLeaving&&+(/WontchangeApp\/(\d+)/.exec(navigator.userAgent)||[])[1]>=3){
  const finish=()=>{if(intro.done)return;intro.done=true;after.splice(0).forEach(fn=>fn())};
  intro.done=false;setTimeout(finish,LONGEST);
  intro.ready=()=>{intro.ready=()=>{};phone.postMessage({act:"opened"}).then(finish,finish)};
  return;
}
// Once per visit, on the two pages the app opens on. Shared links, email links and refreshes go straight in.
if(!box||window.wcLeaving||!/^\/(auth\/?)?$/.test(location.pathname)||/(access_token|code|error)=/.test(location.hash+location.search))return;
try{if(sessionStorage.getItem("wc-intro"))return;sessionStorage.setItem("wc-intro","1")}catch(e){return}
intro.done=false;box.hidden=false;

const PASTELS=["#ffc2d9","#ffd9b8","#fff1b3","#c9f2c7","#b8ecec","#bfd9ff","#d6c8ff","#f7c6f4"]; // the same as PolkaDots.tsx
const word=box.querySelector("h1"),tag=box.querySelector("p"),cv=box.querySelector("canvas"),cx=cv.getContext("2d");
const still=!!(window.matchMedia&&matchMedia("(prefers-reduced-motion: reduce)").matches);
word.innerHTML=[..."WONTCHANGE"].map(c=>`<span aria-hidden="true">${c}</span>`).join("");
const L=[...word.children],O=1;
let w=0,h=0,cap=0,mid=[],right=0,dots=[],bits=[];

/* ---------- timing, in seconds ---------- */
const POP=.35,GAP=.085;                    // letters pop up one after another
const HOPS=[9,7,5,3],CONTACT=.157,AIR=.34; // letters the O lands on
const START=1.45,FINAL=.56;
const landAt=HOPS.map((_,k)=>START+AIR+k*(CONTACT+AIR));
const leave=landAt[3]+CONTACT,HOME=leave+FINAL;
const IDLE=HOME+1.3,EVERY=2.6;             // then it keeps moving until the app is ready

const press=t=>t<0?0:.72*Math.exp(-9*t)*Math.sin(20*t);          // squash, then wobble back
const spring=t=>t<=0?0:1-Math.exp(-6.5*t)*Math.cos(15*t);
const hump=(t,d)=>t<0||t>d?0:Math.sin(Math.PI*t/d);
const put=(i,x,y,sx,sy,r=0)=>L[i].style.transform=`translate(${x}px,${y-cap/2}px) rotate(${r}deg) translateY(${cap/2}px) scale(${sx},${sy})`;

function letters(t){
  const order=[0,-1,1,2,3,4,5,6,7,8];
  for(let i=0;i<10;i++){
    if(i===O)continue;
    const a=t-POP-order[i]*GAP,s=spring(a);
    let sy=s,sx=a<=0?0:1+(1-s)*.35,y=-cap*.55*hump(a,.32),r=0;
    const k=HOPS.indexOf(i);
    if(k>=0){const d=press(t-landAt[k]);sy-=d;sx+=d*.45}
    const b=t-HOME-Math.abs(i-O)*.045;     // the shock wave when the O drops in
    y-=cap*.6*hump(b,.3);const e=press(b-.3)*.5;sy-=e;sx+=e*.5;
    [y,sx,sy,r]=wave(t,i,y,sx,sy,r);
    put(i,0,y,sx,sy,r);
  }
  // the O
  let x=0,y=0,sx=1,sy=1,r=0;
  const top=()=>-cap*1.08,off=i=>mid[i]-mid[O];
  if(t<START){put(O,0,0,0,0);return}
  if(t<leave){
    let k=0;while(k<4&&t>=landAt[k]+CONTACT)k++;
    const u=t-landAt[k];
    if(u<0){
      const p=1+u/AIR,x0=k?off(HOPS[k-1]):right-mid[O]+cap,y0=k?top():-cap*.2,x1=off(HOPS[k]);
      x=x0+(x1-x0)*p;y=y0+(top()-y0)*p-cap*1.25*4*p*(1-p);
      const v=Math.abs(2*p-1);sy=1+.16*v*v;sx=1-.1*v*v;
    }else{const d=press(u);x=off(HOPS[k]);y=top()+cap*d;sy=1-d*.8;sx=1+d*.6}
  }else if(t<HOME){
    const p=(t-leave)/FINAL,x0=off(3);
    x=x0*(1-p);y=top()*(1-p)-cap*2.6*4*p*(1-p);r=-360*p;
  }else{const d=press(t-HOME)*1.15;sy=1-d;sx=1+d*.6}
  [y,sx,sy,r]=wave(t,O,y,sx,sy,r);
  put(O,x,y,sx,sy,r);
}
function wave(t,i,y,sx,sy,r){
  if(t<IDLE)return[y,sx,sy,r];
  const n=Math.floor((t-IDLE)/EVERY),a=(t-IDLE)%EVERY-i*.075,flip=n%2===1&&i===O;
  const crouch=.2*hump(a,.16),up=hump(a-.16,flip?.5:.36),e=press(a-(flip?.66:.52))*.45;
  if(flip&&a>.16&&a<.66)r-=360*(a-.16)/.5;
  return[y-cap*(flip?1.5:.42)*up,sx+crouch*.5+e*.5,sy-crouch+(flip?0:.1*up)-e,r];
}

/* ---------- the sign-in page dots ---------- */
const any=()=>PASTELS[Math.random()*8|0];
const make=y=>{const r=9+Math.random()**1.6*34;return{x:Math.random()*w,y,r,speed:26+r*1.1+Math.random()*22,color:any()}};
const above=()=>{const d=make(0);d.y=-d.r-Math.random()*h*.35;return d};
const rain=()=>{bits=[];dots=Array.from({length:Math.round(Math.min(70,Math.max(26,w*h/12500)))},()=>{const d=make(0);d.y=-d.r-Math.random()*h*.9;return d})};
const disc=(x,y,r,c)=>{cx.fillStyle=c;cx.beginPath();cx.arc(x,y,Math.max(0,r),0,7);cx.fill()};
function paint(){
  if(!cx)return;
  cx.clearRect(0,0,w,h);
  for(const d of dots)disc(d.x,d.y,d.r,d.color);
  for(const b of bits){cx.globalAlpha=Math.max(0,1-b.age/.55);disc(b.x,b.y,b.r*(1-b.age),b.color)}
  cx.globalAlpha=1;
}
function fall(t,dt){
  const rush=1+13*Math.exp(-1.3*t),kick=-9*hump(t-HOME,.3); // pour in fast, then jump when the O lands
  dots.forEach((d,i)=>{d.y+=d.speed*(rush+kick)*dt;if(d.y-d.r>h)dots[i]=above()});
  for(const b of bits){b.age+=dt;b.x+=b.vx*dt;b.y+=b.vy*dt;b.vy+=520*dt}
  bits=bits.filter(b=>b.age<.55);
}
function touch(e){
  if(e.type==="pointermove"&&!e.buttons)return;
  const i=dots.map(d=>Math.hypot(d.x-e.clientX,d.y-e.clientY)<=d.r+10).lastIndexOf(true);
  if(i<0){if(e.type==="pointerdown"){skip=true;check()}return} // a tap anywhere else skips to the app
  const d=dots[i];
  for(let n=0;n<10;n++){const a=n/10*6.283+Math.random()*.5,v=90+Math.random()*150;bits.push({x:d.x+Math.cos(a)*d.r*.5,y:d.y+Math.sin(a)*d.r*.5,vx:Math.cos(a)*v,vy:Math.sin(a)*v,r:3+d.r*.16,color:d.color,age:0})}
  if(still)dots.splice(i,1);else dots[i]=above();
  if(!raf)paint();
}

/* ---------- starting and ending ---------- */
const FULL=HOME+.9;
let raf=0,last=0,T=0,ready=false,skip=false,closing=false;
function fit(){
  const nw=innerWidth,fresh=nw!==w;w=nw;h=innerHeight;
  const s=Math.min(2,window.devicePixelRatio||1);cv.width=w*s;cv.height=h*s;if(cx)cx.setTransform(s,0,0,s,0,0);
  word.style.fontSize="100px";
  const size=100*Math.min(w*.86,860)/(word.offsetWidth||1);
  word.style.fontSize=size+"px";cap=size*.727;
  mid=L.map(e=>e.offsetLeft+e.offsetWidth/2);right=word.offsetLeft+w-word.getBoundingClientRect().left;
  if(fresh)for(const d of dots)d.x=Math.random()*w;
  if(!raf)paint();
}
function draw(){letters(T);tag.style.opacity=Math.min(1,Math.max(0,(T-HOME-.1)/.4))}
function tick(now){const dt=Math.min(.05,Math.max(0,(now-last)/1000));last=now;T+=dt;fall(T,dt);paint();draw();check();raf=requestAnimationFrame(tick)}
function check(){if(ready&&(skip||T>=FULL))close()}
function close(){
  if(closing)return;closing=true;clearTimeout(limit);
  box.style.opacity="0";box.style.pointerEvents="none";
  setTimeout(()=>{
    cancelAnimationFrame(raf);box.hidden=true;removeEventListener("resize",fit);
    intro.done=true;after.splice(0).forEach(fn=>fn());
  },450);
}
intro.ready=()=>{ready=true;check()};
const limit=setTimeout(close,LONGEST);
addEventListener("resize",fit);box.addEventListener("pointerdown",touch);box.addEventListener("pointermove",touch);
const go=()=>{
  fit();
  if(still){T=IDLE;rain();for(const d of dots)d.y=Math.random()*h;paint();draw();T=0;setTimeout(()=>{T=FULL;check()},900)}
  else{rain();draw();last=performance.now();raf=requestAnimationFrame(tick)}
};
if(document.fonts&&document.fonts.load)document.fonts.load("900 100px WCInter").then(go,go);else go();
})();
