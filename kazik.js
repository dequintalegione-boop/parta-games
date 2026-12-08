import { balance, coins, discardRound, playStake, reserve, settle } from './wallet.js';
import { COLORS, colorOf, randomInt } from './chance.js';
import { setupRouletteDuel } from './roulette-duel.js';
import { setupDurak } from './durak.js';

const byId = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const formatMultiplier = (value) => value.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '×';
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const symbols = [
  { icon: '●', name: 'Жемчуг', weight: 28, payout: 4, color: '#496b57' },
  { icon: '▲', name: 'Янтарь', weight: 25, payout: 6, color: '#97682c' },
  { icon: '◆', name: 'Кристалл', weight: 22, payout: 9, color: '#44748c' },
  { icon: '♥', name: 'Рубин', weight: 15, payout: 15, color: '#9e444d' },
  { icon: '✦', name: 'Звезда', weight: 7, payout: 30, color: '#a77227' },
  { icon: '7', name: 'Семёрка', weight: 3, payout: 100, color: '#754e78' },
];
const games = {
  slots: { name: 'Слоты', visual: 'slot-machine', action: 'Крутить', rules: 'Три барабана, одна линия. Пара возвращает ставку, три одинаковых символа дают выплату.' },
  roulette: { name: 'Рулетка', visual: 'roulette-visual', action: 'Крутить', rules: 'Выберите цвет. Красное и чёрное платят ×2, зелёный ноль — ×36.' },
  dice: { name: 'Кубик', visual: 'dice-visual', action: 'Бросить кубик', rules: 'Угадайте одну из шести граней. Выплата за попадание — ×6.' },
  coin: { name: 'Монетка', visual: 'coin-visual', action: 'Подбросить', rules: 'Орёл или решка? Угадали сторону — получите двойную ставку.' },
  durak: { name: 'Дурак', visual: 'durak-visual', action: 'Начать партию', rules: 'Подкидной дурак против компьютера. Победа платит ×2, ничья возвращает ставку.' },
  rocket: { name: 'Ракетка', visual: 'rocket-visual', action: 'Запустить', rules: 'Заберите ставку по текущему множителю до падения. После падения ставка сгорает.' },
};
const guessing = {
  roulette: [['red', 'Красное'], ['black', 'Чёрное'], ['green', 'Зелёный ноль']],
  dice: Array.from({ length: 6 }, (_, index) => [String(index + 1), String(index + 1)]),
  coin: [['0', 'Орёл'], ['1', 'Решка']],
};

function pickSymbol() {
  let index = randomInt(100);
  return symbols.find(({ weight }) => (index -= weight) < 0);
}

export function setupKazik(room) {
  const form = byId('bet-form');
  const stake = byId('bet-amount');
  const guess = byId('bet-guess');
  const submit = byId('place-bet');
  const cashOut = byId('cash-out');
  const panel = byId('kazik-games');
  const roulette = byId('roulette-number');
  const wheel = document.querySelector('.roulette-wheel');
  const reels = [...document.querySelectorAll('.slot-reel')].map((reel) => {
    const icon = document.createElement('span');
    const label = document.createElement('small');
    reel.append(icon, label);
    return { reel, icon, label };
  });
  const result = byId('kazik-status');
  let game = 'slots';
  let rouletteMode = 'solo';
  let busy = false;
  let flight = null;
  let cardBet = null;
  let duelView = {};
  const duel = setupRouletteDuel(room, (view) => {
    duelView = view;
    if (game === 'roulette' && rouletteMode === 'lan') updateDuel();
  });
  const say = (message) => { result.textContent = message; };
  const durak = setupDurak(byId('durak-visual'), async (outcome) => {
    const { id, amount } = cardBet;
    try {
      const payout = outcome === 'win' ? amount * 2 : outcome === 'draw' ? amount : 0;
      await settle(id, payout);
      await discardRound(id);
      say(outcome === 'win' ? 'Победа! Выплата: ' + coins.format(payout) + ' монет.'
        : outcome === 'draw' ? 'Ничья. Ставка возвращена.' : 'Соперник победил. Ставка сгорела.');
    } catch (error) {
      say(error.message || 'Ошибка сохранения ставки.');
    } finally {
      cardBet = null;
      render();
    }
  });

  function showNumber(number) {
    roulette.textContent = number;
    roulette.dataset.color = colorOf(number);
  }

  function updateDuel() {
    const { connected, outcome, message, waiting, next } = duelView;
    byId('roulette-link').hidden = connected;
    if (outcome) showNumber(outcome.number);
    else {
      roulette.textContent = '–';
      delete roulette.dataset.color;
    }
    submit.textContent = outcome ? 'Следующий раунд' : 'Поставить';
    submit.disabled = busy || !connected || waiting || next;
    stake.disabled = waiting || Boolean(outcome);
    guess.disabled = stake.disabled;
    say(message ?? 'Подключите соперника и выберите цвет.');
  }

  function render() {
    for (const [name, settings] of Object.entries(games)) {
      panel.querySelector('[data-game=' + name + ']').setAttribute('aria-pressed', name === game);
      byId(settings.visual).hidden = name !== game;
    }
    const settings = games[game];
    const lan = game === 'roulette' && rouletteMode === 'lan';
    byId('kazik-title').textContent = settings.name;
    byId('kazik-rules').textContent = lan
      ? 'Оба игрока ставят на цвет. Один угадавший забирает весь банк. Если угадали оба, ставки возвращаются. Если никто не угадал, банк сгорает.'
      : settings.rules;
    byId('guess-wrap').hidden = !guessing[game];
    byId('slot-payouts').hidden = game !== 'slots';
    byId('roulette-modes').hidden = game !== 'roulette';
    byId('roulette-link').hidden = true;
    byId('bet-guess').disabled = false;
    stake.disabled = game === 'durak' && Boolean(cardBet);
    submit.disabled = busy || (game === 'durak' && Boolean(cardBet));
    submit.hidden = Boolean(flight);
    submit.textContent = settings.action;
    cashOut.hidden = !flight;
    if (lan) updateDuel();
  }

  function drawReel(reel, symbol) {
    reel.icon.textContent = symbol.icon;
    reel.icon.style.color = symbol.color;
    reel.label.textContent = symbol.name;
  }

  async function spin(amount) {
    const chosen = Array.from({ length: 3 }, pickSymbol);
    const matches = new Set(chosen).size;
    const payout = amount * (matches === 1 ? chosen[0].payout : matches === 2 ? 1 : 0);
    await playStake(amount, payout);
    const machine = byId('slot-machine');
    machine.classList.remove('win');
    machine.classList.add('spinning');
    reels.forEach(({ reel }) => reel.classList.remove('stopped'));
    const animate = !reducedMotion();
    const timers = animate ? reels.map((reel) => setInterval(() => drawReel(reel, pickSymbol()), 90)) : [];
    for (const [index, reel] of reels.entries()) {
      if (animate) await wait(index === 0 ? 530 : 210);
      clearInterval(timers[index]);
      drawReel(reel, chosen[index]);
      reel.reel.classList.add('stopped');
    }
    machine.classList.remove('spinning');
    machine.classList.toggle('win', payout > amount);
    say(matches === 2 ? 'Пара. Ставка возвращена.' : payout
      ? 'Три символа! Выплата: ' + coins.format(payout) + ' монет.'
      : 'Совпадений нет. Ставка сгорела.');
  }

  async function resolveGuess(amount, prediction) {
    let outcome, label, factor;
    if (game === 'roulette') {
      outcome = randomInt(37);
      factor = prediction === colorOf(outcome) ? outcome === 0 ? 36 : 2 : 0;
      label = outcome + ' · ' + COLORS[colorOf(outcome)];
    } else if (game === 'dice') {
      outcome = randomInt(6) + 1;
      factor = prediction === String(outcome) ? 6 : 0;
      label = 'Выпало ' + outcome;
    } else {
      outcome = randomInt(2);
      factor = prediction === String(outcome) ? 2 : 0;
      label = guessing.coin[outcome][1];
    }
    await playStake(amount, amount * factor);
    if (game === 'roulette') {
      wheel.classList.add('rolling');
      if (!reducedMotion()) await wait(680);
      showNumber(outcome);
      wheel.classList.remove('rolling');
    } else if (game === 'dice') {
      byId('dice-visual').textContent = '⚀⚁⚂⚃⚄⚅'[outcome - 1];
    } else {
      byId('coin-visual').textContent = outcome === 0 ? 'О' : 'Р';
    }
    say(label + (factor ? '. Выплата: ' + coins.format(amount * factor) + ' монет.' : '. Ставка сгорела.'));
  }

  async function startFlight(amount) {
    const id = 'flight:' + crypto.randomUUID();
    await reserve(id, amount);
    const sample = randomInt(1_000_000) / 1_000_000;
    const crash = Math.max(1.02, Math.min(100, Math.floor(98 / (1 - sample)) / 100));
    flight = { id, amount, crash, start: performance.now() };
    byId('rocket-visual').classList.add('flying');
    say('Ракетка в полёте.');
    render();
    requestAnimationFrame(tick);
  }

  function multiplier(now) {
    return Math.exp(Math.max(0, now - flight.start) / 4200);
  }

  function tick(now) {
    if (!flight) return;
    const value = multiplier(now);
    byId('rocket-value').textContent = formatMultiplier(Math.min(value, flight.crash));
    if (value >= flight.crash) void finishFlight(now, false);
    else requestAnimationFrame(tick);
  }

  async function finishFlight(now, cashing) {
    if (!flight) return;
    const winnings = multiplier(now) < flight.crash && cashing
      ? Math.floor(flight.amount * Math.floor(multiplier(now) * 100) / 100)
      : 0;
    const finished = flight;
    flight = null;
    busy = true;
    byId('rocket-visual').classList.remove('flying');
    render();
    try {
      await settle(finished.id, winnings);
      await discardRound(finished.id);
      if (winnings) say('Забрано ' + coins.format(winnings) + ' монет.');
      else {
        byId('rocket-value').textContent = formatMultiplier(finished.crash);
        say('Падение на ' + formatMultiplier(finished.crash) + '. Ставка сгорела.');
      }
    } catch (error) {
      say(error.message || 'Ошибка сохранения баланса.');
    } finally {
      busy = false;
      render();
    }
  }

  panel.addEventListener('click', (event) => {
    const button = event.target.closest('[data-game]');
    if (!button || busy || flight || cardBet || button.dataset.game === game) return;
    game = button.dataset.game;
    guess.replaceChildren(...(guessing[game] ?? []).map(([value, name]) => new Option(name, value)));
    say('');
    render();
  });

  byId('roulette-modes').addEventListener('click', (event) => {
    const button = event.target.closest('[data-roulette-mode]');
    if (!button || busy) return;
    rouletteMode = button.dataset.rouletteMode;
    for (const mode of event.currentTarget.children) {
      mode.setAttribute('aria-pressed', mode === button);
    }
    if (rouletteMode === 'solo') say('');
    render();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || flight || cardBet) return;
    busy = true;
    const amount = stake.valueAsNumber;
    render();
    try {
      if (game === 'roulette' && rouletteMode === 'lan') {
        if (duelView.outcome) await duel.next();
        else await duel.bet(amount, guess.value);
      } else if (game === 'slots') await spin(amount);
      else if (game === 'rocket') await startFlight(amount);
      else if (game === 'durak') {
        const id = 'durak:' + crypto.randomUUID();
        await reserve(id, amount);
        cardBet = { id, amount };
        say('Выберите карту для хода или возьмите карты со стола.');
        durak.begin();
      }
      else await resolveGuess(amount, guess.value);
    } catch (error) {
      if (game === 'roulette' && rouletteMode === 'lan') duel.showError(error.message);
      else say(error.message || 'Не удалось сохранить ставку.');
    } finally {
      busy = false;
      render();
    }
  });

  cashOut.addEventListener('click', () => void finishFlight(performance.now(), true));
  for (const [index, reel] of reels.entries()) drawReel(reel, symbols[index + 1]);
  byId('payout-list').replaceChildren(...symbols.map(({ name, payout }) => {
    const item = document.createElement('li');
    item.textContent = name + ' — ×' + payout;
    return item;
  }));
  function renderBalance() { byId('coin-balance').textContent = coins.format(balance()); }
  window.addEventListener('storage', renderBalance);
  window.addEventListener('parta-wallet', renderBalance);
  renderBalance();
  render();
}
