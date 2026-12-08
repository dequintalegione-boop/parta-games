import { setupArcade } from './arcade.js';

const WIDTH = 420;
const HEIGHT = 510;
const RADIUS = 13;
const FLOOR = 454;

function platform(x, y, index) {
  return { x, y, width: index % 4 === 3 ? 73 : 96, index, breeze: index % 4 === 3, spring: index % 6 === 5 };
}

function platformX(item, time) {
  return item.x + (item.breeze ? Math.sin(time * 1.8 + item.index) * 24 : 0);
}

function extend(game) {
  const next = game.platforms.at(-1);
  const index = next.index + 1;
  const offset = (index % 2 ? 1 : -1) * (65 + Math.random() * 66);
  const x = Math.max(64, Math.min(WIDTH - 64, next.x + offset));
  game.platforms.push(platform(x, next.y - 78 - Math.random() * 19, index));
}

function create() {
  const game = {
    x: WIDTH / 2, y: FLOOR - RADIUS, velocityX: 0, velocityY: -485, time: 0,
    top: 0, bestY: FLOOR, score: 0, platforms: [platform(WIDTH / 2, FLOOR, 0)],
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
      return previous + RADIUS <= item.y && game.y + RADIUS >= item.y && distance < item.width / 2 + RADIUS * .65;
    });
    if (landing) {
      game.y = landing.y - RADIUS;
      game.velocityY = landing.spring ? -610 : -485;
    }
  }

  game.bestY = Math.min(game.bestY, game.y + RADIUS);
  game.score = Math.floor((FLOOR - game.bestY) / 10);
  game.top = Math.min(game.top, game.y - HEIGHT * .41);
  if (game.y - game.top > HEIGHT + RADIUS) return false;
  while (game.platforms.at(-1).y > game.top - 120) extend(game);
  game.platforms = game.platforms.filter((item) => item.y < game.top + HEIGHT + 46);
  return true;
}

function paint(ctx, game) {
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, '#dbe6f5');
  sky.addColorStop(1, '#f4e7d2');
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
    const y = item.y - game.top;
    ctx.fillStyle = item.spring ? '#ba6f51' : item.breeze ? '#747aab' : '#578574';
    block(x, y, item.width, 12, 6);
    ctx.fillStyle = '#ffffff64';
    ctx.fillRect(x + 10, y + 3, item.width - 20, 1);
    if (item.spring) {
      ctx.fillStyle = '#9b5140';
      ctx.fillRect(x + item.width / 2 - 8, y - 5, 16, 5);
    }
  }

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

export function setupCloudTower() {
  setupArcade('cloud-tower', {
    create, step, paint, scoreLabel: 'Высота, м', target: 40,
    goal: 'Поднимитесь на 40 метров, чтобы получить двойную ставку.',
    keys: { ArrowLeft: 'left', ArrowRight: 'right', a: 'left', d: 'right', ф: 'left', в: 'right' },
    touch: (ratio) => ratio < .5 ? 'left' : 'right',
  });
}
