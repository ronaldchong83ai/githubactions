/* ============================================================
 * Service worker — installability + an offline fallback screen.
 *
 * Deliberately NETWORK-FIRST for everything. This is a multiplayer game
 * whose client and server share shared/constants.js and a wire protocol;
 * a cache-first worker could hand an old client to an updated server and
 * desync the protocol. The cache exists only so a player who opens the app
 * with no connection gets our own "no connection" screen instead of the
 * browser's error page.
 * ============================================================ */
'use strict';

const CACHE = 'sb-shell-v1';

const SHELL = [
  '/',
  '/index.html',
  '/style.css',
  '/manifest.webmanifest',
  '/shared/constants.js',
  '/js/mini3d.js',
  '/js/sfx.js',
  '/js/net.js',
  '/js/input.js',
  '/js/touch.js',
  '/js/world3d.js',
  '/js/hud.js',
  '/js/main.js',
  '/icons/icon-192.png',
  '/icons/icon-512.png'
];

self.addEventListener('install', (e) => {
  // a missing entry must not abort the whole install
  e.waitUntil(caches.open(CACHE)
    .then((c) => Promise.all(SHELL.map((u) => c.add(u).catch(() => {}))))
    .then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys()
    .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  if (new URL(req.url).origin !== self.location.origin) return;

  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req)
        .then((hit) => hit || (req.mode === 'navigate' ? caches.match('/index.html') : undefined)))
  );
});
