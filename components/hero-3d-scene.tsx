'use client';
/* Reel item 5 (next147, Zohaib): real Three.js glass store cards that
   follow the cursor. Loaded ONLY via dynamic import from hero-3d.tsx
   after the eligibility gate (desktop width, fine pointer, motion OK,
   no data-saver), so phones / reduced-motion never download three.
   Perf budget: DPR capped 1.5, RAF paused offscreen + tab hidden,
   one static frame on resize while paused, full dispose on unmount. */
import {useEffect,useRef} from 'react';
import * as THREE from 'three';

type CardSpec={title:string;sub:string;price:string;c1:string;c2:string;
 x:number;y:number;z:number;ry:number;rz:number;s:number;ph:number};
const CARDS:CardSpec[]=[
 {title:'Your store',sub:'Live today',price:'COD on',c1:'#c7d2fe',c2:'#818cf8',x:-3.15,y:.12,z:-.9,ry:.42,rz:-.07,s:.92,ph:0},
 {title:'New order',sub:'Lahore · COD',price:'Rs 4,999',c1:'#d9f99d',c2:'#84cc16',x:-1.62,y:-.18,z:.15,ry:.2,rz:-.03,s:1,ph:1.4},
 {title:'Product',sub:'In stock',price:'Rs 2,450',c1:'#fde68a',c2:'#f59e0b',x:0,y:.22,z:.65,ry:0,rz:0,s:1.12,ph:2.6},
 {title:'Discount',sub:'Code ready',price:'-15%',c1:'#fbcfe8',c2:'#f472b6',x:1.62,y:-.18,z:.15,ry:-.2,rz:.03,s:1,ph:3.9},
 {title:'Sales',sub:'This month',price:'Rs 84,250',c1:'#a5f3fc',c2:'#22d3ee',x:3.15,y:.12,z:-.9,ry:-.42,rz:.07,s:.92,ph:5.1},
];
const W=1.55,H=2.05,R=.16;

function faceTexture(c:CardSpec){
 const cv=document.createElement('canvas');cv.width=512;cv.height=680;
 const g=cv.getContext('2d')!;
 const rr=(x:number,y:number,w:number,h:number,r:number)=>{g.beginPath();
  g.roundRect(x,y,w,h,r);};
 // glass body
 const body=g.createLinearGradient(0,0,512,680);
 body.addColorStop(0,'rgba(255,255,255,.97)');body.addColorStop(1,'rgba(255,251,235,.92)');
 rr(4,4,504,672,54);g.fillStyle=body;g.fill();
 g.strokeStyle='rgba(255,255,255,1)';g.lineWidth=3;g.stroke();
 // image block
 const img=g.createLinearGradient(36,36,476,360);
 img.addColorStop(0,c.c1);img.addColorStop(1,c.c2);
 rr(36,36,440,324,38);g.fillStyle=img;g.fill();
 g.save();rr(36,36,440,324,38);g.clip();
 g.fillStyle='rgba(255,255,255,.35)';
 g.beginPath();g.arc(400,90,120,0,7);g.fill();
 g.beginPath();g.arc(90,330,90,0,7);g.fill();
 // simple product glyph: bag
 g.strokeStyle='rgba(255,255,255,.95)';g.lineWidth=16;g.lineJoin='round';
 g.beginPath();g.moveTo(196,190);g.lineTo(316,190);g.lineTo(332,300);g.lineTo(180,300);g.closePath();g.stroke();
 g.beginPath();g.arc(256,190,42,Math.PI,0);g.stroke();
 g.restore();
 // copy
 g.fillStyle='#1c2417';g.font='800 52px system-ui,sans-serif';
 g.fillText(c.title,44,452);
 g.fillStyle='#5b6650';g.font='600 34px system-ui,sans-serif';
 g.fillText(c.sub,44,502);
 g.fillStyle='rgba(101,163,13,.16)';rr(44,540,424,14,7);g.fill();
 g.fillStyle='#84cc16';rr(44,540,290,14,7);g.fill();
 // price pill
 g.font='800 36px system-ui,sans-serif';
 const pw=g.measureText(c.price).width+56;
 const pill=g.createLinearGradient(44,0,44+pw,0);
 pill.addColorStop(0,'#d9f99d');pill.addColorStop(1,'#a3e635');
 rr(44,584,pw,62,31);g.fillStyle=pill;g.fill();
 g.fillStyle='#1a2e05';g.fillText(c.price,72,628);
 const tex=new THREE.CanvasTexture(cv);
 tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=4;
 return tex;
}

function cardGeometry(){
 const s=new THREE.Shape(),x=-W/2,y=-H/2;
 s.moveTo(x+R,y);s.lineTo(x+W-R,y);s.quadraticCurveTo(x+W,y,x+W,y+R);
 s.lineTo(x+W,y+H-R);s.quadraticCurveTo(x+W,y+H,x+W-R,y+H);
 s.lineTo(x+R,y+H);s.quadraticCurveTo(x,y+H,x,y+H-R);
 s.lineTo(x,y+R);s.quadraticCurveTo(x,y,x+R,y);
 return new THREE.ExtrudeGeometry(s,{depth:.07,bevelEnabled:true,
  bevelThickness:.025,bevelSize:.025,bevelSegments:2,curveSegments:10,
  // ExtrudeGeometry calls this per triangle with vertex indices;
  // returning one UV per index maps the canvas face onto the card.
  UVGenerator:{
   generateTopUV:(_g,verts,a,b,c)=>[a,b,c].map(i=>
    new THREE.Vector2((verts[i*3]+W/2)/W,(verts[i*3+1]+H/2)/H)),
   generateSideWallUV:()=>Array.from({length:4},()=>new THREE.Vector2(0,0)),
  }});
}

export default function Hero3DScene({onReady,onFail}:
 {onReady:()=>void;onFail:()=>void}){
 const host=useRef<HTMLDivElement>(null);
 useEffect(()=>{
  const el=host.current;if(!el)return;
  let renderer:THREE.WebGLRenderer;
  try{
   renderer=new THREE.WebGLRenderer({antialias:true,alpha:true,
    powerPreference:'low-power'});
   if(!renderer.getContext())throw new Error('no webgl');
  }catch{onFail();return;}
  const canvas=renderer.domElement;
  canvas.setAttribute('aria-hidden','true');
  const onLost=(e:Event)=>{e.preventDefault();onFail();};
  canvas.addEventListener('webglcontextlost',onLost);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,1.5));
  renderer.setClearColor(0x000000,0);
  el.appendChild(canvas);

  const scene=new THREE.Scene();
  const camera=new THREE.PerspectiveCamera(38,2,.1,50);
  camera.position.set(0,.15,7.2);
  scene.add(new THREE.AmbientLight(0xffffff,1.5));
  const key=new THREE.DirectionalLight(0xfff2cf,2.2);
  key.position.set(4,6,6);scene.add(key);
  const rim=new THREE.PointLight(0xa3e635,14,20);
  rim.position.set(-5,2,3);scene.add(rim);

  const group=new THREE.Group();group.scale.setScalar(1.32);scene.add(group);
  const geo=cardGeometry();
  const edge=new THREE.MeshPhysicalMaterial({color:0xffffff,
   roughness:.18,metalness:0,transparent:true,opacity:.75});
  const meshes=CARDS.map(c=>{
   const face=new THREE.MeshPhysicalMaterial({map:faceTexture(c),
    roughness:.22,metalness:0,clearcoat:.7,clearcoatRoughness:.25});
   const m=new THREE.Mesh(geo,[face,edge]);
   m.position.set(c.x,c.y,c.z);m.rotation.set(0,c.ry,c.rz);
   m.scale.setScalar(c.s);group.add(m);return m;
  });
  // soft ground glow sprites under the fan
  const glowCv=document.createElement('canvas');glowCv.width=glowCv.height=128;
  const gg=glowCv.getContext('2d')!;
  const grad=gg.createRadialGradient(64,64,4,64,64,62);
  grad.addColorStop(0,'rgba(163,230,53,.5)');grad.addColorStop(1,'rgba(163,230,53,0)');
  gg.fillStyle=grad;gg.fillRect(0,0,128,128);
  const glowTex=new THREE.CanvasTexture(glowCv);
  const glow=new THREE.Sprite(new THREE.SpriteMaterial({map:glowTex,
   transparent:true,depthWrite:false,opacity:.8}));
  glow.scale.set(9,2.4,1);glow.position.set(0,-1.55,-1.2);group.add(glow);

  const target={x:0,y:0},cur={x:0,y:0};
  const hero=el.closest('section')??el;
  const onMove=(e:PointerEvent)=>{
   const r=hero.getBoundingClientRect();
   target.x=THREE.MathUtils.clamp(((e.clientX-r.left)/r.width)*2-1,-1,1);
   target.y=THREE.MathUtils.clamp(((e.clientY-r.top)/r.height)*2-1,-1,1);
  };
  const onLeave=()=>{target.x=0;target.y=0;};
  hero.addEventListener('pointermove',onMove,{passive:true});
  hero.addEventListener('pointerleave',onLeave);

  let raf=0,running=false,visible=true,ready=false;
  const clock=new THREE.Clock();
  const frame=()=>{
   const t=clock.getElapsedTime();
   cur.x+=(target.x-cur.x)*.055;cur.y+=(target.y-cur.y)*.055;
   group.rotation.y=cur.x*.34;group.rotation.x=-cur.y*.2;
   group.position.x=cur.x*.28;group.position.y=-cur.y*.14;
   meshes.forEach((m,i)=>{const c=CARDS[i];
    m.position.y=c.y+Math.sin(t*1.15+c.ph)*.075;
    m.rotation.y=c.ry+cur.x*.16*(1+Math.abs(c.x)*.18);
    m.rotation.z=c.rz+cur.x*.03*(i-2);});
   renderer.render(scene,camera);
   if(!ready){ready=true;onReady();}
  };
  const loop=()=>{if(!running)return;frame();raf=requestAnimationFrame(loop);};
  const setRunning=(on:boolean)=>{
   if(on===running)return;running=on;
   if(on){clock.getDelta();raf=requestAnimationFrame(loop);}
   else cancelAnimationFrame(raf);
  };
  const sync=()=>setRunning(visible&&!document.hidden);
  const io=new IntersectionObserver(([e])=>{visible=e.isIntersecting;sync();},
   {threshold:.04});
  io.observe(el);
  const onVis=()=>sync();
  document.addEventListener('visibilitychange',onVis);

  const resize=()=>{
   const w=el.clientWidth||1,h=el.clientHeight||1;
   renderer.setSize(w,h);camera.aspect=w/h;
   // keep the whole fan in frame on narrower desktops
   camera.position.z=w<900?8.1:7.2;
   camera.updateProjectionMatrix();
   if(!running)frame();
  };
  const ro=new ResizeObserver(resize);ro.observe(el);resize();sync();

  return ()=>{
   setRunning(false);io.disconnect();ro.disconnect();
   document.removeEventListener('visibilitychange',onVis);
   hero.removeEventListener('pointermove',onMove);
   hero.removeEventListener('pointerleave',onLeave);
   canvas.removeEventListener('webglcontextlost',onLost);
   meshes.forEach(m=>{const mats=m.material as THREE.Material[];
    mats.forEach(mt=>{(mt as THREE.MeshPhysicalMaterial).map?.dispose();
     mt.dispose();});});
   geo.dispose();glowTex.dispose();
   (glow.material as THREE.Material).dispose();
   renderer.dispose();renderer.forceContextLoss();
   canvas.remove();
  };
  // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 return <div ref={host} className="sv-hero3d-canvas"/>;
}
