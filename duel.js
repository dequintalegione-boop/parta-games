import { hash } from './chance.js';
import { recordBet } from './profile.js';
import { read, save } from './storage.js';
import { coins, discardRound, reserve, settle, validStake } from './wallet.js';

const isCommitment = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const isSecret = (value) => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value);
const newRound = (number) => ({ number, mine: null, theirs: null, outcome: null, next: false, otherNext: false });

export function setupDuel(room, rules, render) {
  const { topic, history, valid, draw, guessed, label, validOutcome, validWeights } = rules;
  let connection = {};
  let round = newRound(1);
  let error = '';
  let queue = Promise.resolve();
  const key = () => topic + ':' + connection.id;
  const roundId = () => key() + ':' + round.number;
  const roomWallet = () => connection.managed ? connection.id : undefined;
  const ready = () => !connection.managed || Boolean(round.scenario);
  const validScenario = ({ outcome, weights }) => weights === undefined
    ? outcome === null || validOutcome(outcome)
    : outcome === null && Boolean(validWeights?.(weights));
  const commitment = ({ amount, color, secret }) => hash(JSON.stringify([roundId(), amount, color, secret]));

  function show() {
    const { connected, moderating } = connection;
    const { mine, theirs, outcome, next } = round;
    let message = '';
    if (connected) {
      if (outcome) {
        const { number, payout } = outcome;
        message = label(number) + '. ';
        message += payout === mine.amount ? 'Ставка возвращена.' : payout
          ? 'Вы забрали ' + coins.format(payout) + ' монет.' : 'Ставка сгорела.';
        if (next) message += ' Ждём соперника.';
      } else if (!ready()) message = 'Создатель ещё выбирает исход или случайный раунд.';
      else if (mine && theirs) message = 'Ставки приняты. Определяем общий результат.';
      else if (mine) message = 'Ставка принята. Ждём соперника.';
      else if (theirs) message = 'Соперник поставил ' + coins.format(theirs.amount) + ' монет.';
      else {
        const scenario = round.scenario;
        const summary = scenario?.weights ? 'Создатель настроил вероятности барабанов. '
          : scenario?.outcome != null ? 'Создатель задал исход раунда. ' : '';
        message = summary + 'Сделайте прогноз и поставьте монеты.';
      }
    } else if (mine && !outcome) message = 'Ставка сохранена. Подключитесь к той же комнате, чтобы завершить раунд.';
    render({ connected, outcome, next, waiting: !ready() || moderating || Boolean(mine && !outcome), message: error || message || undefined });
  }

  function store() {
    save(key(), round);
    show();
  }

  function sync() {
    const { mine, theirs, number, next } = round;
    const bet = mine?.funded ? { amount: mine.amount, color: mine.color, commit: mine.commit } : null;
    if (bet && theirs) bet.secret = mine.secret;
    const scenario = connection.managed && connection.identity === connection.starter ? round.scenario : undefined;
    room.send(topic, { number, next, bet, scenario });
  }

  function run(action) {
    const pending = queue.then(action);
    queue = pending.catch(() => {});
    return pending;
  }

  function showError(message) {
    error = message || 'Не удалось сохранить раунд.';
    show();
  }

  async function fundMine() {
    const mine = round.mine;
    if (!mine || mine.funded) return;
    try {
      await reserve(roundId(), mine.amount, roomWallet());
      mine.funded = true;
      store();
    } catch (failure) {
      round.mine = null;
      store();
      throw failure;
    }
  }

  async function resolve() {
    const { mine, theirs } = round;
    if (!ready() || round.outcome || !mine?.funded || !theirs?.secret) return;
    const entropy = await hash([roundId(), ...[mine.secret, theirs.secret].sort()].join(':'));
    const number = round.scenario?.outcome ?? draw(entropy, round.scenario?.weights);
    const payout = !guessed(number, mine.color) ? 0
      : guessed(number, theirs.color) ? mine.amount : mine.amount + theirs.amount;
    await settle(roundId(), payout, roomWallet());
    await recordBet(history, mine.amount, payout, { id: roundId(), detail: Array.isArray(number) ? number.join('') : number });
    round.outcome = { number, payout };
    store();
  }

  async function advance() {
    const previous = roundId();
    round = newRound(round.number + 1);
    store();
    sync();
    await discardRound(previous, roomWallet());
  }

  room.onRemovalCheck(() => run(() => Boolean(round.outcome || (!round.mine && !round.theirs))));

  room.onConnection((next) => {
    void run(async () => {
      if (connection.id !== next.id) round = next.id ? (read(topic + ':' + next.id) ?? newRound(1)) : newRound(1);
      connection = next;
      error = '';
      show();
      if (!connection.connected) return;
      await fundMine();
      sync();
      await resolve();
    }).catch((failure) => showError(failure.message));
  });

  room.onMessage(topic, (message, source) => {
    void run(async () => {
      if (!message || source.id !== connection.id || !connection.connected) return;
      if (message.number === round.number + 1 && round.next && round.outcome) await advance();
      if (message.number !== round.number) return;
      const scenario = message.scenario;
      if (connection.managed && source.opponent === source.starter &&
          !round.scenario && scenario && validScenario(scenario)) {
        round.scenario = { outcome: scenario.outcome, weights: scenario.weights };
        store();
      }
      if (!ready()) return;
      const bet = message.bet;
      if (bet && validStake(bet.amount) && valid(bet.color) && isCommitment(bet.commit)) {
        const previous = round.theirs;
        if (previous && (previous.commit !== bet.commit || previous.amount !== bet.amount || previous.color !== bet.color)) return;
        const secret = isSecret(bet.secret) && await commitment(bet) === bet.commit ? bet.secret : null;
        if (!previous || (secret && !previous.secret)) {
          round.theirs = { amount: bet.amount, color: bet.color, commit: bet.commit, secret };
          store();
          if (!previous) sync();
        }
      }
      if (message.next === true && !round.otherNext) {
        round.otherNext = true;
        store();
      }
      await resolve();
      if (round.outcome && round.next && round.otherNext) await advance();
    }).catch((failure) => showError(failure.message));
  });

  return {
    showError,
    configure(outcome, weights) {
      return run(() => {
        if (!connection.connected || !connection.managed || connection.identity !== connection.starter ||
            room.connection().moderating) throw new Error('Настройка доступна создателю подключённой комнаты.');
        if (round.scenario || round.mine || round.theirs || round.outcome) {
          throw new Error('Текущий раунд уже настроен. Завершите его и настройте следующий.');
        }
        const scenario = { outcome, weights };
        if (!validScenario(scenario)) throw new Error('Выберите допустимый исход или распределение вероятностей.');
        round.scenario = scenario;
        store();
        sync();
      });
    },
    bet(amount, color) {
      return run(async () => {
        if (!ready() || !connection.connected || room.connection().moderating || round.mine || !validStake(amount) || !valid(color)) {
          throw new Error('Проверьте ставку и подключение к комнате.');
        }
        error = '';
        const mine = { amount, color, secret: crypto.randomUUID(), funded: false };
        mine.commit = await commitment(mine);
        round.mine = mine;
        store();
        await fundMine();
        sync();
        await resolve();
      });
    },
    next() {
      return run(async () => {
        if (!connection.connected || room.connection().moderating || !round.outcome) return;
        error = '';
        round.next = true;
        store();
        sync();
        if (round.otherNext) await advance();
      });
    },
  };
}
