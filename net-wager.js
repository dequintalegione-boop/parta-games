import { read, save } from './storage.js';
import { balance, coins, discardRound, reserve, settle, validStake } from './wallet.js';
import { stakeControls, stakeSummary } from './stake-controls.js';

const isToken = (value) => typeof value === 'string' && /^[a-f0-9-]{36}$/.test(value);

export function setupNetworkWager(room, game, snapshot, changed, anchor) {
  const panel = document.getElementById('net-wager-template').content.firstElementChild.cloneNode(true);
  if (anchor) anchor.append(panel);
  else document.getElementById(game === 'battle' ? 'room' : game).querySelector('h1').after(panel);
  const form = panel.querySelector('form');
  const input = form.elements.amount;
  const submit = form.querySelector('button');
  const accept = panel.querySelector('.wager-accept');
  const decline = panel.querySelector('.wager-decline');
  const withdraw = panel.querySelector('.wager-withdraw');
  const status = panel.querySelector('.wager-status');
  const retry = panel.querySelector('.wager-retry');
  const funds = panel.querySelector('.wager-funds');
  const topic = 'stake:' + game;
  let key;
  let state = null;
  let busy = false;
  let error = '';
  const connection = () => room.connection();
  const isHost = (link) => link.identity === link.starter;
  const wallet = (link) => link.managed ? link.id : undefined;
  const shortcuts = stakeControls(input, () => balance(wallet(connection())));
  form.querySelector('.wager-amount').after(shortcuts);

  function syncRound() {
    const link = connection();
    const round = snapshot().round;
    const next = link.id && round ? topic + ':' + link.id + ':' + round : undefined;
    if (key !== next) {
      key = next;
      state = key ? read(key) : null;
      if (state?.phase === 'offered' && !isHost(link)) panel.open = true;
      error = '';
    }
    return { link, round };
  }

  function store(value) {
    state = value;
    if (key) save(key, state);
  }

  function render() {
    const { link } = syncRound();
    const { visible, started } = snapshot();
    const awaiting = state?.phase === 'offered';
    const onHold = busy || ['offered', 'active', 'settling'].includes(state?.phase);
    panel.hidden = !visible;
    form.hidden = !isHost(link) || started || onHold;
    submit.disabled = !link.connected || !link.wagers || link.moderating;
    shortcuts.disabled = submit.disabled;
    accept.hidden = decline.hidden = !awaiting || isHost(link);
    withdraw.hidden = !awaiting || !isHost(link);
    withdraw.disabled = !link.connected || busy || Boolean(state?.withdraw);
    accept.disabled = decline.disabled = !link.connected || link.moderating || busy;
    funds.textContent = stakeSummary(balance(wallet(link)));
    retry.hidden = state?.phase !== 'settling' || busy;
    status.textContent = error || (!link.connected ? 'Для ставки подключите соперника.'
      : !link.wagers ? 'Для ставки обоим игрокам нужна актуальная версия приложения.'
      : state?.withdraw && awaiting ? 'Запрошен отзыв ставки.'
      : awaiting ? (isHost(link) ? 'Ждём согласия соперника на ставку ' : 'Соперник предлагает поставить ') + coins.format(state.amount) + ' монет.'
      : state?.phase === 'active' ? 'Ставки приняты. Общий банк: ' + coins.format(state.amount * 2) + ' монет.'
      : state?.phase === 'settling' ? 'Рассчитываем ставку…'
      : state?.phase === 'settled' ? (state.payout > state.amount ? 'Вы получили банк: ' + coins.format(state.payout) + ' монет.'
        : state.payout ? 'Ставка возвращена.' : 'Ставка сгорела.')
      : state?.phase === 'declined' ? 'Ставка отклонена. Можно играть без ставки.'
      : 'Победитель получает банк. При ничьей обе ставки возвращаются.');
  }

  function refresh() { render(); changed(); }

  function send() {
    const { link, round } = syncRound();
    if (!link.connected || !state) return;
    if (isHost(link) && state.phase === 'offered') {
      room.send(topic, { type: 'offer', round, id: state.id, amount: state.amount });
      if (state.withdraw) room.send(topic, { type: 'withdraw', round, id: state.id });
    } else if (!isHost(link) && (state.phase === 'active' || state.phase === 'declined' || state.phase === 'settled')) {
      room.send(topic, { type: state.phase === 'declined' ? 'declined' : 'accepted', round, id: state.id });
    }
  }

  async function pay() {
    syncRound();
    if (busy || state?.phase !== 'settling') return;
    const current = state;
    const currentKey = key;
    const ledger = 'match:' + currentKey + ':' + current.id;
    const scope = wallet(connection());
    busy = true;
    refresh();
    try {
      await settle(ledger, current.payout, scope);
      const done = { ...current, phase: current.declined ? 'declined' : 'settled' };
      save(currentKey, done);
      if (currentKey === key) state = done;
      await discardRound(ledger, scope);
    } catch (failure) {
      if (currentKey === key) error = failure.message || 'Не удалось рассчитать ставку.';
    } finally { busy = false; refresh(); }
  }

  async function consent(offer, outgoing) {
    const { link, round } = syncRound();
    if (!link.connected || !link.wagers || link.moderating || !key || busy || snapshot().started) return;
    const before = key;
    const ledger = 'match:' + before + ':' + offer.id;
    const scope = wallet(link);
    error = '';
    busy = true;
    refresh();
    try {
      await reserve(ledger, offer.amount, scope, offer.amount * 2);
      if (syncRound().round !== round || before !== key) {
        await settle(ledger, offer.amount, scope);
        await discardRound(ledger, scope);
        return;
      }
      store({ ...offer, phase: outgoing ? 'offered' : 'active' });
    } catch (failure) {
      error = failure.message || 'Не удалось сохранить ставку.';
    } finally {
      busy = false;
      refresh();
      send();
    }
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const { link } = syncRound();
    const amount = input.valueAsNumber;
    if (!isHost(link) || !validStake(amount) || (state && state.phase !== 'declined')) return;
    void consent({ id: crypto.randomUUID(), amount }, true);
  });
  accept.addEventListener('click', () => {
    if (state?.phase === 'offered' && !isHost(connection())) void consent(state, false);
  });
  decline.addEventListener('click', () => {
    if (state?.phase !== 'offered' || busy || isHost(connection())) return;
    store({ ...state, phase: 'declined' });
    refresh();
    send();
  });

  withdraw.addEventListener('click', () => {
    if (state?.phase !== 'offered' || busy || !isHost(connection())) return;
    store({ ...state, withdraw: true });
    render();
    send();
  });

  room.onMessage(topic, (message, source) => {
    const { link, round } = syncRound();
    if (!message || source.id !== link.id || !link.connected || !link.wagers || !key || message.round !== round || !isToken(message.id)) return;
    if (message.type === 'offer' && !isHost(link) && validStake(message.amount)) {
      if (!snapshot().started && (!state || (state.phase === 'declined' && state.id !== message.id))) {
        store({ phase: 'offered', id: message.id, amount: message.amount });
        panel.open = true;
        refresh();
      } else if (state?.id === message.id) send();
    } else if (message.type === 'withdraw' && !isHost(link) && state?.id === message.id) {
      if (state.phase === 'offered' && !busy) {
        store({ ...state, phase: 'declined' });
        refresh();
      }
      send();
    } else if (isHost(link) && state?.phase === 'offered' && state.id === message.id) {
      if (message.type === 'accepted') {
        store({ ...state, phase: 'active' });
        refresh();
      } else if (message.type === 'declined') {
        store({ ...state, phase: 'settling', payout: state.amount, declined: true });
        void pay();
      }
    }
  });
  room.onConnection(() => {
    render();
    send();
    if (state?.phase === 'settling') void pay();
  });
  room.onRemovalCheck(() => !blocking());
  retry.addEventListener('click', () => {
    if (state?.phase === 'settling') void pay();
  });
  window.addEventListener('parta-wallet', render);

  function blocking() {
    syncRound();
    return busy || ['offered', 'active', 'settling'].includes(state?.phase);
  }

  function allow() {
    syncRound();
    return !busy && state?.phase !== 'offered' && state?.phase !== 'settling';
  }

  function finish(result) {
    syncRound();
    if (state?.phase !== 'active') return {};
    const amount = state.amount;
    const payout = result === 'win' ? amount * 2 : result === 'draw' ? amount : 0;
    store({ ...state, phase: 'settling', payout });
    void pay();
    return { stake: amount, payout };
  }

  return {
    render, allow, blocking, finish,
    sync() { render(); send(); if (state?.phase === 'settling') void pay(); },
  };
}
