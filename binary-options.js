import { setupOptionChart, quoteText, timeText } from './binary-chart.js';
import { earlyOptionResult, MAX_OPEN_OPTIONS, OPTION_DURATIONS, OPTION_MARKETS, optionQuote, optionWinPayout } from './binary-market.js';
import { recordGame } from './profile.js';
import { stakeControls } from './stake-controls.js';
import { balance, coins, initializeOptions, openOption, optionActivity, sellOption, settleOptions, validStake } from './wallet.js';

const byId = (id) => document.getElementById(id);
const directions = { up: '↑ Выше', down: '↓ Ниже' };
const results = { win: 'Победа', draw: 'Возврат ставки', loss: 'Проигрыш' };
const formatQuote = (value) => quoteText.format(value / 1000);

export function setupBinaryOptions() {
  const root = byId('binary-options');
  const page = byId('kazik');
  const form = byId('option-form');
  const stake = byId('option-stake');
  const duration = byId('option-duration');
  const chartType = byId('option-chart-type');
  const interval = byId('option-range');
  const average = byId('option-average');
  const status = byId('option-status');
  const rows = byId('option-orders');
  const fullscreen = byId('option-fullscreen');
  const chart = setupOptionChart(byId('option-chart'));
  const markets = [...root.querySelectorAll('[data-market]')];
  const filters = [...root.querySelectorAll('[data-option-view]')];
  const directionButtons = [...form.querySelectorAll('button[type=submit]')];
  let activity = optionActivity();
  let market = 'quartz', view = 'active';
  let opening = false, settling = false;
  let init, closeTimer, lastSecond, tableKey;
  let liveRows = [];
  const selling = new Set();

  duration.append(...OPTION_DURATIONS.map((seconds) =>
    new Option(seconds < 60 ? seconds + ' с' : seconds / 60 + ' мин', seconds)));
  duration.value = '15';
  byId('option-shortcuts').append(stakeControls(stake, balance));
  const visible = () => !root.hidden && !page.hidden;

  function say(message) { status.textContent = message; }

  function showEstimate() {
    const amount = stake.valueAsNumber;
    const profit = OPTION_MARKETS[market].profit;
    const payout = validStake(amount) ? optionWinPayout(amount, profit) : 0;
    byId('option-estimate').textContent = payout && Number.isSafeInteger(payout)
      ? coins.format(payout) + ' · +' + profit + '%' : '—';
    for (const button of directionButtons) {
      button.disabled = opening || activity.seed == null || activity.active.length >= MAX_OPEN_OPTIONS;
    }
  }

  function record(order) {
    return recordGame({ game: 'binary', result: order.result, stake: order.stake, payout: order.payout, id: order.id });
  }

  async function closeEarly(order, button) {
    if (selling.has(order.id)) return;
    selling.add(order.id);
    button.disabled = true;
    try {
      const completed = await sellOption(order.id, Number(button.dataset.payout));
      say('Сделка закрыта досрочно · Выплата ' + coins.format(completed.payout) + ' монет');
      await record(completed);
    } catch (error) { say(error.message || 'Не удалось закрыть сделку'); }
    finally { selling.delete(order.id); updateQuotes(Date.now()); }
  }

  function showLedger() {
    const active = view === 'active';
    const orders = active ? [...activity.active].reverse() : activity.history;
    byId('option-open-count').textContent = activity.active.length;
    const won = activity.history.filter((order) => order.result === 'win').length;
    byId('option-stats').textContent = activity.history.length
      ? 'Побед: ' + won + ' из последних ' + activity.history.length : '';
    const key = view + ':' + orders.map(({ id }) => id).join(',');
    if (key === tableKey) return;
    tableKey = key;
    for (const filter of filters) filter.setAttribute('aria-pressed', String(filter.dataset.optionView === view));
    byId('option-close-label').textContent = active ? 'Текущая' : 'Закрытие';
    byId('option-time-label').textContent = active ? 'До конца' : 'Итог';
    byId('option-payout-label').textContent = active ? 'Досрочный выход' : 'Выплата';
    rows.closest('.binary-order-scroll').hidden = !orders.length;
    const empty = byId('option-empty');
    empty.hidden = Boolean(orders.length);
    empty.textContent = active ? 'Открытых сделок пока нет' : 'Завершенных сделок пока нет';
    liveRows = [];
    rows.replaceChildren();
    for (const order of orders) {
      const row = rows.insertRow();
      const direction = row.insertCell();
      direction.dataset.direction = order.direction;
      direction.textContent = OPTION_MARKETS[order.market].name + ' · ' + directions[order.direction];
      row.insertCell().textContent = coins.format(order.stake);
      row.insertCell().textContent = formatQuote(order.entry);
      const close = row.insertCell();
      const end = row.insertCell();
      const amount = row.insertCell();
      if (active) {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button outline';
        button.addEventListener('click', () => void closeEarly(order, button));
        amount.append(button);
        liveRows.push({ order, close, end, button });
      } else {
        close.textContent = formatQuote(order.close);
        end.dataset.result = order.result;
        end.textContent = results[order.result] + (order.early ? ' · Досрочно' : '') + ' · ' + timeText.format(order.closed);
        amount.textContent = coins.format(order.payout);
      }
    }
  }

  function updateQuotes(now) {
    if (!visible() || activity.seed == null) return;
    const second = Math.floor(now / 1000);
    if (lastSecond !== second) {
      lastSecond = second;
      const current = optionQuote(market, activity.seed, second);
      const change = current - optionQuote(market, activity.seed, second - 15);
      byId('option-market-name').textContent = OPTION_MARKETS[market].name;
      byId('option-quote').textContent = formatQuote(current);
      const label = byId('option-change');
      label.textContent = (change > 0 ? '+' : '') + formatQuote(change) + ' за 15 с';
      label.dataset.result = change > 0 ? 'win' : change < 0 ? 'loss' : 'draw';
      chart({ market, seed: activity.seed, second, interval: Number(interval.value),
        candles: chartType.value === 'candles', average: average.checked, orders: activity.active });
    }
    for (const { order, close, end, button } of liveRows) {
      const seconds = Math.max(0, Math.ceil((order.expires - now) / 1000));
      const offer = earlyOptionResult(order, activity.seed, now);
      close.textContent = formatQuote(offer.close);
      end.textContent = Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
      button.disabled = !seconds || selling.has(order.id);
      button.dataset.payout = offer.payout;
      button.textContent = 'Закрыть · ' + coins.format(offer.payout);
    }
  }

  function refresh() {
    activity = optionActivity();
    if (visible()) {
      if (activity.seed == null && !init) {
        init = initializeOptions().catch((error) => say(error.message || 'Не удалось открыть график'))
          .finally(() => { init = null; showEstimate(); });
      }
      lastSecond = undefined;
      showEstimate();
      showLedger();
      updateQuotes(Date.now());
    }
    if (visible() || activity.active.length) {
      closeTimer ??= window.setInterval(heartbeat, 300);
    } else if (closeTimer) {
      clearInterval(closeTimer);
      closeTimer = undefined;
    }
    byId('option-full-balance').textContent = 'Баланс ' + coins.format(balance()) + ' монет';
  }

  async function heartbeat() {
    const now = Date.now();
    updateQuotes(now);
    if (settling || !activity.active.some((order) => order.expires <= now)) return;
    settling = true;
    try {
      const finished = await settleOptions(now);
      for (const order of finished) await record(order);
      if (finished.length === 1) say(results[finished[0].result] + ' · Выплата ' + coins.format(finished[0].payout) + ' монет');
      else if (finished.length) say('Рассчитано сделок: ' + finished.length);
    } catch (error) { if (visible()) say(error.message || 'Не удалось рассчитать сделку'); }
    finally { settling = false; }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (opening || !visible()) return;
    opening = true;
    showEstimate();
    try {
      const order = await openOption({ market, direction: event.submitter?.value, duration: Number(duration.value), stake: stake.valueAsNumber });
      view = 'active';
      showLedger();
      updateQuotes(Date.now());
      say('Сделка открыта по ' + formatQuote(order.entry) + ' · ' + directions[order.direction]);
    } catch (error) { say(error.message || 'Не удалось открыть сделку'); }
    finally { opening = false; showEstimate(); }
  });

  stake.addEventListener('input', showEstimate);
  for (const button of markets) button.addEventListener('click', () => {
    market = button.dataset.market;
    for (const choice of markets) choice.setAttribute('aria-pressed', String(choice === button));
    lastSecond = undefined;
    showEstimate();
    updateQuotes(Date.now());
  });
  for (const control of [chartType, interval, average]) control.addEventListener('change', () => {
    lastSecond = undefined;
    updateQuotes(Date.now());
  });
  for (const button of filters) button.addEventListener('click', () => {
    view = button.dataset.optionView;
    showLedger();
    updateQuotes(Date.now());
  });

  function showFullscreen() {
    const expanded = document.fullscreenElement === root || root.classList.contains('binary-expanded');
    fullscreen.textContent = expanded ? 'Свернуть' : 'На весь экран';
    fullscreen.setAttribute('aria-pressed', String(expanded));
    byId('option-full-balance').hidden = !expanded;
  }

  function exitFullscreen() {
    if (document.fullscreenElement === root) void document.exitFullscreen().catch(() => {});
    root.classList.remove('binary-expanded');
    showFullscreen();
  }

  fullscreen.addEventListener('click', async () => {
    if (fullscreen.getAttribute('aria-pressed') === 'true') { exitFullscreen(); return; }
    try { await root.requestFullscreen(); }
    catch { root.classList.add('binary-expanded'); }
    showFullscreen();
  });
  document.addEventListener('fullscreenchange', showFullscreen);
  window.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && root.classList.contains('binary-expanded')) exitFullscreen();
  });
  window.addEventListener('parta-wallet', refresh);
  window.addEventListener('hashchange', () => {
    if (location.hash !== '#kazik') exitFullscreen();
    requestAnimationFrame(refresh);
  });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) void heartbeat(); });
  refresh();
  return { show(shown) {
    if (root.hidden === !shown) return;
    if (!shown) exitFullscreen();
    root.hidden = !shown;
    refresh();
  } };
}
