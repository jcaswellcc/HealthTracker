// Service worker · Build 3
// Caches only the app's own files so it opens offline. Your health data is NOT
// stored here: it lives in Firestore (cloud mode) or IndexedDB (demo mode), so
// clearing or updating this cache can never erase records.
const CACHE = 'healthtracker-b3';
const SHELL = [
  './', './index.html', './manifest.webmanifest', './css/app.css',
  './js/app.js', './js/config.js', './js/store.js', './js/ui.js', './js/weather.js',
  './js/backend-local.js', './js/backend-firebase.js',
  './js/views/index.js', './js/views/home.js', './js/views/timeline.js', './js/views/event.js',
  './js/views/calendar.js', './js/views/weather.js', './js/views/insights.js', './js/views/summary.js',
  './js/views/settings.js', './js/views/data.js', './icons/icon-192.png'
];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('healthtracker-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
// Network first for the app's own files (so updates arrive), cache as fallback offline.
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request).then(res => {
      if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); }
      return res;
    }).catch(() => caches.match(e.request).then(r => r || caches.match('./index.html')))
  );
});
