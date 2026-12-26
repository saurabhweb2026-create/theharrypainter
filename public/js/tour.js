/* 3D walkthrough built from the customer's own photos.
   open(rooms,{title,onClose}): rooms = [{name, color:'#hex', walls:[back,right,front,left] (canvas | img | null)}]
   Each room is a 3D box with its recoloured photos on its walls; the rooms stand in a row, joined by doorways. */
import * as THREE from 'three';

const RW=4.4,RD=4.4,RH=2.8,DW=1.0,DH=2.1,GAP=0.14;
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

function woodTex(){
  const c=document.createElement('canvas');c.width=1024;c.height=256;const g=c.getContext('2d');
  for(let i=0;i<8;i++){g.fillStyle=['#c99c72','#c19469','#cfa57c','#ba8e66'][i%4];g.fillRect(0,i*32,1024,32);g.fillStyle='rgba(0,0,0,.1)';g.fillRect(0,i*32,1024,1.5);
    for(let k=0;k<14;k++){g.fillStyle=`rgba(80,50,25,${Math.random()*0.09})`;g.fillRect(Math.random()*1024,i*32+Math.random()*30,80+Math.random()*220,1)}g.fillRect(((i*397)%900)+60,i*32,1.5,32)}
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(1.6,1.6);return t;
}
function photoTex(src,aspect){
  const t=new THREE.Texture(src);t.colorSpace=THREE.SRGBColorSpace;t.needsUpdate=true;t.anisotropy=8;
  const w=src.naturalWidth||src.videoWidth||src.width,h=src.naturalHeight||src.videoHeight||src.height;const pa=w/h;
  // cover crop to the wall's shape
  if(pa>aspect){t.repeat.set(aspect/pa,1);t.offset.set((1-aspect/pa)/2,0)}else{t.repeat.set(1,pa/aspect);t.offset.set(0,(1-pa/aspect)/2)}
  return t;
}
// a wall plane, optionally with a centred doorway, UVs spanning the whole wall
function wallGeo(w,h,door){
  const sh=new THREE.Shape();sh.moveTo(-w/2,0);sh.lineTo(w/2,0);sh.lineTo(w/2,h);sh.lineTo(-w/2,h);sh.lineTo(-w/2,0);
  if(door){const hole=new THREE.Path();hole.moveTo(-DW/2,0.001);hole.lineTo(-DW/2,DH);hole.lineTo(DW/2,DH);hole.lineTo(DW/2,0.001);hole.lineTo(-DW/2,0.001);sh.holes.push(hole)}
  const g=new THREE.ShapeGeometry(sh);const p=g.attributes.position,uv=g.attributes.uv;
  for(let i=0;i<p.count;i++)uv.setXY(i,(p.getX(i)+w/2)/w,p.getY(i)/h);uv.needsUpdate=true;return g;
}

export function open(rooms,opts={}){
  rooms=rooms.filter(Boolean);if(!rooms.length)return null;
  const ov=document.createElement('div');ov.className='tour3d';ov.setAttribute('role','dialog');ov.setAttribute('aria-label','3D walkthrough');
  ov.innerHTML=`<canvas></canvas>
    <div class="t3-top"><div><b>${esc(opts.title||'Your 3D walkthrough')}</b><span class="t3-room"></span></div><button class="t3-x" aria-label="Close walkthrough">✕</button></div>
    <div class="t3-hint">Drag to look around · tap a room to jump</div>${opts.guide?`<div class="t3-guide" aria-live="polite"><img src="${esc(opts.guide)}" alt=""><p></p></div>`:''}
    <div class="t3-bar"><button class="t3-play" aria-label="Pause tour">❚❚</button><div class="t3-chips"></div><button class="t3-over">Overview</button></div>`;
  document.body.appendChild(ov);document.body.style.overflow='hidden';
  const canvas=ov.querySelector('canvas');
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true});renderer.setPixelRatio(Math.min(devicePixelRatio,2));
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1;
  const scene=new THREE.Scene();scene.background=new THREE.Color('#1d1428');
  const cam=new THREE.PerspectiveCamera(70,1,0.05,200);
  scene.add(new THREE.HemisphereLight('#fffaf2','#8a7564',1.15));
  const sun=new THREE.DirectionalLight('#fff1dc',0.8);sun.position.set(5,12,8);scene.add(sun);
  const disp=[];const keep=o=>{disp.push(o);return o};
  const floorMat=keep(new THREE.MeshStandardMaterial({map:keep(woodTex()),roughness:0.6}));
  const ceilMat=keep(new THREE.MeshStandardMaterial({color:'#fbfaf7',roughness:0.95}));
  const trimMat=keep(new THREE.MeshStandardMaterial({color:'#ffffff',roughness:0.45}));
  const ceilings=[];const centres=[];
  rooms.forEach((r,i)=>{
    const cx=i*(RW+GAP);centres.push(cx);const g=new THREE.Group();g.position.x=cx;scene.add(g);
    const fl=new THREE.Mesh(keep(new THREE.PlaneGeometry(RW,RD)),floorMat);fl.rotation.x=-Math.PI/2;g.add(fl);
    const ce=new THREE.Mesh(keep(new THREE.PlaneGeometry(RW,RD)),ceilMat);ce.rotation.x=Math.PI/2;ce.position.y=RH;g.add(ce);ceilings.push(ce);
    const lamp=new THREE.Mesh(keep(new THREE.CylinderGeometry(0.28,0.28,0.04,32)),keep(new THREE.MeshBasicMaterial({color:'#fff6e0'})));lamp.position.y=RH-0.02;g.add(lamp);
    const pl=new THREE.PointLight('#fff0d8',9,9,1.6);pl.position.set(0,RH-0.3,0);g.add(pl);
    const col=new THREE.Color(r.color||'#e9e4dc');
    // walls: 0 back (-z), 1 right (+x), 2 front (+z), 3 left (-x)
    const defs=[[0,-RD/2,0,RW],[RW/2,0,-Math.PI/2,RD],[0,RD/2,Math.PI,RW],[-RW/2,0,Math.PI/2,RD]];
    defs.forEach(([x,z,ry,w],k)=>{
      const door=(k===1&&i<rooms.length-1)||(k===3&&i>0);
      const src=r.walls&&r.walls[k];
      const mat=src?keep(new THREE.MeshStandardMaterial({map:keep(photoTex(src,w/RH)),roughness:0.9})):keep(new THREE.MeshStandardMaterial({color:col,roughness:0.92}));
      const m=new THREE.Mesh(keep(wallGeo(w,RH,door)),mat);m.position.set(x,0,z);m.rotation.y=ry;g.add(m);
      const sk=new THREE.Mesh(keep(new THREE.BoxGeometry(w,0.09,0.02)),trimMat);sk.position.set(x,0.045,z);sk.rotation.y=ry;sk.translateZ(0.01);g.add(sk);
      if(door){const fr=new THREE.Group();fr.position.set(x,0,z);fr.rotation.y=ry;
        for(const s of [-1,1]){const p=new THREE.Mesh(keep(new THREE.BoxGeometry(0.07,DH,0.03)),trimMat);p.position.set(s*(DW/2+0.035),DH/2,0.015);fr.add(p)}
        const top=new THREE.Mesh(keep(new THREE.BoxGeometry(DW+0.14,0.07,0.03)),trimMat);top.position.set(0,DH+0.035,0.015);fr.add(top);g.add(fr);
        if(k===1){const th=new THREE.Mesh(keep(new THREE.BoxGeometry(GAP+0.02,0.012,DW)),trimMat);th.position.set(RW/2+GAP/2,0.006,0);g.add(th);
          for(const s of [-1,1]){const jamb=new THREE.Mesh(keep(new THREE.BoxGeometry(GAP,DH,0.02)),trimMat);jamb.position.set(RW/2+GAP/2,DH/2,s*DW/2);g.add(jamb)}
          const lin=new THREE.Mesh(keep(new THREE.BoxGeometry(GAP,0.02,DW)),trimMat);lin.position.set(RW/2+GAP/2,DH,0);g.add(lin)}}
    });
    // room name on the floor near the entrance, shown in the overview
    const lc=document.createElement('canvas');lc.width=512;lc.height=128;const lg=lc.getContext('2d');lg.font='700 64px Poppins, Montserrat, sans-serif';lg.textAlign='center';lg.textBaseline='middle';lg.fillStyle='rgba(43,27,61,.85)';lg.fillText(r.name||`Room ${i+1}`,256,64);
    const lt=keep(new THREE.CanvasTexture(lc));lt.colorSpace=THREE.SRGBColorSpace;const lab=new THREE.Mesh(keep(new THREE.PlaneGeometry(2,0.5)),keep(new THREE.MeshBasicMaterial({map:lt,transparent:true,depthWrite:false})));lab.rotation.x=-Math.PI/2;lab.position.set(0,0.01,1.4);g.add(lab);
  });
  // chips
  const chips=ov.querySelector('.t3-chips');rooms.forEach((r,i)=>{const b=document.createElement('button');b.textContent=r.name||`Room ${i+1}`;b.onclick=()=>goRoom(i,true);chips.appendChild(b)});
  const roomLbl=ov.querySelector('.t3-room');
  // camera state
  const eye=new THREE.Vector3(),look={yaw:0,pitch:0};let mode='over',auto=!reduced(),cur=0,anim=null,t=0;
  const overPos=()=>{const mid=(centres[0]+centres[centres.length-1])/2;const span=centres[centres.length-1]-centres[0]+RW;return {p:new THREE.Vector3(mid,Math.max(7,span*0.75),RD*1.6+span*0.25),l:new THREE.Vector3(mid,0,0)}};
  const setCeil=v=>ceilings.forEach(c=>c.visible=v);
  function applyCam(){if(mode==='over')return;cam.position.copy(eye);const d=new THREE.Vector3(Math.sin(look.yaw)*Math.cos(look.pitch),Math.sin(look.pitch),-Math.cos(look.yaw)*Math.cos(look.pitch));cam.lookAt(eye.clone().add(d))}
  let said=-1;const gp=ov.querySelector('.t3-guide p');
  function guide(){if(!gp||mode==='over'||said===cur)return;said=cur;const t=(opts.lines||[])[cur]||'';gp.textContent=t;gp.parentElement.classList.remove('pop');void gp.offsetWidth;gp.parentElement.classList.add('pop');opts.onRoom&&t&&opts.onRoom(t)}
  function markChip(){guide();[...chips.children].forEach((b,k)=>b.classList.toggle('on',k===cur&&mode!=='over'));roomLbl.textContent=mode==='over'?` · ${rooms.length} room${rooms.length>1?'s':''}`:` · ${rooms[cur].name||''}`}
  function overview(){mode='over';setCeil(false);const o=overPos();cam.position.copy(o.p);cam.lookAt(o.l);markChip()}
  function flyTo(i,dur=2.2){ // from overview down into room i
    const o=overPos();const from=cam.position.clone(),fromL=o.l.clone();const to=new THREE.Vector3(centres[i],1.6,RD/2-0.6);
    anim={t:0,dur,step:k=>{const e=k<0.5?2*k*k:1-Math.pow(-2*k+2,2)/2;cam.position.lerpVectors(from,to,e);const l=fromL.clone().lerp(new THREE.Vector3(centres[i],1.4,-RD/2),e);cam.lookAt(l);if(k>=1){mode='walk';cur=i;setCeil(true);eye.copy(to);look.yaw=0;look.pitch=-0.05;markChip()}}};
  }
  function walkTo(i,dur=2.6){
    const from=eye.clone(),to=new THREE.Vector3(centres[i],1.6,i>cur?0.2:0.2);const y0=look.yaw;const dir=Math.sign(i-cur)||1;const doorYaw=dir>0?Math.PI/2:-Math.PI/2;
    const doorX=dir>0?centres[cur]+RW/2+GAP/2:centres[cur]-RW/2-GAP/2;const mid=new THREE.Vector3(doorX,1.6,0);
    let dy=((doorYaw-y0)%(Math.PI*2)+Math.PI*3)%(Math.PI*2)-Math.PI;
    anim={t:0,dur,step:k=>{const e=k<0.5?2*k*k:1-Math.pow(-2*k+2,2)/2;if(e<0.5){eye.lerpVectors(from,mid,e*2)}else{eye.lerpVectors(mid,to,(e-0.5)*2)}look.yaw=y0+dy*Math.min(1,e*2.2);look.pitch=-0.04;if(e>0.5&&cur!==i){cur=i;markChip()}}};
  }
  function goRoom(i,user){if(user)setAuto(false);if(mode==='over'){flyTo(i,1.6);return}
    if(Math.abs(i-cur)===1){walkTo(i)}else{mode='walk';cur=i;setCeil(true);eye.set(centres[i],1.6,RD/2-0.6);look.yaw=0;look.pitch=-0.05;markChip()}}
  // auto tour: overview → fly into room 1 → look around → walk on
  let seq=0;
  function nextAuto(){if(!auto||anim)return;
    if(mode==='over'){flyTo(0);return}
    if(seq===0){const y0=look.yaw;anim={t:0,dur:9,step:k=>{look.yaw=y0+k*Math.PI*2;look.pitch=-0.05+Math.sin(k*Math.PI*2)*0.06;if(k>=1)seq=1}};return}
    if(cur<rooms.length-1){seq=0;walkTo(cur+1);return}
    setAuto(false);setTimeout(()=>{overview()},600)}
  const playBtn=ov.querySelector('.t3-play');
  function setAuto(v){auto=v;playBtn.textContent=v?'❚❚':'▶';playBtn.setAttribute('aria-label',v?'Pause tour':'Play tour');if(v&&mode!=='over'&&!anim&&cur===rooms.length-1&&seq===1){goRoom(0);seq=0}}
  playBtn.onclick=()=>setAuto(!auto);
  ov.querySelector('.t3-over').onclick=()=>{setAuto(false);anim=null;overview()};
  // drag to look
  let drag=null;canvas.addEventListener('pointerdown',e=>{drag={x:e.clientX,y:e.clientY,yaw:look.yaw,pitch:look.pitch};canvas.setPointerCapture(e.pointerId);if(auto)setAuto(false)});
  canvas.addEventListener('pointermove',e=>{if(!drag||mode==='over'||anim)return;look.yaw=drag.yaw-(e.clientX-drag.x)*0.005;look.pitch=Math.max(-0.9,Math.min(0.9,drag.pitch+(e.clientY-drag.y)*0.004))});
  canvas.addEventListener('pointerup',()=>{drag=null});
  canvas.addEventListener('wheel',e=>{if(mode==='over')return;e.preventDefault();cam.fov=Math.max(45,Math.min(85,cam.fov+e.deltaY*0.03));cam.updateProjectionMatrix()},{passive:false});
  const key=e=>{if(e.key==='Escape')close();if(mode==='walk'&&!anim){if(e.key==='ArrowRight'&&cur<rooms.length-1){setAuto(false);goRoom(cur+1)}if(e.key==='ArrowLeft'&&cur>0){setAuto(false);goRoom(cur-1)}}};
  addEventListener('keydown',key);
  const size=()=>{const w=ov.clientWidth,h=ov.clientHeight;renderer.setSize(w,h,false);cam.aspect=w/h;cam.fov=w<h?80:68;cam.updateProjectionMatrix()};size();addEventListener('resize',size);
  overview();
  let last=performance.now(),alive=true,wait=1.2;
  function frame(now){if(!alive)return;const dt=Math.min(0.05,(now-last)/1000);last=now;
    if(anim){anim.t+=dt;const k=Math.min(1,anim.t/anim.dur);anim.step(k);if(k>=1){anim=null;wait=0.5}}
    else if(auto){wait-=dt;if(wait<=0)nextAuto()}
    applyCam();renderer.render(scene,cam);requestAnimationFrame(frame)}
  requestAnimationFrame(frame);
  ov.querySelector('.t3-x').onclick=close;ov.querySelector('.t3-x').focus();
  function close(){if(!alive)return;alive=false;removeEventListener('keydown',key);removeEventListener('resize',size);
    disp.forEach(o=>{try{o.dispose()}catch{}});renderer.dispose();ov.remove();document.body.style.overflow='';opts.onClose&&opts.onClose()}
  return {close,goRoom,_scene:scene,_state:()=>({mode,cur,auto})};
}
function esc(s){return String(s).replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]))}
