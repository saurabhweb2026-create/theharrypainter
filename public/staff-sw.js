/* The Harry Painter staff alerts: shows a notification for every new lead, even when the page is closed */
const K=new URL(self.location).searchParams.get('k')||'';
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('push',e=>{e.waitUntil((async()=>{
  let text='New activity on theharrypainter.com';
  try{const r=await fetch('/api/push/last?k='+encodeURIComponent(K),{cache:'no-store'});const j=await r.json();if(j&&j.text)text=j.text}catch{}
  await self.registration.showNotification('The Harry Painter',{body:text,icon:'/img/mascot-avatar.jpg',badge:'/img/favicon.png',tag:'lead-'+Date.now(),renotify:true,requireInteraction:true,vibrate:[200,100,200]});
})())});
self.addEventListener('notificationclick',e=>{e.notification.close();e.waitUntil((async()=>{
  const all=await self.clients.matchAll({type:'window',includeUncontrolled:true});const c=all.find(w=>w.url.includes('/staff'));
  if(c){c.focus();return}await self.clients.openWindow('/staff');
})())});
