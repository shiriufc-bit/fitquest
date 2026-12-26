// ══ FitQuest Service Worker v101 ══
// Gerado em: 09/08/2026 
const CACHE_NAME = 'fitquest-v344';

const ASSETS = [
  '/fitquest/',
  '/fitquest/index.html',
  '/fitquest/manifest.json',
  '/fitquest/icon-192.png',
  '/fitquest/icon-512.png',
  // Novo layout (Início e Musculação)
  '/fitquest/novo-layout.css',
  '/fitquest/novo-layout.js',
  // Área de nutrição
  '/fitquest/nutricao.css',
  '/fitquest/nutricao.js',
  // Planejador de periodização
  '/fitquest/periodizacao.css',
  '/fitquest/periodizacao.js',
  // Bibliotecas de PDF servidas do próprio domínio: entram no cache junto com o
  // app, então a geração de PDF passa a funcionar mesmo sem internet.
  '/fitquest/lib/jspdf.umd.min.js',
  '/fitquest/lib/jspdf.plugin.autotable.min.js',
  '/fitquest/lib/gif.js',
  '/fitquest/lib/gif.worker.js',
];

self.addEventListener('install', e => {
  e.waitUntil(
    // cache:'reload' busca cada arquivo direto do servidor. Sem isso, o
    // navegador podia entregar uma cópia antiga do seu próprio cache HTTP (o
    // GitHub Pages guarda por 10 minutos) e a versão nova do app nascia com o
    // index.html velho dentro.
    caches.open(CACHE_NAME).then(cache =>
      cache.addAll(ASSETS.map(url => new Request(url, { cache: 'reload' })))
    ).catch(()=>{})
  );
  self.skipWaiting();
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys().then(keys =>
      Promise.all(keys.filter(k => k !== CACHE_NAME).map(k => caches.delete(k)))
    )
  );
  self.clients.claim();
});

// ══ PUSH — recebe o aviso do servidor e mostra a notificação no aparelho ══
// O servidor (Supabase Edge Function) manda um payload em JSON: {title, body,
// url}. Se o envio vier sem corpo (alguns testes manuais fazem isso), usa um
// texto padrão em vez de quebrar.
self.addEventListener('push', e => {
  let dados = { title: 'FitQuest', body: 'Você tem uma novidade no app!', url: '/fitquest/' };
  try{
    if(e.data) dados = { ...dados, ...e.data.json() };
  }catch(err){
    if(e.data) dados.body = e.data.text();
  }
  e.waitUntil(
    self.registration.showNotification(dados.title, {
      body: dados.body,
      icon: '/fitquest/icon-192.png',
      badge: '/fitquest/icon-192.png',
      data: { url: dados.url || '/fitquest/' },
      vibrate: [100, 50, 100],
    })
  );
});

// Toque na notificação: foca uma aba já aberta do app, ou abre uma nova.
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const alvo = (e.notification.data && e.notification.data.url) || '/fitquest/';
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(lista => {
      for(const cliente of lista){
        if(cliente.url.includes('/fitquest/') && 'focus' in cliente) return cliente.focus();
      }
      if(self.clients.openWindow) return self.clients.openWindow(alvo);
    })
  );
});

self.addEventListener('fetch', e => {
  if(e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if(
    url.hostname.includes('supabase.co') ||
    url.hostname.includes('anthropic.com') ||
    url.hostname.includes('mercadopago') ||
    url.hostname.includes('mpago') ||
    url.hostname.includes('googleapis.com') ||
    url.hostname.includes('jsdelivr.net') ||
    url.hostname.includes('cdnjs.cloudflare.com') ||
    url.hostname.includes('api.emailjs.com') ||
    url.hostname.includes('api.qrserver.com')
  ) return;
  e.respondWith(
    caches.match(e.request).then(cached => {
      if(cached) return cached;
      return fetch(e.request).then(response => {
        if(!response || response.status !== 200 || response.type !== 'basic') return response;
        const clone = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(e.request, clone));
        return response;
      }).catch(() => {
        // Só devolve a página inicial pra navegação. Antes, QUALQUER requisição
        // que falhasse recebia o HTML de volta — inclusive scripts .js, que
        // quebravam ao ser executados como se fossem JavaScript.
        if(e.request.mode === 'navigate') return caches.match('/fitquest/');
        return Response.error();
      });
    })
  );
});
