'use strict';
const CACHE = 'ibra-fit-coach-v0.2.0';
const files = [
  './', './index.html', './style.css', './app.mjs', './planner.mjs', './photos.mjs', './pose.mjs', './manifest.webmanifest',
  './assets/icon-192.png', './assets/icon-512.png', './assets/apple-touch-icon.png',
];
const bundledModel = [
  'vision_bundle.mjs', 'pose_landmarker_lite.task',
  'wasm/vision_wasm_internal.js', 'wasm/vision_wasm_internal.wasm',
  'wasm/vision_wasm_nosimd_internal.js', 'wasm/vision_wasm_nosimd_internal.wasm',
];
const urls = new Set(files.map(path => new URL(path, self.registration.scope).href));
const modelUrls = new Set(bundledModel.map(path => new URL('./vendor/mediapipe/' + path, self.registration.scope).href));
self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll([...urls].map(url => new Request(url, { cache: 'reload' })));
    // Missing optional model assets must not disable the profile-only planner.
    try { await cache.addAll([...modelUrls].map(url => new Request(url, { cache: 'reload' }))); } catch {}
    await self.skipWaiting();
  })());
});
self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n.startsWith('ibra-fit-coach-') && n !== CACHE).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});
self.addEventListener('fetch', event => {
  const { request } = event;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  const root = new URL(self.registration.scope);
  if (url.origin !== root.origin) return;
  const key = request.mode === 'navigate' && (url.pathname === root.pathname || url.pathname === root.pathname + 'index.html')
    ? new URL('./index.html', root).href : url.href;
  if (!urls.has(key) && !modelUrls.has(key)) return;
  event.respondWith((async () => (await (await caches.open(CACHE)).match(key)) ?? fetch(request))());
});
