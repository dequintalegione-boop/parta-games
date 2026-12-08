import { symbols, validWeights } from './slot-symbols.js';
import { read, save } from './storage.js';
import { adjustRoomCoins, balance, coins, validStake } from './wallet.js';

const TOPIC = 'management';
const OPERATION_ID = /^[a-f0-9-]{36}$/;

function optionsFor(game) {
  if (game === 'coin') return ['Орёл', 'Решка'].map((name, value) => [value, name]);
  if (game === 'slots') return symbols.map(({ name }, value) => [value, name]);
  const size = game === 'roulette' ? 37 : 6;
  return Array.from({ length: size }, (_, index) => {
    const value = game === 'roulette' ? index : index + 1;
    return [value, String(value)];
  });
}

function adjustmentText(target, { delta, applied }) {
  const who = target === 'guest' ? 'у участника' : 'у создателя';
  const amount = coins.format(Math.abs(delta));
  if (!applied) return 'Баланс ' + who + ' не изменился: недостаточно монет или достигнут предел.';
  return (delta > 0 ? 'Начислено ' : 'Списано ') + amount + ' монет ' + who + '.';
}

export function setupRoomAdmin(room, kazik) {
  const byId = (id) => document.getElementById(id);
  const panel = byId('room-admin-template').content.firstElementChild.cloneNode(true);
  byId('admin-room').append(panel);
  const tools = byId('room-admin-tools');
  const status = byId('room-admin-status');
  const event = byId('room-admin-event');
  const amounts = byId('room-coins-form');
  const retry = byId('room-coins-retry');
  const scenarioGame = byId('room-scenario-game');
  const scenarioPicks = byId('room-scenario-picks');
  let connection = {};
  let state = {};
  let peerBalance;
  let busy = false;

  const key = () => 'management:' + connection.id;
  const host = () => connection.identity === connection.starter;
  const canManage = () => connection.managed && connection.connected && host() && !connection.moderating;

  function persist() { save(key(), state); }

  function render() {
    panel.hidden = !connection.managed;
    tools.hidden = !host();
    retry.hidden = !state.pending;
    retry.disabled = !canManage() || busy;
    for (const button of amounts.querySelectorAll('button[type=submit]')) {
      button.disabled = !canManage() || busy || Boolean(state.pending);
    }
    for (const button of byId('room-scenario-form').querySelectorAll('button')) button.disabled = !canManage();
    byId('room-fleet-request').disabled = !canManage();
    if (connection.managed) {
      const mine = coins.format(balance(connection.id));
      const other = Number.isSafeInteger(peerBalance) ? coins.format(peerBalance) : '—';
      byId('managed-balances').textContent = 'Мои монеты: ' + mine + ' · У соперника: ' + other;
    }
  }

  function announce(operation, target, result) {
    if (state.last?.operation === operation) return;
    state.last = { operation, text: adjustmentText(target, result) };
    persist();
    event.textContent = state.last.text;
  }

  function publishBalance() {
    if (!connection.managed || !connection.connected) return;
    room.send(TOPIC, { type: 'balance', value: balance(connection.id) });
  }

  function sendPending() {
    if (!canManage() || !state.pending) return;
    const { id, delta } = state.pending;
    status.textContent = room.send(TOPIC, { type: 'adjustment', id, delta })
      ? 'Ждём подтверждение от устройства участника.' : 'Связь прервана. Можно повторить отправку.';
  }

  room.onConnection((next) => {
    if (next.id !== connection.id) {
      state = next.managed ? read('management:' + next.id) ?? {} : {};
      peerBalance = undefined;
      event.textContent = state.last?.text ?? '';
      status.textContent = '';
    }
    connection = next;
    render();
    publishBalance();
    sendPending();
  });

  window.addEventListener('parta-wallet', () => {
    render();
    publishBalance();
  });

  function place() {
    const anchor = location.hash === '#kazik' ? 'admin-kazik' : 'admin-room';
    byId(anchor).append(panel);
  }

  window.addEventListener('hashchange', place);
  place();

  function sane(message) {
    return typeof message.id === 'string' && OPERATION_ID.test(message.id) && Number.isInteger(message.delta) && validStake(Math.abs(message.delta));
  }

  room.onMessage(TOPIC, (message, source) => {
    if (!message || typeof message !== 'object' || !source.managed || !source.connected || source.id !== connection.id) return;
    if (message.type === 'balance') {
      if (Number.isSafeInteger(message.value) && message.value >= 0) {
        peerBalance = message.value;
        render();
      }
      return;
    }
    if (!sane(message)) return;
    if (message.type === 'adjustment' && source.starter === source.opponent && !source.moderating) {
      void acceptAdjustment(source, message);
    } else if (message.type === 'ack' && host() && state.pending?.id === message.id &&
        state.pending.delta === message.delta && typeof message.applied === 'boolean') {
      delete state.pending;
      announce(message.id, 'guest', message);
      status.textContent = message.applied ? 'Участник подтвердил изменение.' : 'Операцию отклонило устройство участника.';
      render();
    } else if (message.type === 'notice' && source.starter === source.opponent && typeof message.applied === 'boolean') {
      announce(message.id, 'self', message);
    }
  });

  async function acceptAdjustment(source, { id, delta }) {
    try {
      const result = await adjustRoomCoins(source.id, id, delta);
      if (source.id !== connection.id) return;
      announce(id, 'guest', result);
      room.send(TOPIC, { type: 'ack', id, ...result });
    } catch {
      if (source.id === connection.id) event.textContent = 'Не удалось сохранить изменение монет комнаты. Можно повторить отправку.';
    }
  }

  amounts.addEventListener('submit', async (submission) => {
    submission.preventDefault();
    if (!canManage() || busy || state.pending) return;
    const amount = byId('room-coins-amount').valueAsNumber;
    if (!validStake(amount)) return;
    const id = crypto.randomUUID();
    const delta = submission.submitter?.value === 'debit' ? -amount : amount;
    if (byId('room-coins-target').value === 'guest') {
      state.pending = { id, delta };
      persist();
      sendPending();
      render();
      return;
    }
    const roomId = connection.id;
    busy = true;
    render();
    try {
      const result = await adjustRoomCoins(roomId, id, delta);
      if (roomId !== connection.id) return;
      announce(id, 'self', result);
      room.send(TOPIC, { type: 'notice', id, ...result });
    } catch (error) {
      if (roomId === connection.id) status.textContent = error.message || 'Не удалось сохранить изменение.';
    } finally {
      busy = false;
      render();
    }
  });

  retry.addEventListener('click', sendPending);

  function renderPicks() {
    const game = scenarioGame.value;
    byId('room-slot-weights').hidden = game !== 'slots';
    byId('room-scenario-weights').hidden = game !== 'slots';
    scenarioPicks.replaceChildren(...Array.from({ length: game === 'slots' ? 3 : 1 }, (_, index) => {
      const label = document.createElement('label');
      const picker = document.createElement('select');
      label.textContent = game === 'slots' ? 'Барабан ' + (index + 1) : 'Исход';
      picker.replaceChildren(...optionsFor(game).map(([value, name]) => new Option(name, value)));
      label.append(picker);
      return label;
    }));
  }

  for (const { name, weight } of symbols) {
    const label = document.createElement('label');
    const input = document.createElement('input');
    label.textContent = name + ', %';
    input.type = 'number';
    input.min = 0;
    input.max = 100;
    input.step = 0.1;
    input.value = weight;
    label.append(input);
    byId('room-slot-inputs').append(label);
  }

  scenarioGame.addEventListener('change', renderPicks);
  renderPicks();
  byId('room-scenario-form').addEventListener('submit', async (submission) => {
    submission.preventDefault();
    if (!canManage()) return;
    const game = scenarioGame.value;
    const picks = [...scenarioPicks.querySelectorAll('select')].map((select) => Number(select.value));
    const action = submission.submitter?.value;
    const outcome = action === 'fixed' ? game === 'slots' ? picks : picks[0] : null;
    const weights = action === 'weights'
      ? [...byId('room-slot-inputs').querySelectorAll('input')].map((input) => Math.round(input.valueAsNumber * 10)) : undefined;
    if (action === 'weights' && (game !== 'slots' || !validWeights(weights))) {
      status.textContent = 'Укажите вероятности всех символов. Сумма должна быть 100%.';
      return;
    }
    try {
      await kazik.configure(game, outcome, weights);
      status.textContent = weights ? 'Вероятности заданы. Раунд открыт для ставок.'
        : outcome === null ? 'Случайный раунд открыт для ставок.' : 'Исход задан. Раунд открыт для ставок.';
    } catch (error) {
      status.textContent = error.message || 'Не удалось настроить раунд.';
    }
  });
  byId('room-fleet-request').addEventListener('click', () => {
    if (!canManage()) return;
    if (room.requestFleet()) {
      status.textContent = 'Схема будет показана на поле соперника в комнате.';
      location.hash = 'room';
    } else status.textContent = 'Для показа флота дождитесь подтверждения готовности участника.';
  });
}
