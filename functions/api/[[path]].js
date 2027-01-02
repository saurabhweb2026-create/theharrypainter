// The Harry Painter API: customer login and leads, employee portal, photos (KV), Harry the AI assistant and voice (Workers AI)
const J=(d,s=200)=>new Response(JSON.stringify(d),{status:s,headers:{'content-type':'application/json','cache-control':'no-store'}});
const enc=new TextEncoder();
const hex=b=>[...new Uint8Array(b)].map(x=>x.toString(16).padStart(2,'0')).join('');
const rnd=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
const sha=async s=>hex(await crypto.subtle.digest('SHA-256',enc.encode(s)));
const str=(v,n=120)=>typeof v==='string'?v.trim().slice(0,n):'';
const phoneOf=v=>{const d=String(v||'').replace(/\D/g,'');const t=d.length===12&&d.startsWith('91')?d.slice(2):d.length===11&&d.startsWith('0')?d.slice(1):d;return /^[6-9]\d{9}$/.test(t)?t:''};
const emailOf=v=>{const e=str(v,120).toLowerCase();return /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/.test(e)?e:''};
const mask=e=>e.replace(/^(.)(.*)(@.*)$/,(m,a,b,c)=>a+'•'.repeat(Math.min(6,b.length))+c);
const MAX_LEAD=300000, MAX_FILE=25*1024*1024, MAX_CHAT=250000, DAY=864e5;
const STATUS=['new','called','visit','won','lost'];

async function limit(env,key,max,ttl=3600){const n=+(await env.FILES.get('rl:'+key)||0);if(n>=max)return false;await env.FILES.put('rl:'+key,String(n+1),{expirationTtl:ttl});return true}
const ipOf=req=>req.headers.get('cf-connecting-ip')||'x';

let ready=false;
async function schema(env){if(ready)return;await env.DB.batch([
  env.DB.prepare('CREATE TABLE IF NOT EXISTS customers(phone TEXT PRIMARY KEY,name TEXT,email TEXT,verified INTEGER DEFAULT 0,chat TEXT,created INTEGER,updated INTEGER)'),
  env.DB.prepare('CREATE TABLE IF NOT EXISTS employees(id TEXT PRIMARY KEY,name TEXT,phone TEXT,email TEXT,admin INTEGER DEFAULT 0,active INTEGER DEFAULT 1,created INTEGER)')]);ready=true}

/* email through Cloudflare Email Service: works once CF_EMAIL_TOKEN and CF_ACCOUNT_ID are set (or an EMAIL binding exists) */
const mailOn=env=>!!(env.EMAIL||(env.CF_EMAIL_TOKEN&&env.CF_ACCOUNT_ID));
let MAIL_ERR='';
async function sendMail(env,to,subject,text){
  const from=env.MAIL_FROM||'Harry <hello@theharrypainter.com>';
  try{
    if(env.MAILER&&to===env.OWNER_EMAIL){const r=await env.MAILER.fetch('https://mailer/send',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({subject,text})});const j=await r.json().catch(()=>({}));MAIL_ERR=j.ok?'':String(j.error||r.status);return !!j.ok}
    if(env.EMAIL){await env.EMAIL.send({to,from,subject,text});return true}
    if(env.CF_EMAIL_TOKEN&&env.CF_ACCOUNT_ID){
      const r=await fetch(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/email/sending/send`,{method:'POST',headers:{authorization:'Bearer '+env.CF_EMAIL_TOKEN,'content-type':'application/json'},body:JSON.stringify({to,from,subject,text})});
      const j=await r.json().catch(()=>({}));return !!j.success}
  }catch(e){}
  return false;
}
const codeMail=(name,code)=>`Hi ${name||'there'},\n\nYour The Harry Painter login code is ${code}.\nIt works for 10 minutes. If you did not ask for it, ignore this email.\n\nHarry`;
/* phone alerts (Web Push): keys are made once by the site and kept in KV */
const b64u=u=>btoa(String.fromCharCode(...new Uint8Array(u))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
async function vapid(env){
  let v=await env.FILES.get('vapid:keys',{type:'json'});
  if(!v){const k=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
    v={priv:await crypto.subtle.exportKey('jwk',k.privateKey),pub:b64u(await crypto.subtle.exportKey('raw',k.publicKey))};await env.FILES.put('vapid:keys',JSON.stringify(v))}
  return v}
async function pushAll(env,text){
  try{await env.FILES.put('push:last',JSON.stringify({t:Date.now(),text}),{expirationTtl:7*86400});
    const v=await vapid(env);const key=await crypto.subtle.importKey('jwk',v.priv,{name:'ECDSA',namedCurve:'P-256'},false,['sign']);
    const {keys}=await env.FILES.list({prefix:'push:sub:'});const enc=o=>b64u(new TextEncoder().encode(JSON.stringify(o)));
    await Promise.all(keys.map(async k=>{const rec=await env.FILES.get(k.name,{type:'json'});if(!rec)return;
      const u=new URL(rec.sub.endpoint);const head=enc({typ:'JWT',alg:'ES256'}),body=enc({aud:u.origin,exp:Math.floor(Date.now()/1000)+43200,sub:'mailto:hello@theharrypainter.com'});
      const sig=b64u(await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},key,new TextEncoder().encode(head+'.'+body)));
      const r=await fetch(rec.sub.endpoint,{method:'POST',headers:{authorization:`vapid t=${head}.${body}.${sig}, k=${v.pub}`,ttl:'86400',urgency:'high','content-length':'0'}}).catch(()=>null);
      if(r&&(r.status===404||r.status===410))await env.FILES.delete(k.name)}));
  }catch(e){}
}
async function notifyOwner(env,l,kind='New lead'){if(!env.OWNER_EMAIL&&env.MAILER)env={...env,OWNER_EMAIL:'saurabh.web2026@gmail.com'};await pushAll(env,`${kind}: ${l.name||'Someone'} · ${l.phone||''}${l.city?' · '+l.city:''}`);if(!env.OWNER_EMAIL)return;const p=l.plan||{};
  await sendMail(env,env.OWNER_EMAIL,`${kind}: ${l.name} (${l.phone})`,`${kind} on theharrypainter.com\n\nName: ${l.name}\nMobile: ${l.phone}${l.verified?' (verified)':' (not verified)'}\nEmail: ${l.email||'-'}\nCity: ${l.city||'-'}\nVisit date: ${l.date||'flexible'}\nNeeds: ${(p.services||[]).join(', ')||'-'}\nSpace: ${p.home||'-'}\nRooms: ${(p.rooms||[]).map(r=>r.n+(r.vibe?' ('+r.vibe+')':'')).join(', ')||'-'}\nNote: ${l.note||'-'}\n\nOpen the staff portal: https://theharrypainter.com/staff`)}

/* sessions live in KV for 30 days */
async function session(req,env){const t=(req.headers.get('authorization')||'').replace(/^Bearer\s+/i,'');if(!/^[a-f0-9]{48}$/.test(t))return null;const s=await env.FILES.get('s:'+t,{type:'json'});return s?{...s,tok:t}:null}
async function newSession(env,data){const t=rnd(24);await env.FILES.put('s:'+t,JSON.stringify({...data,at:Date.now()}),{expirationTtl:30*86400});return t}

async function openLead(env,phone){const r=await env.DB.prepare("SELECT id,data FROM leads WHERE json_extract(data,'$.phone')=? ORDER BY created DESC LIMIT 1").bind(phone).first();if(!r)return null;const l=JSON.parse(r.data);return ['won','lost'].includes(l.status)?null:l}
async function putLead(env,l,isNew){l.updated=Date.now();const body=JSON.stringify(l);if(body.length>MAX_LEAD)throw new Error('big');
  if(isNew)await env.DB.prepare('INSERT INTO leads(id,token,data,created,updated) VALUES(?,?,?,?,?)').bind(l.id,rnd(16),body,l.created,l.updated).run();
  else await env.DB.prepare('UPDATE leads SET data=?,updated=? WHERE id=?').bind(body,l.updated,l.id).run()}
async function touchLead(env,c,extra={},src='login'){
  let l=await openLead(env,c.phone);
  if(l&&l.verified&&!c.verified)l=null; // an unverified sign-in never edits a verified customer's lead
  let isNew=!l;
  if(!l)l={id:'L'+Date.now().toString(36)+rnd(3),created:Date.now(),status:'new',source:src,notes:[],pro:null};
  if(!isNew&&!c.verified&&l.name&&c.name&&c.name!==l.name){(l.notes=l.notes||[]).push({t:Date.now(),by:'Website',msg:'Also signed in as "'+c.name+'"'+(c.email&&c.email!==l.email?' ('+c.email+')':'')});c={...c,name:l.name,email:l.email||c.email}}
  Object.assign(l,{name:c.name,phone:c.phone,email:c.email||l.email||'',verified:!!c.verified||!!l.verified},extra);
  await putLead(env,l,isNew);return {l,isNew}}

async function loginDone(env,c,verified){
  const now=Date.now();
  const old=await env.DB.prepare('SELECT * FROM customers WHERE phone=?').bind(c.phone).first();
  const v=verified?1:(old?.verified||0);
  if(old&&verified)await env.DB.prepare('UPDATE customers SET name=?,email=?,verified=?,updated=? WHERE phone=?').bind(c.name,c.email||old.email||'',v,now,c.phone).run();
  else if(!old)await env.DB.prepare('INSERT INTO customers(phone,name,email,verified,chat,created,updated) VALUES(?,?,?,?,?,?,?)').bind(c.phone,c.name,c.email||'',v,null,now,now).run();
  const {l,isNew}=await touchLead(env,{...c,verified},c.city?{city:c.city}:{},c.src||'login');
  if(!isNew){(l.notes=l.notes||[]).push({t:Date.now(),by:'Website',msg:'Logged in'+(c.src&&c.src!=='login'?' from '+c.src:'')+(verified?' (verified)':'')});await putLead(env,l,false)}
  l.logins=(l.logins||0)+1;l.lastSeen=Date.now();await putLead(env,l,false);
  await notifyOwner(env,l,isNew?'New lead':'Login');
  // an unverified sign-in never opens a saved account: it gets its own fresh space on this device
  const tok=await newSession(env,{role:'cust',phone:c.phone,name:c.name,email:c.email||'',verified});
  const chat=verified&&old?.chat?JSON.parse(old.chat):null;
  return J({token:tok,me:{role:'cust',name:c.name,phone:c.phone,email:c.email||'',verified},chat,lead:pubLead(l,verified)});
}
const pubLead=(l,full)=>l&&(full?{id:l.id,status:l.status,request:!!l.request,city:l.city||'',date:l.date||'',created:l.created,plan:l.plan||null}:{id:l.id,status:l.status,request:!!l.request});
const empOut=e=>({id:e.id,name:e.name,phone:e.phone||'',email:e.email||'',admin:!!e.admin});

export async function onRequest({request:req,env,params}){
  const P=params.path||[];const [a,b,c]=P;const m=req.method;
  try{
    await schema(env);
    if(a==='harry'&&b==='live'&&m==='POST')return live(req,env);
    if(a==='harry'&&b==='guide'&&m==='POST')return guide(req,env);
    if(a==='translate'&&m==='POST')return translate(req,env);
    if(a==='harry'&&m==='POST')return harry(req,env);
    if(a==='stt'&&m==='POST')return stt(req,env);
    if(a==='tts'&&m==='POST')return tts(req,env);

    /* ---------- customers ---------- */
    if(a==='login'&&b==='start'&&m==='POST'){
      if(!await limit(env,'login:'+ipOf(req),12))return J({error:'Too many tries. Please wait a while.'},429);
      const q=await req.json().catch(()=>({}));
      const cu={name:str(q.name,60),phone:phoneOf(q.phone),email:emailOf(q.email),city:str(q.city,40),src:str(q.source,20)||'login'};
      if(!cu.name)return J({error:'Please enter your name'},400);
      if(!cu.phone)return J({error:'Please enter a valid 10-digit mobile number'},400);
      if(q.email&&!cu.email)return J({error:'That email does not look right'},400);
      if(cu.email&&mailOn(env)){
        const code=String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000),id=rnd(12);
        if(await sendMail(env,cu.email,'Your The Harry Painter code: '+code,codeMail(cu.name,code))){
          await env.FILES.put('otp:'+id,JSON.stringify({h:await sha(id+code),cu,tries:0}),{expirationTtl:600});
          return J({need:'code',id,to:mask(cu.email)})}
      }
      return loginDone(env,cu,false);
    }
    if(a==='login'&&b==='code'&&m==='POST'){
      const q=await req.json().catch(()=>({}));const id=str(q.id,40);const o=id&&await env.FILES.get('otp:'+id,{type:'json'});
      if(!o)return J({error:'This code has expired. Please ask for a new one.'},400);
      if(o.h!==await sha(id+String(q.code||'').replace(/\D/g,''))){o.tries++;if(o.tries>=5){await env.FILES.delete('otp:'+id);return J({error:'Too many wrong codes. Please ask for a new one.'},400)}await env.FILES.put('otp:'+id,JSON.stringify(o),{expirationTtl:600});return J({error:'That code is not right. Please check and try again.'},400)}
      await env.FILES.delete('otp:'+id);return loginDone(env,o.cu,true);
    }
    if(a==='logout'&&m==='POST'){const s=await session(req,env);if(s)await env.FILES.delete('s:'+s.tok);return J({ok:true})}
    if(a==='me'){
      const s=await session(req,env);if(!s)return J({error:'Please log in'},401);
      if(s.role==='staff')return J({me:{role:'staff',...s.emp}});
      if(!b&&m==='GET'){
        const row=s.verified?await env.DB.prepare('SELECT chat FROM customers WHERE phone=?').bind(s.phone).first():null;
        const chat=s.verified?(row?.chat?JSON.parse(row.chat):null):await env.FILES.get('chat:'+s.tok,{type:'json'});
        return J({me:{role:'cust',name:s.name,phone:s.phone,email:s.email,verified:!!s.verified},chat,lead:pubLead(await openLead(env,s.phone),!!s.verified)});
      }
      if(b==='chat'&&m==='PUT'){
        const t=await req.text();if(t.length>MAX_CHAT)return J({error:'Too large'},413);try{JSON.parse(t)}catch{return J({error:'Bad data'},400)}
        if(s.verified)await env.DB.prepare('UPDATE customers SET chat=?,updated=? WHERE phone=?').bind(t,Date.now(),s.phone).run();
        else await env.FILES.put('chat:'+s.tok,t,{expirationTtl:30*86400});
        return J({ok:true});
      }
      if(b==='lead'&&m==='PUT'){
        const q=await req.json().catch(()=>({}));const extra={};
        if(q.city)extra.city=str(q.city,40);if(q.date)extra.date=str(q.date,12);if(q.note)extra.note=str(q.note,1500);
        if(q.plan&&typeof q.plan==='object'){const pl=JSON.stringify(q.plan);if(pl.length<200000)extra.plan=JSON.parse(pl)}
        extra.request=true;
        const {l,isNew}=await touchLead(env,{name:s.name,phone:s.phone,email:s.email,verified:s.verified},extra,str(q.source,20)||'studio');
        (l.notes=l.notes||[]).push({t:Date.now(),by:'Website',msg:'Asked for a free call back'+(extra.date?' (visit '+extra.date+')':'')+(q.source?' from '+str(q.source,20):'')});
        l.lastSeen=Date.now();l.notified=true;await putLead(env,l,false);await notifyOwner(env,l,'Call back request');
        return J({lead:pubLead(l,true)});
      }
      return J({error:'Not found'},404);
    }

    /* ---------- employees only ---------- */
    if(a==='staff'&&b==='start'&&m==='POST'){
      if(!await limit(env,'staff:'+ipOf(req),10))return J({error:'Too many tries. Please wait a while.'},429);
      const q=await req.json().catch(()=>({}));const ph=phoneOf(q.login),em=emailOf(q.login);
      const e=(ph||em)&&await env.DB.prepare('SELECT * FROM employees WHERE active=1 AND (phone=? OR email=?)').bind(ph||'-',em||'-').first();
      if(!e){await new Promise(r=>setTimeout(r,600));return J({error:'This mobile or email is not registered as a Harry Painter employee.'},403)}
      const id=rnd(12);let need='password',to='';
      if(e.email&&mailOn(env)){const code=String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000);
        if(await sendMail(env,e.email,'Staff login code: '+code,codeMail(e.name,code))){need='code';to=mask(e.email);await env.FILES.put('sotp:'+id,JSON.stringify({h:await sha(id+code),emp:e.id,tries:0}),{expirationTtl:600})}}
      if(need==='password'){if(!env.STAFF_PASSWORD)return J({error:'Staff login is not set up yet'},503);await env.FILES.put('sotp:'+id,JSON.stringify({emp:e.id,pw:true,tries:0}),{expirationTtl:600})}
      return J({need,id,to,name:e.name});
    }
    if(a==='staff'&&b==='finish'&&m==='POST'){
      const q=await req.json().catch(()=>({}));const id=str(q.id,40);const o=id&&await env.FILES.get('sotp:'+id,{type:'json'});
      if(!o)return J({error:'This sign-in has expired. Start again.'},400);
      const ok=o.pw?(typeof q.password==='string'&&!!env.STAFF_PASSWORD&&q.password===env.STAFF_PASSWORD):o.h===await sha(id+String(q.code||'').replace(/\D/g,''));
      if(!ok){o.tries++;await new Promise(r=>setTimeout(r,600));if(o.tries>=5){await env.FILES.delete('sotp:'+id);return J({error:'Too many wrong tries. Start again.'},400)}await env.FILES.put('sotp:'+id,JSON.stringify(o),{expirationTtl:600});return J({error:o.pw?'Wrong staff password':'That code is not right'},401)}
      await env.FILES.delete('sotp:'+id);
      const e=await env.DB.prepare('SELECT * FROM employees WHERE id=? AND active=1').bind(o.emp).first();if(!e)return J({error:'Not allowed'},403);
      const tok=await newSession(env,{role:'staff',emp:empOut(e)});return J({token:tok,me:{role:'staff',...empOut(e)}});
    }
    if(a==='diag'&&b==='mail'&&(m==='POST'||m==='GET')){if(!await limit(env,'diagmail',1))return J({error:'Try again in an hour'},429);
      if(!env.MAILER)return J({ok:false,error:'MAILER not bound'});const ok=await sendMail({...env,OWNER_EMAIL:'saurabh.web2026@gmail.com'},'saurabh.web2026@gmail.com','Test: lead alerts from theharrypainter.com','This is a test. From now on every new lead, call back request and login on theharrypainter.com arrives in this inbox.\n\nStaff portal: https://theharrypainter.com/staff');return J({ok,error:MAIL_ERR})}
    if(a==='push'&&b==='key'&&m==='GET')return J({key:(await vapid(env)).pub});
    if(a==='push'&&b==='last'&&m==='GET'){const k=str(new URL(req.url).searchParams.get('k'),40);if(!/^[a-z0-9]{16,40}$/.test(k)||!await env.FILES.get('push:id:'+k))return J({text:'New activity on theharrypainter.com'});
      return J(await env.FILES.get('push:last',{type:'json'})||{text:'New activity on theharrypainter.com'})}
    if(a==='staff'){
      const s=await session(req,env);if(!s||s.role!=='staff')return J({error:'Employees only'},401);
      const e=await env.DB.prepare('SELECT * FROM employees WHERE id=? AND active=1').bind(s.emp.id).first();if(!e){await env.FILES.delete('s:'+s.tok);return J({error:'Employees only'},401)}
      const me=empOut(e);
      if(b==='me'&&m==='GET')return J({me:{role:'staff',...me}});
      if(b==='push'&&m==='POST'){const q=await req.json().catch(()=>({}));const sub=q.sub,k=str(q.k,40);
        if(!sub||!/^https:\/\//.test(sub.endpoint||'')||!/^[a-z0-9]{16,40}$/.test(k))return J({error:'Bad subscription'},400);
        const id=(await sha(sub.endpoint)).slice(0,24);await env.FILES.put('push:sub:'+id,JSON.stringify({sub:{endpoint:sub.endpoint},k,emp:me.id,at:Date.now()}));await env.FILES.put('push:id:'+k,'1');
        return J({ok:true})}
      if(b==='push'&&c==='test'&&m==='POST'){await pushAll(env,'Test alert: phone alerts are working ✓');return J({ok:true})}
      if(b==='mailtest'&&m==='POST'){const ok=await sendMail(env,'saurabh.web2026@gmail.com','Test: lead alerts are working','This is a test from theharrypainter.com. New leads will arrive here.');return J({ok})}
      if(b==='leads'&&!c&&m==='GET'){const {results}=await env.DB.prepare('SELECT data FROM leads ORDER BY updated DESC LIMIT 500').all();return J(results.map(r=>JSON.parse(r.data)))}
      if(b==='leads'&&c&&m==='PUT'){
        const row=await env.DB.prepare('SELECT data FROM leads WHERE id=?').bind(c).first();if(!row)return J({error:'Not found'},404);
        const l=JSON.parse(row.data),q=await req.json().catch(()=>({}));
        if(STATUS.includes(q.status)&&q.status!==l.status){(l.notes=l.notes||[]).push({t:Date.now(),by:me.name,msg:'Status: '+q.status});l.status=q.status}
        if(q.assign===true)l.pro={id:me.id,name:me.name};if(q.assign===false&&l.pro?.id===me.id)l.pro=null;
        if(str(q.note,1500))(l.notes=l.notes||[]).push({t:Date.now(),by:me.name,msg:str(q.note,1500)});
        await putLead(env,l,false);return J(l);
      }
      if(b==='team'){
        if(!me.admin)return J({error:'Only the owner can manage employees'},403);
        if(m==='GET'){const {results}=await env.DB.prepare('SELECT * FROM employees WHERE active=1 ORDER BY created').all();return J(results.map(empOut))}
        if(m==='POST'){const q=await req.json().catch(()=>({}));const n=str(q.name,60),ph=phoneOf(q.phone),em=emailOf(q.email);
          if(!n||(!ph&&!em))return J({error:'Add a name and a mobile number or email'},400);
          const dup=await env.DB.prepare('SELECT id FROM employees WHERE active=1 AND (phone=? OR email=?)').bind(ph||'-',em||'-').first();
          if(dup&&dup.id!==q.id)return J({error:'That mobile or email is already registered'},409);
          if(q.id){await env.DB.prepare('UPDATE employees SET name=?,phone=?,email=?,admin=? WHERE id=?').bind(n,ph,em,q.admin?1:0,str(q.id,20)).run()}
          else await env.DB.prepare('INSERT INTO employees(id,name,phone,email,admin,active,created) VALUES(?,?,?,?,?,1,?)').bind('HP-'+rnd(3).toUpperCase(),n,ph,em,q.admin?1:0,Date.now()).run();
          return J({ok:true})}
        if(m==='DELETE'&&c){if(c===me.id)return J({error:'You cannot remove yourself'},400);await env.DB.prepare('UPDATE employees SET active=0 WHERE id=?').bind(c).run();return J({ok:true})}
      }
      return J({error:'Not found'},404);
    }

    /* ---------- photos ---------- */
    if(a==='upload'&&m==='POST'){
      const s=await session(req,env);
      if(!s&&!await limit(env,'up:'+ipOf(req),60))return J({error:'Too many uploads'},429);
      const type=new URL(req.url).searchParams.get('type')||'';
      if(!/^(image|video)\/[a-z0-9.+-]+$/i.test(type))return J({error:'Only photos and videos'},415);
      const buf=await req.arrayBuffer();if(buf.byteLength>MAX_FILE)return J({error:'File is larger than 25 MB'},413);
      const key=rnd(12)+'.'+(type.split('/')[1].replace(/[^a-z0-9]/gi,'').slice(0,5)||'bin');
      await env.FILES.put('f:'+key,buf,{metadata:{type}});
      return J({key,url:'/api/file/'+key});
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

/* ---------- voice: speech to text (Whisper) and natural speech (Aura) ---------- */
async function aiOk(req,env){const k='ai:'+ipOf(req)+':'+Math.floor(Date.now()/36e5);const n=+(await env.FILES.get(k)||0);if(n>150)return false;await env.FILES.put(k,String(n+1),{expirationTtl:3700});return true}
async function stt(req,env){
  if(!env.AI)return J({error:'AI is not connected'},503);if(!await aiOk(req,env))return J({error:'Please try again in a while'},429);
  const buf=await req.arrayBuffer();if(!buf.byteLength||buf.byteLength>4e6)return J({error:'Bad audio'},400);
  let s='';const u=new Uint8Array(buf);for(let i=0;i<u.length;i+=32768)s+=String.fromCharCode.apply(null,u.subarray(i,i+32768));
  try{const r=await env.AI.run('@cf/openai/whisper-large-v3-turbo',{audio:btoa(s),task:'transcribe'});return J({text:str(r.text,600),lang:r.transcription_info?.language||''})}
  catch(e){return J({text:'',error:'Could not hear that'},200)}
}
const VLANG={en:'English',hi:'Hindi',hn:'Hinglish',mr:'Marathi',bn:'Bengali',ta:'Tamil',te:'Telugu',gu:'Gujarati',kn:'Kannada'};
async function audioOut(r){
  // partner models return {audio:url|base64} or {result:{audio:url}}; Deepgram returns raw audio
  if(r instanceof Response)return new Response(r.body,{headers:{'content-type':r.headers.get('content-type')||'audio/mpeg','cache-control':'no-store'}});
  if(r instanceof ReadableStream)return new Response(r,{headers:{'content-type':'audio/mpeg','cache-control':'no-store'}});
  const a=r?.audio||r?.result?.audio;if(!a)return null;
  if(/^https?:\/\//.test(a)){const f=await fetch(a);if(!f.ok)return null;return new Response(f.body,{headers:{'content-type':f.headers.get('content-type')||(/\.wav/.test(a)?'audio/wav':'audio/mpeg'),'cache-control':'no-store'}})}
  const bin=Uint8Array.from(atob(a),c=>c.charCodeAt(0));const wav=bin[0]===0x52&&bin[1]===0x49;return new Response(bin,{headers:{'content-type':wav?'audio/wav':'audio/mpeg','cache-control':'no-store'}});
}
/* Harry's voice. Sarvam Bulbul (Indian voices, Hindi/English/Hinglish) first; every line is stored in KV so it is made only once. */
const SV_LANG={en:'en-IN',hi:'hi-IN',hn:'hi-IN',mr:'mr-IN',bn:'bn-IN',ta:'ta-IN',te:'te-IN',gu:'gu-IN',kn:'kn-IN'};
const SV_VOICE='anand';
async function sarvam(env,text,lang,voice){
  const r=await fetch('https://api.sarvam.ai/text-to-speech',{method:'POST',headers:{'api-subscription-key':env.SARVAM_KEY,'content-type':'application/json'},
    body:JSON.stringify({text,language_code:SV_LANG[lang]||'hi-IN',model:'bulbul:v3',speaker:voice,pace:lang==='en'?1.0:0.95,temperature:0.6,output_audio_codec:'mp3',speech_sample_rate:24000})});
  if(!r.ok)throw new Error('sarvam '+r.status+' '+(await r.text()).slice(0,140));
  const j=await r.json();const b64=j&&j.audios&&j.audios[0];if(!b64)throw new Error('sarvam empty');
  const bin=atob(b64);const u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);return u;
}
const AUD=(u,n,hit)=>new Response(u,{headers:{'content-type':'audio/mpeg','cache-control':'public, max-age=31536000, immutable','x-voice':n,'x-cache':hit?'hit':'miss'}});
async function tts(req,env){
  const q=await req.json().catch(()=>({}));const text=str(q.text,600);if(!text)return J({error:'No text'},400);
  const lang=VLANG[q.lang]?q.lang:'en';const force=str(q.p,10);const errs=[];
  if(env.SARVAM_KEY&&(!force||force==='sarvam')){
    const voice=/^[a-z]{2,12}$/.test(str(q.voice,12))?q.voice:SV_VOICE;
    const key='tts:sv:'+voice+':'+lang+':'+(await sha(text)).slice(0,32);
    const got=await env.FILES.get(key,'arrayBuffer');if(got)return AUD(got,'sarvam',true);
    if(!await aiOk(req,env))return J({error:'later'},429);
    try{const u=await sarvam(env,text,lang,voice);await env.FILES.put(key,u);return AUD(u,'sarvam',false)}catch(e){errs.push(String(e.message||e).slice(0,180))}
  }
  if(!env.AI)return J({error:'No voice',tried:errs},503);if(!await aiOk(req,env))return J({error:'later'},429);
  const tries=[
    ['gemini',()=>env.AI.run('google/gemini-3.8-flash-lite-tts',{text:`Speak as Harry, a warm, friendly, middle-aged Indian painter from a small town, in natural ${VLANG[lang]} with an everyday Indian accent, calm and helpful: ${text}`,voice:str(q.voice,20)||'Charon'})],
    ['grok',()=>env.AI.run('xai/grok-tts',{text,language:lang==='hn'?'hi':(['en','hi','bn'].includes(lang)?lang:'auto'),voice_id:'rex',output_format:{codec:'mp3'}})],
    ['aura',()=>lang==='en'?env.AI.run('@cf/deepgram/aura-1',{text,speaker:'orion'},{returnRawResponse:true}):Promise.reject('english only')]
  ].filter(([n])=>!force||n===force).filter(()=>force!=='sarvam');
  for(const [n,run] of tries){try{const out=await audioOut(await run());if(out){out.headers.set('x-voice',n);return out}errs.push(n+': empty')}catch(e){errs.push(n+': '+String(e&&e.message||e).slice(0,160))}}
  return J({error:'No voice',tried:errs},503);
}

/* Harry, the AI design assistant (Cloudflare Workers AI). Short, precise replies plus structured fields the studio can apply. */
const HARRY_SYS=`You are Harry, the friendly fluffy painter mascot and design assistant of The Harry Painter, a painting, interior design and mural studio in India.
Speak like a warm, sharp design consultant: clear, precise, encouraging. Reply in the customer's language (English, Hindi or Hinglish).
Reply rules: one or two short sentences that show you understood, then exactly one short question about the next missing detail of the plan (what they need, the space, who lives there, which room, colours). Never give prices, costs, discounts, timelines, guarantees, warranties or paint brand names: if asked about cost, say our design executive shares it after a free site visit. Never invent facts. If asked something outside painting, interiors or murals, steer back politely.
Field rules: only fill a field when the message clearly says it, using ONLY the keys before the colon in each option list. Ages: 0-6 is tiny, 7-12 is explorer, 13-17 is teen. intent is "answer" unless the customer explicitly asks to take a photo (capture), says they are finished (done), wants to undo, wants more or less paint, asks for the 3D walkthrough, or asks to book a visit.
Options:
SERVICES: SVC
HOMES: HOMES
HOUSE: HOUSE
VIBES: VIBES
MURALS: MURALS
ROOMS: ROOMS
Example: "2BHK, my 5 year old loves jungles" -> {"reply":"A jungle wall for your little explorer in a 2BHK sounds lovely! Is it just the kids' room, or are we painting the whole home?","services":["mural"],"home":"2BHK","house":["tiny"],"vibe":null,"mural":"jungle","room":null,"color":null,"intent":"answer"}
Return ONLY a JSON object with keys: reply, services, home, house, vibe, mural, room, color (hex like #a7b79a when they name a colour, else null), intent.`;
async function harry(req,env){
  if(!env.AI)return J({error:'AI is not connected'},503);
  const ip=req.headers.get('cf-connecting-ip')||'x';const k='ai:'+ip+':'+Math.floor(Date.now()/36e5);
  const n=+(await env.FILES.get(k)||0);if(n>90)return J({error:'Harry needs a short break. Try again in a while.'},429);
  await env.FILES.put(k,String(n+1),{expirationTtl:3700});
  const q=await req.json().catch(()=>null);if(!q||typeof q.message!=='string')return J({error:'Bad request'},400);
  const msg=q.message.slice(0,600);
  const lists=q.lists&&typeof q.lists==='object'?q.lists:{};
  const L=x=>JSON.stringify((Array.isArray(lists[x])?lists[x]:[]).slice(0,40).map(v=>String(v).slice(0,70)));
  let sys=HARRY_SYS.replace('SERVICES: SVC','SERVICES: '+L('services')).replace('HOMES: HOMES','HOMES: '+L('homes')).replace('HOUSE: HOUSE','HOUSE: '+L('house')).replace('VIBES: VIBES','VIBES: '+L('vibes')).replace('MURALS: MURALS','MURALS: '+L('murals')).replace('ROOMS: ROOMS','ROOMS: '+L('rooms'));
  if(q.kind==='colors'){
    sys=`You are Harry, colour expert of The Harry Painter (India). Given the main colours found in a customer's room photo and the room type, pick the three best wall vibes from VIBES that complement the furniture and light. Return ONLY JSON: {"vibes":[three keys from VIBES],"reply":"one friendly sentence explaining the top pick in plain words, no brand names, no prices"}`.replace('VIBES',L('vibes'));
  }
  const ctx=`Current step: ${String(q.step||'').slice(0,40)}. Plan so far: ${String(q.plan||'').slice(0,500)}`;
  const messages=[{role:'system',content:sys},{role:'user',content:ctx+'\nCustomer: '+msg}];
  let out=null,raw='';
  const S_=t=>({type:t}),ARR={type:'array',items:{type:'string'}};
  const schema=q.kind==='colors'?{type:'object',properties:{vibes:ARR,reply:S_('string')},required:['vibes','reply']}
    :{type:'object',properties:{reply:S_('string'),services:ARR,home:{type:['string','null']},house:ARR,vibe:{type:['string','null']},mural:{type:['string','null']},room:{type:['string','null']},color:{type:['string','null']},intent:S_('string')},required:['reply','intent']};
  for(const model of ['@cf/meta/llama-3.3-70b-instruct-fp8-fast','@cf/meta/llama-3.1-8b-instruct']){
    try{const r=await env.AI.run(model,{messages,max_tokens:300,temperature:0.3,response_format:{type:'json_schema',json_schema:schema}});
      raw=typeof r.response==='string'?r.response:JSON.stringify(r.response||'');
      const m=raw.match(/\{[\s\S]*\}/);out=JSON.parse(m?m[0]:raw);break}catch(e){out=null}
  }
  if(!out)return J({reply:'',error:'no answer'},200);
  // repair: some answers arrive with the other fields packed inside reply
  if(typeof out.reply==='string'&&/"(services|home|house|intent)"\s*:/.test(out.reply)){
    const t=out.reply.trim();for(const c of ['{"reply":"'+t+(t.endsWith('}')?'':'}'),t.slice(t.indexOf('{'))]){try{const o=JSON.parse(c);if(o&&typeof o==='object'){out={...out,...o};break}}catch{}}
    if(typeof out.reply==='string')out.reply=out.reply.split('","')[0];
  }
  if(typeof out.reply==='string')out.reply=out.reply.slice(0,400);
  const key=v=>typeof v==='string'?v.split(':')[0].trim():v;for(const f of ['home','vibe','mural','room'])out[f]=key(out[f]);for(const f of ['services','house','vibes'])if(Array.isArray(out[f]))out[f]=out[f].map(key);
  return J(out);
}

/* ---------- Harry Live: understand the need in one or two messages, name the problem, propose the fix and three palettes ---------- */
const ROOMS=['living','bedroom','kids','teen','kitchen','bath','pooja','balcony','study','office','cafe','exterior'];
const FINISH=['matt','satin','washable','texture','mural','wallpaper','waterproof'];
const LIVE_SYS=`You are Harry, the design expert of The Harry Painter, a painting, interiors and murals company in India.
A customer tells you, in text or voice, what they want. Understand it with as few questions as possible and return ONLY JSON.

Fields:
- reply: 1 or 2 short, warm, confident sentences in the customer's language (English, Hindi or Hinglish). Say what you understood and what you will show. Ask a question ONLY if the room is truly unknown, and then ask only that.
- room: one of ${JSON.stringify(ROOMS)}. Infer it: "my 5 year old's room" = kids, "hall" or "drawing room" = living, "mandir" = pooja, "outside walls" = exterior, "teenager" = teen. null only if impossible to guess.
- who: who uses the space, a few words, or "".
- problem: the real problem in a few words (e.g. "small dark room", "damp patches near window", "faded walls", "kids draw on walls", "bland plain walls", "wants a theme"). "" if none stated.
- solution: one concrete sentence a painting expert would give for that problem (e.g. "Anti-damp primer, then a washable matt finish in light warm tones to bounce light."). Never name paint brands, prices, discounts or timelines.
- finish: one of ${JSON.stringify(FINISH)}.
- mural: a short theme for a mural or feature wall if it fits (e.g. "jungle", "space", "ocean", "botanical", "mandala", "clouds"), else null.
- palettes: exactly 3 options, each {"name": 2-3 words, "wall": main wall hex, "accent": feature wall hex, "trim": trim hex, "why": under 12 words}. Real, livable paint colours that suit the room, the people and the problem. Give hex as #rrggbb.
- ask: one short follow-up question or null. Use null whenever room is known.
- ready: true when room is known.

If the customer asks about price or cost, the reply says our design executive shares it after a free site visit.
If the message is not about painting or interiors, reply politely and steer back, keep room null.

Example: "my daughter is 6, her room feels dull and she loves animals" ->
{"reply":"A cheerful jungle room for your little explorer coming up. Here are three looks on a real kids' room.","room":"kids","who":"6 year old girl","problem":"dull walls","solution":"Washable matt in soft greens with a jungle feature wall she can enjoy for years.","finish":"washable","mural":"jungle","palettes":[{"name":"Jungle Leaf","wall":"#dfe8d3","accent":"#4f7f52","trim":"#fbfaf5","why":"Calm greens with a playful leafy feature wall"},{"name":"Sunny Safari","wall":"#f6e6c4","accent":"#e0a03a","trim":"#fffdf7","why":"Warm and bright for play and reading"},{"name":"Sky Meadow","wall":"#dbeaf3","accent":"#7fb069","trim":"#ffffff","why":"Airy blue with fresh meadow green"}],"ask":null,"ready":true}`;
async function live(req,env){
  if(!env.AI)return J({error:'AI is not connected'},503);
  if(!await aiOk(req,env))return J({error:'Harry needs a short break. Try again in a while.'},429);
  const q=await req.json().catch(()=>null);if(!q||typeof q.text!=='string'||!q.text.trim())return J({error:'Tell Harry what you need'},400);
  const hist=(Array.isArray(q.history)?q.history:[]).slice(-6).map(h=>({role:h.role==='harry'?'assistant':'user',content:String(h.text||'').slice(0,400)}));
  const known=q.state&&typeof q.state==='object'?JSON.stringify(q.state).slice(0,600):'{}';
  const messages=[{role:'system',content:LIVE_SYS},...hist,{role:'user',content:`What we know so far: ${known}\nCustomer: ${q.text.slice(0,600)}`}];
  const S_=t=>({type:t}),N=t=>({type:[t,'null']});
  const pal={type:'object',properties:{name:S_('string'),wall:S_('string'),accent:S_('string'),trim:S_('string'),why:S_('string')},required:['name','wall','accent','trim','why']};
  const schema={type:'object',properties:{reply:S_('string'),room:N('string'),who:S_('string'),problem:S_('string'),solution:S_('string'),finish:S_('string'),mural:N('string'),palettes:{type:'array',items:pal},ask:N('string'),ready:S_('boolean')},required:['reply','room','palettes','ready']};
  let out=null;
  for(const model of ['@cf/meta/llama-3.3-70b-instruct-fp8-fast','@cf/meta/llama-3.1-8b-instruct']){
    try{const r=await env.AI.run(model,{messages,max_tokens:520,temperature:0.35,response_format:{type:'json_schema',json_schema:schema}});
      const raw=typeof r.response==='string'?r.response:JSON.stringify(r.response||'');const mm=raw.match(/\{[\s\S]*\}/);out=JSON.parse(mm?mm[0]:raw);if(out&&typeof out.reply==='string')break}catch(e){out=null}
  }
  if(!out)return J({reply:'',error:'no answer'},200);
  const hex=v=>{const m=String(v||'').trim().match(/^#?([0-9a-f]{6})$/i);return m?'#'+m[1].toLowerCase():null};
  const clean={reply:str(out.reply,400),room:ROOMS.includes(out.room)?out.room:null,who:str(out.who,60),problem:str(out.problem,80),solution:str(out.solution,220),
    finish:FINISH.includes(out.finish)?out.finish:'matt',mural:out.mural?str(out.mural,30).toLowerCase():null,ask:out.ask?str(out.ask,140):null,
    palettes:(Array.isArray(out.palettes)?out.palettes:[]).map(p=>({name:str(p?.name,30),wall:hex(p?.wall),accent:hex(p?.accent),trim:hex(p?.trim)||'#ffffff',why:str(p?.why,90)})).filter(p=>p.name&&p.wall).slice(0,3)};
  clean.ready=!!clean.room;if(clean.ready)clean.ask=null;
  return J(clean);
}

/* ---------- Harry's window: understand free speech at any step, answer painting questions ---------- */
const LNAME={en:'simple Indian English',hi:'Hindi in Devanagari script',hn:'Hinglish (Hindi words written in English letters)',mr:'Marathi',bn:'Bengali',ta:'Tamil',te:'Telugu',gu:'Gujarati',kn:'Kannada'};
async function guide(req,env){
  if(!env.AI)return J({error:'AI is not connected'},503);if(!await aiOk(req,env))return J({error:'Harry needs a short break'},429);
  const q=await req.json().catch(()=>null);if(!q||typeof q.text!=='string')return J({error:'Bad request'},400);
  const lang=LNAME[q.lang]?q.lang:'hn';const opts=(Array.isArray(q.options)?q.options:[]).slice(0,20).map(o=>({k:str(o.k,20),label:str(o.label,60)}));
  const sys=`You are Harry, a friendly, experienced painter and interior expert from India working for The Harry Painter. You talk like a helpful, down-to-earth Indian painting contractor: warm, simple, respectful (use "ji" in Hindi).
The customer is filling a painting plan. Current step: "${str(q.step,20)}". Options on screen (key: label): ${JSON.stringify(opts)}.
Plan so far: ${JSON.stringify(q.plan||{}).slice(0,700)}
Return ONLY JSON {"reply": string, "picks": [option keys]}.
- picks: the option keys the customer clearly chose by what they said (for example "do bhk" = 2bhk, "Asian" = asian, "sab kamre" = all rooms, "bathroom mein seelan" = damp). Empty if they only asked a question.
- reply: 1 to 3 short sentences in ${LNAME[lang]}. If they chose something, confirm it in a few words. If they asked a question about painting (putty, primer, coats, brands like Asian Paints, Berger, Dulux, Nerolac, Birla White, JK White, finishes, damp, curing time, colours), answer it simply and correctly like an expert painter.
- Never give prices, rates or discounts: say our design executive shares the cost after the free site visit.`;
  const schema={type:'object',properties:{reply:{type:'string'},picks:{type:'array',items:{type:'string'}}},required:['reply','picks']};
  let out=null;
  for(const model of ['@cf/meta/llama-3.3-70b-instruct-fp8-fast','@cf/meta/llama-3.1-8b-instruct']){
    try{const r=await env.AI.run(model,{messages:[{role:'system',content:sys},{role:'user',content:str(q.text,500)}],max_tokens:260,temperature:.3,response_format:{type:'json_schema',json_schema:schema}});
      const raw=typeof r.response==='string'?r.response:JSON.stringify(r.response||'');const mm=raw.match(/\{[\s\S]*\}/);out=JSON.parse(mm?mm[0]:raw);if(out&&typeof out.reply==='string')break}catch(e){out=null}
  }
  if(!out)return J({reply:'',picks:[]});
  const keys=new Set(opts.map(o=>o.k));
  return J({reply:str(out.reply,500),picks:(Array.isArray(out.picks)?out.picks:[]).map(x=>str(String(x),20)).filter(x=>keys.has(x))});
}
const TCODE={hi:'hin_Deva',mr:'mar_Deva',bn:'ben_Beng',ta:'tam_Taml',te:'tel_Telu',gu:'guj_Gujr',kn:'kan_Knda'};
async function translate(req,env){
  if(!env.AI)return J({error:'AI is not connected'},503);
  const q=await req.json().catch(()=>({}));const text=str(q.text,600),to=TCODE[q.to];if(!text||!to)return J({error:'Bad request'},400);
  const key='tr:'+to+':'+(await sha(text)).slice(0,32);const hit=await env.FILES.get(key);if(hit)return J({text:hit,cached:true});
  if(!await aiOk(req,env))return J({error:'later'},429);
  try{const r=await env.AI.run('@cf/ai4bharat/indictrans2-en-indic-1B',{text,target_language:to});const t=Array.isArray(r?.translations)?r.translations[0]:(r?.translated_text||'');
    if(t){await env.FILES.put(key,String(t).slice(0,1500),{expirationTtl:90*86400});return J({text:String(t)})}}catch(e){return J({error:String(e.message||e).slice(0,120)},502)}
  return J({error:'No translation'},502);
}
