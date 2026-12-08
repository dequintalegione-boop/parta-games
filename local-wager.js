import { reserve, settle, discardRound, balance, coins } from './wallet.js';
import { stakeControls, stakeSummary } from './stake-controls.js';

export function setupLocalWager(id, { start, eligible = () => true, sides = () => [], goal }) {
  const page = document.getElementById(id);
  const panel = document.getElementById('local-wager-template').content.firstElementChild.cloneNode(true);
  page.querySelector('h1').after(panel);
  const form = panel.querySelector('form');
  const input = form.elements.amount;
  const side = form.elements.side;
  const submit = form.querySelector('button[type=submit]');
  const funds = panel.querySelector('.wager-funds');
  const status = panel.querySelector('.wager-status');
  const retryButton = panel.querySelector('.wager-retry');
  const summary = panel.querySelector('summary');
  const shortcuts = stakeControls(input, balance);
  form.querySelector('.wager-amount').after(shortcuts);
  panel.querySelector('.wager-goal').textContent = goal;
  let active;
  let pending;
  let busy = false;

  function render() {
    panel.hidden = !eligible();
    summary.textContent = active ? 'Ставка в игре · ' + coins.format(active.amount) + ' монет' : 'Играть на монеты';
    funds.textContent = stakeSummary(balance());
    const options = sides();
    const before = side.value;
    side.replaceChildren(...options.map(([value, name]) => new Option(name, value)));
    if (options.some(([value]) => String(value) === before)) side.value = before;
    side.parentElement.hidden = !options.length;
    submit.disabled = Boolean(active || pending || busy || !eligible());
    input.disabled = submit.disabled;
    side.disabled = submit.disabled;
    shortcuts.disabled = submit.disabled;
    retryButton.hidden = !pending || busy;
  }

  async function pay() {
    if (!pending || busy) return;
    busy = true;
    const { id, amount, payout } = pending;
    render();
    try {
      await settle(id, payout);
      await discardRound(id);
      pending = null;
      status.textContent = payout > amount ? 'Выплата: ' + coins.format(payout) + ' монет.'
        : payout ? 'Ставка возвращена.' : 'Ставка сгорела.';
    } catch {
      status.textContent = 'Не удалось завершить расчёт. Повторите операцию.';
    } finally {
      busy = false;
      render();
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || active || pending || !eligible()) return;
    const amount = input.valueAsNumber;
    const target = side.value;
    const id = 'local-game:' + crypto.randomUUID();
    busy = true;
    render();
    try {
      await reserve(id, amount, undefined, amount * 2);
      if (!eligible() || side.value !== target) {
        pending = { id, amount, payout: amount };
      } else {
        active = { id, amount, target };
        start();
        status.textContent = 'Ставка принята. Досрочный перезапуск завершит её проигрышем.';
      }
    } catch (error) {
      if (active?.id === id) {
        active = null;
        pending = { id, amount, payout: amount };
      }
      status.textContent = error.message || 'Не удалось сохранить ставку.';
    } finally {
      busy = false;
      render();
      if (pending) void pay();
    }
  });

  retryButton.addEventListener('click', () => void pay());
  window.addEventListener('parta-wallet', render);
  window.addEventListener('storage', render);
  render();

  function finish(result) {
    if (!active) return {};
    const actual = typeof result === 'function' ? result(active.target) : result;
    const { id, amount } = active;
    const payout = actual === 'win' ? amount * 2 : actual === 'draw' ? amount : 0;
    active = null;
    pending = { id, amount, payout };
    render();
    void pay();
    return { stake: amount, payout };
  }

  return { finish, render, forfeit: () => finish('loss') };
}
