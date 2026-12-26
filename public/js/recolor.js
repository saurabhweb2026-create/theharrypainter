/* The Harry Painter: wall recolouring engine.
   Finds a wall in a photo from a tap (region growing in Lab colour space, stopped at edges),
   then repaints it with a new colour while keeping the photo's own light and shadow. */
(function(){
  const cache=new WeakMap();
  const clamp=(v,a,b)=>v<a?a:v>b?b:v;
  function lab(r,g,b){
    r/=255;g/=255;b/=255;
    const f=c=>c>0.04045?Math.pow((c+0.055)/1.055,2.4):c/12.92;
    r=f(r);g=f(g);b=f(b);
    let x=(r*0.4124+g*0.3576+b*0.1805)/0.95047,y=r*0.2126+g*0.7152+b*0.0722,z=(r*0.0193+g*0.1192+b*0.9505)/1.08883;
    const h=t=>t>0.008856?Math.cbrt(t):7.787*t+16/116;
    x=h(x);y=h(y);z=h(z);
    return [116*y-16,500*(x-y),200*(y-z)];
  }
  const dims=img=>[img.naturalWidth||img.videoWidth||img.width,img.naturalHeight||img.videoHeight||img.height];
  function prepare(img){
    if(cache.has(img))return cache.get(img);
    const [iw,ih]=dims(img);const W=Math.min(360,iw),H=Math.max(1,Math.round(ih*W/iw));
    const c=document.createElement('canvas');c.width=W;c.height=H;
    const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,W,H);
    const d=x.getImageData(0,0,W,H).data;
    const L=new Float32Array(W*H),A=new Float32Array(W*H),B=new Float32Array(W*H);
    for(let i=0,p=0;i<W*H;i++,p+=4){const v=lab(d[p],d[p+1],d[p+2]);L[i]=v[0];A[i]=v[1];B[i]=v[2]}
    // light smoothing so photo noise does not break the region
    const sm=a=>{const o=new Float32Array(a.length);for(let y=0;y<H;y++)for(let x0=0;x0<W;x0++){let s=0,n=0;for(let dy=-1;dy<=1;dy++){const yy=y+dy;if(yy<0||yy>=H)continue;for(let dx=-1;dx<=1;dx++){const xx=x0+dx;if(xx<0||xx>=W)continue;s+=a[yy*W+xx];n++}}o[y*W+x0]=s/n}return o};
    const Ls=sm(L),As=sm(A),Bs=sm(B);
    // edge strength (Sobel on the smoothed Lab image); walls are smooth, object boundaries and textures are not
    const G=new Float32Array(W*H);
    for(let y=1;y<H-1;y++)for(let x0=1;x0<W-1;x0++){const i=y*W+x0;let m=0;
      for(const [ch,w] of [[Ls,0.8],[As,1],[Bs,1]]){
        const gx=(ch[i-W+1]+2*ch[i+1]+ch[i+W+1]-ch[i-W-1]-2*ch[i-1]-ch[i+W-1])/4;
        const gy=(ch[i+W-1]+2*ch[i+W]+ch[i+W+1]-ch[i-W-1]-2*ch[i-W]-ch[i-W+1])/4;
        m+=(gx*gx+gy*gy)*w*w}
      G[i]=Math.sqrt(m)}
    // thicken edges by one pixel so thin gaps do not leak
    const G2=new Float32Array(W*H);for(let y=0;y<H;y++)for(let x0=0;x0<W;x0++){let mx=0;for(let dy=-1;dy<=1;dy++){const yy=y+dy;if(yy<0||yy>=H)continue;for(let dx=-1;dx<=1;dx++){const xx=x0+dx;if(xx<0||xx>=W)continue;const v=G[yy*W+xx];if(v>mx)mx=v}}G2[y*W+x0]=mx}
    const an={W,H,L:Ls,A:As,B:Bs,G:G2,masks:new Map()};
    cache.set(img,an);return an;
  }
  function grow(an,sx,sy,tol){
    const key=[sx.toFixed(3),sy.toFixed(3),tol].join();
    if(an.masks.has(key))return an.masks.get(key);
    const {W,H,L,A,B,G}=an;const m=new Uint8Array(W*H);
    const x0=clamp(Math.round(sx*(W-1)),0,W-1),y0=clamp(Math.round(sy*(H-1)),0,H-1);
    let mL=0,mA=0,mB=0,n=0;
    for(let dy=-2;dy<=2;dy++)for(let dx=-2;dx<=2;dx++){const xx=clamp(x0+dx,0,W-1),yy=clamp(y0+dy,0,H-1),i=yy*W+xx;mL+=L[i];mA+=A[i];mB+=B[i];n++}
    mL/=n;mA/=n;mB/=n;
    const q=new Int32Array(W*H);let qh=0,qt=0;const s0=y0*W+x0;q[qt++]=s0;m[s0]=1;let count=1;
    const edge=tol*0.5,gmax=tol*0.42;
    while(qh<qt){
      const p=q[qh++],px=p%W,py=(p/W)|0;
      for(let k=0;k<4;k++){
        const nx=px+(k===0?1:k===1?-1:0),ny=py+(k===2?1:k===3?-1:0);
        if(nx<0||ny<0||nx>=W||ny>=H)continue;const np=ny*W+nx;if(m[np])continue;
        const dL=(L[np]-mL)*0.5,dA=A[np]-mA,dB=B[np]-mB;
        const dist=Math.sqrt(dL*dL+dA*dA+dB*dB);
        const step=Math.abs(L[np]-L[p])*0.7+Math.abs(A[np]-A[p])+Math.abs(B[np]-B[p]);
        if(dist<tol&&step<edge&&G[np]<gmax){m[np]=1;q[qt++]=np;count++;
          if(count<4000){mL+=(L[np]-mL)/count;mA+=(A[np]-mA)/count;mB+=(B[np]-mB)/count}}
      }
    }
    // close small holes, then soften the edge
    const a=new Float32Array(W*H);
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){let s=0,c=0;for(let dy=-2;dy<=2;dy++){const yy=y+dy;if(yy<0||yy>=H)continue;for(let dx=-2;dx<=2;dx++){const xx=x+dx;if(xx<0||xx>=W)continue;s+=m[yy*W+xx];c++}}const f=s/c;a[y*W+x]=m[y*W+x]?(f>0.25?1:f):(f>0.6?1:0)}
    const b=new Float32Array(W*H);
    for(let y=0;y<H;y++)for(let x=0;x<W;x++){let s=0,c=0;for(let dy=-1;dy<=1;dy++){const yy=y+dy;if(yy<0||yy>=H)continue;for(let dx=-1;dx<=1;dx++){const xx=x+dx;if(xx<0||xx>=W)continue;s+=a[yy*W+xx];c++}}b[y*W+x]=s/c}
    const res={alpha:b,area:count/(W*H)};an.masks.set(key,res);return res;
  }
  function regionStats(an,g){let cy=0,n=0,l=0,A=0,B=0;for(let i=0;i<g.alpha.length;i+=5)if(g.alpha[i]>0.5){cy+=Math.floor(i/an.W)/an.H;l+=an.L[i];A+=an.A[i];B+=an.B[i];n++}return n?{cy:cy/n,L:l/n,A:A/n,B:B/n}:null}
  // finds the main wall: the best-scoring region, plus any other patches of the same wall colour
  function autoSeeds(img,tol=14){
    const an=prepare(img);const cands=[];
    for(const y of [0.2,0.32,0.45,0.58])for(const x of [0.12,0.37,0.63,0.88]){
      const g=grow(an,x,y,tol);const st=regionStats(an,g);if(!st)continue;
      let score=g.area>0.7?0:g.area*(st.cy<0.6?1:0.3)*(st.cy<0.17?0.45:1)*(1-Math.abs(x-0.5)*0.25);
      cands.push({x,y,score,st,g})}
    cands.sort((p,q)=>q.score-p.score);if(!cands.length||cands[0].score<=0)return [{x:0.5,y:0.35}];
    const best=cands[0],out=[{x:best.x,y:best.y}];const cover=new Float32Array(best.g.alpha);
    for(const c of cands.slice(1)){if(c.score<=0||c.g.area<0.01)continue;
      const i=Math.round(c.y*(an.H-1))*an.W+Math.round(c.x*(an.W-1));if(cover[i]>0.5)continue;
      const d=Math.hypot((c.st.L-best.st.L)*0.5,c.st.A-best.st.A,c.st.B-best.st.B);
      if(d<9&&c.st.cy<0.75){out.push({x:c.x,y:c.y});const al=c.g.alpha;for(let k=0;k<al.length;k++)if(al[k]>cover[k])cover[k]=al[k]}}
    return out.slice(0,6);
  }
  function autoSeed(img){return autoSeeds(img)[0]}
  const hexRGB=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16));
  function render(img,seeds,opt={}){
    const [iw,ih]=dims(img);const maxW=opt.maxW||1024;
    const W=Math.min(maxW,iw),H=Math.round(ih*W/iw);
    const c=opt.canvas||document.createElement('canvas');c.width=W;c.height=H;
    const ctx=c.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,W,H);
    const fill=opt.fill&&opt.fill.data&&/^#[0-9a-f]{6}$/i.test(opt.fill.hex||'')?opt.fill:null;
    if((!seeds||!seeds.length)&&!fill)return c;
    seeds=seeds||[];
    const an=prepare(img);const id=ctx.getImageData(0,0,W,H);const d=id.data;
    const sx=an.W/W,sy=an.H/H;
    if(fill){ // paint everything a wall-recognition model marked as wall
      const fw=fill.w,fh=fill.h,fd=fill.data;const smp=(x,y)=>{const xx=Math.min(fw-1,Math.max(0,Math.round(x*(fw-1)))),yy=Math.min(fh-1,Math.max(0,Math.round(y*(fh-1))));return fd[yy*fw+xx]/255};
      let sum=0,cnt=0;for(let y=0;y<an.H;y++)for(let x=0;x<an.W;x++){if(smp(x/(an.W-1),y/(an.H-1))>0.5){sum+=an.L[y*an.W+x];cnt++}}
      if(cnt){const meanL=sum/cnt;const [tr,tg,tb]=hexRGB(fill.hex);const tL=lab(tr,tg,tb)[0];
        for(let y=0;y<H;y++)for(let x=0;x<W;x++){
          // soft edge: average a 3x3 neighbourhood of the mask
          const fx=x/(W-1),fy=y/(H-1),dx=1/(fw-1),dy=1/(fh-1);let a=0;for(let j=-1;j<=1;j++)for(let i=-1;i<=1;i++)a+=smp(fx+i*dx,fy+j*dy);a/=9;
          if(a<0.02)continue;const p=(y*W+x)*4;const r=d[p],gg=d[p+1],b=d[p+2];const Lp=0.2126*r+0.7152*gg+0.0722*b;
          const shade=clamp(Math.pow(Math.max(Lp,1)/(meanL*2.55+1),0.85),0.35,1.45);const lift=tL<35?1.08:1;
          d[p]=r*(1-a)+clamp(tr*shade*lift,0,255)*a;d[p+1]=gg*(1-a)+clamp(tg*shade*lift,0,255)*a;d[p+2]=b*(1-a)+clamp(tb*shade*lift,0,255)*a}}
    }
    for(const s of seeds){
      if(!/^#[0-9a-f]{6}$/i.test(s.hex||''))continue;
      const g=grow(an,s.x,s.y,s.tol||14);const al=g.alpha;
      let sum=0,cnt=0;
      for(let i=0;i<al.length;i++)if(al[i]>0.5){sum+=an.L[i];cnt++}
      if(!cnt)continue;
      const meanL=sum/cnt;const [tr,tg,tb]=hexRGB(s.hex);
      const tL=lab(tr,tg,tb)[0];
      for(let y=0;y<H;y++){
        const fy=y*sy,y0=Math.min(an.H-1,fy|0),y1=Math.min(an.H-1,y0+1),wy=fy-y0;
        for(let x=0;x<W;x++){
          const fx=x*sx,x0=Math.min(an.W-1,fx|0),x1=Math.min(an.W-1,x0+1),wx=fx-x0;
          const a=(al[y0*an.W+x0]*(1-wx)+al[y0*an.W+x1]*wx)*(1-wy)+(al[y1*an.W+x0]*(1-wx)+al[y1*an.W+x1]*wx)*wy;
          if(a<0.01)continue;
          const p=(y*W+x)*4;const r=d[p],gg=d[p+1],b=d[p+2];
          const Lp=0.2126*r+0.7152*gg+0.0722*b;
          // keep the photo's shading: scale the new colour by how much lighter or darker this pixel is than the wall's average
          const shade=clamp(Math.pow(Math.max(Lp,1)/(meanL*2.55+1),0.85),0.35,1.45);
          const lift=tL<35?1.08:1;
          d[p]=r*(1-a)+clamp(tr*shade*lift,0,255)*a;
          d[p+1]=gg*(1-a)+clamp(tg*shade*lift,0,255)*a;
          d[p+2]=b*(1-a)+clamp(tb*shade*lift,0,255)*a;
        }
      }
    }
    ctx.putImageData(id,0,0);
    return c;
  }
  window.HPRecolor={prepare,autoSeed,autoSeeds,render,grow};
})();
