import { CANDIES, COLUMNS, MAX_CANDY_STAKE, ROWS, SCATTER } from './candy-engine.js';
import { reducedMotion } from './casino-visuals.js';
import { recordGame, recordBet } from './profile.js';
import { balance, candyBonus, coins, playCandy, validStake } from './wallet.js';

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
  let busy = false;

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
    badge.textContent = bonus ? 'Бонус · осталось ' + bonus.left : 'Обычная игра';
    stakeNote.textContent = bonus ? 'Ставка бонуса: ' + coinText(bonus.stake) : 'Баланс: ' + coinText(balance());
    stake.disabled = busy || !!bonus;
    button.disabled = busy;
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

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy) return;
    const bonus = candyBonus();
    const amount = stake.valueAsNumber;
    if (!bonus && (!validStake(amount) || amount > MAX_CANDY_STAKE || amount > balance())) {
      result.textContent = !validStake(amount) || amount > MAX_CANDY_STAKE
        ? 'Укажи целую ставку от 1 до 1 000 000' : 'На балансе недостаточно монет';
      return;
    }
    busy = true;
    summary.textContent = '';
    result.textContent = 'Символы падают…';
    refresh();
    try {
      const spin = await playCandy(amount, bonus);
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
        : recordBet('candy', spin.stake, spin.payout, { detail: 'Каскадов: ' + cascades });
      void Promise.resolve(saved).catch(() => {});
    } catch (error) {
      result.textContent = error.message || 'Не удалось сохранить ход';
    } finally {
      busy = false;
      refresh();
    }
  });

  window.addEventListener('parta-wallet', () => { if (!panel.hidden && !busy) refresh(); });
  draw(Array.from({ length: ROWS * COLUMNS }, (_, i) => (i * 4 + Math.floor(i / COLUMNS)) % CANDIES.length));
  return { show(visible) {
    panel.hidden = !visible;
    if (visible && !busy) refresh();
  } };
}
