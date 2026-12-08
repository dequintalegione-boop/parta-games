import { difficulty, pick } from './difficulty.js';
import { setupLocalWager } from './local-wager.js';
import { recordGame } from './profile.js';
import { testMode } from './test-state.js';
import { setDiagnostic } from './diagnostics.js';

const byId = (id) => document.getElementById(id);
const RADIUS = 10;
const BUMPER = 28;
const STEP = 1 / 240;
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
  const lock = byId('billiards-lock');
  const guide = byId('billiards-guide');
  const versusBot = () => mode.value === 'bot';
  const botTurn = () => versusBot() && player === 1;
  const level = difficulty('billiards', mode.parentElement, { visible: versusBot });
  let botTimer;
  const powerLabel = byId('billiards-power-value');
  let locked = false;
  let pull;
  let aimFrame = 0;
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
    clearTimeout(botTimer);
    cancelAnimationFrame(frame);
    cancelAnimationFrame(aimFrame);
    aimFrame = 0;
    locked = false;
    pull = undefined;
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

  function updateBall(item, step, onPocket, onImpact) {
    item.x += item.vx * step;
    item.y += item.vy * step;
    if (pockets.some(({ x, y }) => Math.hypot(item.x - x, item.y - y) < 19)) {
      item.gone = true;
      onPocket?.(item);
      return;
    }
    for (const [coordinate, velocity, limit] of [['x', 'vx', width], ['y', 'vy', height]]) {
      const near = BUMPER + RADIUS;
      const far = limit - near;
      if (item[coordinate] < near || item[coordinate] > far) {
        item[coordinate] = Math.min(far, Math.max(near, item[coordinate]));
        item[velocity] *= -.82;
        onImpact?.(item);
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
    return true;
  }

  function advance(items, step, onPocket, onImpact) {
    for (const item of items) if (!item.gone) updateBall(item, step, onPocket, onImpact);
    for (const [index, item] of items.entries()) {
      if (item.gone) continue;
      for (let other = index + 1; other < items.length; other++) {
        const otherBall = items[other];
        if (!otherBall.gone && collide(item, otherBall)) {
          onImpact?.(item);
          onImpact?.(otherBall);
        }
      }
    }
  }

  function moving(items) { return items.some((item) => !item.gone && (item.vx || item.vy)); }

  function hitVelocity(item) {
    const speed = Number(power.value) * 14;
    item.vx = Math.cos(direction()) * speed;
    item.vy = Math.sin(direction()) * speed;
  }

  function trajectory() {
    const copies = balls.map((item) => ({ ...item }));
    hitVelocity(copies[0]);
    const paths = copies.map(({ x, y }) => [[x, y]]);
    const impacts = [];
    function markImpact(item) {
      const point = [item.x, item.y];
      paths[item.number].push(point);
      if (item === copies[0] && impacts.every(([x, y]) => Math.hypot(x - item.x, y - item.y) > 5)) {
        impacts.push(point);
      }
    }
    for (let frame = 0; frame < 1100 && moving(copies); frame++) {
      advance(copies, STEP, markImpact, markImpact);
      if (frame % 8 === 0) copies.forEach(({ x, y }, index) => {
        const last = paths[index].at(-1);
        if (Math.hypot(last[0] - x, last[1] - y) > 1) paths[index].push([x, y]);
      });
    }
    copies.forEach(({ x, y }, index) => paths[index].push([x, y]));
    return { paths, impacts };
  }

  function finishShot() {
    running = false;
    locked = false;
    scores[player] += potted;
    if (balls.slice(1).every(({ gone }) => gone)) {
      end = true;
      const result = mode.value === 'solo' ? 'end' : scores[0] === scores[1] ? 'draw' : versusBot() && scores[1] > scores[0] ? 'loss' : 'win';
      const stake = wager.finish((target) => result === 'end' ? (shots <= 15 ? 'win' : 'loss') : result === 'draw'
        ? 'draw' : Number(target || '0') === (scores[0] > scores[1] ? 0 : 1) ? 'win' : 'loss');
      void recordGame({ game: 'billiards', result, ...stake });
    } else if (mode.value !== 'solo' && (!potted || scratch)) player = 1 - player;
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
    if (!end && botTurn()) botTimer = setTimeout(computerShot, 500);
  }

  function tick(now) {
    if (!running) return;
    remainder += Math.min(.035, (now - lastTime) / 1000);
    lastTime = now;
    while (remainder >= STEP) {
      advance(balls, STEP, (item) => {
        if (item === cue) scratch = true;
        else potted++;
      });
      remainder -= STEP;
    }
    paint();
    if (moving(balls)) frame = requestAnimationFrame(tick);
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
    if (!running && !end && !botTurn()) {
      const { paths, impacts } = guide.checked ? trajectory() : { impacts: [], paths: [[[cue.x, cue.y],
        [cue.x + Math.cos(direction()) * 75, cue.y + Math.sin(direction()) * 75]]] };
      for (const [index, path] of paths.entries()) {
        if (path.length < 2 || balls[index].gone || (index && path.length === 2)) continue;
        ctx.strokeStyle = index ? balls[index].color : locked ? '#ffde8c' : '#f7f1cf';
        ctx.lineWidth = index ? 1.25 : 2;
        ctx.setLineDash(index ? [3, 5] : [7, 5]);
        ctx.beginPath();
        ctx.moveTo(...path[0]);
        for (const point of path.slice(1)) ctx.lineTo(...point);
        ctx.stroke();
        if (guide.checked && !index) {
          ctx.fillStyle = ctx.strokeStyle;
          ctx.beginPath();
          ctx.arc(...path.at(-1), 3, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.setLineDash([]);
      if (locked) {
        ctx.save();
        ctx.translate(cue.x, cue.y);
        ctx.rotate(direction());
        const tip = -RADIUS - 3 - Number(power.value) * .54;
        ctx.strokeStyle = '#59412d';
        ctx.lineWidth = 9;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tip - 108, 0);
        ctx.lineTo(tip, 0);
        ctx.stroke();
        const grain = ctx.createLinearGradient(tip - 108, 0, tip, 0);
        grain.addColorStop(0, '#9d6242');
        grain.addColorStop(.64, '#efd3a1');
        grain.addColorStop(.93, '#ecd8b0');
        grain.addColorStop(1, '#82c6c8');
        ctx.strokeStyle = grain;
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(tip - 108, 0);
        ctx.lineTo(tip, 0);
        ctx.stroke();
        ctx.restore();
      }
      ctx.strokeStyle = '#fff3d4';
      ctx.lineWidth = 1.5;
      for (const point of impacts) {
        ctx.beginPath();
        ctx.arc(...point, 4, 0, Math.PI * 2);
        ctx.stroke();
      }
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
      : mode.value === 'solo' ? 'Тренировка.' : versusBot() ? (botTurn() ? 'Ход компьютера.' : 'Ваш ход.') : 'Ход игрока ' + (player + 1) + '.';
    byId('billiards-status').textContent = prefix + ' · ' + (mode.value === 'solo' ? 'Забито ' + scores[0] : scores.join(' : '));
    hit.disabled = lock.disabled = angle.disabled = power.disabled = running || end || botTurn();
    lock.textContent = locked ? 'Изменить прицел' : 'Зафиксировать прицел';
    lock.setAttribute('aria-pressed', locked);
    powerLabel.value = power.value + '%';
    if (testMode) setDiagnostic('billiards', 'Шары на столе: ' + balls.filter(({ gone }) => !gone)
      .map(({ number, x, y }) => (number || 'биток') + ' (' + Math.round(x) + ', ' + Math.round(y) + ')').join(' · '));
  }

  function point(event) {
    const bounds = canvas.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) * width / bounds.width,
      y: (event.clientY - bounds.top) * height / bounds.height };
  }

  function aim(event) {
    const { x, y } = point(event);
    if (Math.hypot(x - cue.x, y - cue.y) < 3) return;
    angle.value = Math.round((Math.atan2(y - cue.y, x - cue.x) * 180 / Math.PI + 360) % 360) % 360;
  }

  function schedulePaint() {
    if (!aimFrame) aimFrame = requestAnimationFrame(() => { aimFrame = 0; paint(); });
  }

  function updatePull(event) {
    const { x, y } = point(event);
    const distance = (pull.x - x) * Math.cos(direction()) + (pull.y - y) * Math.sin(direction());
    if (Math.hypot(pull.x - x, pull.y - y) >= 5) pull.moved = true;
    if (!pull.moved) return;
    power.value = Math.max(Number(power.min), Math.min(Number(power.max), Math.round(distance * 1.15)));
    powerLabel.value = power.value + '%';
    schedulePaint();
  }

  canvas.addEventListener('pointermove', (event) => {
    if (pull?.id === event.pointerId) updatePull(event);
    else if (!running && !end && !botTurn() && !locked && event.pointerType === 'mouse') {
      aim(event);
      schedulePaint();
    }
  });
  canvas.addEventListener('pointerdown', (event) => {
    if (running || end || botTurn() || pull || event.button !== 0) return;
    canvas.focus({ preventScroll: true });
    if (!locked) {
      aim(event);
      locked = true;
      render();
    } else {
      pull = { ...point(event), id: event.pointerId, moved: false,
        value: power.value };
      canvas.setPointerCapture(event.pointerId);
    }
  });
  canvas.addEventListener('pointerup', (event) => {
    if (pull?.id !== event.pointerId) return;
    updatePull(event);
    const moved = pull.moved;
    pull = undefined;
    if (moved) shoot();
    else { locked = false; render(); }
  });
  for (const type of ['pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(type, (event) => {
      if (pull?.id !== event.pointerId) return;
      power.value = pull.value;
      pull = undefined;
      render();
    });
  }
  canvas.addEventListener('wheel', (event) => {
    if (running || end || botTurn() || event.deltaY === 0) return;
    event.preventDefault();
    power.value = Math.max(Number(power.min), Math.min(Number(power.max),
      Number(power.value) + (event.deltaY < 0 ? 5 : -5)));
    powerLabel.value = power.value + '%';
    schedulePaint();
  }, { passive: false });
  canvas.addEventListener('keydown', (event) => {
    if (event.key === ' ' && !hit.disabled) { event.preventDefault(); hit.click(); }
  });

  angle.addEventListener('input', schedulePaint);
  power.addEventListener('input', () => { powerLabel.value = power.value + '%'; schedulePaint(); });
  guide.addEventListener('change', schedulePaint);
  lock.addEventListener('click', () => { locked = !locked; render(); });
  mode.addEventListener('change', () => { wager.forfeit(); wager.render(); level.refresh(); reset(); });
  byId('new-billiards').addEventListener('click', () => { wager.forfeit(); reset(); });
  function shoot() {
    if (running || end) return;
    pull = undefined;
    hitVelocity(cue);
    running = true;
    shots++;
    potted = 0;
    scratch = false;
    remainder = 0;
    lastTime = performance.now();
    render();
    frame = requestAnimationFrame(tick);
  }

  function computerShot() {
    if (!botTurn() || running || end) return;
    const strength = level.level();
    const objects = balls.slice(1).filter((item) => !item.gone);
    const aims = objects.flatMap((ball) => {
      if (strength < 2) return [Math.atan2(ball.y - cue.y, ball.x - cue.x)];
      return pockets.map((pocket) => {
        const outward = Math.atan2(pocket.y - ball.y, pocket.x - ball.x);
        return Math.atan2(ball.y - 2 * RADIUS * Math.sin(outward) - cue.y,
          ball.x - 2 * RADIUS * Math.cos(outward) - cue.x);
      }).concat(Math.atan2(ball.y - cue.y, ball.x - cue.x));
    });
    let best = -Infinity;
    let selected = pick(aims);
    const effort = [66, 83, 96][strength];
    if (strength) {
      for (const aim of aims) {
        const copies = balls.map((item) => ({ ...item }));
        copies[0].vx = Math.cos(aim) * effort * 14;
        copies[0].vy = Math.sin(aim) * effort * 14;
        for (let frame = 0; frame < 530 && moving(copies); frame++) advance(copies, STEP);
        const value = copies.slice(1).reduce((sum, item, index) => {
          if (balls[index + 1].gone) return sum;
          if (item.gone) return sum + 100;
          const distance = (ball) => Math.min(...pockets.map(({ x, y }) => Math.hypot(x - ball.x, y - ball.y)));
          return sum + (distance(balls[index + 1]) - distance(item)) / 20;
        }, copies[0].gone ? -125 : 0);
        if (value > best) { best = value; selected = aim; }
      }
    }
    const error = (Math.random() - .5) * [.48, .09, 0][strength];
    angle.value = Math.round(((selected + error) * 180 / Math.PI + 360) % 360) % 360;
    power.value = effort;
    shoot();
  }

  hit.addEventListener('click', () => { if (!botTurn()) shoot(); });
  reset();
}
