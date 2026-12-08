import { setupLocalWager } from './local-wager.js';
import { recordGame } from './profile.js';
import { testMode } from './test-state.js';
import { setDiagnostic } from './diagnostics.js';

const byId = (id) => document.getElementById(id);
const RADIUS = 10;
const BUMPER = 28;
const COLORS = ['#e9ad52', '#619ccc', '#d67160', '#9575ac', '#d39562', '#75a68c', '#9d4e5e'];

export function setupBilliards() {
  const canvas = byId('billiards-field');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width, height } = canvas;
  const pockets = [BUMPER, width / 2, width - BUMPER].flatMap((x) => [BUMPER, height - BUMPER].map((y) => ({ x, y })));
  const mode = byId('billiards-mode');
  const angle = byId('billiards-angle');
  const power = byId('billiards-power');
  const hit = byId('billiards-hit');
  let balls, cue, player, scores, running, potted, scratch, end, frame, lastTime, remainder, shots;
  const wager = setupLocalWager('billiards', {
    start: reset,
    sides: () => mode.value === 'local' ? [[0, 'Игрок 1'], [1, 'Игрок 2']] : [],
    goal: 'В тренировке забейте все шары за 15 ударов. Вдвоём ставка идёт на выбранного игрока. При ничьей ставка возвращается.',
  });

  function ball(x, y, color, number) {
    return { x, y, vx: 0, vy: 0, color, number, gone: false };
  }

  function reset() {
    cancelAnimationFrame(frame);
    cue = ball(width * .24, height / 2, '#fff3d4', 0);
    balls = [cue, ...COLORS.map((color, index) => {
      const positions = [[0, 0], [1, -.5], [1, .5], [2, -1], [2, 0], [2, 1], [3, -.5]];
      return ball(width * .62 + positions[index][0] * 19, height / 2 + positions[index][1] * 22, color, index + 1);
    })];
    player = 0;
    scores = [0, 0];
    shots = 0;
    running = false;
    end = false;
    angle.value = 0;
    render();
  }

  function updateBall(item, step) {
    item.x += item.vx * step;
    item.y += item.vy * step;
    if (pockets.some(({ x, y }) => Math.hypot(item.x - x, item.y - y) < 19)) {
      item.gone = true;
      if (item === cue) scratch = true;
      else potted++;
      return;
    }
    for (const [coordinate, velocity, limit] of [['x', 'vx', width], ['y', 'vy', height]]) {
      const near = BUMPER + RADIUS;
      const far = limit - near;
      if (item[coordinate] < near || item[coordinate] > far) {
        item[coordinate] = Math.min(far, Math.max(near, item[coordinate]));
        item[velocity] *= -.82;
      }
    }
    const drag = Math.pow(.976, step * 120);
    item.vx *= drag;
    item.vy *= drag;
    if (Math.hypot(item.vx, item.vy) < 5) item.vx = item.vy = 0;
  }

  function collide(a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const distance = Math.hypot(dx, dy);
    if (distance <= 0 || distance >= 2 * RADIUS) return;
    const ux = dx / distance;
    const uy = dy / distance;
    const overlap = (2 * RADIUS - distance) / 2;
    a.x -= ux * overlap;
    a.y -= uy * overlap;
    b.x += ux * overlap;
    b.y += uy * overlap;
    const relative = (a.vx - b.vx) * ux + (a.vy - b.vy) * uy;
    if (relative <= 0) return;
    const impulse = .94 * relative;
    a.vx -= impulse * ux;
    a.vy -= impulse * uy;
    b.vx += impulse * ux;
    b.vy += impulse * uy;
  }

  function update(step) {
    const live = balls.filter(({ gone }) => !gone);
    for (const item of live) updateBall(item, step);
    live.forEach((a, index) => {
      if (!a.gone) for (const b of live.slice(index + 1)) if (!b.gone) collide(a, b);
    });
  }

  function finishShot() {
    running = false;
    scores[player] += potted;
    if (balls.slice(1).every(({ gone }) => gone)) {
      end = true;
      const result = mode.value === 'solo' ? 'end' : scores[0] === scores[1] ? 'draw' : 'win';
      const stake = wager.finish((target) => result === 'end' ? (shots <= 15 ? 'win' : 'loss') : result === 'draw'
        ? 'draw' : Number(target) === (scores[0] > scores[1] ? 0 : 1) ? 'win' : 'loss');
      void recordGame({ game: 'billiards', result, ...stake });
    } else if (mode.value === 'local' && (!potted || scratch)) player = 1 - player;
    if (!end && mode.value === 'solo' && shots === 15) wager.finish('loss');
    if (scratch) {
      cue.gone = false;
      cue.vx = cue.vy = 0;
      cue.y = height / 2;
      for (let x = BUMPER + 30; x <= width - BUMPER; x += 22) {
        if (balls.every((item) => item === cue || item.gone || Math.hypot(item.x - x, item.y - cue.y) > 22)) {
          cue.x = x;
          break;
        }
      }
    }
    render();
  }

  function tick(now) {
    if (!running) return;
    remainder += Math.min(.035, (now - lastTime) / 1000);
    lastTime = now;
    while (remainder >= 1 / 240) {
      update(1 / 240);
      remainder -= 1 / 240;
    }
    paint();
    if (balls.some((item) => !item.gone && (item.vx || item.vy))) frame = requestAnimationFrame(tick);
    else finishShot();
  }

  const direction = () => Number(angle.value) * Math.PI / 180;

  function paint() {
    ctx.fillStyle = '#533e2d';
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#47755e';
    ctx.fillRect(BUMPER, BUMPER, width - BUMPER * 2, height - BUMPER * 2);
    for (const pocket of pockets) {
      ctx.fillStyle = '#1c2520';
      ctx.beginPath();
      ctx.arc(pocket.x, pocket.y, 19, 0, Math.PI * 2);
      ctx.fill();
    }
    if (!running && !end) {
      ctx.strokeStyle = '#e9e5cf';
      ctx.setLineDash([6, 8]);
      ctx.beginPath();
      ctx.moveTo(cue.x, cue.y);
      ctx.lineTo(cue.x + Math.cos(direction()) * 75, cue.y + Math.sin(direction()) * 75);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    for (const item of balls) {
      if (item.gone) continue;
      ctx.fillStyle = item.color;
      ctx.beginPath();
      ctx.arc(item.x, item.y, RADIUS, 0, Math.PI * 2);
      ctx.fill();
      if (item.number) {
        ctx.fillStyle = '#182a22';
        ctx.font = '12px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(item.number, item.x, item.y + 4);
      }
    }
  }

  function render() {
    paint();
    const prefix = end ? (mode.value === 'solo' ? 'Тренировка окончена.' : scores[0] === scores[1] ? 'Ничья.'
      : 'Победил игрок ' + (scores[0] > scores[1] ? '1.' : '2.')) : running ? 'Шары в движении.'
      : mode.value === 'solo' ? 'Тренировка.' : 'Ход игрока ' + (player + 1) + '.';
    byId('billiards-status').textContent = prefix + ' · ' + (mode.value === 'solo' ? 'Забито ' + scores[0] : scores.join(' : '));
    hit.disabled = running || end;
    if (testMode) setDiagnostic('billiards', 'Шары на столе: ' + balls.filter(({ gone }) => !gone)
      .map(({ number, x, y }) => (number || 'биток') + ' (' + Math.round(x) + ', ' + Math.round(y) + ')').join(' · '));
  }

  function aim(event) {
    if (running || end) return;
    const bounds = canvas.getBoundingClientRect();
    const x = (event.clientX - bounds.left) * width / bounds.width;
    const y = (event.clientY - bounds.top) * height / bounds.height;
    angle.value = Math.round((Math.atan2(y - cue.y, x - cue.x) * 180 / Math.PI + 360) % 360) % 360;
    paint();
  }

  canvas.addEventListener('pointermove', (event) => { if (event.pointerType === 'mouse') aim(event); });
  canvas.addEventListener('pointerdown', aim);
  angle.addEventListener('input', paint);
  mode.addEventListener('change', () => { wager.forfeit(); wager.render(); reset(); });
  byId('new-billiards').addEventListener('click', () => { wager.forfeit(); reset(); });
  hit.addEventListener('click', () => {
    if (running || end) return;
    const speed = Number(power.value) * 14;
    cue.vx = Math.cos(direction()) * speed;
    cue.vy = Math.sin(direction()) * speed;
    running = true;
    shots++;
    potted = 0;
    scratch = false;
    remainder = 0;
    lastTime = performance.now();
    render();
    frame = requestAnimationFrame(tick);
  });
  reset();
}
