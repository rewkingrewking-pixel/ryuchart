'use strict';

self.addEventListener('notificationclick',event=>{
  event.notification.close();
  const url=new URL(event.notification.data?.url || '/',self.location.origin);
  if (url.origin!==self.location.origin) return;
  event.waitUntil((async()=>{
    const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const chart=windows.find(client=>client.url===url.href);
    if (chart) await chart.focus();
    else await self.clients.openWindow(url.href);
  })());
});
