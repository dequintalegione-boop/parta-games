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
const tank = (x, y, angle, health, color, team) => ({ x, y, angle, heading: angle, health, max: health,
  color, cooldown: 0, team, radius: RADIUS, spin: null, route: 0, spawn: [x, y], respawn: 0 });

function buildWaypoints(walls) {
  const columns = 29;
  const rows = 17;
  const points = Array.from({ length: columns * rows }, (_, index) => {
    const x = 40 + index % columns * 20;
    const y = 40 + Math.floor(index / columns) * 20;
    return walls.some((wall) => touches(x, y, RADIUS + 1, wall)) ? null : { x, y };
  });
  const links = points.map((point, index) => point ? [
    index % columns ? index - 1 : -1,
    index % columns < columns - 1 ? index + 1 : -1,
    index - columns, index + columns,
  ].filter((next) => {
    const target = points[next];
    return target && !walls.some((wall) => touches((point.x + target.x) / 2, (point.y + target.y) / 2, RADIUS, wall));
  }) : []);
  function nearest(position) {
    let best = Infinity;
    let result = -1;
    points.forEach((point, index) => {
      if (!point) return;
      const distance = Math.hypot(point.x - position.x, point.y - position.y);
      if (distance >= best || walls.some((wall) => touches((point.x + position.x) / 2,
        (point.y + position.y) / 2, RADIUS, wall))) return;
      best = distance;
      result = index;
    });
    return result;
  }

  return (from, to) => {
    const start = nearest(from);
    const end = nearest(to);
    if (start < 0 || end < 0 || start === end) return to;
    const seen = new Set([start]);
    const queue = [{ index: start, first: -1 }];
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const current = queue[cursor];
      for (const index of links[current.index]) {
        if (seen.has(index)) continue;
        const first = current.first < 0 ? index : current.first;
        if (index === end) return points[first];
        seen.add(index);
        queue.push({ index, first });
      }
    }
    return to;
  };
}

export function setupTankArena() {
  const page = document.getElementById('tank-arena');
  const get = (name) => page.querySelector('#tank-' + name);
  const canvas = get('field');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const mode = get('mode');
  const match = get('match');
  const mapPicker = get('map');
  const start = get('start');
  const pause = get('pause');
  const settings = difficulty('tank', mode.parentElement);
  let strength;
  const held = new Map();
  let player, partner, enemies, tanks, flag, captures, findWaypoint, map, walls, shots, particles, pointer, request, previous;
  let state = 'idle';
  let wins = 0;
  const wager = setupLocalWager('tank-arena', { start: begin, goal: 'Выиграйте бой, чтобы получить двойную ставку.' });

  function reset() {
    held.clear();
    strength = settings.level();
    map = MAPS[mapPicker.value];
    walls = [...BORDERS, ...map.walls];
    const type = match.value;
    player = tank(52, 200, 0, 3, '#77dbb5', 0);
    partner = type === 'team' ? tank(52, 302, 0, 3, '#88bdeb', 0) : null;
    const locations = type === 'swarm' ? [[588, 62], [588, 148], [588, 239], [588, 340]]
      : type === 'team' ? [[588, 105], [588, 300]] : [[588, 200]];
    enemies = locations.map(([x, y], index) => tank(x, y, Math.PI,
      type === 'boss' ? 13 : type === 'swarm' ? 2 : 3, ['#ffb483', '#e58a93', '#e6cb81', '#b6a2dc'][index], 1));
    if (type === 'boss') enemies[0].radius = 28;
    tanks = [player, ...(partner ? [partner] : []), ...enemies];
    captures = [0, 0];
    const center = [[320, 200], [320, 168], [373, 200], [320, 270]].find(([x, y]) =>
      walls.every((wall) => !touches(x, y, RADIUS + 5, wall))) ?? [398, 200];
    flag = type === 'flag' ? { x: center[0], y: center[1], center, carried: null } : null;
    findWaypoint = flag ? buildWaypoints(walls) : null;
    shots = [];
    particles = [];
    pointer = null;
  }

  function show(message) {
    const damage = enemies.reduce((sum, item) => sum + item.health, 0);
    get('score').textContent = 'Прочность ' + player.health + ' / ' + player.max +
      (partner ? ' · Напарник ' + partner.health + ' / ' + partner.max : '') +
      (flag ? ' · Флаги ' + captures.join(' : ') : ' · Соперники ' + damage + ' / ' + enemies.reduce((sum, item) => sum + item.max, 0)) +
      ' · Победы за сеанс ' + wins;
    if (message) get('status').textContent = message;
    start.textContent = state === 'idle' ? 'Начать' : 'Новая игра';
    pause.disabled = state !== 'running' && state !== 'paused';
    pause.textContent = state === 'paused' ? 'Продолжить' : 'Пауза';
  }

  function configure() {
    get('spin-controls').hidden = mode.value === 'manual';
    get('manual-controls').hidden = mode.value !== 'manual';
    get('partner-controls').hidden = match.value !== 'team';
    for (const button of get('partner-controls').querySelectorAll('button')) {
      button.hidden = mode.value === 'spin' ? button.dataset.tankAction !== 'spin:2' : button.dataset.tankAction === 'spin:2';
    }
    get('help').textContent = mode.value === 'spin'
      ? 'Танк вращается сам. Короткое нажатие стреляет. Удержание одновременно двигает танк и даёт очередь выстрелов.'
      : 'V, A, S, D или стрелки перемещают танк. Мышь направляет башню, щелчок или пробел стреляет. На телефоне используйте стрелки и «Огонь».';
    if (match.value === 'team') get('help').textContent += mode.value === 'spin'
      ? ' На одном экране первый игрок использует пробел, напарник — Enter.'
      : ' На одном экране первый игрок использует WASD и пробел, напарник — стрелки и Enter.';
    if (match.value === 'flag') get('help').textContent += ' Заберите флаг в центре и отвезите на свою базу. Побеждает команда, доставившая два флага.';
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
    show(match.value === 'duel' ? 'Дуэль идёт.' : 'Бой идёт.');
    request = requestAnimationFrame(frame);
  }

  function suspend() {
    held.clear();
    for (const item of tanks) item.spin = null;
    if (state !== 'running') return;
    cancelAnimationFrame(request);
    state = 'paused';
    show('Пауза.');
  }

  function move(item, dx, dy) {
    const canMove = (x, y) => tanks.every((other) => other === item || !other.health ||
      Math.hypot(x - other.x, y - other.y) > item.radius + other.radius) &&
      !walls.some((wall) => touches(x, y, item.radius, wall));
    if (canMove(item.x + dx, item.y)) item.x += dx;
    if (canMove(item.x, item.y + dy)) item.y += dy;
  }

  function fire(owner, speed, delay, offsets = [0]) {
    if (owner.cooldown || !owner.health) return;
    for (const offset of offsets) {
      const dx = Math.cos(owner.angle + offset);
      const dy = Math.sin(owner.angle + offset);
      shots.push({ x: owner.x + dx * (owner.radius - 1), y: owner.y + dy * (owner.radius - 1), dx, dy, speed, owner });
    }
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

  function steer(item, suffix, now, dt) {
    if (!item?.health) return;
    if (mode.value === 'spin') {
      if (item.spin === null) item.angle += 2.5 * dt;
      else if (now - item.spin >= HOLD) {
        move(item, Math.cos(item.angle) * 142 * dt, Math.sin(item.angle) * 142 * dt);
        fire(item, 355, .48);
      }
      item.heading = item.angle;
      return;
    }
    const active = (action) => [...held.values()].includes(action + suffix);
    const dx = Number(active('right')) - Number(active('left'));
    const dy = Number(active('down')) - Number(active('up'));
    if (dx || dy) {
      item.heading = Math.atan2(dy, dx);
      const speed = 147 * dt / Math.hypot(dx, dy);
      move(item, dx * speed, dy * speed);
    }
    item.angle = item === player && pointer ? Math.atan2(pointer.y - item.y, pointer.x - item.x) : item.heading;
  }

  function bot(item, dt) {
    const targets = [player, partner].filter((target) => target?.health);
    const range = ({ x, y }) => Math.hypot(x - item.x, y - item.y);
    const aim = ({ x, y }) => Math.atan2(y - item.y, x - item.x);
    const target = targets.reduce((nearest, human) => !nearest || range(human) < range(nearest) ? human : nearest, null);
    if (!target) return;
    const direction = aim(target);
    const clear = Array.from({ length: Math.floor(range(target) / 9) }, (_, index) => (index + 1) * 9)
      .every((distance) => !walls.some((wall) => touches(item.x + Math.cos(direction) * distance,
        item.y + Math.sin(direction) * distance, 4, wall)));
    const big = item.radius > RADIUS;
    item.angle = direction;
    if (big) {
      fire(item, 230, [2.4, 1.8, 1.4][strength], Array.from({ length: 10 }, (_, index) => index * Math.PI / 5));
    } else if (clear && !item.cooldown) {
      item.angle += (Math.random() - .5) * [.48, 0, .06][strength];
      fire(item, [170, 240, 315][strength], [2.4, 1.5, 1.04][strength]);
    }
    const objective = flag?.carried === item ? { x: 588, y: 200 } : flag && !flag.carried ? flag : target;
    if (flag) {
      item.repath = (item.repath ?? 0) - dt;
      if (!item.waypoint || range(item.waypoint) < 10 || item.repath <= 0) {
        item.waypoint = findWaypoint(item, objective);
        item.repath = .24;
      }
      item.heading = aim(item.waypoint);
      const pace = Math.min(range(item.waypoint), [68, 87, 107][strength] * dt);
      move(item, Math.cos(item.heading) * pace, Math.sin(item.heading) * pace);
      return;
    }
    if (range(target) < (big ? 145 : 119) && clear) return;
    const headings = [0, -.62, .62, -1.32, 1.32, -2.04, 2.04, Math.PI];
    if (!clear && Math.abs(item.route) > .6) headings.unshift(item.route);
    for (const turn of headings) {
      const heading = aim(objective) + turn;
      const x = Math.cos(heading);
      const y = Math.sin(heading);
      if (walls.some((wall) => touches(item.x + x * 25, item.y + y * 25, item.radius, wall))) continue;
      item.route = turn;
      item.heading = heading;
      const pace = (big ? 49 : [60, 77, 97][strength]) * dt;
      move(item, x * pace, y * pace);
      break;
    }
  }

  function finish(result) {
    state = 'over';
    held.clear();
    for (const item of tanks) item.spin = null;
    if (result === 'win') wins++;
    show({ win: 'Вы победили!', loss: 'Победил соперник.', draw: 'Ничья.' }[result]);
    void recordGame({ game: 'tank-arena', result, ...wager.finish(result) });
  }

  function step(now, dt) {
    for (const item of tanks) {
      item.cooldown = Math.max(0, item.cooldown - dt);
      if (flag && !item.health && now >= item.respawn) {
        [item.x, item.y] = item.spawn;
        item.health = item.max;
        item.waypoint = null;
        show();
      }
    }
    steer(player, '', now, dt);
    steer(partner, ':2', now, dt);
    for (const item of enemies) if (item.health) bot(item, dt);
    shots = shots.filter((shot) => {
      shot.x += shot.dx * shot.speed * dt;
      shot.y += shot.dy * shot.speed * dt;
      if (walls.some((wall) => touches(shot.x, shot.y, 3, wall))) {
        particles.push({ x: shot.x, y: shot.y, life: .22, color: map.trim });
        return false;
      }
      const target = tanks.find((item) => item.health && item.team !== shot.owner.team &&
        Math.hypot(item.x - shot.x, item.y - shot.y) <= item.radius + 3);
      if (!target) return true;
      if (--target.health === 0) {
        target.respawn = now + 2400;
        if (flag?.carried === target) flag.carried = null;
      }
      particles.push({ x: shot.x, y: shot.y, life: .3, color: target.color });
      show();
      return false;
    });
    particles = particles.filter((particle) => (particle.life -= dt) > 0);
    if (flag) {
      flag.carried ??= tanks.find((item) => item.health && Math.hypot(item.x - flag.x, item.y - flag.y) < item.radius + 9);
      if (!flag.carried) return;
      const { x, y, team } = flag.carried;
      flag.x = x;
      flag.y = y;
      if (Math.hypot(x - (team ? 588 : 52), y - 200) > 35) return;
      if (++captures[team] === 2) { finish(team ? 'loss' : 'win'); return; }
      flag.carried = null;
      [flag.x, flag.y] = flag.center;
      show();
    } else {
      const humans = player.health || partner?.health;
      const bots = enemies.some((item) => item.health);
      if (!humans || !bots) finish(humans ? 'win' : bots ? 'loss' : 'draw');
    }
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
    ctx.scale(item.radius / RADIUS, item.radius / RADIUS);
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
    const width = item.radius * 1.7;
    box(item.x - width / 2, item.y - item.radius - 13, width, 4, 2, '#121e28');
    box(item.x - width / 2, item.y - item.radius - 13, width * item.health / item.max, 4, 2, item.color);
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
    if (flag) {
      ctx.lineWidth = 3;
      for (const [x, color] of [[52, player.color], [588, enemies[0].color]]) {
        ctx.strokeStyle = color;
        ctx.beginPath();
        ctx.arc(x, 200, 28, 0, Math.PI * 2);
        ctx.stroke();
      }
      box(flag.x - 12, flag.y - 16, 3, 20, 1, '#fff0cc');
      box(flag.x - 9, flag.y - 15, 17, 9, 2, '#fbe386');
    }
    for (const item of tanks) if (item.health) drawTank(item);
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
    const item = action.endsWith(':2') ? partner : player;
    if (!item?.health) return;
    held.set(key, action);
    if (action.startsWith('fire')) fire(item, 355, .25);
    if (action.startsWith('spin') && item.spin === null) item.spin = performance.now();
  }

  function release(key, cancelled = false) {
    const action = held.get(key);
    held.delete(key);
    if (!action?.startsWith('spin') || [...held.values()].includes(action)) return;
    const item = action.endsWith(':2') ? partner : player;
    if (!item) return;
    if (!cancelled && item.spin !== null && performance.now() - item.spin < HOLD) fire(item, 355, .25);
    item.spin = null;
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
    const second = partner && (event.code === 'Enter' || event.code.startsWith('Arrow'));
    const action = mode.value === 'spin' ? event.code === 'Space' ? 'spin' : event.code === 'Enter' && partner ? 'spin:2' : ''
      : second ? event.code === 'Enter' ? 'fire:2' : KEYS[event.code] + ':2'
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
  for (const picker of [mode, match, mapPicker, settings.select]) {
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
