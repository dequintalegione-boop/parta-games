import { randomInt } from './chance.js';
import { setupLocalWager } from './local-wager.js';
import { recordGame } from './profile.js';
import { read, save } from './storage.js';

const SIDE = 18;
const CELL = 22;
const MOVES = { up: -SIDE, down: SIDE, left: -1, right: 1 };

export function setupSnake() {
  const page = document.getElementById('snake');
  const canvas = document.getElementById('snake-field');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const message = document.getElementById('snake-status');
  const start = document.getElementById('new-snake');
  const pause = document.getElementById('snake-pause');
  let body, food, direction, next, timer, mode, score;
  let best = read('snake-best') ?? 0;
  const wager = setupLocalWager('snake', { start: begin, goal: 'Соберите хотя бы 10 ягод за игру, чтобы получить двойную ставку.' });

  function placeFood() {
    const free = Array.from({ length: SIDE * SIDE }, (_, index) => index).filter((index) => !body.includes(index));
    return free.length ? free[randomInt(free.length)] : -1;
  }

  function show() {
    ctx.fillStyle = '#eaf2e4';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let index = 0; index < SIDE * SIDE; index++) {
      if ((index + Math.floor(index / SIDE)) % 2) {
        ctx.fillStyle = '#e1ecdc';
        ctx.fillRect(index % SIDE * CELL, Math.floor(index / SIDE) * CELL, CELL, CELL);
      }
    }
    function square(index, color) {
      ctx.fillStyle = color;
      ctx.fillRect(index % SIDE * CELL + 1, Math.floor(index / SIDE) * CELL + 1, CELL - 2, CELL - 2);
    }
    for (const [index, cell] of body.entries()) square(cell, index === 0 ? '#214f3a' : '#4e8466');
    if (food >= 0) square(food, '#b75c56');
    const status = mode === 'paused' ? 'Пауза · ' : mode === 'over' ? 'Игра окончена · ' : '';
    message.textContent = status + 'Ягоды: ' + score + ' · Рекорд: ' + best;
    pause.disabled = mode !== 'running' && mode !== 'paused';
    pause.textContent = mode === 'paused' ? 'Продолжить' : 'Пауза';
  }

  function fresh() {
    clearTimeout(timer);
    const center = 9 * SIDE + 8;
    body = [center, center - 1, center - 2];
    direction = next = MOVES.right;
    score = 0;
    food = placeFood();
  }

  function finish() {
    mode = 'over';
    if (score > best) { best = score; save('snake-best', best); }
    void recordGame({ game: 'snake', result: 'end', detail: score, ...wager.finish(score >= 10 ? 'win' : 'loss') });
    show();
  }

  function tick() {
    direction = next;
    const head = body[0];
    const target = head + direction;
    const crossing = Math.abs(direction) === 1 && Math.floor(head / SIDE) !== Math.floor(target / SIDE);
    const eating = target === food;
    if (crossing || target < 0 || target >= SIDE * SIDE || (eating ? body : body.slice(0, -1)).includes(target)) {
      finish();
      return;
    }
    body.unshift(target);
    if (eating) {
      score++;
      food = placeFood();
      if (food < 0) { finish(); return; }
    } else body.pop();
    show();
    schedule();
  }

  function schedule() {
    clearTimeout(timer);
    if (mode === 'running') timer = setTimeout(tick, Math.max(75, 235 - score * 7));
  }

  function begin() {
    fresh();
    mode = 'running';
    canvas.focus();
    show();
    schedule();
  }

  function action(command) {
    if (command === 'pause' && (mode === 'running' || mode === 'paused')) {
      mode = mode === 'paused' ? 'running' : 'paused';
      show();
      schedule();
    } else if (mode === 'running' && MOVES[command] && MOVES[command] !== -direction) next = MOVES[command];
  }

  start.addEventListener('click', () => { wager.forfeit(); begin(); });
  for (const button of page.querySelectorAll('[data-snake]')) {
    button.addEventListener('click', () => action(button.dataset.snake));
  }
  window.addEventListener('keydown', (event) => {
    if (location.hash !== '#snake' || event.target.closest('input, select, textarea')) return;
    const command = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', p: 'pause', з: 'pause' }[event.key];
    if (command) { event.preventDefault(); action(command); }
  });
  window.addEventListener('hashchange', () => {
    if (location.hash !== '#snake' && mode === 'running') action('pause');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mode === 'running') action('pause');
  });
  fresh();
  mode = 'idle';
  show();
}
