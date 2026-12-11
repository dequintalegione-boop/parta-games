import { MAX_CANDY_STAKE, resolveCandySpin } from './candy-engine.js';
import { testMode } from './test-state.js';
import { earlyOptionResult, MAX_OPEN_OPTIONS, OPTION_DURATIONS, OPTION_MARKETS, optionQuote, optionResult, optionWinPayout } from './binary-market.js';

const PERSONAL_WALLET = 'parta:kazik-wallet';
const LEGACY_TEST_WALLET = 'parta:test-wallet';
const LEGACY_ROOM_PREFIX = 'parta:managed-wallet:';
const isId = (id) => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);
export const STARTING_BALANCE = 10_000;

export const coins = new Intl.NumberFormat('ru-RU');

function legacyWallet(key) {
  try { return JSON.parse(localStorage.getItem(key)); } catch { return null; }
}

function mergeRoomWallets(wallet) {
  let total = BigInt(wallet.balance);
  wallet.rounds ??= {};
  wallet.transfers ??= {};
  wallet.adjustments ??= {};
  for (let index = 0; index < localStorage.length; index++) {
    const key = localStorage.key(index);
    if (!key?.startsWith(LEGACY_ROOM_PREFIX)) continue;
    const roomId = key.slice(LEGACY_ROOM_PREFIX.length);
    const previous = legacyWallet(key);
    if (!isId(roomId) || !Number.isSafeInteger(previous?.balance) || previous.balance < 0) continue;
    // Each legacy room granted its own starting balance. Transfer only the net change.
    total += BigInt(previous.balance - STARTING_BALANCE);
    for (const [id, round] of Object.entries(previous.rounds ?? {})) wallet.rounds[id] ??= round;
    for (const [id, transfer] of Object.entries(previous.transfers ?? {})) wallet.transfers[id] ??= transfer;
    for (const [id, result] of Object.entries(previous.adjustments ?? {})) wallet.adjustments[roomId + ':' + id] ??= result;
  }
  const maximum = BigInt(Number.MAX_SAFE_INTEGER);
  wallet.balance = Number(total < 0n ? 0n : total > maximum ? maximum : total);
  wallet.roomBalancesMigrated = true;
}

function load() {
  const saved = localStorage.getItem(PERSONAL_WALLET);
  const wallet = saved ? JSON.parse(saved) : { balance: STARTING_BALANCE, rounds: {} };
  const legacyBalance = wallet.testBalanceMigrated ? null : legacyWallet(LEGACY_TEST_WALLET)?.balance;
  if (Number.isSafeInteger(legacyBalance) && legacyBalance > STARTING_BALANCE) {
    // The test wallet started with its own grant. Carry only the surplus.
    const surplus = legacyBalance - STARTING_BALANCE;
    wallet.balance += Math.min(surplus, Number.MAX_SAFE_INTEGER - wallet.balance);
    wallet.testBalanceMigrated = true;
  }
  if (!wallet.roomBalancesMigrated) mergeRoomWallets(wallet);
  return wallet;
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
    localStorage.setItem(PERSONAL_WALLET, JSON.stringify(wallet));
    window.dispatchEvent(new Event('parta-wallet'));
    return result;
  }
  return navigator.locks ? navigator.locks.request(PERSONAL_WALLET, transaction) : Promise.resolve().then(transaction);
}

globalThis.window?.addEventListener('storage', (event) => {
  if (event.storageArea === localStorage && (event.key === PERSONAL_WALLET || event.key === null)) {
    window.dispatchEvent(new Event('parta-wallet'));
  }
});

export function validStake(amount) {
  return Number.isSafeInteger(amount) && amount >= 1;
}

export function refillEmptyBalance() {
  return update((wallet) => {
    if (wallet.balance === 0) wallet.balance = 100;
  });
}

export function optionActivity() {
  try { return load().options ?? { active: [], history: [] }; }
  catch { return { active: [], history: [] }; }
}

export function initializeOptions() {
  return update((wallet) => {
    wallet.options ??= { seed: crypto.getRandomValues(new Uint32Array(1))[0], active: [], history: [] };
  });
}

export function openOption({ market, direction, duration, stake }) {
  if (!Object.hasOwn(OPTION_MARKETS, market) || !['up', 'down'].includes(direction) ||
      !OPTION_DURATIONS.includes(duration)) return Promise.reject(new Error('Проверьте параметры сделки'));
  return update((wallet) => {
    const activity = wallet.options;
    if (!activity) throw new Error('График еще загружается');
    if (activity.active.length >= MAX_OPEN_OPTIONS) throw new Error('Доступно до 12 открытых сделок');
    checkStake(wallet, stake);
    const profit = OPTION_MARKETS[market].profit;
    const payout = checkedBalance(optionWinPayout(stake, profit));
    checkedBalance(wallet.balance - stake + payout);
    const opened = Date.now();
    const order = { id: 'option:' + crypto.randomUUID(), market, direction, stake, profit, opened,
      expires: opened + duration * 1000, entry: optionQuote(market, activity.seed, Math.floor(opened / 1000)) };
    wallet.balance -= stake;
    activity.active.push(order);
    return order;
  });
}

function saveOptionHistory(activity, finished) {
  activity.history = [...finished, ...activity.history].sort((a, b) => b.closed - a.closed).slice(0, 40);
}

export function settleOptions(now) {
  return update((wallet) => {
    const activity = wallet.options;
    if (!activity) return [];
    const finished = [];
    const remaining = [];
    for (const option of activity.active) {
      if (option.expires > now) {
        remaining.push(option);
        continue;
      }
      const result = optionResult(option, activity.seed);
      wallet.balance = checkedBalance(wallet.balance + result.payout);
      finished.push({ ...option, ...result, closed: option.expires });
    }
    activity.active = remaining;
    saveOptionHistory(activity, finished);
    return finished;
  });
}

export function sellOption(id, expectedPayout) {
  return update((wallet) => {
    const activity = wallet.options;
    const index = activity?.active.findIndex((option) => option.id === id) ?? -1;
    if (index < 0) throw new Error('Сделка уже закрыта');
    const now = Date.now();
    const option = activity.active[index];
    if (now >= option.expires) throw new Error('Время сделки истекло');
    const finished = { ...option, ...earlyOptionResult(option, activity.seed, now) };
    if (finished.payout !== expectedPayout) throw new Error('Цена изменилась. Проверьте сумму досрочной выплаты');
    wallet.balance = checkedBalance(wallet.balance + finished.payout);
    activity.active.splice(index, 1);
    saveOptionHistory(activity, [finished]);
    return finished;
  });
}

function checkedBalance(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new Error('Сумма превышает точность целых чисел в браузере');
  return value;
}

export function candyBonus() {
  try { return load().candyBonus ?? null; } catch { return null; }
}

export function playCandy(stake, expectedBonus) {
  return update((wallet) => {
    const bonus = wallet.candyBonus ?? null;
    if ((bonus?.id ?? null) !== (expectedBonus?.id ?? null) || bonus?.left !== expectedBonus?.left) {
      throw new Error('В другой вкладке уже сыграли. Проверьте остаток бонусных ходов');
    }
    const amount = bonus?.stake ?? stake;
    if (!bonus) {
      checkStake(wallet, amount);
      if (amount > MAX_CANDY_STAKE) throw new Error('Максимум 1 000 000 игровых монет за ход');
    }
    const outcome = resolveCandySpin({ stake: amount, free: Boolean(bonus) });
    wallet.balance = checkedBalance(wallet.balance - (bonus ? 0 : amount) + outcome.payout);
    const left = Math.min(100, (bonus ? bonus.left - 1 : 0) + outcome.bonusTurns);
    const total = checkedBalance((bonus?.total ?? 0) + (bonus ? outcome.payout : 0));
    wallet.candyBonus = left ? {
      id: bonus?.id ?? crypto.randomUUID(), stake: amount, left, total,
    } : null;
    return { ...outcome, stake: amount, free: Boolean(bonus), left, total, bonusEnded: Boolean(bonus) && !left };
  });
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

export function reserve(id, stake, maximumReturn = stake) {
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
  });
}

export function settle(id, payout) {
  return update((wallet) => {
    const round = wallet.rounds?.[id];
    if (!round || round.paid) return;
    checkedBalance(payout);
    wallet.balance = checkedBalance(wallet.balance + payout);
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
  const key = roomId + ':' + operation;
  return update((wallet) => {
    wallet.adjustments ??= {};
    const previous = wallet.adjustments[key];
    if (previous) {
      if (previous.delta !== delta) throw new Error('Параметры операции изменились');
      return previous;
    }
    const next = wallet.balance + delta;
    const applied = next >= 0 && Number.isSafeInteger(next);
    if (applied) wallet.balance = next;
    const result = { delta, applied };
    wallet.adjustments[key] = result;
    return result;
  });
}

export function receiveTransfer(id, amount) {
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
  });
}
