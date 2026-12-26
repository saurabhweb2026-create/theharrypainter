// The Harry Painter API: leads (D1), staff sign-in, wall photos and videos (KV)
const J=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json','cache-control':'no-store'}});
const enc=new TextEncoder();
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const rnd=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
async function hmac(key,msg){const k=await crypto.subtle.importKey('raw',enc.encode(key),{name:'HMAC',hash:'SHA-256'},false,['sign']);return hex(await crypto.subtle.sign('HMAC',k,enc.encode(msg)))}
async function isStaff(req,env){
  const [exp,sig]=(req.headers.get('x-staff')||'').split('.');
  if(!env.STAFF_PASSWORD||!exp||!sig||+exp<Date.now())return false;
  return sig===await hmac(env.STAFF_PASSWORD,'staff:'+exp);
}
const toks=req=>(req.headers.get('x-tokens')||'').split(',').map(s=>s.trim()).filter(s=>/^[a-f0-9]{32}$/.test(s)).slice(0,20);
const MAX_LEAD=300000, MAX_FILE=25*1024*1024;

export async function onRequest({request:req,env,params}){
  const [a,b]=params.path||[];const m=req.method;
  try{
    if(a==='staff'&&b==='login'&&m==='POST'){
      if(!env.STAFF_PASSWORD)return J({error:'Staff password is not set yet'},503);
      const {password}=await req.json().catch(()=>({}));
      if(typeof password!=='string'||password!==env.STAFF_PASSWORD){await new Promise(r=>setTimeout(r,700));return J({error:'Wrong password'},401)}
      const exp=Date.now()+7*864e5;return J({token:exp+'.'+await hmac(env.STAFF_PASSWORD,'staff:'+exp)});
    }
    if(a==='leads'&&!b&&m==='POST'){
      const l=await req.json();
      if(!l||typeof l.id!=='string'||!/^[a-z0-9]{6,32}$/i.test(l.id))return J({error:'Bad booking id'},400);
      l.status='new';l.pro=null;l.walls=[];
      const body=JSON.stringify(l);if(body.length>MAX_LEAD)return J({error:'Booking too large'},413);
      const token=rnd(16);
      try{await env.DB.prepare('INSERT INTO leads(id,token,data,created,updated) VALUES(?,?,?,?,?)').bind(l.id,token,body,Date.now(),Date.now()).run()}
      catch{return J({error:'Booking already exists'},409)}
      return J({id:l.id,token});
    }
    if(a==='leads'&&!b&&m==='GET'){
      if(!await isStaff(req,env))return J({error:'Staff only'},401);
      const {results}=await env.DB.prepare('SELECT data FROM leads ORDER BY created DESC LIMIT 500').all();
      return J(results.map(r=>JSON.parse(r.data)));
    }
    if(a==='my'&&m==='GET'){
      const t=toks(req);if(!t.length)return J([]);
      const {results}=await env.DB.prepare('SELECT data FROM leads WHERE token IN ('+t.map(()=>'?').join(',')+') ORDER BY created DESC').bind(...t).all();
      return J(results.map(r=>JSON.parse(r.data)));
    }
    if(a==='leads'&&b&&m==='PUT'){
      const row=await env.DB.prepare('SELECT token,data FROM leads WHERE id=?').bind(b).first();
      if(!row)return J({error:'Not found'},404);
      const staff=await isStaff(req,env);
      if(!staff&&!toks(req).includes(row.token))return J({error:'Not allowed'},403);
      const l=await req.json();if(!l||l.id!==b)return J({error:'Id mismatch'},400);
      let out=l;
      if(!staff){ // customers can only choose options, approve, ask for changes and add uploads
        const old=JSON.parse(row.data);out={...old};
        if(['approved','changes'].includes(l.status))out.status=l.status;
        if(typeof l.changeNote==='string')out.changeNote=l.changeNote.slice(0,2000);
        if(Array.isArray(l.inspo))out.inspo=l.inspo.slice(0,40);
        if(Array.isArray(l.log))out.log=l.log.slice(-200);
        if(Array.isArray(l.walls)&&Array.isArray(old.walls))out.walls=old.walls.map(w=>{const n=l.walls.find(x=>x&&x.id===w.id);return n&&(n.pick===null||(w.options||[]).some(o=>o.id===n.pick))?{...w,pick:n.pick}:w});
        out.updated=Date.now();
      }
      const body=JSON.stringify(out);if(body.length>MAX_LEAD)return J({error:'Booking too large'},413);
      await env.DB.prepare('UPDATE leads SET data=?,updated=? WHERE id=?').bind(body,Date.now(),b).run();
      return J({ok:true});
    }
    if(a==='upload'&&m==='POST'){
      let ok=await isStaff(req,env);
      if(!ok){const t=toks(req);if(t.length){const r=await env.DB.prepare('SELECT 1 FROM leads WHERE token IN ('+t.map(()=>'?').join(',')+') LIMIT 1').bind(...t).first();ok=!!r}}
      if(!ok){const n=+(await env.FILES.get('rate:'+(req.headers.get('cf-connecting-ip')||'x'))||0);if(n>80)return J({error:'Too many uploads'},429);await env.FILES.put('rate:'+(req.headers.get('cf-connecting-ip')||'x'),String(n+1),{expirationTtl:3600});ok=true}
      const type=new URL(req.url).searchParams.get('type')||'';
      if(!/^(image|video)\/[a-z0-9.+-]+$/i.test(type))return J({error:'Only photos and videos'},415);
      const buf=await req.arrayBuffer();if(buf.byteLength>MAX_FILE)return J({error:'File is larger than 25 MB'},413);
      const key=rnd(12)+'.'+(type.split('/')[1].replace(/[^a-z0-9]/gi,'').slice(0,5)||'bin');
      await env.FILES.put('f:'+key,buf,{metadata:{type}});
      return J({key});
    }
    if(a==='file'&&b&&m==='GET'){
      if(!/^[a-f0-9]{24}\.[a-z0-9]{1,5}$/.test(b))return new Response('Not found',{status:404});
      const {value,metadata}=await env.FILES.getWithMetadata('f:'+b,{type:'arrayBuffer'});
      if(!value)return new Response('Not found',{status:404});
      return new Response(value,{headers:{'content-type':metadata?.type||'application/octet-stream','cache-control':'public, max-age=31536000, immutable','x-content-type-options':'nosniff'}});
    }
    return J({error:'Not found'},404);
  }catch(e){return J({error:'Server error'},500)}
}
