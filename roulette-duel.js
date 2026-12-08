import { COLORS, colorOf, hash, rouletteMultiplier, validRoulettePrediction } from './chance.js';
import { recordBet } from './profile.js';
import { read, save } from './storage.js';
import { coins, discardRound, reserve, settle, validStake } from './wallet.js';

const TOPIC = 'roulette';
const isCommitment = (value) => typeof value === 'string' && /^[a-f0-9]{64}$/.test(value);
const isSecret = (value) => typeof value === 'string' && /^[0-9a-f-]{36}$/.test(value);
const newRound = (number) => ({ number, mine: null, theirs: null, outcome: null, next: false, otherNext: false });

export function setupRouletteDuel(room, render) {
  let connection = {};
  let round = newRound(1);
  let error = '';
  let queue = Promise.resolve();
  const key = () => 'roulette:' + connection.id;
  const roundId = () => key() + ':' + round.number;
  const commitment = ({ amount, color, secret }) => hash(JSON.stringify([roundId(), amount, color, secret]));

  function show() {
    const { connected, moderating } = connection;
    const { mine, theirs, outcome, next } = round;
    let message = '';
    if (connected) {
      if (outcome) {
        const { number, payout } = outcome;
        message = number + ' · ' + COLORS[colorOf(number)] + '. ';
        message += payout === mine.amount ? 'Ставка возвращена.' : payout
          ? 'Вы забрали ' + coins.format(payout) + ' монет.' : 'Ставка сгорела.';
        if (next) message += ' Ждём соперника.';
      } else if (mine && theirs) message = 'Ставки приняты. Определяем общий результат.';
      else if (mine) message = 'Ставка принята. Ждём соперника.';
      else if (theirs) message = 'Соперник поставил ' + coins.format(theirs.amount) + ' монет.';
      else message = 'Сделайте прогноз и поставьте монеты.';
    } else if (mine && !outcome) message = 'Ставка сохранена. Подключитесь к той же комнате, чтобы завершить раунд.';
    render({ connected, outcome, next, waiting: moderating || Boolean(mine && !outcome), message: error || message || undefined });
  }

  function store() {
    save(key(), round);
    show();
  }

  function sync() {
    const { mine, theirs, number, next } = round;
    const bet = mine?.funded ? { amount: mine.amount, color: mine.color, commit: mine.commit } : null;
    if (bet && theirs) bet.secret = mine.secret;
    room.send(TOPIC, { number, next, bet });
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
      await reserve(roundId(), mine.amount);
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
    if (round.outcome || !mine?.funded || !theirs?.secret) return;
    const entropy = await hash([roundId(), ...[mine.secret, theirs.secret].sort()].join(':'));
    const number = Number.parseInt(entropy.slice(0, 13), 16) % 37;
    const guessed = rouletteMultiplier(number, mine.color) > 0;
    const otherGuessed = rouletteMultiplier(number, theirs.color) > 0;
    const payout = !guessed ? 0 : otherGuessed ? mine.amount : mine.amount + theirs.amount;
    await settle(roundId(), payout);
    await recordBet('duel', mine.amount, payout, { id: roundId(), detail: number });
    round.outcome = { number, payout };
    store();
  }

  async function advance() {
    const previous = roundId();
    round = newRound(round.number + 1);
    store();
    sync();
    await discardRound(previous);
  }

  room.onRemovalCheck(() => run(() => Boolean(round.outcome || (!round.mine && !round.theirs))));

  room.onConnection((next) => {
    void run(async () => {
      if (connection.id !== next.id) round = next.id ? (read('roulette:' + next.id) ?? newRound(1)) : newRound(1);
      connection = next;
      error = '';
      show();
      if (!connection.connected) return;
      await fundMine();
      sync();
      await resolve();
    }).catch((failure) => showError(failure.message));
  });

  room.onMessage(TOPIC, (message, source) => {
    void run(async () => {
      if (!message || source.id !== connection.id || !connection.connected) return;
      if (message.number === round.number + 1 && round.next && round.outcome) await advance();
      if (message.number !== round.number) return;
      const bet = message.bet;
      if (bet && validStake(bet.amount) && validRoulettePrediction(bet.color) && isCommitment(bet.commit)) {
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
    bet(amount, color) {
      return run(async () => {
        if (!connection.connected || room.connection().moderating || round.mine || !validStake(amount) || !validRoulettePrediction(color)) {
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
