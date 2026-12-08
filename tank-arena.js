import { difficulty } from './difficulty.js';
import { setupLocalWager } from './local-wager.js';
import { recordGame } from './profile.js';

const WIDTH = 640;
const HEIGHT = 400;
const RADIUS = 15;
const HOLD = 180;
const KEYS = {
  KeyV: 'up', KeyW: 'up', KeyA: 'left', KeyS: 'down', KeyD: 'right',
  ArrowUp: 'up', ArrowLeft: 'left', ArrowDown: 'down', ArrowRight: 'right',
};
const MAPS = {
  yard: {
    floor: '#213e39', grid: '#2a4a43', wall: '#76a093', trim: '#a5bfb0',
    walls: [[117, 70, 32, 113], [117, 249, 106, 29], [255, 110, 125, 29],
      [288, 246, 30, 104], [423, 179, 30, 106], [502, 91, 61, 30], [501, 308, 65, 30]],
  },
  maze: {
    floor: '#30354e', grid: '#3a4160', wall: '#827fa5', trim: '#adaccf',
    walls: [[84, 83, 171, 27], [228, 110, 27, 86], [123, 191, 27, 109],
      [123, 300, 137, 27], [308, 37, 27, 106], [389, 127, 134, 27],
      [316, 237, 27, 123], [343, 237, 179, 27], [515, 264, 27, 73]],
  },
  crossing: {
    floor: '#493b35', grid: '#56483e', wall: '#a08067', trim: '#c4aa8d',
    walls: [[278, 18, 83, 88], [278, 166, 83, 68], [278, 294, 83, 88],
      [106, 118, 100, 26], [159, 266, 26, 73], [434, 255, 100, 26], [455, 61, 26, 73]],
  },
};
const BORDERS = [[0, 0, WIDTH, 18], [0, HEIGHT - 18, WIDTH, 18],
  [0, 18, 19, HEIGHT - 36], [WIDTH - 19, 18, 19, HEIGHT - 36]];
const clamp = (number, low, high) => Math.min(high, Math.max(low, number));
const touches = (x, y, radius, [left, top, width, height]) =>
  Math.hypot(x - clamp(x, left, left + width), y - clamp(y, top, top + height)) < radius;
const tank = (x, y, angle, health, color) => ({ x, y, angle, heading: angle, health, color, cooldown: 0 });

export function setupTankArena() {
  const page = document.getElementById('tank-arena');
  const get = (name) => page.querySelector('#tank-' + name);
  const canvas = get('field');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const mode = get('mode');
  const mapPicker = get('map');
  const start = get('start');
  const pause = get('pause');
  const settings = difficulty('tank', mode.parentElement);
  let strength;
  const held = new Map();
  let player, rival, map, walls, shots, particles, pointer, request, previous;
  let state = 'idle';
  let lastBotTurn = 0;
  let spinStarted = null;
  let wins = 0;
  const wager = setupLocalWager('tank-arena', { start: begin, goal: 'Выиграйте дуэль, чтобы получить двойную ставку.' });

  function reset() {
    held.clear();
    spinStarted = null;
    strength = settings.level();
    map = MAPS[mapPicker.value];
    walls = [...BORDERS, ...map.walls];
    player = tank(52, 200, 0, 3, '#77dbb5');
    rival = tank(588, 200, Math.PI, 3, '#ffb483');
    shots = [];
    particles = [];
    pointer = null;
    lastBotTurn = 0;
  }

  function show(message) {
    get('score').textContent = 'Прочность ' + player.health + ' / 3 · Соперник ' + rival.health + ' / 3 · Победы за сеанс ' + wins;
    if (message) get('status').textContent = message;
    start.textContent = state === 'idle' ? 'Начать' : 'Новая игра';
    pause.disabled = state !== 'running' && state !== 'paused';
    pause.textContent = state === 'paused' ? 'Продолжить' : 'Пауза';
  }

  function configure() {
    get('spin-controls').hidden = mode.value === 'manual';
    get('manual-controls').hidden = mode.value !== 'manual';
    get('help').textContent = mode.value === 'spin'
      ? 'Танк крутится сам. Быстро нажмите пробел, кнопку под полем или арену для выстрела. Удерживайте, чтобы ехать вперёд.'
      : 'V, A, S, D или стрелки перемещают танк. Мышь направляет башню, щелчок или пробел стреляет. На телефоне используйте стрелки и «Огонь».';
  }

  function begin() {
    cancelAnimationFrame(request);
    reset();
    canvas.focus({ preventScroll: true });
    resume();
  }

  function resume() {
    state = 'running';
    previous = 0;
    show('Дуэль идёт.');
    request = requestAnimationFrame(frame);
  }

  function suspend() {
    held.clear();
    spinStarted = null;
    if (state !== 'running') return;
    cancelAnimationFrame(request);
    state = 'paused';
    show('Пауза.');
  }

  function move(item, x, y, other) {
    const canMove = (x, y) => Math.hypot(x - other.x, y - other.y) > RADIUS * 2 &&
      !walls.some((wall) => touches(x, y, RADIUS, wall));
    if (canMove(item.x + x, item.y)) item.x += x;
    if (canMove(item.x, item.y + y)) item.y += y;
  }

  function fire(owner, speed, delay) {
    if (owner.cooldown) return;
    const dx = Math.cos(owner.angle);
    const dy = Math.sin(owner.angle);
    shots.push({ x: owner.x + dx * 14, y: owner.y + dy * 14, dx, dy, speed, owner });
    owner.cooldown = delay;
  }

  function aimAt(event) {
    const bounds = canvas.getBoundingClientRect();
    pointer = {
      x: (event.clientX - bounds.left) * WIDTH / bounds.width,
      y: (event.clientY - bounds.top) * HEIGHT / bounds.height,
    };
    player.angle = Math.atan2(pointer.y - player.y, pointer.x - player.x);
  }

  function step(now, dt) {
    player.cooldown = Math.max(0, player.cooldown - dt);
    rival.cooldown = Math.max(0, rival.cooldown - dt);
    if (mode.value === 'spin') {
      if (spinStarted !== null) {
        if (now - spinStarted >= HOLD) {
          move(player, Math.cos(player.angle) * 142 * dt, Math.sin(player.angle) * 142 * dt, rival);
        }
      } else player.angle += 2.5 * dt;
      player.heading = player.angle;
    } else {
      const active = (action) => [...held.values()].includes(action);
      const dx = Number(active('right')) - Number(active('left'));
      const dy = Number(active('down')) - Number(active('up'));
      if (dx || dy) {
        player.heading = Math.atan2(dy, dx);
        const speed = 147 * dt / Math.hypot(dx, dy);
        move(player, dx * speed, dy * speed, rival);
      }
      player.angle = pointer ? Math.atan2(pointer.y - player.y, pointer.x - player.x) : player.heading;
    }

    rival.angle = Math.atan2(player.y - rival.y, player.x - rival.x);
    const distance = Math.hypot(rival.x - player.x, rival.y - player.y);
    const clear = Array.from({ length: Math.ceil(distance / 9) }, (_, index) => (index + 1) * 9)
      .every((range) => !walls.some((wall) => touches(rival.x + Math.cos(rival.angle) * range,
        rival.y + Math.sin(rival.angle) * range, 5, wall)));
    if (clear && !rival.cooldown) {
      rival.angle += (Math.random() - .5) * [.48, 0, .06][strength];
      fire(rival, [170, 240, 315][strength], [2.4, 1.5, 1.04][strength]);
    }
    if (distance > 120 || !clear) {
      const headings = [0, -.62, .62, -1.32, 1.32, -2.04, 2.04, Math.PI];
      if (!clear && Math.abs(lastBotTurn) > .6) headings.unshift(lastBotTurn);
      for (const turn of headings) {
        const heading = rival.angle + turn;
        const x = Math.cos(heading);
        const y = Math.sin(heading);
        if (walls.some((wall) => touches(rival.x + x * 25, rival.y + y * 25, RADIUS, wall))) continue;
        lastBotTurn = turn;
        rival.heading = heading;
        move(rival, x * [60, 77, 97][strength] * dt, y * [60, 77, 97][strength] * dt, player);
        break;
      }
    }

    shots = shots.filter((shot) => {
      shot.x += shot.dx * shot.speed * dt;
      shot.y += shot.dy * shot.speed * dt;
      if (walls.some((wall) => touches(shot.x, shot.y, 3, wall))) {
        particles.push({ x: shot.x, y: shot.y, life: .22, color: map.trim });
        return false;
      }
      const target = shot.owner === player ? rival : player;
      if (Math.hypot(target.x - shot.x, target.y - shot.y) > RADIUS + 3) return true;
      if (target.health) target.health--;
      particles.push({ x: shot.x, y: shot.y, life: .3, color: target.color });
      show();
      return false;
    });
    particles = particles.filter((particle) => (particle.life -= dt) > 0);
    if (player.health && rival.health) return;
    state = 'over';
    held.clear();
    spinStarted = null;
    const result = player.health ? 'win' : rival.health ? 'loss' : 'draw';
    if (result === 'win') wins++;
    show({ win: 'Вы победили!', loss: 'Победил соперник.', draw: 'Ничья.' }[result]);
    void recordGame({ game: 'tank-arena', result, ...wager.finish(result) });
  }

  function frame(now) {
    const elapsed = previous ? Math.min((now - previous) / 1000, .05) : 0;
    previous = now;
    const steps = Math.max(1, Math.ceil(elapsed * 120));
    for (let i = 0; i < steps && state === 'running'; i++) step(now, elapsed / steps);
    paint();
    if (state === 'running') request = requestAnimationFrame(frame);
  }

  function box(x, y, width, height, radius, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, width, height, radius);
    else ctx.rect(x, y, width, height);
    ctx.fill();
  }

  function drawTank(item) {
    ctx.save();
    ctx.translate(item.x, item.y);
    ctx.rotate(item.heading);
    box(-18, -15, 36, 31, 7, '#13262d');
    box(-16, -14, 32, 7, 3, '#18232b');
    box(-16, 7, 32, 7, 3, '#18232b');
    for (const y of [-12, 9]) for (let x = -12; x < 15; x += 6) box(x, y, 2, 4, 1, '#60716d');
    box(-13, -9, 26, 18, 5, item.color);
    box(-11, -7, 20, 2, 1, '#ffffff70');
    ctx.rotate(item.angle - item.heading);
    box(1, -3, 21, 6, 3, item.color);
    box(18, -4, 6, 8, 2, '#fff0cc');
    box(-8, -8, 16, 16, 6, '#23383b');
    box(-4, -4, 8, 8, 3, item.color);
    ctx.restore();
    for (let i = 0; i < 3; i++) box(item.x - 12 + i * 9, item.y - 27, 6, 3, 1, i < item.health ? item.color : '#121e28');
  }

  function paint() {
    ctx.fillStyle = map.floor;
    ctx.fillRect(0, 0, WIDTH, HEIGHT);
    ctx.fillStyle = map.grid;
    for (let x = 25; x < WIDTH; x += 20) ctx.fillRect(x, 0, 1, HEIGHT);
    for (let y = 25; y < HEIGHT; y += 20) ctx.fillRect(0, y, WIDTH, 1);
    ctx.strokeStyle = map.trim + '74';
    ctx.lineWidth = 2;
    ctx.setLineDash([6, 8]);
    ctx.strokeRect(26, 26, WIDTH - 52, HEIGHT - 52);
    ctx.setLineDash([]);
    for (const [x, y, width, height] of walls) {
      box(x, y + 4, width, height, 5, '#141d2899');
      box(x, y, width, height - 4, 5, map.wall);
      box(x + 4, y + 3, width - 8, 2, 1, map.trim);
      for (let offset = 11; offset < width - 8; offset += 24) box(x + offset, y + height - 11, 3, 3, 1, map.trim);
    }
    for (const item of [player, rival]) if (item.health) drawTank(item);
    for (const shot of shots) box(shot.x - 3, shot.y - 3, 6, 6, 3, shot.owner.color);
    for (const particle of particles) {
      ctx.globalAlpha = particle.life * 3;
      ctx.strokeStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, (1 - particle.life) * 15, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  function press(key, action) {
    if (state !== 'running' || held.has(key)) return;
    held.set(key, action);
    if (action === 'fire') fire(player, 355, .25);
    if (action === 'spin' && spinStarted === null) spinStarted = performance.now();
  }

  function release(key, cancelled = false) {
    const action = held.get(key);
    held.delete(key);
    if (action !== 'spin' || [...held.values()].includes('spin')) return;
    if (!cancelled && spinStarted !== null && performance.now() - spinStarted < HOLD) fire(player, 355, .25);
    spinStarted = null;
  }

  function bindPointer(element, actionForEvent) {
    element.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || state !== 'running') return;
      event.preventDefault();
      canvas.focus({ preventScroll: true });
      element.setPointerCapture(event.pointerId);
      press(event.pointerId, actionForEvent(event));
    });
    element.addEventListener('pointerup', (event) => release(event.pointerId));
    for (const type of ['pointercancel', 'lostpointercapture']) {
      element.addEventListener(type, (event) => release(event.pointerId, true));
    }
  }

  for (const button of page.querySelectorAll('[data-tank-action]')) {
    const action = button.dataset.tankAction;
    bindPointer(button, () => action);
    button.addEventListener('click', (event) => {
      if (!event.detail) {
        press(button, action);
        release(button);
      }
    });
  }
  bindPointer(canvas, (event) => {
    if (mode.value === 'spin') return 'spin';
    if (event.pointerType === 'mouse') aimAt(event);
    return 'fire';
  });
  canvas.addEventListener('pointermove', (event) => {
    if (mode.value === 'manual' && state === 'running' && event.pointerType === 'mouse') aimAt(event);
  });
  window.addEventListener('keydown', (event) => {
    if (page.hidden || state !== 'running' || event.ctrlKey || event.altKey || event.metaKey ||
        event.target.closest('input, textarea, select, dialog')) return;
    if (event.code === 'Space' && event.target.closest('button, a')) return;
    const action = mode.value === 'spin' ? event.code === 'Space' && 'spin'
      : event.code === 'Space' ? 'fire' : KEYS[event.code];
    if (!action) return;
    event.preventDefault();
    if (!event.repeat) press(event.code, action);
  });
  window.addEventListener('keyup', (event) => release(event.code));
  window.addEventListener('blur', suspend);
  window.addEventListener('hashchange', () => { if (location.hash !== '#tank-arena') suspend(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); });
  pause.addEventListener('click', () => {
    if (state === 'running') suspend();
    else if (state === 'paused') {
      canvas.focus({ preventScroll: true });
      resume();
    }
  });
  start.addEventListener('click', () => { wager.forfeit(); begin(); });
  for (const picker of [mode, mapPicker, settings.select]) {
    picker.addEventListener('change', () => {
      wager.forfeit();
      cancelAnimationFrame(request);
      state = 'idle';
      configure();
      reset();
      paint();
      show('Готово к старту.');
    });
  }
  configure();
  reset();
  paint();
  show('Готово к старту.');
}
