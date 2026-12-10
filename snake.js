import { difficulty } from './difficulty.js';
import { randomInt } from './chance.js';
import { setupLocalWager } from './local-wager.js';
import { recordGame } from './profile.js';
import { read, save } from './storage.js';

const SIDE = 18;
const CELL = 22;
const BOARD = SIDE * CELL;
const MOVES = { up: -SIDE, down: SIDE, left: -1, right: 1 };
const ANGLES = { [MOVES.right]: 0, [MOVES.down]: Math.PI / 2, [MOVES.left]: Math.PI, [MOVES.up]: -Math.PI / 2 };
const position = (index) => [index % SIDE * CELL + CELL / 2, Math.floor(index / SIDE) * CELL + CELL / 2];

function adjacent(from, to) {
  return to.map((value, axis) => {
    const distance = value - from[axis];
    return value - Math.round(distance / BOARD) * BOARD;
  });
}

function between(from, to, progress) {
  return from.map((value, axis) => value + (to[axis] - value) * progress);
}

export function setupSnake() {
  const page = document.getElementById('snake');
  const canvas = document.getElementById('snake-field');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const message = document.getElementById('snake-status');
  const start = document.getElementById('new-snake');
  const pause = document.getElementById('snake-pause');
  const level = difficulty('snake', start);
  const edges = document.getElementById('snake-edges');
  let body, food, direction, step, mode, score, strength, wrap;
  let frame, lastFrame, elapsed = 0;
  const turns = [];
  let best = read('snake-best') ?? 0;
  const wager = setupLocalWager('snake', { start: begin, goal: 'Соберите хотя бы 10 ягод за игру, чтобы получить двойную ставку' });

  function placeFood(snake = body) {
    const free = Array.from({ length: SIDE * SIDE }, (_, index) => index).filter((index) => !snake.includes(index));
    return free.length ? free[randomInt(free.length)] : -1;
  }

  function drawBackground() {
    const background = document.createElement('canvas');
    background.width = background.height = BOARD;
    const ctx = background.getContext('2d');
    const grass = ctx.createLinearGradient(0, 0, BOARD, BOARD);
    grass.addColorStop(0, '#dbeec4');
    grass.addColorStop(1, '#a6cd9d');
    ctx.fillStyle = grass;
    ctx.fillRect(0, 0, BOARD, BOARD);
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
    return background;
  }

  const background = drawBackground();

  function pointsAt(progress) {
    const points = [position(body[0])];
    for (const cell of body.slice(1)) points.push(adjacent(points.at(-1), position(cell)));
    if (!progress) return points;
    if (!step.eating) {
      const tail = points.pop();
      points.push(between(tail, points.at(-1), progress));
    }
    const head = points[0];
    points.unshift(between(head, adjacent(head, position(step.target)), progress));
    return points;
  }

  function draw() {
    ctx.drawImage(background, 0, 0);
    const progress = step && !step.blocked ? elapsed / step.duration : 0;
    const points = pointsAt(progress);
    const xs = points.map(([x]) => x);
    const ys = points.map(([, y]) => y);
    const firstTile = (coordinates) => -Math.floor((Math.max(...coordinates) + 15) / BOARD);
    const lastTile = (coordinates) => -Math.floor((Math.min(...coordinates) - 15) / BOARD);
    const left = wrap ? firstTile(xs) : 0;
    const right = wrap ? lastTile(xs) : 0;
    const top = wrap ? firstTile(ys) : 0;
    const bottom = wrap ? lastTile(ys) : 0;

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
      for (let tileY = top; tileY <= bottom; tileY++) {
        for (let tileX = left; tileX <= right; tileX++) {
          for (const [index, [x, y]] of points.entries()) {
            if (index) ctx.lineTo(x + tileX * BOARD, y + tileY * BOARD + offset);
            else ctx.moveTo(x + tileX * BOARD, y + tileY * BOARD + offset);
          }
        }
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
    const [headX, headY] = points[0];
    const angle = ANGLES[direction];
    const turn = ((ANGLES[step?.move ?? direction] - angle + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
    for (let tileY = top; tileY <= bottom; tileY++) {
      for (let tileX = left; tileX <= right; tileX++) {
        ctx.save();
        ctx.translate(headX + tileX * BOARD, headY + tileY * BOARD);
        ctx.rotate(angle + turn * Math.min(1, progress * 3));
        dot(0, 0, 10.5, '#245641');
        dot(1, 0, 8.5, '#57a476');
        for (const y of [-4, 4]) {
          dot(4, y, 2, '#fff3c9');
          dot(4.7, y, 1, '#183a2c');
        }
        ctx.restore();
      }
    }
  }

  function showStatus() {
    const status = mode === 'paused' ? 'Пауза · ' : mode === 'over' ? 'Игра окончена · ' : '';
    message.textContent = status + 'Ягоды: ' + score + ' · Рекорд: ' + best;
    pause.disabled = mode !== 'running' && mode !== 'paused';
    pause.textContent = mode === 'paused' ? 'Продолжить' : 'Пауза';
  }

  function fresh() {
    cancelAnimationFrame(frame);
    lastFrame = undefined;
    elapsed = 0;
    step = undefined;
    turns.length = 0;
    const center = 9 * SIDE + 8;
    body = [center, center - 1, center - 2];
    direction = MOVES.right;
    score = 0;
    food = placeFood();
    strength = level.level();
    wrap = edges.value === 'wrap';
  }

  function finish() {
    mode = 'over';
    step = undefined;
    if (score > best) { best = score; save('snake-best', best); }
    void recordGame({ game: 'snake', result: 'end', detail: score, ...wager.finish(score >= 10 ? 'win' : 'loss') });
    showStatus();
  }

  function targetCell(head, move) {
    if (!wrap) return head + move;
    if (Math.abs(move) === SIDE) return (head + move + SIDE * SIDE) % (SIDE * SIDE);
    return head - head % SIDE + (head % SIDE + move + SIDE) % SIDE;
  }

  function blocked(snake, move, berry) {
    const head = snake[0];
    const target = targetCell(head, move);
    return target < 0 || target >= SIDE * SIDE ||
      (!wrap && Math.abs(move) === 1 && Math.floor(head / SIDE) !== Math.floor(target / SIDE)) ||
      (target === berry ? snake : snake.slice(0, -1)).includes(target);
  }

  function plan() {
    const move = turns.shift() ?? direction;
    const target = targetCell(body[0], move);
    return { move, target, eating: target === food, blocked: blocked(body, move, food),
      duration: Math.max(75, [295, 235, 185][strength] - score * 7) };
  }

  function tick() {
    const { move, target, eating } = step;
    if (step.blocked) { finish(); return; }
    direction = move;
    body.unshift(target);
    if (eating) {
      score++;
      food = placeFood();
      if (food < 0) { finish(); return; }
    } else body.pop();
    step = plan();
    showStatus();
  }

  function animate(now) {
    elapsed += Math.min(50, now - (lastFrame ?? now));
    lastFrame = now;
    if (elapsed >= step.duration) {
      elapsed -= step.duration;
      tick();
    }
    draw();
    if (mode === 'running') frame = requestAnimationFrame(animate);
  }

  function begin() {
    fresh();
    mode = 'running';
    step = plan();
    canvas.focus();
    draw();
    showStatus();
    frame = requestAnimationFrame(animate);
  }

  function action(command) {
    if (command === 'pause' && (mode === 'running' || mode === 'paused')) {
      mode = mode === 'paused' ? 'running' : 'paused';
      lastFrame = undefined;
      if (mode === 'paused') cancelAnimationFrame(frame);
      else frame = requestAnimationFrame(animate);
      showStatus();
    } else if (mode === 'running' && MOVES[command] && turns.length < 2) {
      const previous = turns.at(-1) ?? step.move;
      if (MOVES[command] !== previous && MOVES[command] !== -previous) turns.push(MOVES[command]);
    }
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
    const command = { KeyW: 'up', KeyA: 'left', KeyS: 'down', KeyD: 'right' }[event.code] ?? { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', p: 'pause', з: 'pause' }[event.key];
    if (command) { event.preventDefault(); if (!event.repeat || command !== 'pause') action(command); }
  });
  window.addEventListener('hashchange', () => {
    if (location.hash !== '#snake' && mode === 'running') action('pause');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && mode === 'running') action('pause');
  });
  fresh();
  mode = 'idle';
  draw();
  showStatus();
}
