import { cardFace, shuffle, SUITS } from './cards.js';
import { setupNetworkWager } from './net-wager.js';
import { recordGame } from './profile.js';
import { read, save } from './storage.js';

const TOPIC = 'durak-lan';
const RANKS = ['6', '7', '8', '9', '10', 'В', 'Д', 'К', 'Т'];

function deal() {
  const deck = shuffle(SUITS.flatMap((suit) => RANKS.map((label, rank) => ({ suit, rank, label }))));
  const trump = deck.at(-1).suit;
  const hands = [deck.splice(0, 6), deck.splice(0, 6)];
  const low = (hand) => Math.min(20, ...hand.filter((card) => card.suit === trump).map((card) => card.rank));
  const game = { deck, trump, hands, board: [], attacker: low(hands[0]) <= low(hands[1]) ? 0 : 1, winner: null };
  game.cap = Math.min(6, hands[1 - game.attacker].length);
  return game;
}

function allowed(game, player) {
  const latest = game.board.at(-1);
  const pending = latest && !latest.defense;
  const attacking = game.attacker === player;
  const cards = [];
  if (game.winner !== null) return { cards, pass: false, take: false };
  for (const [index, card] of game.hands[player].entries()) {
    if (attacking && !pending && game.board.length < game.cap &&
        (!game.board.length || game.board.some(({ attack, defense }) =>
          attack.rank === card.rank || defense?.rank === card.rank))) cards.push(index);
    if (!attacking && pending &&
        (card.suit === latest.attack.suit ? card.rank > latest.attack.rank : card.suit === game.trump)) cards.push(index);
  }
  return { cards, pass: attacking && !pending && game.board.length > 0, take: !attacking && Boolean(pending) };
}

function endTurn(game, taking) {
  const from = game.attacker;
  const to = 1 - from;
  if (taking) game.hands[to].push(...game.board.flatMap(({ attack, defense }) => defense ? [attack, defense] : [attack]));
  game.board = [];
  for (const player of [from, to]) {
    while (game.hands[player].length < 6 && game.deck.length) game.hands[player].push(game.deck.shift());
  }
  if (!game.deck.length && game.hands.some((hand) => !hand.length)) {
    game.winner = game.hands.every((hand) => !hand.length) ? 'draw' : game.hands[0].length ? 1 : 0;
  }
  game.attacker = taking ? from : to;
  game.cap = Math.min(6, game.hands[1 - game.attacker].length);
}

function act(game, player, action, index) {
  if (game.winner !== null) return false;
  const plays = allowed(game, player);
  if (action === 'card' && plays.cards.includes(index)) {
    const card = game.hands[player].splice(index, 1)[0];
    if (game.attacker === player) game.board.push({ attack: card, defense: null });
    else game.board.at(-1).defense = card;
  } else if (action === 'pass' && plays.pass) endTurn(game, false);
  else if (action === 'take' && plays.take) endTurn(game, true);
  else if (action === 'forfeit') game.winner = 1 - player;
  else return false;
  return true;
}

function playerView(game, player) {
  if (!game) return null;
  const { deck, trump, board, attacker, winner } = game;
  return {
    trump, deckCount: deck.length, hand: game.hands[player], otherCount: game.hands[1 - player].length,
    board, attacking: attacker === player, legal: allowed(game, player),
    result: winner === null ? '' : winner === 'draw' ? 'draw' : winner === player ? 'win' : 'loss',
  };
}

const packCard = ({ suit, rank }) => SUITS.indexOf(suit) * RANKS.length + rank;
const isCard = (number) => Number.isInteger(number) && number >= 0 && number < SUITS.length * RANKS.length;

function unpackCard(number) {
  const rank = number % RANKS.length;
  return { suit: SUITS[Math.floor(number / RANKS.length)], rank, label: RANKS[rank] };
}

function packView(view) {
  if (!view) return null;
  return {
    ...view,
    hand: view.hand.map(packCard),
    board: view.board.map(({ attack, defense }) => [packCard(attack), defense ? packCard(defense) : null]),
  };
}

function unpackView(view) {
  if (view === null) return null;
  if (!view || !Array.isArray(view.hand) || view.hand.length > 36 || !view.hand.every(isCard) ||
      !Array.isArray(view.board) || view.board.length > 6 ||
      !view.board.every((pair) => Array.isArray(pair) && pair.length === 2 &&
        isCard(pair[0]) && (pair[1] === null || isCard(pair[1]))) ||
      !Array.isArray(view.legal?.cards) || !view.legal.cards.every((index) =>
        Number.isInteger(index) && index >= 0 && index < view.hand.length) ||
      !['', 'win', 'loss', 'draw'].includes(view.result)) return undefined;
  return {
    ...view,
    hand: view.hand.map(unpackCard),
    board: view.board.map(([attack, defense]) => ({
      attack: unpackCard(attack), defense: defense === null ? null : unpackCard(defense),
    })),
  };
}

export function setupNetworkDurak(room, visible) {
  const root = document.getElementById('durak-network');
  const status = root.querySelector('.durak-info');
  const table = root.querySelector('.durak-table');
  const hand = root.querySelector('.durak-hand');
  const start = root.querySelector('.durak-deal');
  const pass = root.querySelector('.durak-pass');
  const take = root.querySelector('.durak-take');
  const forfeit = root.querySelector('.durak-forfeit');
  let session = { round: 1, revision: 0 };
  let link = {};
  let waitAction = false;
  const host = () => link.starter === link.identity;
  const view = () => host() ? playerView(session.game, 0) : (session.view ?? null);
  const key = () => TOPIC + ':' + link.id;
  const wager = setupNetworkWager(room, 'durak', () => ({
    round: session.round, visible: visible(), started: Boolean(view()),
  }), render, document.getElementById('durak-lan-wager'));

  function persist() { if (link.id) save(key(), session); }

  function publish() {
    if (host() && link.connected && link.cards) room.send(TOPIC, {
      type: 'state', round: session.round, revision: session.revision, view: packView(playerView(session.game, 1)),
    });
  }

  function finish() {
    const result = view()?.result;
    if (!result || session.scored) return;
    const stake = wager.finish(result);
    void recordGame({ game: 'durak-net', result, id: key() + ':' + session.round, ...stake });
    session.scored = true;
    persist();
  }

  function perform(player, action, index) {
    if (!session.game || !wager.allow() || !act(session.game, player, action, index)) return false;
    session.revision++;
    persist();
    publish();
    finish();
    render();
    return true;
  }

  function command(action, index) {
    if (!link.connected || !link.cards || !view() || view().result) return;
    if (host()) perform(0, action, index);
    else if (!waitAction && room.send(TOPIC, { type: 'action', action, index, round: session.round, revision: session.revision })) {
      waitAction = true;
      render();
    }
  }

  function render() {
    root.hidden = !visible();
    wager.render();
    const own = view();
    const connected = link.connected && link.cards;
    const turn = own?.legal.take ? 'Отбейте карту или заберите стол'
      : own?.legal.pass ? own.legal.cards.length ? 'Подкиньте карту или нажмите «Бито»' : 'Нажмите «Бито»'
      : own?.legal.cards.length ? 'Ваш ход: выберите карту для атаки' : 'Ход соперника';
    start.hidden = !host() || Boolean(own && !own.result);
    start.textContent = own ? 'Следующая партия' : 'Раздать карты';
    start.disabled = !connected || !wager.allow() || Boolean(own && wager.blocking());
    status.textContent = !link.connected ? 'Подключите соперника в комнате'
      : !link.cards ? 'Обновите приложение на обоих устройствах'
      : !own ? 'Создатель может раздать карты. До раздачи можно предложить ставку'
      : own.result ? { win: 'Победа', loss: 'Победил соперник', draw: 'Ничья' }[own.result]
      : turn + ' · Козырь ' + own.trump + ' · В колоде: ' + own.deckCount + ' · У соперника: ' + own.otherCount;
    table.replaceChildren(...(own?.board ?? []).map(({ attack, defense }) => {
      const pair = document.createElement('div');
      pair.className = 'durak-pair';
      pair.append(cardFace(attack));
      if (defense) pair.append(cardFace(defense));
      return pair;
    }));
    hand.replaceChildren(...(own?.hand ?? []).map((card, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'durak-card';
      button.disabled = !connected || waitAction || !own.legal.cards.includes(index);
      button.append(cardFace(card));
      button.addEventListener('click', () => command('card', index));
      return button;
    }));
    pass.hidden = !own?.legal.pass;
    take.hidden = !own?.legal.take;
    forfeit.hidden = !own || Boolean(own.result);
    pass.disabled = take.disabled = forfeit.disabled = !connected || waitAction;
  }

  start.addEventListener('click', () => {
    if (!host() || !link.connected || !link.cards || !wager.allow()) return;
    if (session.game?.winner !== null && session.game && !wager.blocking()) {
      session = { round: session.round + 1, revision: 0 };
      persist();
      publish();
      render();
      return;
    }
    if (session.game) return;
    session.game = deal();
    session.revision++;
    persist();
    publish();
    render();
  });
  pass.addEventListener('click', () => command('pass'));
  take.addEventListener('click', () => command('take'));
  forfeit.addEventListener('click', () => command('forfeit'));

  room.onConnection((next) => {
    if (next.id !== link.id) session = next.id ? (read(TOPIC + ':' + next.id) ?? { round: 1, revision: 0 }) : { round: 1, revision: 0 };
    link = next;
    waitAction = false;
    wager.sync();
    render();
    publish();
    finish();
  });

  room.onMessage(TOPIC, (message, source) => {
    if (!message || !source.connected || !source.cards || source.id !== link.id) return;
    if (host() && message.type === 'action') {
      if (message.round !== session.round || message.revision !== session.revision ||
          !perform(1, message.action, message.index)) publish();
    } else if (!host() && source.starter === source.opponent && message.type === 'state' &&
      Number.isInteger(message.round) && message.round >= session.round && Number.isInteger(message.revision) &&
      (message.round > session.round || message.revision >= session.revision)) {
      const scored = message.round === session.round && session.scored;
      const view = unpackView(message.view);
      if (view === undefined) return;
      session = { round: message.round, revision: message.revision, view, scored };
      waitAction = false;
      persist();
      finish();
      render();
    }
  });

  return { render };
}
