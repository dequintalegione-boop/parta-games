import { testMode } from './test-state.js';

const PERSONAL_WALLET = 'parta:kazik-wallet';
const LEGACY_TEST_WALLET = 'parta:test-wallet';
const walletKey = (roomId) => roomId ? 'parta:managed-wallet:' + roomId : PERSONAL_WALLET;
const isId = (id) => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);
export const STARTING_BALANCE = 10_000;

export const coins = new Intl.NumberFormat('ru-RU');

function load(key) {
  const saved = localStorage.getItem(key);
  const wallet = saved ? JSON.parse(saved) : { balance: STARTING_BALANCE, rounds: {} };
  if (key !== PERSONAL_WALLET || wallet.testBalanceMigrated) return wallet;

  let legacyBalance;
  try {
    legacyBalance = JSON.parse(localStorage.getItem(LEGACY_TEST_WALLET))?.balance;
  } catch {
    return wallet;
  }
  if (Number.isSafeInteger(legacyBalance) && legacyBalance > STARTING_BALANCE) {
    // The test wallet started with its own grant. Carry only the surplus.
    const surplus = legacyBalance - STARTING_BALANCE;
    wallet.balance += Math.min(surplus, Number.MAX_SAFE_INTEGER - wallet.balance);
    wallet.testBalanceMigrated = true;
  }
  return wallet;
}

export function balance(roomId) {
  try {
    return load(walletKey(roomId)).balance;
  } catch {
    return STARTING_BALANCE;
  }
}

function update(edit, roomId) {
  const key = walletKey(roomId);
  function transaction() {
    const wallet = load(key);
    const result = edit(wallet);
    localStorage.setItem(key, JSON.stringify(wallet));
    window.dispatchEvent(new Event('parta-wallet'));
    return result;
  }
  return navigator.locks ? navigator.locks.request(key, transaction) : Promise.resolve().then(transaction);
}

export function validStake(amount) {
  return Number.isSafeInteger(amount) && amount >= 1;
}

export function refillEmptyBalance() {
  return update((wallet) => {
    if (wallet.balance === 0) wallet.balance = 100;
  });
}

function checkedBalance(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Сумма превышает точность целых чисел в браузере');
  return value;
}

export function playStake(stake, payout) {
  return update((wallet) => {
    checkStake(wallet, stake);
    checkedBalance(payout);
    wallet.balance = checkedBalance(wallet.balance - stake + payout);
  });
}

function checkStake(wallet, stake) {
  if (!validStake(stake)) throw new Error('Укажите целую положительную ставку');
  if (wallet.balance < stake) throw new Error('На балансе недостаточно монет');
}

export function reserve(id, stake, roomId, maximumReturn = stake) {
  return update((wallet) => {
    wallet.rounds ??= {};
    const existing = wallet.rounds[id];
    if (existing) {
      if (existing.stake !== stake) throw new Error('Ставка в этом раунде уже зафиксирована');
      return;
    }
    checkStake(wallet, stake);
    checkedBalance(maximumReturn);
    checkedBalance(wallet.balance - stake + maximumReturn);
    wallet.balance -= stake;
    wallet.rounds[id] = { stake, paid: false };
  }, roomId);
}

export function settle(id, payout, roomId) {
  return update((wallet) => {
    const round = wallet.rounds?.[id];
    if (!round || round.paid) return;
    checkedBalance(payout);
    wallet.balance = checkedBalance(wallet.balance + payout);
    round.paid = true;
  }, roomId);
}

export function discardRound(id, roomId) {
  return update((wallet) => {
    if (wallet.rounds?.[id]?.paid) delete wallet.rounds[id];
  }, roomId);
}

export function adjustTestCoins(delta) {
  if (!testMode || !validStake(Math.abs(delta))) {
    return Promise.reject(new Error('Укажите целое положительное количество монет'));
  }
  return update((wallet) => {
    if (wallet.balance + delta < 0) throw new Error('На балансе недостаточно монет');
    wallet.balance = checkedBalance(wallet.balance + delta);
  });
}

export function adjustRoomCoins(roomId, operation, delta) {
  if (!isId(roomId) || !isId(operation) || !Number.isInteger(delta) || !validStake(Math.abs(delta))) {
    return Promise.reject(new Error('Некорректная операция с монетами комнаты'));
  }
  return update((wallet) => {
    wallet.adjustments ??= {};
    const previous = wallet.adjustments[operation];
    if (previous) {
      if (previous.delta !== delta) throw new Error('Параметры операции изменились');
      return previous;
    }
    const next = wallet.balance + delta;
    const applied = next >= 0 && Number.isSafeInteger(next);
    if (applied) wallet.balance = next;
    const result = { delta, applied };
    wallet.adjustments[operation] = result;
    return result;
  }, roomId);
}

export function receiveTransfer(id, amount, roomId) {
  if (typeof id !== 'string' || !validStake(amount)) return Promise.reject(new Error('Некорректный перевод'));
  return update((wallet) => {
    wallet.transfers ??= {};
    const previous = wallet.transfers[id];
    if (previous) {
      if (previous.amount !== amount) throw new Error('Сумма перевода изменилась');
      return { ...previous, duplicate: true };
    }
    const next = wallet.balance + amount;
    const applied = Number.isSafeInteger(next);
    if (applied) wallet.balance = next;
    const result = { amount, applied };
    wallet.transfers[id] = result;
    return result;
  }, roomId);
}
