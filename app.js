import { setupAnalytics } from './analytics.js';
import { setupSeaBot } from './sea-bot.js';
import { setupMoonFlight } from './moon-flight.js';
import { setupCloudTower } from './cloud-tower.js';
import { setupRoomTransfer } from './room-transfer.js';
import { setupSnake } from './snake.js';
import { setupTankArena } from './tank-arena.js';
import { read, save } from './storage.js';
import { setupMines } from './mines.js';
import { setupRoom } from './room.js';
import { setupKazik } from './kazik.js';
import { setupRoomAdmin } from './room-admin.js';
import { setupChat } from './room-chat.js';
import { setupClassic } from './classic.js';
import { setupCheckers } from './checkers.js';
import { setupTetris } from './tetris.js';
import { setupProfile } from './profile.js';
import { setupSettings } from './settings.js';
import { setupChess } from './chess-game.js';
import { setupDomino } from './domino.js';
import { setupBilliards } from './billiards.js';

const byId = (id) => document.getElementById(id);
const pages = [...document.querySelectorAll('[data-page]')];
const trackView = setupAnalytics();
const casinoTitles = new Map([...document.querySelectorAll('#kazik-games button[data-game]')]
  .map((button) => [button.dataset.game, button.textContent.trim()]));

function navigate(event) {
  const page = pages.find(({ id }) => id === location.hash.slice(1)) ?? pages[0];
  for (const section of pages) section.hidden = section !== page;
  for (const link of document.querySelectorAll('[data-nav]')) {
    if (link.dataset.nav === page.id) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const heading = page.querySelector('h1');
  document.title = page === pages[0] ? 'Парта — мини-игры' : heading.textContent.trim() + ' — Парта';
  if (event) {
    heading.tabIndex = -1;
    heading.focus({ preventScroll: true });
  }
  window.scrollTo(0, 0);
  trackView(page.id, document.title);
}

function drawBoard(selector, tiles) {
  const board = document.querySelector(selector);
  for (const value of tiles) {
    const tile = document.createElement('span');
    tile.className = 'tile';
    if (value === '·') tile.classList.add('pale');
    else if (value === '⚑' || value === '■') tile.classList.add('accent');
    else if (value === '✹') tile.classList.add('warm');
    tile.textContent = ['·', '■'].includes(value) ? '' : value;
    board.append(tile);
  }
}

drawBoard('.hero-board', [
  '', '', '·', '1', '⚑',
  '', '·', '1', '2', '1',
  '·', '1', '✹', '⚑', '',
  '1', '2', '2', '1', '',
  '⚑', '', '1', '·', '',
]);
drawBoard('.mini-board', ['·', '1', '⚑', '', '1', '2', '1', '', '⚑', '✹', '1', '', '', '1', '·', '']);
drawBoard('.mini-sea', [
  '', '', '', '', '', '', '',
  '', '■', '■', '■', '', '·', '',
  '', '', '', '', '', '■', '',
  '', '·', '', '✹', '', '■', '',
  '', '', '', '', '', '', '',
]);

setupMines();
const room = setupRoom();
setupSeaBot();
const kazik = setupKazik(room);
setupRoomAdmin(room, kazik);
setupChat(room);
setupRoomTransfer(room);
setupClassic(room);
setupCheckers(room);
setupTetris();
setupChess(room);
setupDomino();
setupBilliards();
setupSnake();
setupMoonFlight();
setupCloudTower();
setupTankArena();
setupProfile();
setupSettings();
const theme = byId('app-theme');
theme.value = read('theme') === 'dark' ? 'dark' : 'light';
document.documentElement.dataset.theme = theme.value;
theme.addEventListener('change', () => {
  save('theme', theme.value);
  document.documentElement.dataset.theme = theme.value;
});
byId('copy-parta-link').addEventListener('click', async () => {
  const link = new URL('./', location.href).href;
  try {
    await navigator.clipboard.writeText(link);
    byId('share-parta-status').textContent = 'Ссылка скопирована';
  } catch {
    byId('share-parta-status').textContent = link;
  }
});
window.addEventListener('hashchange', navigate);
window.addEventListener('parta-kazik-game', ({ detail }) => {
  const title = casinoTitles.get(detail);
  if (!byId('kazik').hidden && title) trackView('kazik/' + detail, title + ' — Казик');
});
navigate();

let installPrompt;
window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  installPrompt = event;
  byId('install').hidden = false;
});
byId('install').addEventListener('click', async () => {
  const prompt = installPrompt;
  if (!prompt) return;
  installPrompt = undefined;
  byId('install').hidden = true;
  await prompt.prompt();
});
window.addEventListener('appinstalled', () => { byId('install').hidden = true; });

if ('serviceWorker' in navigator) {
  const worker = navigator.serviceWorker;
  const refresh = byId('refresh-build');
  let previousController = worker.controller;
  worker.addEventListener('controllerchange', () => {
    if (previousController && worker.controller !== previousController) refresh.hidden = false;
    previousController = worker.controller;
  });
  refresh.addEventListener('click', () => location.reload());

  worker.register('./sw.js', { updateViaCache: 'none' }).then(async (registration) => {
    await worker.ready;
    byId('offline').hidden = false;

    let checkedAt = 0;
    async function checkForUpdate() {
      if (document.hidden || !navigator.onLine || Date.now() - checkedAt < 30_000) return;
      checkedAt = Date.now();
      await registration.update().catch(() => {});
    }

    document.addEventListener('visibilitychange', checkForUpdate);
    window.addEventListener('online', checkForUpdate);
    void checkForUpdate();
  }).catch(() => {});
}
