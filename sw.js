importScripts('version.js');
const PREFIX = 'houseplanner-';
const CACHE = PREFIX + self.BUILD;
const FILES = ['./','index.html','style.css','app.js','plan.js','version.js','manifest.json','app-icons/app-icon-192.png','app-icons/app-icon-512.png','https://cdn.jsdelivr.net/npm/three@0.160.0/build/three.min.js'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, {cache:'reload'})))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith(PREFIX) && n !== CACHE).map(n => caches.delete(n)))).then(() => clients.claim())));
self.addEventListener('fetch', e => e.respondWith(caches.open(CACHE).then(c => c.match(e.request)).then(r => r || fetch(e.request))));
