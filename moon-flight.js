import { setupArcade } from './arcade.js';

const WIDTH = 800;
const HEIGHT = 460;
const LEFT = 97;
const GATE_WIDTH = 46;
const FIRST_GATE = 315;

const gapCenter = (gate, time) => gate.center + (gate.moving ? Math.sin(time * gate.frequency + gate.phase) * gate.swing : 0);


const SHIP = [[-13, -11], [17, 0], [-13, 11], [-8, 0]];
const shipAngle = (velocity) => Math.max(-0.45, Math.min(0.7, velocity / 600));

function gateShapes(gate, time) {
  const center = gapCenter(gate, time);
  const x = gate.x;
  return [-1, 1].map((side) => {
    const wall = side < 0 ? 0 : HEIGHT;
    const edge = center + side * gate.gap / 2;
    return [
      [x, wall], [x, edge + 12 * side], [x + 14, edge],
      [x + GATE_WIDTH - 9, edge + 8 * side], [x + GATE_WIDTH, wall],
    ];
  });
}

function fillShape(ctx, points) {
  ctx.beginPath();
  points.forEach(([x, y], i) => i ? ctx.lineTo(x, y) : ctx.moveTo(x, y));
  ctx.closePath();
  ctx.fill();
}

// Both shapes are convex here. A gap on any edge normal rules out contact.
function shapesTouch(a, b) {
  for (const shape of [a, b]) {
    for (let i = 0; i < shape.length; i++) {
      const [x1, y1] = shape[i];
      const [x2, y2] = shape[(i + 1) % shape.length];
      const project = ([x, y]) => (y1 - y2) * x + (x2 - x1) * y;
      const p = a.map(project);
      const q = b.map(project);
      if (Math.max(...p) < Math.min(...q) || Math.max(...q) < Math.min(...p)) return false;
    }
  }
  return true;
}

function makeGate(x, index, strength) {
  const stage = Math.floor(index / 4);
  const gap = Math.max([119, 100, 82][strength], [177, 151, 129][strength] - stage * 10);
  const center = 141 + Math.random() * 178;
  const moving = index % 3 === 2 || (stage >= 2 && index % 2 === 0);
  return { x, center, gap, moving, frequency: 2 + Math.min(stage, 5) * .22,
    swing: 23 + Math.min(stage, 6) * 3, phase: Math.random() * 7, passed: false };
}

function create(strength = 1) {
  return {
    y: HEIGHT / 2, velocity: -172, time: 0, index: 5, score: 0, passed: 0, level: 1, strength,
    gates: Array.from({ length: 5 }, (_, index) => makeGate(FIRST_GATE + index * 210, index, strength)),
  };
}

export function stepMoonFlight(game, input, dt) {
  if (input.pressed('lift')) game.velocity = -282;
  game.time += dt;
  game.velocity += 745 * dt;
  game.y += game.velocity * dt;

  const angle = shipAngle(game.velocity);
  const cos = Math.cos(angle), sin = Math.sin(angle);
  const hull = SHIP.map(([x, y]) => [LEFT + x * cos - y * sin, game.y + x * sin + y * cos]);
  const left = Math.min(...hull.map(([x]) => x));
  const right = Math.max(...hull.map(([x]) => x));
  // The hull is concave at the tail: test two triangles, leaving the flame decorative.
  const halves = [[hull[0], hull[1], hull[3]], [hull[1], hull[2], hull[3]]];
  const speed = [111, 132, 151][game.strength] + Math.min(game.passed, 28) * 3;
  for (const gate of game.gates) gate.x -= speed * dt;

  if (hull.some(([, y]) => y <= 0 || y >= HEIGHT)) return false;
  for (const gate of game.gates) {
    if (gate.x > right || gate.x + GATE_WIDTH < left) continue;
    if (gateShapes(gate, game.time).some((obstacle) => halves.some((half) => shapesTouch(half, obstacle)))) return false;
  }
  for (const gate of game.gates) {
    if (!gate.passed && gate.x + GATE_WIDTH < left) {
      gate.passed = true;
      game.score += gate.moving ? 2 : 1;
      game.level = 1 + Math.floor(++game.passed / 4);
    }
  }
  if (game.gates[0].x + GATE_WIDTH < 0) {
    game.gates.shift();
    game.gates.push(makeGate(game.gates.at(-1).x + 210, game.index++, game.strength));
  }
  return true;
}

function paint(ctx, game) {
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  const palettes = [['#172844', '#3a5870'], ['#26254d', '#655575'], ['#321f46', '#805a65']];
  const [night, haze] = palettes[Math.min(game.level - 1, palettes.length - 1)];
  sky.addColorStop(0, night);
  sky.addColorStop(1, haze);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  for (let i = 0; i < 76; i++) {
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
    const shapes = gateShapes(gate, game.time);
    shapes.forEach((shape, i) => {
      const wall = shape[0][1], edge = shape[2][1];
      ctx.fillStyle = gate.moving ? '#e2a56d' : '#8db7a5';
      fillShape(ctx, shape);
      ctx.fillStyle = '#19294438';
      ctx.fillRect(gate.x + 18, i === 0 ? wall : edge + 12, 5, Math.max(0, Math.abs(wall - edge) - 18));
    });
  }

  ctx.save();
  ctx.translate(LEFT, game.y);
  ctx.rotate(shipAngle(game.velocity));
  ctx.fillStyle = '#edb06f';
  ctx.beginPath();
  ctx.moveTo(-26, 0);
  ctx.lineTo(-8, -5);
  ctx.lineTo(-8, 5);
  ctx.fill();
  ctx.fillStyle = '#f7e6bd';
  fillShape(ctx, SHIP);
  ctx.fillStyle = '#638896';
  ctx.fillRect(-3, -3, 8, 6);
  ctx.restore();
}

export function setupMoonFlight() {
  setupArcade('moon-flight', {
    create, step: stepMoonFlight, paint, scoreLabel: 'Очки', target: 8,
    goal: 'Наберите 8 очков за полет, чтобы получить двойную ставку',
    keys: { ' ': 'lift', ArrowUp: 'lift' },
    touch: () => 'lift',
  });
}
