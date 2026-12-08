import { testMode } from './test-state.js';

const KEY = testMode ? 'parta:test-wallet' : 'parta:kazik-wallet';
export const STARTING_BALANCE = 10_000;
export const MAX_STAKE = 1_000_000;
export const coins = new Intl.NumberFormat('ru-RU');

function load() {
  const saved = localStorage.getItem(KEY);
  return saved ? JSON.parse(saved) : { balance: STARTING_BALANCE, rounds: {} };
}

export function balance() {
  try {
    return load().balance;
  } catch {
    return STARTING_BALANCE;
  }
}

function update(edit) {
  function transaction() {
    const wallet = load();
    const result = edit(wallet);
    localStorage.setItem(KEY, JSON.stringify(wallet));
    window.dispatchEvent(new Event('parta-wallet'));
    return result;
  }
  return navigator.locks ? navigator.locks.request(KEY, transaction) : Promise.resolve().then(transaction);
}

export function validStake(amount) {
  return Number.isInteger(amount) && amount >= 1 && amount <= MAX_STAKE;
}

export function playStake(stake, payout) {
  return update((wallet) => {
    checkStake(wallet, stake);
    wallet.balance += payout - stake;
  });
}

function checkStake(wallet, stake) {
  if (!validStake(stake)) throw new Error('Укажите целую ставку от 1 до ' + coins.format(MAX_STAKE) + ' монет.');
  if (wallet.balance < stake) throw new Error('На балансе недостаточно монет.');
}

export function reserve(id, stake) {
  return update((wallet) => {
    wallet.rounds ??= {};
    const existing = wallet.rounds[id];
    if (existing) {
      if (existing.stake !== stake) throw new Error('Ставка в этом раунде уже зафиксирована.');
      return;
    }
    checkStake(wallet, stake);
    wallet.balance -= stake;
    wallet.rounds[id] = { stake, paid: false };
  });
}

export function settle(id, payout) {
  return update((wallet) => {
    const round = wallet.rounds?.[id];
    if (!round || round.paid) return;
    wallet.balance += payout;
    round.paid = true;
  });
}

export function discardRound(id) {
  return update((wallet) => {
    if (wallet.rounds?.[id]?.paid) delete wallet.rounds[id];
  });
}

export function adjustTestCoins(delta) {
  if (!testMode || !validStake(Math.abs(delta))) {
    return Promise.reject(new Error('Укажите сумму от 1 до 1 000 000.'));
  }
  return update((wallet) => {
    if (wallet.balance + delta < 0) throw new Error('В песочнице недостаточно монет.');
    wallet.balance += delta;
  });
}
