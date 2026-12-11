const CACHE = 'parta-static-v42';
const HOME = new URL('./index.html', self.location).href;
const FILES = [
  './index.html', './style.css', './app.js', './analytics.js', './difficulty.js', './sea-bot.js', './arcade.js', './moon-flight.js', './cloud-tower.js', './tank-arena.js', './storage.js', './mines.js', './lan.js',
  './credentials.js', './stake-controls.js', './local-wager.js', './net-wager.js', './room-admin.js', './room-transfer.js', './slot-symbols.js', './cards.js', './durak-lan.js', './snake.js', './casino-cards.js', './sectors.js', './diagnostics.js', './board-link.js', './chess-game.js',
  './vendor/chess.js', './domino.js', './billiards.js',
  './profile.js', './rocket.js', './settings.js', './test-state.js',
  './kazik.js', './candy-slots.js', './candy-engine.js', './cases-engine.js', './cases-game.js', './binary-market.js', './binary-chart.js', './binary-options.js', './durak.js', './wallet.js', './chance.js', './duel.js', './room-chat.js',
  './classic.js', './checkers.js', './tetris.js',
  './fleet.js', './fleet-editor.js', './plinko.js', './casino-visuals.js', './room.js', './room-directory.js', './manifest.webmanifest', './assets/icon-192.png', './assets/icon-512.png',
  ...['snake.webp', 'moon-flight.webp', 'cloud-tower.webp', 'tetris.webp', 'ttt.webp', 'fifteen.webp', 'checkers.webp', 'chess.webp', 'domino.webp', 'billiards.webp', 'tank-arena.webp'].map((name) => './assets/covers/' + name),
].map((path) => new URL(path, self.location).href);

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(FILES.map((url) => new Request(url, { cache: 'reload' })));
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((key) => key.startsWith('parta-static-') && key !== CACHE)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET' || !request.url.startsWith(self.registration.scope)) return;
  if (request.mode === 'navigate') {
    event.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(HOME)) ?? fetch(request)));
  } else if (FILES.includes(request.url)) {
    event.respondWith(caches.open(CACHE).then(async (cache) => (await cache.match(request)) ?? fetch(request)));
  }
});
