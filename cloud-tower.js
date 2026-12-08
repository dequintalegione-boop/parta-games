import { setupArcade } from './arcade.js';

const WIDTH = 420;
const HEIGHT = 510;
const RADIUS = 13;
const FLOOR = 454;

function platform(x, y, index, strength) {
  const spring = index % 6 === 5;
  const fragile = index >= 7 && index % 5 === 2;
  const breeze = !spring && !fragile && index % 4 === 3;
  const width = index ? (breeze || fragile ? 76 : 88 + (index * 17) % 23) : 96;
  return { x, y, width: width + [15, 0, -13][strength], index, breeze, spring, fragile, strength, brokenAt: 0 };
}

function platformX(item, time) {
  return item.x + (item.breeze ? Math.sin(time * 1.8 + item.index) * 24 : 0);
}

function extend(game) {
  const next = game.platforms.at(-1);
  const index = next.index + 1;
  const heading = next.x < 130 || (next.x < 290 && (index % 6 === 1 || index % 6 === 2 || index % 6 === 4)) ? 1 : -1;
  const offset = heading * (54 + Math.random() * 66);
  const x = Math.max(64, Math.min(WIDTH - 64, next.x + offset));
  game.platforms.push(platform(x, next.y - [65, 78, 89][game.strength] - Math.random() * 19, index, game.strength));
}

function create(strength = 1) {
  const game = {
    x: WIDTH / 2, y: FLOOR - RADIUS, velocityX: 0, velocityY: -485, time: 0,
    top: 0, bestY: FLOOR, score: 0, level: 1, strength, platforms: [platform(WIDTH / 2, FLOOR, 0, strength)],
  };
  while (game.platforms.at(-1).y > -120) extend(game);
  return game;
}

function step(game, input, dt) {
  game.time += dt;
  const direction = Number(input.has('right') || input.pressed('right')) - Number(input.has('left') || input.pressed('left'));
  game.velocityX += (direction * 218 - game.velocityX) * Math.min(dt * 14, 1);
  game.x += game.velocityX * dt;
  if (game.x < RADIUS || game.x > WIDTH - RADIUS) {
    game.x = Math.min(WIDTH - RADIUS, Math.max(RADIUS, game.x));
    game.velocityX = 0;
  }

  const previous = game.y;
  game.velocityY += 880 * dt;
  game.y += game.velocityY * dt;
  if (game.velocityY > 0) {
    const landing = game.platforms.find((item) => {
      const distance = Math.abs(game.x - platformX(item, game.time));
      return !item.brokenAt && previous + RADIUS <= item.y && game.y + RADIUS >= item.y && distance < item.width / 2 + RADIUS * .65;
    });
    if (landing) {
      game.landed = landing.index;
      game.y = landing.y - RADIUS;
      game.velocityY = landing.spring ? -610 : -485;
      if (landing.fragile) landing.brokenAt = game.time;
    }
  }

  game.bestY = Math.min(game.bestY, game.y + RADIUS);
  game.score = Math.floor((FLOOR - game.bestY) / 10);
  game.level = 1 + Math.floor(game.score / 55);
  game.top = Math.min(game.top, game.y - HEIGHT * .41);
  if (game.y - game.top > HEIGHT + RADIUS) return false;
  while (game.platforms.at(-1).y > game.top - 120) extend(game);
  game.platforms = game.platforms.filter((item) => item.y < game.top + HEIGHT + 46);
  return true;
}

function paint(ctx, game) {
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  const zones = [['#dbe6f5', '#f4e7d2'], ['#91acc6', '#efd8bf'], ['#343962', '#9d8eaf']];
  const [high, low] = zones[Math.min(game.level - 1, zones.length - 1)];
  sky.addColorStop(0, high);
  sky.addColorStop(1, low);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  for (let index = 0; index < 12; index++) {
    const x = (index * 97 + 23) % WIDTH;
    const offset = 14 + (index * 79) % HEIGHT;
    const y = ((offset - game.top * .28) % HEIGHT + HEIGHT) % HEIGHT;
    ctx.fillStyle = '#ffffff77';
    ctx.beginPath();
    ctx.ellipse(x, y, 44 + (index % 3) * 9, 9 + (index % 2) * 4, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  function block(x, y, width, height, radius) {
    ctx.beginPath();
    if (ctx.roundRect) ctx.roundRect(x, y, width, height, radius);
    else ctx.rect(x, y, width, height);
    ctx.fill();
  }

  for (const item of game.platforms) {
    const x = platformX(item, game.time) - item.width / 2;
    const elapsed = item.brokenAt ? game.time - item.brokenAt : 0;
    if (elapsed > .5) continue;
    const y = item.y - game.top + elapsed * elapsed * 170;
    ctx.globalAlpha = 1 - elapsed * 2;
    ctx.fillStyle = item.spring ? '#ba6f51' : item.breeze ? '#747aab' : item.fragile ? '#9a7658' : '#578574';
    block(x, y, item.width, 12, 6);
    ctx.fillStyle = '#ffffff64';
    ctx.fillRect(x + 10, y + 3, item.width - 20, 1);
    if (item.fragile) {
      ctx.strokeStyle = '#4d3830';
      ctx.beginPath();
      ctx.moveTo(x + item.width * .52, y + 1);
      ctx.lineTo(x + item.width * .47, y + 6);
      ctx.lineTo(x + item.width * .56, y + 11);
      ctx.stroke();
    }
    if (item.spring) {
      ctx.fillStyle = '#9b5140';
      ctx.fillRect(x + item.width / 2 - 8, y - 5, 16, 5);
    }
  }

  ctx.globalAlpha = 1;
  const y = game.y - game.top;
  ctx.fillStyle = '#3a5562';
  block(game.x - RADIUS, y - 14, RADIUS * 2, 25, 7);
  ctx.fillStyle = '#f1cb83';
  block(game.x - 8, y - 9, 16, 8, 3);
  ctx.fillStyle = '#2c4958';
  ctx.fillRect(game.x - 4, y - 7, 2, 3);
  ctx.fillRect(game.x + 3, y - 7, 2, 3);
  ctx.fillStyle = '#b96e54';
  ctx.fillRect(game.x - 8, y + 9, 5, 5);
  ctx.fillRect(game.x + 3, y + 9, 5, 5);
}

function computer(game, strength) {
  const last = game.landed ?? 0;
  const platform = game.platforms.find((item) => item.index === last + 1 && !item.brokenAt) ??
    game.platforms.find((item) => item.index === last && !item.brokenAt);
  if (!platform) return '';
  const offset = platformX(platform, game.time + .12) - game.x + [40, 19, 5][strength] * Math.sin(game.time * 3);
  const tolerance = [24, 15, 7][strength];
  return offset < -tolerance ? 'left' : offset > tolerance ? 'right' : '';
}

export function setupCloudTower() {
  setupArcade('cloud-tower', {
    create, step, paint, computer, scoreLabel: 'Высота, м', target: 40,
    goal: 'Поднимитесь на 40 метров, чтобы получить двойную ставку.',
    keys: { ArrowLeft: 'left', ArrowRight: 'right', a: 'left', d: 'right', ф: 'left', в: 'right' },
    touch: (ratio) => ratio < .5 ? 'left' : 'right',
  });
}
