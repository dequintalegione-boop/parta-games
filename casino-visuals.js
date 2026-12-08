import { colorOf } from './chance.js';

const ORDER = [0, 32, 15, 19, 4, 21, 2, 25, 17, 34, 6, 27, 13, 36, 11, 30, 8, 23, 10, 5, 24, 16, 33, 1, 20, 14, 31, 9, 22, 18, 29, 7, 28, 12, 35, 3, 26];
const PIPS = [[4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
const INK = { red: '#a9444c', black: '#223731', green: '#3e9067' };

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

export function setupCasinoVisuals() {
  const die = document.getElementById('dice-visual');
  const coin = document.getElementById('coin-visual');
  const coinDisk = coin.querySelector('.coin-disk');
  const canvas = document.getElementById('roulette-board');
  const result = document.getElementById('roulette-number');
  const ctx = canvas.getContext('2d');
  const middle = canvas.width / 2;
  const step = Math.PI * 2 / ORDER.length;
  const start = -Math.PI / 2;
  let previousAngle = start;
  let wheelAnimation = 0;
  const pips = Array.from({ length: 9 }, () => die.appendChild(document.createElement('i')));

  function dieFace(number) {
    die.dataset.face = number;
    pips.forEach((pip, index) => { pip.style.visibility = PIPS[number - 1].includes(index) ? 'visible' : 'hidden'; });
  }

  function drawWheel(ball) {
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    function ring(radius, color) {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(middle, middle, radius, 0, Math.PI * 2);
      ctx.fill();
    }
    ring(210, '#bda26a');
    ring(204, '#314e3b');
    for (const [index, number] of ORDER.entries()) {
      const angle = start + step * index;
      ctx.fillStyle = INK[colorOf(number)];
      ctx.beginPath();
      ctx.moveTo(middle, middle);
      ctx.arc(middle, middle, 193, angle - step / 2, angle + step / 2);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = '#d4c491';
      ctx.lineWidth = 1.3;
      ctx.stroke();
      ctx.save();
      ctx.translate(middle + 159 * Math.cos(angle), middle + 159 * Math.sin(angle));
      ctx.rotate(angle + Math.PI / 2);
      ctx.font = 'bold 16px system-ui';
      ctx.fillStyle = '#fff4d2';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(number, 0, 0);
      ctx.restore();
    }
    ring(133, '#a99568');
    ring(127, '#244334');
    ring(106, '#40654c');
    if (!ball) return;
    const x = middle + ball.radius * Math.cos(ball.angle);
    const y = middle + ball.radius * Math.sin(ball.angle);
    ctx.fillStyle = '#0a171199';
    ctx.beginPath();
    ctx.arc(x + 2, y + 3, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#fff9df';
    ctx.beginPath();
    ctx.arc(x, y, 7, 0, Math.PI * 2);
    ctx.fill();
  }

  function finishWheel(number) {
    previousAngle = start + step * ORDER.indexOf(number);
    drawWheel({ angle: previousAngle, radius: 181 });
    result.textContent = number;
    result.dataset.color = colorOf(number);
  }

  async function roulette(number, animate) {
    const animation = ++wheelAnimation;
    if (animate && !reducedMotion()) {
      const destination = start + step * ORDER.indexOf(number);
      const distance = (destination - previousAngle + Math.PI * 2) % (Math.PI * 2) + Math.PI * 6;
      const beginning = performance.now();
      await new Promise((resolve) => {
        function frame(now) {
          if (animation !== wheelAnimation) { resolve(); return; }
          const time = Math.min(1, (now - beginning) / 1150);
          drawWheel({ angle: previousAngle + distance * (1 - (1 - time) ** 2.65),
            radius: 198 - 17 * time ** 2 });
          if (time < 1) requestAnimationFrame(frame);
          else resolve();
        }
        requestAnimationFrame(frame);
      });
    }
    if (animation === wheelAnimation) finishWheel(number);
  }

  async function dice(number, animate) {
    if (animate && !reducedMotion()) {
      const rolling = die.animate([
        { transform: 'translate(0, 0) rotate(0deg) scale(1)' },
        { transform: 'translate(-26px,-39px) rotate(165deg) scale(.87)', offset: .36 },
        { transform: 'translate(10px,6px) rotate(315deg) scale(1.05)', offset: .78 },
        { transform: 'translate(0,0) rotate(360deg) scale(1)' },
      ], { duration: 660, easing: 'ease-out' });
      const shuffle = setInterval(() => dieFace(Number(die.dataset.face) % 6 + 1), 81);
      try { await rolling.finished; } finally { clearInterval(shuffle); }
    }
    dieFace(number);
  }

  async function toss(number, animate) {
    const initial = Number(coin.dataset.side || 0) * 180;
    const final = number * 180;
    if (animate && !reducedMotion()) {
      await coinDisk.animate([
        { transform: 'translateY(0) rotateY(' + initial + 'deg)' },
        { transform: 'translateY(-56px) rotateY(' + (initial + 540) + 'deg)', offset: .48 },
        { transform: 'translateY(0) rotateY(' + (1080 + final) + 'deg)' },
      ], { duration: 780, easing: 'ease-in-out' }).finished;
    }
    coin.dataset.side = number;
    coinDisk.style.transform = 'rotateY(' + final + 'deg)';
  }

  dieFace(5);
  drawWheel();
  return { roulette, dice, coin: toss,
    clearWheel() {
      wheelAnimation++;
      drawWheel();
      result.textContent = '–';
      delete result.dataset.color;
    } };
}
