import { difficulty, computerChallenge, pick, scoreResult } from './difficulty.js';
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
  const level = difficulty('snake', start);
  const challenge = computerChallenge(level.select.parentElement);
  let body, food, direction, next, timer, mode, score, rival, strength;
  let best = read('snake-best') ?? 0;
  const wager = setupLocalWager('snake', { start: begin, goal: 'Соберите хотя бы 10 ягод за игру, чтобы получить двойную ставку.' });

  function placeFood(snake = body) {
    const free = Array.from({ length: SIDE * SIDE }, (_, index) => index).filter((index) => !snake.includes(index));
    return free.length ? free[randomInt(free.length)] : -1;
  }

  function show() {
    const grass = ctx.createLinearGradient(0, 0, canvas.width, canvas.height);
    grass.addColorStop(0, '#dbeec4');
    grass.addColorStop(1, '#a6cd9d');
    ctx.fillStyle = grass;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    for (let row = 0; row < SIDE; row++) {
      for (let column = 0; column < SIDE; column++) {
        const x = column * CELL;
        const y = row * CELL;
        if ((row + column) % 2) {
          ctx.fillStyle = '#32644518';
          ctx.fillRect(x, y, CELL, CELL);
        }
        if ((row * 13 + column * 7) % 17 < 3) {
          ctx.strokeStyle = '#386c423c';
          ctx.beginPath();
          ctx.moveTo(x + 6, y + 15);
          ctx.lineTo(x + 8, y + 10);
          ctx.lineTo(x + 10, y + 15);
          ctx.stroke();
        }
      }
    }
    const position = (index) => [index % SIDE * CELL + CELL / 2, Math.floor(index / SIDE) * CELL + CELL / 2];
    function dot(x, y, size, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    function trail(color, width, offset) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.lineCap = ctx.lineJoin = 'round';
      ctx.beginPath();
      for (const [index, cell] of body.entries()) {
        const [x, y] = position(cell);
        if (!index) ctx.moveTo(x, y + offset);
        else ctx.lineTo(x, y + offset);
      }
      ctx.stroke();
    }
    trail('#1c4d324d', 19, 3);
    trail('#245641', 19, 0);
    trail('#469267', 15, -1);
    trail('#7ab487', 5, -4);
    if (food >= 0) {
      const [x, y] = position(food);
      dot(x, y + 4, 8, '#5e3a3344');
      dot(x, y + 1, 8, '#b04451');
      dot(x - 2, y - 2, 4, '#e47879');
      dot(x - 3, y - 3, 1.6, '#ffd2ae');
      ctx.fillStyle = '#376c3f';
      ctx.beginPath();
      ctx.ellipse(x + 3, y - 7, 5, 2.5, -.6, 0, Math.PI * 2);
      ctx.fill();
    }
    const [headX, headY] = position(body[0]);
    ctx.save();
    ctx.translate(headX, headY);
    ctx.rotate({ [MOVES.right]: 0, [MOVES.down]: Math.PI / 2, [MOVES.left]: Math.PI, [MOVES.up]: -Math.PI / 2 }[direction]);
    dot(0, 0, 10.5, '#245641');
    dot(1, 0, 8.5, '#57a476');
    for (const y of [-4, 4]) {
      dot(4, y, 2, '#fff3c9');
      dot(4.7, y, 1, '#183a2c');
    }
    ctx.restore();
    const status = mode === 'paused' ? 'Пауза · ' : mode === 'over' ? 'Игра окончена · ' : '';
    message.textContent = status + 'Ягоды: ' + score + ' · Рекорд: ' + best;
    if (rival) message.textContent += ' · Компьютер: ' + rival.score + (rival.alive ? '' : ' (финиш)');
    if (rival && mode === 'over') message.textContent += ' · ' + scoreResult(score, rival.score);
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
    strength = level.level();
    rival = challenge.checked ? { body: [...body], food, direction, score: 0, alive: true } : null;
  }

  function finish() {
    mode = 'over';
    if (score > best) { best = score; save('snake-best', best); }
    void recordGame({ game: 'snake', result: 'end', detail: score, ...wager.finish(score >= 10 ? 'win' : 'loss') });
    show();
  }

  function blocked(snake, move, berry) {
    const head = snake[0];
    const target = head + move;
    return target < 0 || target >= SIDE * SIDE ||
      (Math.abs(move) === 1 && Math.floor(head / SIDE) !== Math.floor(target / SIDE)) ||
      (target === berry ? snake : snake.slice(0, -1)).includes(target);
  }

  function computerTick() {
    if (!rival?.alive) return;
    const { body, food, direction } = rival;
    const options = Object.values(MOVES).filter((move) => move !== -direction && !blocked(body, move, food));
    if (!options.length) { rival.alive = false; return; }
    const metric = (move) => {
      const position = body[0] + move;
      const distance = Math.abs(position % SIDE - food % SIDE) +
        Math.abs(Math.floor(position / SIDE) - Math.floor(food / SIDE));
      if (strength < 2) return distance;
      const projected = [position, ...body.slice(0, position === food ? undefined : -1)];
      const room = Object.values(MOVES).filter((next) => !blocked(projected, next, food)).length;
      return distance + (room < 2 ? 10 : 0);
    };
    const best = Math.min(...options.map(metric));
    const move = pick(strength ? options.filter((option) => metric(option) === best) : options);
    const target = body[0] + move;
    rival.direction = move;
    body.unshift(target);
    if (target === food) {
      rival.score++;
      rival.food = placeFood(body);
      if (rival.food < 0) rival.alive = false;
    } else body.pop();
  }

  function tick() {
    direction = next;
    const head = body[0];
    const target = head + direction;
    const eating = target === food;
    computerTick();
    if (blocked(body, direction, food)) {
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
    if (mode === 'running') timer = setTimeout(tick, Math.max(75, [295, 235, 185][strength] - score * 7));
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
  let swipe;
  canvas.addEventListener('pointerdown', (event) => {
    if (event.pointerType === 'mouse') return;
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
    canvas.setPointerCapture(event.pointerId);
  });
  canvas.addEventListener('pointermove', (event) => {
    if (swipe?.id !== event.pointerId) return;
    const dx = event.clientX - swipe.x;
    const dy = event.clientY - swipe.y;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 14) return;
    action(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    swipe = { id: event.pointerId, x: event.clientX, y: event.clientY };
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (event) => { if (swipe?.id === event.pointerId) swipe = null; });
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
