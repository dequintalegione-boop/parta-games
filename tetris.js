import { difficulty } from './difficulty.js';
import { setupLocalWager } from './local-wager.js';
import { testMode } from './test-state.js';
import { setDiagnostic } from './diagnostics.js';
import { recordGame } from './profile.js';
import { read, save } from './storage.js';

const WIDTH = 10;
const HEIGHT = 20;
const CELL = 24;
const PIECES = [
  [[1, 1, 1, 1]],
  [[2, 0, 0], [2, 2, 2]],
  [[0, 0, 3], [3, 3, 3]],
  [[4, 4], [4, 4]],
  [[0, 5, 5], [5, 5, 0]],
  [[0, 6, 0], [6, 6, 6]],
  [[7, 7, 0], [0, 7, 7]],
];
const COLORS = ['', '#8bcbd0', '#86a4dc', '#f0ad79', '#f1d082', '#9dcd90', '#b69bc6', '#e58d8d'];
const KEYMAP = { ArrowLeft: 'left', ArrowRight: 'right', ArrowDown: 'down', ArrowUp: 'rotate', ' ': 'drop', p: 'pause', з: 'pause' };

export function setupTetris() {
  const canvas = document.getElementById('tetris-field');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const status = document.getElementById('tetris-status');
  const start = document.getElementById('new-tetris');
  const pause = document.querySelector('[data-tetris=pause]');
  const blank = () => Array(WIDTH).fill(0);
  const level = difficulty('tetris', start);
  let board, bag, piece, points, lines, strength;
  let timer;
  let state = 'idle';
  let best = read('tetris-best') ?? 0;
  const wager = setupLocalWager('tetris', {
    start: begin, goal: 'Соберите хотя бы 5 линий за партию, чтобы получить двойную ставку.',
  });

  function highScore() {
    if (points <= best) return;
    best = points;
    save('tetris-best', best);
  }

  function refill() {
    bag = PIECES.map((_, index) => index);
    for (let end = bag.length - 1; end > 0; end--) {
      const pick = Math.floor(Math.random() * (end + 1));
      [bag[end], bag[pick]] = [bag[pick], bag[end]];
    }
  }

  function valid(shape, x, y) {
    return shape.every((row, dy) => row.every((cell, dx) => !cell ||
      (x + dx >= 0 && x + dx < WIDTH && y + dy < HEIGHT && (y + dy < 0 || !board[y + dy][x + dx]))));
  }

  function spawn() {
    if (!bag.length) refill();
    const shape = PIECES[bag.pop()];
    piece = { shape, x: Math.floor((WIDTH - shape[0].length) / 2), y: 0 };
    if (!valid(shape, piece.x, piece.y)) {
      state = 'over';
      void recordGame({ game: 'tetris', result: 'end', detail: points, ...wager.finish(lines >= 5 ? 'win' : 'loss') });
      piece = null;
      highScore();
    }
  }

  function move(dx, dy) {
    if (!valid(piece.shape, piece.x + dx, piece.y + dy)) return false;
    piece.x += dx;
    piece.y += dy;
    return true;
  }

  const turned = (shape) => shape[0].map((_, column) => shape.map((row) => row[column]).reverse());

  function rotate() {
    const shape = turned(piece.shape);
    for (const dx of [0, -1, 1, -2, 2]) {
      if (!valid(shape, piece.x + dx, piece.y)) continue;
      piece.x += dx;
      piece.shape = shape;
      break;
    }
  }

  function lock() {
    piece.shape.forEach((row, dy) => row.forEach((cell, dx) => {
      if (cell) board[piece.y + dy][piece.x + dx] = cell;
    }));
    board = board.filter((row) => row.some((cell) => !cell));
    const cleared = HEIGHT - board.length;
    points += [0, 100, 300, 500, 800][cleared] * (1 + Math.floor(lines / 10));
    lines += cleared;
    while (board.length < HEIGHT) board.unshift(blank());
    highScore();
    spawn();
  }

  function schedule() {
    clearTimeout(timer);
    if (state !== 'running') return;
    timer = setTimeout(() => {
      if (!move(0, 1)) lock();
      draw();
      schedule();
    }, Math.max(100, [840, 660, 485][strength] - Math.floor(lines / 10) * 55));
  }

  function drawCell(value, x, y, ghost = false) {
    ctx.fillStyle = COLORS[value];
    ctx.globalAlpha = ghost ? .23 : 1;
    ctx.fillRect(x * CELL + 1, y * CELL + 1, CELL - 2, CELL - 2);
    ctx.globalAlpha = 1;
  }

  function draw() {
    ctx.fillStyle = '#203b2e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let row = 0; row < HEIGHT; row++) {
      for (let col = 0; col < WIDTH; col++) {
        ctx.fillStyle = '#284638';
        ctx.fillRect(col * CELL + 1, row * CELL + 1, CELL - 2, CELL - 2);
        if (board[row][col]) drawCell(board[row][col], col, row);
      }
    }
    if (piece) {
      let landing = piece.y;
      while (valid(piece.shape, piece.x, landing + 1)) landing++;
      piece.shape.forEach((row, dy) => row.forEach((cell, dx) => {
        if (!cell) return;
        drawCell(cell, piece.x + dx, landing + dy, true);
        drawCell(cell, piece.x + dx, piece.y + dy);
      }));
    }
    if (testMode) {
      const queued = bag.slice(-3).reverse().map((index) => 'IJLOSTZ'[index]).join(' · ');
      setDiagnostic('tetris', queued ? 'Очередь фигур: ' + queued : 'Новый набор фигур появится при следующем ходе.');
    }
    const label = { idle: 'Начните игру. ', paused: 'Пауза. ', over: 'Игра окончена. ' }[state] ?? '';
    const description = label + 'Очки: ' + points + ' · Линии: ' + lines + ' · Рекорд: ' + best;
    if (status.textContent !== description) status.textContent = description;
    pause.disabled = state !== 'running' && state !== 'paused';
    pause.textContent = state === 'paused' ? 'Продолжить' : 'Пауза';
  }

  function action(moveName) {
    if (moveName === 'pause' && (state === 'running' || state === 'paused')) {
      state = state === 'running' ? 'paused' : 'running';
      schedule();
    } else if (state === 'running') {
      if (moveName === 'left') move(-1, 0);
      else if (moveName === 'right') move(1, 0);
      else if (moveName === 'rotate') rotate();
      else if (moveName === 'down') {
        if (move(0, 1)) points++;
        else lock();
        schedule();
      } else if (moveName === 'drop') {
        while (move(0, 1)) points += 2;
        lock();
        schedule();
      }
    }
    draw();
  }

  function reset() {
    board = Array.from({ length: HEIGHT }, blank);
    strength = level.level();
    bag = [];
    points = 0;
    lines = 0;
    piece = null;
    draw();
  }

  function begin() {
    state = 'running';
    start.textContent = 'Новая игра';
    canvas.focus();
    reset();
    spawn();
    draw();
    schedule();
  }
  start.addEventListener('click', () => { wager.forfeit(); begin(); });
  for (const button of document.querySelectorAll('[data-tetris]')) {
    button.addEventListener('click', () => action(button.dataset.tetris));
  }
  window.addEventListener('keydown', (event) => {
    if (location.hash !== '#tetris' || event.ctrlKey || event.altKey || event.metaKey ||
        (event.target.closest('input, select, textarea') || (event.key === ' ' && event.target.closest('button, a')))) return;
    const move = KEYMAP[event.key.toLowerCase()] ?? KEYMAP[event.key];
    if (!move) return;
    event.preventDefault();
    action(move);
  });
  window.addEventListener('hashchange', () => {
    if (location.hash !== '#tetris' && state === 'running') action('pause');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && state === 'running') action('pause');
  });
  reset();
}
