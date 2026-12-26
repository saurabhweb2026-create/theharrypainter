/* Harry, The Harry Painter's mascot: a fluffy round creature in round spectacles, painter's overalls and cap.
   mountHero(el) shows Harry rolling "The Harry Painter" onto a wall in VIBGYOR stripes. avatar() returns a portrait image. */
import * as THREE from 'three';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';

const VIBGYOR=['#7b2fd0','#4338ca','#1f7ae0','#22a55b','#f7c51e','#f7871f','#e8352b'];
const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;

function mats(){
  return {
    fur:new THREE.MeshPhysicalMaterial({color:'#f2a46a',roughness:0.78,sheen:1,sheenRoughness:0.45,sheenColor:new THREE.Color('#ffe0bf')}),
    cream:new THREE.MeshPhysicalMaterial({color:'#fff1e0',roughness:0.85,sheen:0.7,sheenColor:new THREE.Color('#ffffff')}),
    pink:new THREE.MeshPhysicalMaterial({color:'#ff8f9f',roughness:0.55}),
    overall:new THREE.MeshPhysicalMaterial({color:'#f7f6f2',roughness:0.62,sheen:0.3,sheenColor:new THREE.Color('#ffffff')}),
    plum:new THREE.MeshPhysicalMaterial({color:'#2b1b3d',roughness:0.28,clearcoat:1,clearcoatRoughness:0.2}),
    coral:new THREE.MeshPhysicalMaterial({color:'#f0614f',roughness:0.45,clearcoat:0.4}),
    eye:new THREE.MeshPhysicalMaterial({color:'#120d18',roughness:0.05,clearcoat:1}),
    white:new THREE.MeshBasicMaterial({color:'#ffffff'}),
    lens:new THREE.MeshPhysicalMaterial({color:'#ffffff',roughness:0,transparent:true,opacity:0.14,clearcoat:1,depthWrite:false}),
    metal:new THREE.MeshStandardMaterial({color:'#c9ced4',metalness:0.9,roughness:0.25}),
    blush:new THREE.MeshBasicMaterial({color:'#ff7f96',transparent:true,opacity:0.32,depthWrite:false}),
    mouth:new THREE.MeshStandardMaterial({color:'#5a2a3a',roughness:0.6})
  };
}
// body is an ellipsoid centred at C with radii R; helpers place features on its surface
const C=new THREE.Vector3(0,0.78,0),R=new THREE.Vector3(0.62,0.68,0.57);
function surf(x,y,out=0){const u=(x/R.x)**2+((y-C.y)/R.y)**2;const z=R.z*Math.sqrt(Math.max(0,1-u));return z+out}
function normalAt(x,y,z){return new THREE.Vector3(x/(R.x*R.x),(y-C.y)/(R.y*R.y),z/(R.z*R.z)).normalize()}

function rainbowTexture(){
  const c=document.createElement('canvas');c.width=256;c.height=512;const g=c.getContext('2d');
  VIBGYOR.forEach((col,i)=>{g.fillStyle=col;g.fillRect(0,(i*512)/7,256,512/7+1)});
  for(let i=0;i<900;i++){g.fillStyle=`rgba(255,255,255,${Math.random()*0.12})`;g.fillRect(Math.random()*256,Math.random()*512,1+Math.random()*2,2+Math.random()*6)}
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;return t;
}

export function buildHarry(opts={}){
  const M=mats();const g=new THREE.Group();const S=(geo,m,pos,sc,rot)=>{const o=new THREE.Mesh(geo,m);if(pos)o.position.copy(pos);if(sc)o.scale.copy(sc);if(rot)o.rotation.set(...rot);o.castShadow=true;o.receiveShadow=true;return o};
  const body=new THREE.Group();g.add(body);
  // fluffy body and head in one round shape
  body.add(S(new THREE.SphereGeometry(1,64,48),M.fur,C,R));
  // ears
  for(const s of [-1,1]){const e=new THREE.Group();e.position.set(s*0.4,1.33,-0.04);e.rotation.z=-s*0.35;
    e.add(S(new THREE.SphereGeometry(0.17,32,24),M.fur,null,new THREE.Vector3(1,1,0.62)));
    e.add(S(new THREE.SphereGeometry(0.1,24,16),M.pink,new THREE.Vector3(0,0,0.06),new THREE.Vector3(1,1,0.4)));body.add(e)}
  // muzzle, nose, mouth and blush
  const mz=surf(0,0.86);body.add(S(new THREE.SphereGeometry(0.2,40,30),M.cream,new THREE.Vector3(0,0.86,mz-0.09),new THREE.Vector3(1.25,0.82,0.62)));
  body.add(S(new THREE.SphereGeometry(0.05,24,16),M.pink,new THREE.Vector3(0,0.93,mz+0.03),new THREE.Vector3(1.3,0.9,0.9)));
  const mouth=S(new THREE.TorusGeometry(0.055,0.011,10,30,Math.PI),M.mouth,new THREE.Vector3(0,0.845,mz+0.04));mouth.rotation.z=Math.PI;body.add(mouth);
  for(const s of [-1,1]){const x=s*0.31,y=0.9,z=surf(x,y,0.004);const b=new THREE.Mesh(new THREE.CircleGeometry(0.065,32),M.blush);b.position.set(x,y,z);b.lookAt(new THREE.Vector3(x,y,z).add(normalAt(x,y,z)));body.add(b)}
  // eyes
  const eyes=new THREE.Group();body.add(eyes);const eyeY=1.06;
  for(const s of [-1,1]){const x=s*0.19,z=surf(x,eyeY)-0.02;const e=new THREE.Group();e.position.set(x,eyeY,z);
    e.add(S(new THREE.SphereGeometry(0.078,32,24),M.eye));
    const h1=new THREE.Mesh(new THREE.SphereGeometry(0.024,16,12),M.white);h1.position.set(0.028,0.03,0.066);e.add(h1);
    const h2=new THREE.Mesh(new THREE.SphereGeometry(0.011,12,8),M.white);h2.position.set(-0.022,-0.024,0.072);e.add(h2);
    eyes.add(e)}
  // round spectacles
  const glasses=new THREE.Group();body.add(glasses);
  const gz=surf(0.19,eyeY)+0.075;
  for(const s of [-1,1]){const x=s*0.19;
    glasses.add(S(new THREE.TorusGeometry(0.112,0.017,16,64),M.plum,new THREE.Vector3(x,eyeY,gz)));
    const l=new THREE.Mesh(new THREE.CircleGeometry(0.106,48),M.lens);l.position.set(x,eyeY,gz-0.003);glasses.add(l);
    const tx=s*0.302,tz=gz-0.01;const back=new THREE.Vector3(s*0.48,1.12,-0.08);const front=new THREE.Vector3(tx,eyeY+0.01,tz);
    const tl=new THREE.Mesh(new THREE.CylinderGeometry(0.012,0.012,front.distanceTo(back),10),M.plum);tl.position.copy(front).add(back).multiplyScalar(0.5);tl.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),back.clone().sub(front).normalize());glasses.add(tl)}
  const bridge=S(new THREE.TorusGeometry(0.045,0.014,10,24,Math.PI),M.plum,new THREE.Vector3(0,eyeY+0.012,gz+0.004));glasses.add(bridge);
  // painter's overalls: lower body, bib, straps, pocket with a brush, paint splats
  const pts=[];for(let i=0;i<=24;i++){const y=0.1+i*(0.54/24);const r=R.x*Math.sqrt(Math.max(0.0001,1-((y-C.y)/R.y)**2))*1.045;pts.push(new THREE.Vector2(r,y))}
  const low=S(new THREE.LatheGeometry(pts,64),M.overall);low.scale.z=R.z/R.x;body.add(low);
  const bib=S(new THREE.SphereGeometry(1,40,12,Math.PI/2-0.5,1.0,1.53,0.3),M.overall,C,new THREE.Vector3(R.x*1.05,R.y*1.05,R.z*1.05));body.add(bib);
  for(const s of [-1,1])body.add(S(new THREE.SphereGeometry(0.032,16,12),M.coral,new THREE.Vector3(s*0.2,0.775,surf(s*0.2,0.775,0.045))));
  const pz=surf(0.3,0.56,0.04);const pocket=S(new THREE.BoxGeometry(0.17,0.12,0.025),M.overall,new THREE.Vector3(0.3,0.56,pz-0.01));pocket.lookAt(new THREE.Vector3(0.3,0.56,pz).add(normalAt(0.3,0.56,pz)));body.add(pocket);
  const brush=new THREE.Group();brush.position.set(0.34,0.62,pz+0.01);brush.rotation.z=-0.25;
  brush.add(S(new THREE.CylinderGeometry(0.014,0.014,0.2,10),M.plum,new THREE.Vector3(0,0.02,0)));brush.add(S(new THREE.CylinderGeometry(0.022,0.026,0.05,12),M.metal,new THREE.Vector3(0,0.13,0)));brush.add(S(new THREE.ConeGeometry(0.026,0.06,12),M.coral,new THREE.Vector3(0,0.18,0)));body.add(brush);
  const splat=[[-0.28,0.42],[0.12,0.46],[-0.1,0.28],[0.15,0.2],[-0.4,0.56],[0.4,0.3],[-0.02,0.6]];
  splat.forEach(([x,y],i)=>{const z=R.z*1.045*Math.sqrt(Math.max(0,1-(x/(R.x*1.045))**2-((y-C.y)/(R.y*1.045))**2));const m=new THREE.MeshPhysicalMaterial({color:VIBGYOR[i],roughness:0.3,clearcoat:0.8});const d=S(new THREE.SphereGeometry(0.045+((i*37)%5)/200,20,12),m,new THREE.Vector3(x,y,z),new THREE.Vector3(1,1,0.25));d.lookAt(new THREE.Vector3(x,y,z).add(normalAt(x,y,z)));body.add(d)});
  // painter's cap
  const cap=new THREE.Group();cap.position.set(0,1.37,0.02);cap.rotation.set(-0.12,0,0.08);body.add(cap);
  cap.add(S(new THREE.SphereGeometry(0.36,48,24,0,Math.PI*2,0,Math.PI/2),M.coral,new THREE.Vector3(0,0,0),new THREE.Vector3(1,0.62,1)));
  cap.add(S(new THREE.TorusGeometry(0.355,0.018,10,64),M.overall,new THREE.Vector3(0,0.02,0),null,[Math.PI/2,0,0]));
  const brim=S(new THREE.CylinderGeometry(0.3,0.3,0.025,48,1,false,-Math.PI/2,Math.PI),M.coral,new THREE.Vector3(0,0.0,0.2),new THREE.Vector3(1,1,0.75));brim.rotation.x=0.18;cap.add(brim);
  cap.add(S(new THREE.SphereGeometry(0.04,16,12),M.overall,new THREE.Vector3(0,0.22,0)));
  // arms and hands
  const arm=(side)=>{const a=new THREE.Group();a.position.set(side*0.52,0.86,0.06);const up=S(new THREE.CapsuleGeometry(0.085,0.26,8,16),M.fur,new THREE.Vector3(0,-0.17,0));a.add(up);const hand=S(new THREE.SphereGeometry(0.1,24,16),M.fur,new THREE.Vector3(0,-0.36,0));a.add(hand);a.userData.hand=hand;body.add(a);return a};
  const armL=arm(-1),armR=arm(1);armL.rotation.z=-0.35;armR.rotation.z=0.35;
  // feet
  const feet=[];for(const s of [-1,1]){const f=S(new THREE.SphereGeometry(0.17,32,20),M.plum,new THREE.Vector3(s*0.23,0.07,0.1),new THREE.Vector3(1,0.55,1.35));g.add(f);feet.push(f)}
  return {group:g,body,eyes,armL,armR,feet,mats:M};
}

function makeRoller(M){
  const r=new THREE.Group();
  const drum=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.1,1.06,48,1,false),new THREE.MeshPhysicalMaterial({map:rainbowTexture(),roughness:0.85,sheen:0.6,sheenColor:new THREE.Color('#ffffff')}));
  drum.castShadow=true;r.add(drum);
  for(const y of [-0.54,0.54]){const cap=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.1,0.02,32),M.plum);cap.position.y=y;r.add(cap)}
  const frame=new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0,-0.55,0),new THREE.Vector3(0,-0.68,0),new THREE.Vector3(-0.02,-0.76,0.1),new THREE.Vector3(-0.08,-0.8,0.28),new THREE.Vector3(-0.14,-0.86,0.42)]),40,0.016,8,false),M.metal);frame.castShadow=true;r.add(frame);
  r.userData.drum=drum;r.userData.frameEnd=new THREE.Vector3(-0.14,-0.86,0.42);return r;
}

function woodTexture(){
  const c=document.createElement('canvas');c.width=1024;c.height=256;const g=c.getContext('2d');
  for(let i=0;i<8;i++){g.fillStyle=['#caa07a','#c49870','#d0a983','#bf946d'][i%4];g.fillRect(0,i*32,1024,32);g.fillStyle='rgba(0,0,0,.08)';g.fillRect(0,i*32,1024,1.5);for(let k=0;k<12;k++){g.fillStyle=`rgba(90,60,30,${Math.random()*0.08})`;g.fillRect(Math.random()*1024,i*32+Math.random()*30,80+Math.random()*200,1)}g.fillStyle='rgba(0,0,0,.1)';g.fillRect(((i*397)%900)+60,i*32,1.5,32)}
  const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(4,3);return t;
}

export async function mountHero(el){
  const canvas=document.createElement('canvas');canvas.className='hero3d-canvas';canvas.setAttribute('aria-hidden','true');
  const renderer=new THREE.WebGLRenderer({canvas,antialias:true,alpha:true});
  renderer.setPixelRatio(Math.min(devicePixelRatio,2));renderer.shadowMap.enabled=true;renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;
  const scene=new THREE.Scene();
  const pm=new THREE.PMREMGenerator(renderer);scene.environment=pm.fromScene(new RoomEnvironment(),0.04).texture;scene.environmentIntensity=0.55;
  const cam=new THREE.PerspectiveCamera(30,2,0.1,100);
  scene.add(new THREE.HemisphereLight('#ffffff','#e9dccb',0.9));
  const key=new THREE.DirectionalLight('#fff4e6',2.2);key.position.set(-4,6,7);key.castShadow=true;key.shadow.mapSize.set(1024,1024);key.shadow.camera.left=-8;key.shadow.camera.right=8;key.shadow.camera.top=4;key.shadow.camera.bottom=-1;key.shadow.radius=6;key.shadow.bias=-0.0008;scene.add(key);
  const rim=new THREE.DirectionalLight('#ffd9f0',0.8);rim.position.set(5,3,-2);scene.add(rim);
  // the wall Harry paints on
  const WW=16,WH=3.6,PX=192;const wc=document.createElement('canvas');wc.width=WW*PX;wc.height=WH*PX;const wg=wc.getContext('2d');
  const base=()=>{wg.fillStyle='#f4f3ef';wg.fillRect(0,0,wc.width,wc.height);const gr=wg.createRadialGradient(wc.width*0.35,wc.height*0.2,50,wc.width*0.5,wc.height*0.5,wc.width*0.6);gr.addColorStop(0,'rgba(255,255,255,.5)');gr.addColorStop(1,'rgba(0,0,0,.04)');wg.fillStyle=gr;wg.fillRect(0,0,wc.width,wc.height)};
  base();const wtex=new THREE.CanvasTexture(wc);wtex.colorSpace=THREE.SRGBColorSpace;wtex.anisotropy=8;
  const wall=new THREE.Mesh(new THREE.PlaneGeometry(WW,WH),new THREE.MeshStandardMaterial({map:wtex,roughness:0.92,toneMapped:false}));wall.position.set(0,WH/2,0);wall.receiveShadow=true;scene.add(wall);
  const skirt=new THREE.Mesh(new THREE.BoxGeometry(WW,0.12,0.03),new THREE.MeshStandardMaterial({color:'#ffffff',roughness:0.5}));skirt.position.set(0,0.06,0.015);skirt.receiveShadow=true;scene.add(skirt);
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(WW,6),new THREE.MeshStandardMaterial({map:woodTexture(),roughness:0.7}));floor.rotation.x=-Math.PI/2;floor.position.z=3;floor.receiveShadow=true;scene.add(floor);
  // painted letters, prepared once and revealed as the roller passes
  try{await document.fonts.load('800 200px Montserrat')}catch{}
  const pc=document.createElement('canvas');pc.width=wc.width;pc.height=wc.height;const pg=pc.getContext('2d');
  const yTop=(WH-2.82)*PX,yBot=(WH-1.78)*PX,band=yBot-yTop;const tx0=(WW/2-4.3)*PX,tx1=(WW/2+4.3)*PX;
  pg.font=`800 ${Math.round(band*1.02)}px Montserrat, Poppins, Arial, sans-serif`;pg.textBaseline='alphabetic';
  const text='The Harry Painter';const m=pg.measureText(text);const sx=(tx1-tx0)/m.width;
  pg.save();pg.translate(tx0,yBot-band*0.17);pg.scale(sx,1);pg.fillStyle='#000';pg.fillText(text,0,0);pg.restore();
  const st=document.createElement('canvas');st.width=pc.width;st.height=pc.height;const sg=st.getContext('2d');
  VIBGYOR.forEach((col,i)=>{sg.fillStyle=col;sg.fillRect(0,yTop+(i*band)/7,st.width,band/7+1)});
  pg.globalCompositeOperation='source-in';pg.drawImage(st,0,0);
  pg.globalCompositeOperation='source-atop';for(let i=0;i<2600;i++){pg.fillStyle=`rgba(255,255,255,${Math.random()*0.16})`;pg.fillRect(tx0+Math.random()*(tx1-tx0),yTop+Math.random()*band,20+Math.random()*90,1.2)}
  pg.globalCompositeOperation='source-over';
  // Harry and the roller on one rig that walks along the wall
  const H=buildHarry();const rig=new THREE.Group();scene.add(rig);rig.add(H.group);H.group.position.set(0,0,1.15);H.group.rotation.y=0.42;
  const roller=makeRoller(H.mats);roller.position.set(1.2,2.3,0.11);rig.add(roller);
  // aim Harry's right arm at the roller handle and join them with a handle that ends in his hand
  rig.updateMatrixWorld(true);
  const fe=roller.position.clone().add(roller.userData.frameEnd);
  const sh=new THREE.Vector3();H.armR.getWorldPosition(sh);
  const dirW=fe.clone().sub(sh).normalize();
  const inv=new THREE.Quaternion();H.body.getWorldQuaternion(inv).invert();const dirL=dirW.clone().applyQuaternion(inv);
  H.armR.quaternion.setFromUnitVectors(new THREE.Vector3(0,-1,0),dirL);rig.updateMatrixWorld(true);
  const hand=new THREE.Vector3();H.armR.userData.hand.getWorldPosition(hand);
  const len=fe.distanceTo(hand);const hm=new THREE.Mesh(new THREE.CylinderGeometry(0.03,0.034,len,20),H.mats.plum);hm.position.copy(fe).add(hand).multiplyScalar(0.5);hm.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),hand.clone().sub(fe).normalize());hm.castShadow=true;rig.add(hm);
  const gr=new THREE.Mesh(new THREE.CylinderGeometry(0.038,0.038,Math.min(0.14,len*0.4),20),H.mats.coral);gr.position.copy(hand).lerp(fe,0.12);gr.quaternion.copy(hm.quaternion);rig.add(gr);
  const drum=roller.userData.drum;
  let revealed=0;const paintTo=px=>{px=Math.min(tx1+4,Math.max(tx0-4,px));if(px<=revealed)return;wg.drawImage(pc,revealed,0,px-revealed,pc.height,revealed,0,px-revealed,pc.height);revealed=px;wtex.needsUpdate=true};
  const resetPaint=()=>{base();revealed=tx0-4;wtex.needsUpdate=true};resetPaint();
  el.appendChild(canvas);
  const vfov=THREE.MathUtils.degToRad(30);let fullD=10,trackD=10,narrow=false;
  const distFor=w=>w/(2*Math.tan(vfov/2)*cam.aspect);
  const size=()=>{const w=el.clientWidth||800,h=el.clientHeight||360;renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();
    const hNeed=3.4/(2*Math.tan(vfov/2));fullD=Math.max(distFor(12.4),hNeed)+1.1;trackD=Math.max(Math.min(fullD,distFor(5.2)+1.1),hNeed+1.1);narrow=cam.aspect<1.6&&fullD>trackD+0.5};
  let camX=0,camD=null;
  const placeCam=(t,x)=>{let tx=0,td=fullD;if(narrow&&!still){if(t<T1+0.6){const half=(trackD-1.1)*Math.tan(vfov/2)*cam.aspect;tx=THREE.MathUtils.clamp(x+0.6,-5+half,5-half);td=trackD}else{tx=0;td=fullD}}
    if(camD===null){camX=tx;camD=td}camX+=(tx-camX)*0.08;camD+=(td-camD)*0.05;cam.position.set(camX,1.6,camD);cam.lookAt(camX,1.55,0)};
  size();const ro=new ResizeObserver(size);ro.observe(el);
  const start=-4.3-1.2,end=4.3-1.2+0.15,T0=0.9,T1=8.2;let t0=performance.now(),blinkAt=2.5,visible=true,still=reduced();
  const io=new IntersectionObserver(e=>{visible=e[0].isIntersecting});io.observe(el);
  function pose(t){
    let x,walking=false,turn=0.42,wave=0;
    if(t<T0){x=start-1.2+1.2*(t/T0);walking=true}
    else if(t<T1){const p=(t-T0)/(T1-T0);x=start+(end-start)*p;walking=true}
    else{x=end;if(t>T1+0.4&&t<T1+2.4)wave=Math.sin((t-T1-0.4)*9)}
    rig.position.x=x;H.group.rotation.y=turn;
    const s=walking?t*9:0;H.body.position.y=walking?Math.abs(Math.sin(s))*0.035:Math.sin(t*2)*0.008;H.body.rotation.z=walking?Math.sin(s)*0.04:0;
    H.feet[0].position.z=0.1+(walking?Math.sin(s)*0.1:0);H.feet[1].position.z=0.1-(walking?Math.sin(s)*0.1:0);
    H.armL.rotation.z=wave?-2.4+wave*0.35:-0.35;H.armL.rotation.x=wave?0.2:0;
    const rollerOn=t<T1+0.3;
    drum.rotation.y=-(x-start)/0.095;
    if(rollerOn)paintTo((x+1.2+WW/2)*PX);else if(revealed<tx1)paintTo(tx1+4);
    const bl=(t%4.2)>4.05;H.eyes.scale.y=bl?0.12:1;placeCam(t,x);
  }
  function frame(now){
    if(visible){const t=still?20:(now-t0)/1000;pose(t);renderer.render(scene,cam)}
    if(!still)requestAnimationFrame(frame);else{pose(20);renderer.render(scene,cam)}
  }
  requestAnimationFrame(frame);
  const replay=()=>{if(still)return;resetPaint();t0=performance.now()};
  el.addEventListener('click',replay);el.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();replay()}});
  return {replay};
}

export async function avatar(size=160){
  const c=document.createElement('canvas');const r=new THREE.WebGLRenderer({canvas:c,antialias:true,alpha:true,preserveDrawingBuffer:true});r.setSize(size,size,false);r.setPixelRatio(1);r.outputColorSpace=THREE.SRGBColorSpace;r.toneMapping=THREE.ACESFilmicToneMapping;
  const sc=new THREE.Scene();const pm=new THREE.PMREMGenerator(r);sc.environment=pm.fromScene(new RoomEnvironment(),0.04).texture;sc.environmentIntensity=0.6;
  sc.add(new THREE.HemisphereLight('#ffffff','#e9dccb',1));const k=new THREE.DirectionalLight('#fff4e6',2);k.position.set(-2,3,4);sc.add(k);
  const H=buildHarry();sc.add(H.group);H.armR.rotation.z=0.3;
  const cam=new THREE.PerspectiveCamera(28,1,0.1,20);cam.position.set(0.25,1.12,3.1);cam.lookAt(0,1.0,0);r.render(sc,cam);
  const url=c.toDataURL('image/png');r.dispose();return url;
}
