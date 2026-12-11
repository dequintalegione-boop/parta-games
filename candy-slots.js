import { boostedCost, CANDIES, CANDY_BONUSES, COLUMNS, MAX_CANDY_STAKE, ROWS, SCATTER } from './candy-engine.js';
import { reducedMotion } from './casino-visuals.js';
import { recordGame, recordBet } from './profile.js';
import { balance, buyCandyBonus, candyBonus, coins, playCandy, validStake } from './wallet.js';

const byId = (id) => document.getElementById(id);
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const coinText = (amount) => coins.format(amount) + ' монет';

export function setupCandySlots() {
  const panel = byId('candy-slots');
  const grid = byId('candy-grid');
  const form = byId('candy-form');
  const stake = byId('candy-stake');
  const button = byId('candy-spin');
  const notice = byId('candy-notice');
  const summary = byId('candy-summary');
  const result = byId('candy-result');
  const badge = byId('candy-mode');
  const stakeNote = byId('candy-stake-note');
  const boost = byId('candy-boost');
  const autoCount = byId('candy-auto-count');
  const start = byId('candy-auto-start');
  const stop = byId('candy-auto-stop');
  const buy = byId('candy-buy');
  const dialog = byId('candy-buy-dialog');
  const offers = { classic: byId('candy-buy-classic'), deluxe: byId('candy-buy-deluxe') };
  let busy = false;
  let auto = null;
  let purchaseStake = null;
  const validAmount = (n) => validStake(n) && n <= MAX_CANDY_STAKE;
  const currentCost = () => validAmount(stake.valueAsNumber)
    ? (boost.checked ? boostedCost(stake.valueAsNumber) : stake.valueAsNumber) : NaN;

  function stopAuto() {
    if (!auto) return;
    auto = null;
    refresh();
  }

  function draw(board, drops = []) {
    const falling = new Map(drops.map(({ to, rows }) => [to, rows]));
    grid.replaceChildren(...board.map((value, i) => {
      const tile = document.createElement('span');
      tile.className = 'candy-tile';
      tile.dataset.symbol = String(value);
      if (value === SCATTER) tile.textContent = '✦';
      else if (value < 0) tile.textContent = '×' + -value;
      else tile.textContent = CANDIES[value].icon;
      if (falling.has(i)) tile.style.setProperty('--drop', falling.get(i));
      return tile;
    }));
  }

  function refresh() {
    const bonus = candyBonus();
    panel.classList.toggle('candy-bonus', !!bonus);
    badge.textContent = bonus ? (bonus.tier === 'deluxe' ? 'Усиленный бонус' : 'Бонус') + ' · осталось ' + bonus.left : 'Обычная игра';
    stakeNote.textContent = bonus ? 'Ставка бонуса: ' + coinText(bonus.stake) : 'Баланс: ' + coinText(balance());
    stake.disabled = boost.disabled = busy || !!bonus || !!auto;
    button.disabled = busy || !!auto;
    autoCount.disabled = start.disabled = busy || !!bonus || !!auto;
    buy.disabled = busy || !!bonus || !!auto || !validAmount(stake.valueAsNumber);
    stop.hidden = !auto;
    stop.textContent = auto ? 'Стоп · ' + auto.left : 'Стоп';
    const cost = currentCost();
    byId('candy-cost-note').textContent = bonus ? 'Бонусный ход ничего не списывает'
      : Number.isFinite(cost) ? 'Цена хода: ' + coinText(cost) : 'Укажи размер ставки';
    button.textContent = bonus ? 'Бонусный ход' : 'Крутить';
    form.setAttribute('aria-busy', String(busy));
  }

  for (const [i, candy] of CANDIES.entries()) {
    const row = byId('candy-paytable').insertRow();
    const name = document.createElement('th');
    name.scope = 'row';
    name.textContent = candy.icon + ' ' + candy.label;
    row.append(name);
    candy.pay.forEach((value) => { row.insertCell().textContent = '×' + (value / 100).toLocaleString('ru-RU'); });
  }

  async function spinOnce(fromAuto = false) {
    if (busy || (fromAuto ? !auto : !!auto)) return false;
    const bonus = candyBonus();
    const amount = stake.valueAsNumber;
    if (fromAuto && bonus) return false;
    if (!bonus && (!validAmount(amount) || currentCost() > balance())) {
      result.textContent = !validStake(amount) || amount > MAX_CANDY_STAKE
        ? 'Укажи целую ставку от 1 до 1 000 000' : 'На балансе недостаточно монет';
      return false;
    }
    busy = true;
    summary.textContent = '';
    result.textContent = 'Символы падают…';
    refresh();
    try {
      const spin = await playCandy(amount, bonus, boost.checked);
      const animate = !reducedMotion() && !panel.hidden;
      for (const [i, frame] of spin.frames.entries()) {
        draw(frame.board, animate ? frame.falling : []);
        if (animate) await wait(i ? 275 : 345);
        if (!frame.wins.length) continue;
        for (const win of frame.wins) {
          win.cells.forEach((pos) => grid.children[pos].classList.add('candy-match'));
        }
        notice.textContent = 'Каскад ' + (i + 1) + ': ' + frame.wins.map(({ symbol, cells }) =>
          CANDIES[symbol].label + ' × ' + cells.length).join(', ');
        if (animate) await wait(225);
      }
      const cascades = spin.frames.filter(({ wins }) => wins.length).length;
      notice.textContent = cascades ? 'Победных каскадов: ' + cascades : 'Совпадений от 8 символов нет';
      if (spin.scatterCount) notice.textContent += ' · звезд: ' + spin.scatterCount;
      if (spin.multiplier) notice.textContent += ' · общий множитель ×' + spin.multiplier;
      result.textContent = spin.payout ? 'Выплата: ' + coinText(spin.payout) : 'В этом ходе нет выплаты';
      if (spin.bonusTurns) summary.textContent = spin.free
        ? 'Еще до ' + spin.bonusTurns + ' бонусных ходов. Осталось: ' + spin.left
        : 'Бонус открыт: ' + spin.left + ' ходов без списания монет';
      if (spin.bonusEnded) summary.textContent = 'Бонус завершен. Всего за бонус: ' + coinText(spin.total);
      // The wallet is already settled, so a history failure must not make the spin look unpaid.
      const saved = spin.free
        ? recordGame({ game: 'candy', result: spin.payout ? 'win' : 'loss', detail: 'Бонусный ход', payout: spin.payout })
        : recordBet('candy', spin.cost, spin.payout, { detail: 'Каскадов: ' + cascades });
      void Promise.resolve(saved).catch(() => {});
      return !spin.bonusTurns;
    } catch (error) {
      result.textContent = error.message || 'Не удалось сохранить ход';
      return false;
    } finally {
      busy = false;
      refresh();
    }
  }
  form.addEventListener('submit', (event) => { event.preventDefault(); void spinOnce(); });
  stake.addEventListener('input', refresh);
  boost.addEventListener('change', refresh);
  stop.addEventListener('click', stopAuto);
  window.addEventListener('hashchange', () => { if (location.hash !== '#kazik') stopAuto(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stopAuto(); });
  start.addEventListener('click', async () => {
    const count = Number(autoCount.value);
    if (start.disabled || auto || ![5, 10, 25].includes(count)) return;
    const run = { left: count };
    auto = run;
    refresh();
    try {
      while (auto === run && run.left > 0 && !panel.hidden && !document.hidden && location.hash === '#kazik') {
        run.left--;
        if (!await spinOnce(true) || auto !== run || !run.left) break;
        await wait(550);
      }
    } finally { if (auto === run) stopAuto(); }
  });

  buy.addEventListener('click', () => {
    if (buy.disabled) return;
    purchaseStake = stake.valueAsNumber;
    for (const [tier, offer] of Object.entries(CANDY_BONUSES)) {
      const cost = purchaseStake * offer.price;
      offers[tier].textContent = offer.title + ': ' + offer.turns + ' ходов • ' + coinText(cost);
      offers[tier].disabled = cost > balance();
    }
    dialog.showModal();
  });
  for (const [tier, offer] of Object.entries(offers)) offer.addEventListener('click', async () => {
    if (busy || !dialog.open || offer.disabled) return;
    dialog.close();
    busy = true;
    refresh();
    try {
      const purchased = await buyCandyBonus(purchaseStake, tier);
      summary.textContent = 'Бонус открыт: ' + purchased.left + ' ходов, каждый без дополнительного списания';
      result.textContent = 'Списано: ' + coinText(purchased.cost);
      void Promise.resolve(recordGame({ game: 'candy', result: 'end', stake: purchased.cost, detail: 'Покупка бонуса' })).catch(() => {});
    } catch (error) {
      result.textContent = error.message || 'Бонус не куплен';
    } finally { busy = false; refresh(); }
  });

  window.addEventListener('parta-wallet', () => { if (!panel.hidden && !busy) refresh(); });
  draw(Array.from({ length: ROWS * COLUMNS }, (_, i) => (i * 4 + Math.floor(i / COLUMNS)) % CANDIES.length));
  return { show(visible) {
    panel.hidden = !visible;
    if (!visible) stopAuto();
    if (visible && !busy) refresh();
  } };
}
