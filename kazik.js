import { testMode, testOptions } from './test-state.js';
import { balance, coins, discardRound, playStake, reserve, settle } from './wallet.js';
import { COLORS, colorOf, dicePayout, randomInt, rouletteMultiplier } from './chance.js';
import { setupRocket } from './rocket.js';
import { recordBet } from './profile.js';
import { setupRouletteDuel } from './roulette-duel.js';
import { setupDurak } from './durak.js';

const byId = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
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
  roulette: { name: 'Рулетка', visual: 'roulette-visual', action: 'Крутить', rules: 'Цвет и чётность платят ×2. Точное число и зелёный ноль — ×36. Ноль не считается чётным в рулетке.' },
  dice: { name: 'Кубик', visual: 'dice-visual', action: 'Бросить кубик', rules: 'Выберите одну или несколько граней. При попадании выплата равна ставке × 6 ÷ число граней, с округлением вниз. Чётность платит ×2.' },
  coin: { name: 'Монетка', visual: 'coin-visual', action: 'Подбросить', rules: 'Орёл или решка? Угадали сторону — получите двойную ставку.' },
  durak: { name: 'Дурак', visual: 'durak-visual', action: 'Начать партию', rules: 'Подкидной дурак против компьютера. Победа платит ×2, ничья возвращает ставку.' },
  rocket: { name: 'Ракетка', visual: 'rocket-visual', action: 'Запустить', rules: 'Заберите ставку по текущему множителю до падения. После падения ставка сгорает.' },
};
const kinds = {
  roulette: [['color', 'Цвет'], ['parity', 'Чётное / нечётное'], ['number', 'Число']],
  dice: [['faces', 'Грани'], ['parity', 'Чётное / нечётное']],
};
const colors = [['red', 'Красное'], ['black', 'Чёрное'], ['green', 'Зелёный ноль']];
const parity = [['even', 'Чётное'], ['odd', 'Нечётное']];
const coinSides = [['0', 'Орёл'], ['1', 'Решка']];
const rouletteNumbers = Array.from({ length: 37 }, (_, number) => [number, number]);

function setOptions(select, options) {
  select.replaceChildren(...options.map(([value, name]) => new Option(name, value)));
}

function pickSymbol() {
  let index = randomInt(100);
  return symbols.find(({ weight }) => (index -= weight) < 0);
}

export function setupKazik(room) {
  const form = byId('bet-form');
  const stake = byId('bet-amount');
  const guess = byId('bet-guess');
  const kind = byId('bet-kind');
  const dicePicks = byId('dice-picks');
  const diceFaces = Array.from({ length: 6 }, (_, index) => {
    const label = document.createElement('label');
    const input = document.createElement('input');
    const face = document.createElement('span');
    input.type = 'checkbox';
    input.value = index + 1;
    input.checked = index === 0;
    face.textContent = index + 1;
    label.append(input, face);
    dicePicks.querySelector('.dice-picks').append(label);
    return input;
  });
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
  let cardBet = null;
  let duelView = {};
  const duel = setupRouletteDuel(room, (view) => {
    duelView = view;
    if (game === 'roulette' && rouletteMode === 'lan') updateDuel();
  });
  const say = (message) => { result.textContent = message; };
  const rocket = setupRocket({ say, changed: render });
  const durak = setupDurak(byId('durak-visual'), async (outcome) => {
    const { id, amount } = cardBet;
    try {
      const payout = outcome === 'win' ? amount * 2 : outcome === 'draw' ? amount : 0;
      await settle(id, payout);
      await recordBet('durak', amount, payout, { id });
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
    kind.disabled = stake.disabled;
    say(message ?? 'Подключите соперника и сделайте прогноз.');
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
      ? 'Оба игрока выбирают цвет, чётность или число. Один угадавший забирает весь банк. Если угадали оба, ставки возвращаются. Если никто не угадал, банк сгорает.'
      : settings.rules;
    byId('bet-kind-wrap').hidden = !kinds[game];
    dicePicks.hidden = game !== 'dice' || kind.value !== 'faces';
    byId('guess-wrap').hidden = game !== 'roulette' && game !== 'coin' && !(game === 'dice' && kind.value === 'parity');
    byId('slot-payouts').hidden = game !== 'slots';
    byId('roulette-modes').hidden = game !== 'roulette' || testMode;
    byId('roulette-link').hidden = true;
    guess.disabled = false;
    kind.disabled = false;
    stake.disabled = (game === 'durak' && Boolean(cardBet)) || (game === 'rocket' && rocket.active);
    submit.disabled = busy || (game === 'durak' && Boolean(cardBet));
    submit.hidden = rocket.active;
    submit.textContent = settings.action;
    cashOut.hidden = !rocket.canCash;
    if (lan) updateDuel();
  }

  function drawReel(reel, symbol) {
    reel.icon.textContent = symbol.icon;
    reel.icon.style.color = symbol.color;
    reel.label.textContent = symbol.name;
  }

  async function spin(amount) {
    const preset = testMode ? testOptions().slots : null;
    const chosen = preset === 0 ? symbols.slice(0, 3) : preset === 1 ? [symbols[0], symbols[0], symbols[1]]
      : preset === 2 ? Array(3).fill(symbols.at(-1)) : Array.from({ length: 3 }, pickSymbol);
    const matches = new Set(chosen).size;
    const payout = amount * (matches === 1 ? chosen[0].payout : matches === 2 ? 1 : 0);
    await playStake(amount, payout);
    await recordBet('slots', amount, payout);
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
    const preset = testMode ? testOptions()[game] : undefined;
    let outcome, label, payout;
    if (game === 'roulette') {
      outcome = preset ?? randomInt(37);
      payout = amount * rouletteMultiplier(outcome, prediction);
      label = outcome + ' · ' + COLORS[colorOf(outcome)];
    } else if (game === 'dice') {
      outcome = preset ?? (randomInt(6) + 1);
      payout = dicePayout(outcome, prediction, amount);
      label = 'Выпало ' + outcome;
    } else {
      outcome = preset ?? randomInt(2);
      payout = prediction === String(outcome) ? amount * 2 : 0;
      label = coinSides[outcome][1];
    }
    await playStake(amount, payout);
    await recordBet(game, amount, payout, { detail: outcome });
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
    say(label + (payout ? '. Выплата: ' + coins.format(payout) + ' монет.' : '. Ставка сгорела.'));
  }

  function renderGuessOptions() {
    if (game === 'coin') setOptions(guess, coinSides);
    else if (kind.value === 'parity') setOptions(guess, parity);
    else if (kind.value === 'number') setOptions(guess, rouletteNumbers);
    else if (kind.value === 'color') setOptions(guess, colors);
    else setOptions(guess, []);
  }

  kind.addEventListener('change', () => {
    renderGuessOptions();
    render();
  });

  function prediction() {
    if (game !== 'dice' || kind.value === 'parity') return guess.value;
    const picked = diceFaces.filter(({ checked }) => checked).map(({ value }) => Number(value));
    if (!picked.length) throw new Error('Выберите хотя бы одну грань кубика.');
    return picked;
  }

  panel.addEventListener('click', (event) => {
    const button = event.target.closest('[data-game]');
    if (!button || busy || rocket.active || cardBet || button.dataset.game === game) return;
    game = button.dataset.game;
    setOptions(kind, kinds[game] ?? []);
    renderGuessOptions();
    if (game === 'rocket') rocket.renderHistory();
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
    if (busy || rocket.active || cardBet) return;
    busy = true;
    const amount = stake.valueAsNumber;
    render();
    try {
      if (game === 'roulette' && rouletteMode === 'lan') {
        if (duelView.outcome) await duel.next();
        else await duel.bet(amount, guess.value);
      } else if (game === 'slots') await spin(amount);
      else if (game === 'rocket') await rocket.start(amount);
      else if (game === 'durak') {
        const id = 'durak:' + crypto.randomUUID();
        await reserve(id, amount);
        cardBet = { id, amount };
        say('Выберите карту для хода или возьмите карты со стола.');
        durak.begin();
      }
      else await resolveGuess(amount, prediction());
    } catch (error) {
      if (game === 'roulette' && rouletteMode === 'lan') duel.showError(error.message);
      else say(error.message || 'Не удалось сохранить ставку.');
    } finally {
      busy = false;
      render();
    }
  });

  cashOut.addEventListener('click', rocket.cashOut);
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
