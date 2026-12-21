const CACHE_NAME = 'skfu-schedule-v20';

const STATIC_ASSETS = [
  './',
  './common.css',
  './common.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then(async (cache) => {
      for (const asset of STATIC_ASSETS) {
        try {
          await cache.add(asset);
        } catch (err) {
          console.warn(`Не удалось закэшировать ресурс: ${asset}`, err);
        }
      }
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys.map((key) => {
          if (key !== CACHE_NAME) {
            return caches.delete(key);
          }
        })
      )
    )
  );
  self.clients.claim();
});

self.addEventListener('fetch', (event) => {
  const url = event.request.url;

  // 1. Запросы к API вуза и воркеру не кэшируем в SW
  if (
    event.request.method !== 'GET' ||
    url.includes('ecampus') ||
    url.includes('workers.dev')
  ) {
    return;
  }

  const parsedUrl = new URL(url);
  const isHtmlPage =
    event.request.mode === 'navigate' ||
    parsedUrl.pathname.endsWith('/index.html') ||
    parsedUrl.pathname.endsWith('/stats.html') ||
    parsedUrl.pathname === '/' ||
    parsedUrl.pathname.endsWith('/');

  // 2. HTML-страницы: network-first с быстрым фолбэком в кэш
  if (isHtmlPage) {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const clone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone));
          }
          return networkResponse;
        })
        .catch(() => caches.match(event.request, { ignoreSearch: true }))
    );
    return;
  }

  // 3. Статика: cache-first / stale-while-revalidate
  event.respondWith(
    caches.match(event.request, { ignoreSearch: true }).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, responseClone));
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    })
  );
});
