import { setupArcade } from './arcade.js';

const WIDTH = 420;
const HEIGHT = 460;
const LEFT = 97;
const RADIUS = 13;
const GATE_WIDTH = 46;
const GAP = 151;
const FIRST_GATE = 315;

const gapCenter = (gate, time) => gate.center + (gate.moving ? Math.sin(time * 2 + gate.phase) * 23 : 0);

function makeGate(x, index) {
  const center = 141 + Math.random() * 178;
  return { x, center, moving: index % 3 === 2, phase: Math.random() * 7, passed: false };
}

function create() {
  return {
    y: HEIGHT / 2, velocity: -172, time: 0, index: 3, score: 0,
    gates: [makeGate(FIRST_GATE, 0), makeGate(FIRST_GATE + 210, 1), makeGate(FIRST_GATE + 420, 2)],
  };
}

function step(game, input, dt) {
  if (input.pressed('lift')) game.velocity = -282;
  game.time += dt;
  game.velocity += 745 * dt;
  game.y += game.velocity * dt;
  if (game.y < RADIUS || game.y > HEIGHT - RADIUS) return false;

  const speed = 132 + Math.min(game.score, 32) * 2;
  for (const gate of game.gates) {
    gate.x -= speed * dt;
    if (gate.x < LEFT + RADIUS && gate.x + GATE_WIDTH > LEFT - RADIUS) {
      const center = gapCenter(gate, game.time);
      if (game.y - RADIUS < center - GAP / 2 || game.y + RADIUS > center + GAP / 2) return false;
    }
    if (!gate.passed && gate.x + GATE_WIDTH < LEFT - RADIUS) {
      gate.passed = true;
      game.score += gate.moving ? 2 : 1;
    }
  }
  if (game.gates[0].x + GATE_WIDTH < 0) {
    game.gates.shift();
    game.gates.push(makeGate(game.gates.at(-1).x + 210, game.index++));
  }
  return true;
}

function paint(ctx, game) {
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, '#192944');
  sky.addColorStop(1, '#3a5870');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (let i = 0; i < 36; i++) {
    const x = ((i * 73 + 29 - game.time * 17) % WIDTH + WIDTH) % WIDTH;
    const y = 16 + (i * 59) % 420;
    ctx.fillStyle = i % 4 === 0 ? '#eec98d' : '#9db7c7';
    ctx.fillRect(x, y, i % 4 === 0 ? 2 : 1, i % 4 === 0 ? 2 : 1);
  }
  ctx.fillStyle = '#d9cdb6';
  ctx.beginPath();
  ctx.arc(328, 102, 43, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#c9bea9';
  for (const [x, y, size] of [[311, 87, 9], [344, 111, 13], [322, 128, 5]]) {
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const gate of game.gates) {
    const center = gapCenter(gate, game.time);
    const color = gate.moving ? '#e2a56d' : '#8db7a5';
    for (const [y, length, tip] of [[0, center - GAP / 2, -1], [center + GAP / 2, HEIGHT - center - GAP / 2, 1]]) {
      const end = tip === -1 ? y + length : y;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(gate.x, tip === -1 ? y : y + length);
      ctx.lineTo(gate.x, end + 12 * tip);
      ctx.lineTo(gate.x + 14, end);
      ctx.lineTo(gate.x + GATE_WIDTH - 9, end + 8 * tip);
      ctx.lineTo(gate.x + GATE_WIDTH, tip === -1 ? y : y + length);
      ctx.fill();
      ctx.fillStyle = '#19294438';
      ctx.fillRect(gate.x + 18, y + (tip === 1 ? 12 : 0), 5, Math.max(0, length - 18));
    }
  }

  ctx.save();
  ctx.translate(LEFT, game.y);
  ctx.rotate(Math.max(-0.45, Math.min(0.7, game.velocity / 600)));
  ctx.fillStyle = '#edb06f';
  ctx.beginPath();
  ctx.moveTo(-26, 0);
  ctx.lineTo(-8, -5);
  ctx.lineTo(-8, 5);
  ctx.fill();
  ctx.fillStyle = '#f7e6bd';
  ctx.beginPath();
  ctx.moveTo(-13, -11);
  ctx.lineTo(17, 0);
  ctx.lineTo(-13, 11);
  ctx.lineTo(-8, 0);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#638896';
  ctx.fillRect(-3, -3, 8, 6);
  ctx.restore();
}

export function setupMoonFlight() {
  setupArcade('moon-flight', {
    create, step, paint, scoreLabel: 'Очки', target: 8,
    goal: 'Наберите 8 очков за полёт, чтобы получить двойную ставку.',
    keys: { ' ': 'lift', ArrowUp: 'lift' },
    touch: () => 'lift',
  });
}
