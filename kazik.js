import { difficulty, computerChallenge } from './difficulty.js';
import { setupNetworkDurak } from './durak-lan.js';
import { setupBlackjack, setupPoker } from './casino-cards.js';
import { setupSectors, MAX_SECTOR_PAYOUT } from './sectors.js';
import { stakeControls } from './stake-controls.js';
import { symbols, symbolIndex, validWeights } from './slot-symbols.js';
import { testMode, testOptions } from './test-state.js';
import { balance, coins, discardRound, playStake, reserve, settle } from './wallet.js';
import { COLORS, colorOf, dicePayout, randomInt, rouletteMultiplier, validRoulettePrediction } from './chance.js';
import { randomCrash, setupRocket } from './rocket.js';
import { formatMultiplier, recordBet } from './profile.js';
import { setDiagnostic } from './diagnostics.js';
import { setupDuel } from './duel.js';
import { setupDurak } from './durak.js';

const byId = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const games = {
  blackjack: { name: 'Блэкджек', visual: 'blackjack-visual', action: 'Раздать карты', rules: 'Наберите больше очков, чем дилер, не переходя 21. Дилер берёт до 17. Блэкджек платит ×2,5 с возвратом ставки, обычная победа — ×2.' },
  poker: { name: 'Покер', visual: 'poker-visual', action: 'Раздать карты', rules: 'Видеопокер на пяти картах. Оставьте любые карты и обменяйте остальные. Выплата начинается с пары валетов.' },
  sectors: { name: 'Шесть секторов', visual: 'sectors-visual', action: 'Начать раунд', rules: 'Открывайте сектора. Один из шести завершает раунд проигрышем. Каждый безопасный сектор добавляет 0,25 к выплате. Забрать можно после первого удачного открытия.' },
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
const slotBets = [['3', 'Без совпадений'], ['2', 'Пара'], ['1', 'Три одинаковых']];
const isNumber = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const drawValue = (entropy, size) => Number.parseInt(entropy.slice(0, 13), 16) % size;
const diceFacesValid = (value) => /^[1-6]{1,6}$/.test(value) && new Set(value).size === value.length;
const duels = {
  roulette: {
    topic: 'roulette', history: 'duel', valid: validRoulettePrediction, validOutcome: (value) => isNumber(value, 0, 36),
    draw: (entropy) => drawValue(entropy, 37),
    guessed: (outcome, bet) => rouletteMultiplier(outcome, bet) > 0,
    label: (outcome) => outcome + ' · ' + COLORS[colorOf(outcome)],
  },
  coin: {
    topic: 'coin-duel', history: 'coin-duel', valid: (bet) => bet === '0' || bet === '1', validOutcome: (value) => isNumber(value, 0, 1),
    draw: (entropy) => drawValue(entropy, 2), guessed: (outcome, bet) => String(outcome) === bet,
    label: (outcome) => coinSides[outcome][1],
  },
  dice: {
    topic: 'dice-duel', history: 'dice-duel', validOutcome: (value) => isNumber(value, 1, 6),
    valid: (bet) => typeof bet === 'string' && (bet === 'even' || bet === 'odd' || diceFacesValid(bet)),
    draw: (entropy) => drawValue(entropy, 6) + 1,
    guessed: (outcome, bet) => dicePayout(outcome, diceFacesValid(bet) ? [...bet].map(Number) : bet, 1) > 0,
    label: (outcome) => 'Выпало ' + outcome,
  },
  slots: {
    topic: 'slots-duel', history: 'slots-duel', valid: (bet) => ['1', '2', '3'].includes(bet),
    validOutcome: (value) => Array.isArray(value) && value.length === 3 && value.every((symbol) => isNumber(symbol, 0, symbols.length - 1)),
    validWeights,
    draw: (entropy, weights) => Array.from({ length: 3 }, (_, index) =>
      symbolIndex(Number.parseInt(entropy.slice(index * 8, index * 8 + 8), 16) % (weights ? 1000 : 100), weights)),
    guessed: (outcome, bet) => new Set(outcome).size === Number(bet),
    label: (outcome) => outcome.map((index) => symbols[index].name).join(' · '),
  },
};
const rouletteNumbers = Array.from({ length: 37 }, (_, number) => [number, number]);

function setOptions(select, options) {
  select.replaceChildren(...options.map(([value, name]) => new Option(name, value)));
}

function pickSymbol() {
  return symbols[symbolIndex(randomInt(100))];
}

export function setupKazik(room) {
  const form = byId('bet-form');
  const stake = byId('bet-amount');
  const shortcuts = stakeControls(stake, availableBalance);
  byId('kazik-stake-shortcuts').append(shortcuts);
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
  const gameModes = {};
  const lan = () => gameModes[game] === 'lan';
  const durakLan = () => game === 'durak' && lan();
  let busy = false;
  let cardBet = null;
  let botPlan;
  const opponents = new Map();
  const cardOpponents = () => game === 'durak' || game === 'blackjack';
  const computer = byId('kazik-computer-status');
  let race;
  const botLevel = difficulty('kazik', byId('kazik-rules'), {
    visible: () => !lan() && (cardOpponents() || race?.checked),
    change: () => { opponents.delete(game); showComputer(); render(); },
  });
  race = computerChallenge(botLevel.select.parentElement);
  const scoreMatch = () => !lan() && !cardOpponents() && race.checked;

  function showComputer(last = '') {
    computer.hidden = !scoreMatch();
    if (computer.hidden) return;
    const match = opponents.get(game);
    computer.textContent = last || (match
      ? 'Вы ' + match.player + ' : ' + match.bot + ' компьютер'
      : 'Счёт на пять раундов. ' + ['Вы начинаете с одним очком.', 'Начальный счёт 0 : 0.', 'Компьютер начинает с одним очком.'][botLevel.level()]);
  }

  function compare(player, value, text) {
    if (!scoreMatch()) return;
    const over = opponents.get(game);
    const match = over && over.round < 5 ? over : {
      player: Number(botLevel.level() === 0), bot: Number(botLevel.level() === 2), round: 0,
    };
    if (player > value) match.player++;
    if (value > player) match.bot++;
    match.round++;
    opponents.set(game, match);
    const outcome = match.round !== 5 ? '' : match.player === match.bot ? ' Ничья.' :
      match.player > match.bot ? ' Вы выиграли серию.' : ' Компьютер выиграл серию.';
    showComputer('Компьютер: ' + text + '. · Раунд ' + match.round + '/5 · Вы ' +
      match.player + ' : ' + match.bot + ' компьютер.' + outcome);
  }

  race.addEventListener('change', () => { opponents.delete(game); botLevel.refresh(); showComputer(); });
  const upcoming = new Map();
  const views = {};
  const setups = Object.fromEntries(Object.entries(duels).map(([name, rules]) => [
    name, setupDuel(room, rules, (view) => {
      views[name] = view;
      if (game === name && lan()) updateDuel();
    }),
  ]));
  const say = (message) => { result.textContent = message; };
  const rocket = setupRocket({ say, changed: render, ended: ({ crash, player }) => {
    if (botPlan) {
      const value = botPlan < crash ? botPlan : 0;
      compare(player, value, value ? 'забрал на ' + formatMultiplier(value) : 'не успел забрать');
    }
    botPlan = null;
    upcoming.delete('rocket');
    prepare();
  } });
  async function finishCards(multiplier, message, opponent) {
    if (!cardBet) return;
    const { id, amount, name } = cardBet;
    try {
      const payout = Math.floor(amount * multiplier);
      await settle(id, payout);
      await recordBet(name, amount, payout, { id });
      await discardRound(id);
      say(message + (payout ? ' Выплата: ' + coins.format(payout) + ' монет.' : ' Ставка сгорела.'));
      if (opponent) compare(multiplier, opponent.value, opponent.text);
      else if (name === 'sectors' && botPlan) {
        compare(multiplier, botPlan.value, botPlan.text);
        botPlan = null;
      }
    } catch (error) {
      say(error.message || 'Ошибка сохранения ставки.');
    } finally {
      cardBet = null;
      upcoming.delete(name);
      prepare();
      render();
    }
  }

  const durak = setupDurak(byId('durak-visual'), (outcome) => finishCards(outcome === 'win' ? 2 : outcome === 'draw' ? 1 : 0,
    outcome === 'win' ? 'Победа!' : outcome === 'draw' ? 'Ничья.' : 'Соперник победил.'), botLevel.level);
  const networkDurak = setupNetworkDurak(room, durakLan);
  const cardTables = {
    durak: [durak, 2],
    blackjack: [setupBlackjack(byId('blackjack-visual'), finishCards, botLevel.level), 2.5],
    poker: [setupPoker(byId('poker-visual'), finishCards, () => scoreMatch() ? botLevel.level() : null), 250],
    sectors: [setupSectors(byId('sectors-visual'), finishCards), MAX_SECTOR_PAYOUT],
  };

  function showNumber(number) {
    roulette.textContent = number;
    roulette.dataset.color = colorOf(number);
  }

  function updateDuel() {
    const { connected, outcome, message, waiting, next } = views[game] ?? {};
    byId('roulette-link').hidden = connected;
    if (outcome) {
      const value = outcome.number;
      if (game === 'roulette') showNumber(value);
      if (game === 'coin') byId('coin-visual').textContent = value === 0 ? 'О' : 'Р';
      if (game === 'dice') byId('dice-visual').textContent = '⚀⚁⚂⚃⚄⚅'[value - 1];
      if (game === 'slots') reels.forEach((reel, index) => drawReel(reel, symbols[value[index]]));
    } else if (game === 'roulette') {
      roulette.textContent = '–';
      delete roulette.dataset.color;
    }
    submit.textContent = outcome ? 'Следующий раунд' : 'Поставить';
    submit.disabled = busy || !connected || waiting || next;
    stake.disabled = waiting || Boolean(outcome);
    shortcuts.disabled = stake.disabled;
    guess.disabled = stake.disabled;
    kind.disabled = stake.disabled;
    dicePicks.disabled = stake.disabled;
    say(message ?? 'Подключите соперника и сделайте прогноз.');
  }

  function render() {
    for (const [name, settings] of Object.entries(games)) {
      panel.querySelector('[data-game=' + name + ']').setAttribute('aria-pressed', name === game);
      byId(settings.visual).hidden = name !== game || (name === 'durak' && durakLan());
    }
    const settings = games[game];
    race.parentElement.hidden = lan() || cardOpponents();
    race.disabled = busy || Boolean(cardBet) || rocket.active;
    botLevel.select.disabled = race.disabled;
    botLevel.refresh();
    computer.hidden = !scoreMatch();
    byId('kazik-title').textContent = settings.name;
    if (game === 'blackjack') {
      byId('kazik-rules').textContent = settings.rules.replace('Дилер берёт до 17.',
        ['Дилер берёт до 16.', 'Дилер берёт до 17.', 'Дилер берёт до 17 и берёт ещё при мягких 17 с тузом.'][botLevel.level()]);
    } else byId('kazik-rules').textContent = durakLan() ? 'Подкидной дурак вдвоём. Можно играть без ставки или на общий банк.' : lan()
      ? 'Оба игрока делают прогноз. Один угадавший забирает весь банк. Если угадали оба, ставки возвращаются. Если никто не угадал, банк сгорает.'
      : settings.rules;
    byId('bet-kind-wrap').hidden = !kinds[game];
    dicePicks.hidden = game !== 'dice' || kind.value !== 'faces';
    byId('guess-wrap').hidden = game !== 'roulette' && game !== 'coin' && !(game === 'dice' && kind.value === 'parity') && !(game === 'slots' && lan());
    byId('slot-payouts').hidden = game !== 'slots' || lan();
    byId('roulette-modes').hidden = (!duels[game] && game !== 'durak') || testMode;
    for (const button of byId('roulette-modes').children) {
      button.setAttribute('aria-pressed', button.dataset.rouletteMode === (gameModes[game] ?? 'solo'));
    }
    byId('roulette-link').hidden = !durakLan() || room.connection().connected;
    form.hidden = durakLan();
    guess.disabled = false;
    kind.disabled = false;
    dicePicks.disabled = false;
    stake.disabled = Boolean(cardBet) || (game === 'rocket' && rocket.active);
    submit.disabled = busy || Boolean(cardBet);
    shortcuts.disabled = stake.disabled || submit.disabled;
    submit.hidden = rocket.active || Boolean(cardBet);
    submit.textContent = settings.action;
    cashOut.hidden = !rocket.canCash;
    if (lan() && !durakLan()) updateDuel();
    networkDurak.render();
    renderBalance();
  }

  function drawReel(reel, symbol) {
    reel.icon.textContent = symbol.icon;
    reel.icon.style.color = symbol.color;
    reel.label.textContent = symbol.name;
  }

  function nextValue(name) {
    const config = testMode ? testOptions() : {};
    if (name === 'slots') {
      const preset = config.slots;
      const base = preset === 0 ? symbols.slice(0, 3) : preset === 1 ? [symbols[0], symbols[0], symbols[1]]
        : preset === 2 ? Array(3).fill(symbols.at(-1)) : Array.from({ length: 3 }, pickSymbol);
      return base.map((symbol, index) => symbols[config['slot' + (index + 1)]] ?? symbol);
    }
    if (name === 'rocket') return config.rocket ?? randomCrash();
    if (name === 'dice') return config.dice ?? (randomInt(6) + 1);
    if (name === 'coin') return config.coin ?? randomInt(2);
    if (name === 'roulette') return config.roulette ?? randomInt(37);
    return durak.prepare();
  }

  function prepare() {
    if (!testMode || rocket.active || cardBet || (cardTables[game] && game !== 'durak')) return;
    if (!upcoming.has(game)) upcoming.set(game, nextValue(game));
    const value = upcoming.get(game);
    const preview = game === 'slots' ? value.map(({ name }) => name).join(' · ')
      : game === 'rocket' ? formatMultiplier(value) : game === 'coin' ? coinSides[value][1]
      : game === 'durak' ? durak.preview(value) : String(value);
    setDiagnostic(game, 'Следующий раунд: ' + preview);
  }

  function takePrepared(name) {
    return testMode && upcoming.has(name) ? upcoming.get(name) : nextValue(name);
  }

  async function spin(amount) {
    const opponent = scoreMatch() ? Array.from({ length: 3 }, pickSymbol) : null;
    const chosen = takePrepared('slots');
    const matches = new Set(chosen).size;
    const payout = amount * (matches === 1 ? chosen[0].payout : matches === 2 ? 1 : 0);
    await playStake(amount, payout);
    await recordBet('slots', amount, payout);
    upcoming.delete('slots');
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
    if (opponent) {
      const groups = new Set(opponent).size;
      compare(payout / amount, groups === 1 ? opponent[0].payout : groups === 2 ? 1 : 0,
        opponent.map(({ name }) => name).join(' · '));
    }
  }

  function computerGuess(prediction) {
    if (Array.isArray(prediction)) {
      const faces = [1, 2, 3, 4, 5, 6];
      const picked = Array.from({ length: prediction.length }, () => faces.splice(randomInt(faces.length), 1)[0]);
      return { value: picked, label: picked.join(', ') };
    }
    const options = [...guess.options];
    const option = options[randomInt(options.length)];
    return { value: option.value, label: option.textContent };
  }

  async function resolveGuess(amount, prediction) {
    const opponent = scoreMatch() ? computerGuess(prediction) : null;
    const outcome = takePrepared(game);
    let label, payout;
    if (game === 'roulette') {
      payout = amount * rouletteMultiplier(outcome, prediction);
      label = outcome + ' · ' + COLORS[colorOf(outcome)];
    } else if (game === 'dice') {
      payout = dicePayout(outcome, prediction, amount);
      label = 'Выпало ' + outcome;
    } else {
      payout = prediction === String(outcome) ? amount * 2 : 0;
      label = coinSides[outcome][1];
    }
    await playStake(amount, payout);
    await recordBet(game, amount, payout, { detail: outcome });
    upcoming.delete(game);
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
    if (opponent) {
      const value = game === 'roulette' ? rouletteMultiplier(outcome, opponent.value)
        : game === 'dice' ? dicePayout(outcome, opponent.value, amount) / amount
        : String(outcome) === opponent.value ? 2 : 0;
      compare(payout / amount, value, opponent.label + (value ? ', угадал' : ', промах'));
    }
  }

  function renderGuessOptions() {
    if (game === 'slots' && lan()) setOptions(guess, slotBets);
    else if (game === 'coin') setOptions(guess, coinSides);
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
    window.dispatchEvent(new CustomEvent('parta-kazik-game', { detail: game }));
    prepare();
    setOptions(kind, kinds[game] ?? []);
    renderGuessOptions();
    if (game === 'rocket') rocket.renderHistory();
    showComputer();
    say('');
    render();
  });

  byId('roulette-modes').addEventListener('click', (event) => {
    const button = event.target.closest('[data-roulette-mode]');
    if (!button || busy || cardBet || rocket.active) return;
    gameModes[game] = button.dataset.rouletteMode;
    if (!lan()) say('');
    showComputer();
    if (game === 'slots') renderGuessOptions();
    render();
  });

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || rocket.active || cardBet || durakLan()) return;
    busy = true;
    const amount = stake.valueAsNumber;
    render();
    try {
      if (lan()) {
        if (views[game]?.outcome) await setups[game].next();
        else {
          const picked = prediction();
          await setups[game].bet(amount, Array.isArray(picked) ? picked.join('') : picked);
        }
      } else if (game === 'slots') await spin(amount);
      else if (game === 'rocket') {
        botPlan = scoreMatch() ? [1.7, 1.45, 1.25][botLevel.level()] : null;
        const crash = takePrepared('rocket');
        await rocket.start(amount, crash);
        if (testMode) setDiagnostic('rocket', 'Падение в этом полёте: ' + formatMultiplier(crash));
      }
      else if (cardTables[game]) {
        const id = 'cards:' + crypto.randomUUID();
        const [table, maximum] = cardTables[game];
        await reserve(id, amount, undefined, Math.ceil(amount * maximum));
        cardBet = { id, amount, name: game };
        if (game === 'sectors' && scoreMatch()) {
          const picked = [3, 2, 1][botLevel.level()];
          const safe = randomInt(6) >= picked;
          botPlan = { value: safe ? 1 + picked / 4 : 0,
            text: safe ? 'открыл безопасных секторов — ' + picked : 'нарвался на проигрышный сектор' };
        }
        say('');
        table.begin(game === 'durak' ? takePrepared('durak') : undefined);
      }
      else await resolveGuess(amount, prediction());
    } catch (error) {
      if (lan()) setups[game].showError(error.message);
      else say(error.message || 'Не удалось сохранить ставку.');
    } finally {
      busy = false;
      prepare();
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
  function availableBalance() {
    const current = room.connection();
    return balance(lan() && current.managed ? current.id : undefined);
  }

  function renderBalance() {
    const current = room.connection();
    const managed = lan() && current.managed;
    byId('balance-label').textContent = managed ? 'Монеты комнаты' : 'Игровой баланс';
    byId('coin-balance').textContent = coins.format(availableBalance());
  }
  room.onConnection(render);
  window.addEventListener('storage', renderBalance);
  window.addEventListener('parta-wallet', renderBalance);
  window.addEventListener('parta-test-options', () => {
    upcoming.clear();
    const crash = testOptions().rocket;
    if (game === 'rocket' && testMode && rocket.setCrash(crash)) {
      setDiagnostic('rocket', 'Падение в этом полёте: ' + formatMultiplier(crash));
    }
    prepare();
  });
  renderBalance();
  prepare();
  render();
  return { configure: (name, value, weights) => setups[name]?.configure(value, weights) };
}
