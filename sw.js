const CACHE = 'luxdomus-assist-v64';
const APP_SHELL = [
  '/',
  '/index.html',
  '/styles.css',
  '/mobile-fix.css?v=16',
  '/premium.css?v=53',
  '/team.css?v=47',
  '/team.js?v=47',
  '/projects.js?v=61',
  '/projects-data.js?v=61',
  '/projects.css?v=61',
  '/project-documents.js?v=63',
  '/bank-review.js?v=63',
  '/project-documents-data.js?v=62',
  '/project-documents.css?v=62',
  '/ai-settings.js?v=57',
  '/ai-settings-data.js?v=49',
  '/ai-settings.css?v=47',
  '/dark.css?v=1',
  '/theme.js?v=1',
  '/auth-return.js?v=50',
  '/client-records.js?v=50',
  '/app-client.js?v=63',
  '/fiscal.js?v=55',
  '/contora-fiscal.js?v=53',
  '/service-issuer.js?v=55',
  '/supabase.js?v=47',
  '/remote-data.js?v=62',
  '/push-notifications.js?v=47',
  '/manifest.webmanifest',
  '/assets/luxdomus-ld.png',
  '/assets/luxdomus-wordmark.png'
];

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.addAll(APP_SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(key => key.startsWith('luxdomus-assist-') && key !== CACHE).map(key => caches.delete(key)))).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', event => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;
  const navigation = event.request.mode === 'navigate';
  if (!navigation && !APP_SHELL.includes(url.pathname + url.search)) return;
  event.respondWith(
    fetch(event.request, { cache: 'no-store' })
      .then(response => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone();
          event.waitUntil(caches.open(CACHE).then(cache => cache.put(event.request, copy)));
        }
        return response;
      })
      .catch(async () => {
        const cached = await caches.match(event.request);
        if (cached) return cached;
        if (navigation) return (await caches.match('/index.html')) || Response.error();
        return Response.error();
      })
  );
});

self.addEventListener('push', event => {
  let data = { title:'LuxDomus Assist', body:'Você recebeu uma nova atualização.', url:'/' };
  try { if (event.data) data = { ...data, ...event.data.json() }; } catch {}
  event.waitUntil(self.registration.showNotification(data.title, {
    body:data.body,
    icon:'/assets/luxdomus-ld.png',
    badge:'/assets/luxdomus-ld.png',
    data:{ url:data.url || '/', ticketCode:data.ticketCode || null },
    tag:data.ticketCode ? `ticket-${data.ticketCode}` : 'luxdomus-update',
    renotify:true,
    silent:false,
    timestamp:Date.now()
  }));
});

self.addEventListener('notificationclick', event => {
  event.notification.close();
  const target = new URL(event.notification.data?.url || '/', self.location.origin).href;
  event.waitUntil(clients.matchAll({ type:'window', includeUncontrolled:true }).then(list => {
    const openClient = list.find(client => client.url.startsWith(self.location.origin));
    if (openClient) return openClient.focus().then(() => openClient.navigate(target));
    return clients.openWindow(target);
  }));
});
