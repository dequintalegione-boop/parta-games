import { randomInt } from './chance.js';
import { formatMultiplier, recentFlights, recordBet } from './profile.js';
import { coins, discardRound, reserve, settle } from './wallet.js';

const byId = (id) => document.getElementById(id);
const valueAt = (seconds) => Math.exp(seconds / 4.2);

export function randomCrash() {
  const sample = randomInt(1_000_000) / 1_000_000;
  return Math.max(1.02, Math.min(100, Math.floor(98 / (1 - sample)) / 100));
}

export function setupRocket({ say, changed, ended }) {
  const visual = byId('rocket-visual');
  const label = byId('rocket-value');
  const marker = byId('rocket-cash-marker');
  const history = byId('flight-history');
  const canvas = byId('rocket-graph');
  const ctx = canvas.getContext('2d');
  let flight = null;

  function renderHistory() {
    const launches = recentFlights();
    history.replaceChildren(...(launches.length ? launches : [[null, null]]).map(([crash, cash]) => {
      const item = document.createElement('li');
      item.textContent = crash === null ? 'Пока нет запусков' : formatMultiplier(crash);
      if (cash) item.title = 'Забрано на ' + formatMultiplier(cash);
      return item;
    }));
  }

  function draw(seconds, value, phase = 'ready', cash = null) {
    visual.dataset.phase = phase;
    label.textContent = formatMultiplier(value);
    marker.hidden = !cash;
    marker.textContent = cash ? 'Забрано на ' + formatMultiplier(cash.multiplier) : '';
    if (!ctx) return;
    const left = 39;
    const right = canvas.width - 22;
    const top = 19;
    const bottom = canvas.height - 29;
    const xMax = Math.max(4, Math.ceil((seconds + 0.6) / 2) * 2);
    const yMax = Math.max(2, Math.ceil(value * 1.12));
    const x = (n) => left + n / xMax * (right - left);
    const y = (n) => bottom - (n - 1) / (yMax - 1) * (bottom - top);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillStyle = '#c9d2c8';
    ctx.strokeStyle = '#426053';
    ctx.lineWidth = 1;
    for (let tick = 0; tick <= 4; tick++) {
      const level = 1 + (yMax - 1) * tick / 4;
      const t = xMax * tick / 4;
      ctx.beginPath();
      ctx.moveTo(left, y(level));
      ctx.lineTo(right, y(level));
      ctx.moveTo(x(t), top);
      ctx.lineTo(x(t), bottom);
      ctx.stroke();
      ctx.fillText(level.toLocaleString('ru-RU', { maximumFractionDigits: 2 }) + '×', 3, y(level) + 4);
      ctx.fillText(t.toLocaleString('ru-RU', { maximumFractionDigits: 1 }) + ' с', x(t) - 7, bottom + 19);
    }

    const gradient = ctx.createLinearGradient(0, top, 0, bottom);
    gradient.addColorStop(0, '#f3cd7860');
    gradient.addColorStop(1, '#f3cd7808');
    const endX = x(seconds);
    const endY = y(value);
    ctx.beginPath();
    ctx.moveTo(left, bottom);
    for (let i = 1; i <= 48; i++) {
      const time = i * seconds / 48;
      ctx.lineTo(x(time), y(Math.min(value, valueAt(time))));
    }
    ctx.lineTo(endX, bottom);
    ctx.closePath();
    ctx.fillStyle = gradient;
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(left, bottom);
    for (let i = 1; i <= 48; i++) {
      const time = i * seconds / 48;
      ctx.lineTo(x(time), y(Math.min(value, valueAt(time))));
    }
    ctx.lineWidth = 3;
    ctx.strokeStyle = phase === 'crashed' ? '#ef9d8e' : '#f5cd7a';
    ctx.stroke();

    if (cash) {
      ctx.beginPath();
      ctx.arc(x(cash.seconds), y(Math.min(value, valueAt(cash.seconds))), 5, 0, 2 * Math.PI);
      ctx.fillStyle = '#a4e3b2';
      ctx.fill();
    }

    ctx.save();
    ctx.translate(endX, endY);
    if (phase === 'crashed') {
      ctx.beginPath();
      ctx.arc(0, 0, 5, 0, 2 * Math.PI);
      ctx.fillStyle = '#ef9d8e';
      ctx.fill();
    } else {
      ctx.rotate(-0.5);
      ctx.beginPath();
      ctx.moveTo(12, 0);
      ctx.lineTo(-7, -6);
      ctx.lineTo(-4, 0);
      ctx.lineTo(-7, 6);
      ctx.closePath();
      ctx.fillStyle = '#fff1cb';
      ctx.fill();
    }
    ctx.restore();
  }

  async function finish(current) {
    if (flight !== current || current.finishing) return;
    current.finishing = true;
    const { cash, amount, id, crash } = current;
    const payout = cash?.payout ?? 0;
    draw(current.duration, crash, 'crashed', cash);
    changed();
    try {
      await current.payment;
      await settle(id, payout);
      await recordBet('rocket', amount, payout, { id, detail: [crash, cash?.multiplier ?? null] });
      await discardRound(id);
      say(cash
        ? 'Забрано ' + coins.format(payout) + ' монет на ' + formatMultiplier(cash.multiplier) +
          '. Полёт завершился на ' + formatMultiplier(crash) + '.'
        : 'Падение на ' + formatMultiplier(crash) + '. Ставка сгорела.');
    } catch (error) {
      say(error.message || 'Ошибка сохранения ставки.');
    } finally {
      flight = null;
      ended({ crash, player: cash?.multiplier ?? 0 });
      changed();
    }
  }

  function tick(now) {
    const current = flight;
    if (!current) return;
    const seconds = Math.max(0, (now - current.start) / 1000);
    if (seconds >= current.duration) {
      void finish(current);
      return;
    }
    const value = valueAt(seconds);
    draw(seconds, value, 'flying', current.cash);
    requestAnimationFrame(tick);
  }

  async function start(amount, crash = randomCrash()) {
    const id = 'flight:' + crypto.randomUUID();
    await reserve(id, amount, undefined, amount * 100);
    flight = { id, amount, crash, start: performance.now(), duration: 4.2 * Math.log(crash), cash: null, payment: null, finishing: false };
    draw(0, 1, 'flying');
    say('Ракетка в полёте.');
    changed();
    requestAnimationFrame(tick);
  }

  function cashOut() {
    const current = flight;
    if (!current || current.cash || current.finishing) return;
    const seconds = Math.max(0, (performance.now() - current.start) / 1000);
    if (seconds >= current.duration) {
      void finish(current);
      return;
    }
    const multiplier = Math.floor(valueAt(seconds) * 100) / 100;
    const payout = Math.floor(current.amount * Math.round(multiplier * 100) / 100);
    current.cash = { seconds, multiplier, payout };
    current.payment = settle(current.id, payout).then(() => {
      if (!current.finishing) say('Забрано ' + coins.format(payout) + ' монет. Ракетка продолжает полёт.');
    }).catch(() => {
      if (!current.finishing) say('Выплата будет сохранена при завершении полёта.');
    });
    changed();
  }

  window.addEventListener('parta-profile', renderHistory);
  window.addEventListener('focus', renderHistory);
  renderHistory();
  draw(0, 1);
  return {
    start, cashOut, renderHistory,
    setCrash(crash) {
      if (!flight || flight.finishing || !Number.isFinite(crash) || crash < 1.02 || crash > 100) return false;
      flight.crash = crash;
      flight.duration = 4.2 * Math.log(crash);
      return true;
    },
    get active() { return Boolean(flight); },
    get canCash() { return Boolean(flight && !flight.cash && !flight.finishing); },
  };
}
