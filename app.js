import { setupRoomTransfer } from './room-transfer.js';
import { setupSnake } from './snake.js';
import { setupColorMatch } from './color-match.js';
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

function navigate() {
  const page = pages.find(({ id }) => id === location.hash.slice(1)) ?? pages[0];
  for (const section of pages) section.hidden = section !== page;
  for (const link of document.querySelectorAll('[data-nav]')) {
    if (link.dataset.nav === page.id) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  window.scrollTo(0, 0);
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
setupColorMatch();
setupProfile();
setupSettings();
window.addEventListener('hashchange', navigate);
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
  const showOffline = () => { byId('offline').hidden = false; };
  navigator.serviceWorker.register('./sw.js').then(() => navigator.serviceWorker.ready)
    .then(showOffline).catch(() => {});
}
