import { balance, coins, discardRound, receiveTransfer, reserve, settle, validStake } from './wallet.js';
import { stakeControls, stakeSummary } from './stake-controls.js';

const TOPIC = 'room-transfer';
const isId = (id) => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);

export function setupRoomTransfer(room) {
  const byId = (id) => document.getElementById(id);
  const panel = byId('room-transfer-template').content.firstElementChild.cloneNode(true);
  const form = panel.querySelector('form');
  const input = form.elements.amount;
  const button = form.querySelector('button');
  const retry = panel.querySelector('.transfer-retry');
  const status = panel.querySelector('.wager-status');
  const funds = panel.querySelector('.wager-funds');
  let link = {};
  let data = {};
  let busy = false;
  let confirming = false;

  const scope = (connection) => connection.managed ? connection.id : undefined;
  const cache = (connection) => 'parta:outgoing-transfer:' + connection.id;
  const transferKey = (id, sender, operation) => 'transfer:' + id + ':' + sender + ':' + operation;
  const shortcuts = stakeControls(input, () => balance(scope(link)));
  form.querySelector('.wager-amount').after(shortcuts);

  function save(connection, value) {
    localStorage.setItem(cache(connection), JSON.stringify(value));
    if (connection.id === link.id) data = value;
  }

  function render() {
    panel.hidden = !link.opponent;
    input.disabled = button.disabled = shortcuts.disabled = !link.connected || !link.transfers || link.moderating || Boolean(data.pending) || busy || confirming;
    retry.hidden = !data.pending;
    retry.disabled = !link.connected || !link.transfers || link.moderating || busy || confirming;
    funds.textContent = link.connected && !link.transfers ? 'Для перевода обновите приложение на обоих устройствах.' : stakeSummary(balance(scope(link)));
  }

  async function send() {
    if (!link.connected || !link.transfers || link.moderating || !data.pending || busy || confirming) return;
    const connection = link;
    const { id, amount } = data.pending;
    const ledger = transferKey(connection.id, connection.identity, id);
    busy = true;
    render();
    let funded = data.pending.funded;
    try {
      if (!funded) {
        await reserve(ledger, amount, scope(connection));
        funded = true;
        save(connection, { pending: { id, amount, funded } });
      }
      if (connection.id !== link.id || !link.connected) return;
      room.send(TOPIC, { type: 'offer', id, amount });
      status.textContent = 'Монеты зарезервированы. Ждём подтверждения получателя.';
    } catch (error) {
      if (connection.id !== link.id) return;
      if (!funded) {
        try { save(connection, {}); } catch { data = {}; }
      }
      status.textContent = error.message || 'Не удалось отправить перевод.';
    } finally { busy = false; render(); }
  }

  room.onConnection((connection) => {
    if (connection.id !== link.id) {
      try { data = connection.id ? JSON.parse(localStorage.getItem(cache(connection))) ?? {} : {}; }
      catch { data = {}; }
      status.textContent = '';
    }
    link = connection;
    render();
    if (link.connected) void send();
  });
  room.onRemovalCheck(() => !busy && !data.pending);
  window.addEventListener('parta-wallet', render);
  retry.addEventListener('click', () => void send());

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    if (!link.connected || !link.transfers || data.pending || busy || confirming || !validStake(input.valueAsNumber)) return;
    try {
      save(link, { pending: { id: crypto.randomUUID(), amount: input.valueAsNumber, funded: false } });
      void send();
    } catch {
      status.textContent = 'Не удалось сохранить перевод.';
    }
  });

  async function processOffer(message, source) {
    try {
      const ledger = transferKey(source.id, source.opponent, message.id);
      const result = await receiveTransfer(ledger, message.amount, scope(source));
      if (link.id !== source.id) return;
      if (!result.duplicate) panel.open = true;
      status.textContent = result.applied ? 'Получено ' + coins.format(message.amount) + ' монет.'
        : 'Перевод отклонён: сумма больше поддерживаемого диапазона.';
      room.send(TOPIC, { type: 'ack', id: message.id, ...result });
    } catch {
      if (link.id === source.id) status.textContent = 'Не удалось зачислить перевод. Отправитель может повторить отправку.';
    }
  }

  async function confirm(message, source) {
    confirming = true;
    render();
    const ledger = transferKey(source.id, source.identity, message.id);
    try {
      await settle(ledger, message.applied ? 0 : message.amount, scope(source));
      save(source, {});
      await discardRound(ledger, scope(source));
      if (link.id === source.id) status.textContent = message.applied
        ? 'Отправлено ' + coins.format(message.amount) + ' монет.' : 'Перевод отклонён. Монеты возвращены.';
    } catch {
      if (link.id === source.id) status.textContent = 'Не удалось завершить перевод. Повторите отправку.';
    } finally { confirming = false; render(); }
  }

  room.onMessage(TOPIC, (message, source) => {
    if (!message || !source.connected || !source.transfers || source.moderating || source.id !== link.id ||
        !source.opponent || !isId(message.id) || !validStake(message.amount)) return;
    if (message.type === 'offer') void processOffer(message, source);
    if (!confirming && message.type === 'ack' && data.pending?.funded && data.pending.id === message.id &&
        data.pending.amount === message.amount && typeof message.applied === 'boolean') void confirm(message, source);
  });

  function place() {
    byId(location.hash === '#kazik' ? 'transfer-kazik' : 'transfer-room').append(panel);
    render();
  }

  window.addEventListener('hashchange', place);
  place();
}
