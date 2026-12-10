import { setDiagnostic } from './diagnostics.js';
import { testMode, testOptions } from './test-state.js';
import { randomInt } from './chance.js';

const SUITS = ['♠', '♥', '♣', '♦'];
const RANKS = ['6', '7', '8', '9', '10', 'В', 'Д', 'К', 'Т'];

function shuffledDeck() {
  const deck = SUITS.flatMap((suit) => RANKS.map((label, rank) => ({ suit, rank, label })));
  for (let index = deck.length - 1; index > 0; index--) {
    const pick = randomInt(index + 1);
    [deck[index], deck[pick]] = [deck[pick], deck[index]];
  }
  return deck;
}

function trumps(defense, attack, trump) {
  return defense.suit === attack.suit ? defense.rank > attack.rank : defense.suit === trump;
}

function makeCard(card) {
  const face = document.createElement('span');
  face.className = 'card-face';
  if (['♥', '♦'].includes(card.suit)) face.classList.add('red');
  face.textContent = card.label + card.suit;
  return face;
}

export function setupDurak(root, onFinish, level = () => 1) {
  const header = root.querySelector('.durak-info');
  const table = root.querySelector('.durak-table');
  const hand = root.querySelector('.durak-hand');
  const pass = root.querySelector('.durak-pass');
  const take = root.querySelector('.durak-take');
  const forfeit = root.querySelector('.durak-forfeit');
  let game;

  function openingAttacker() {
    const lowest = (cards) => Math.min(20, ...cards.filter((card) => card.suit === game.trump).map(({ rank }) => rank));
    return lowest(game.hands[0]) <= lowest(game.hands[1]) ? 0 : 1;
  }

  function prepare() {
    const deck = shuffledDeck();
    const trump = deck.at(-1).suit;
    const hand = testMode && testOptions().durak === 1
      ? deck.filter((card) => card.suit === trump && card.rank >= 2).slice(0, 6)
      : deck.slice(0, 6);
    for (const card of hand) deck.splice(deck.indexOf(card), 1);
    return { deck, trump, hands: [hand, deck.splice(0, 6)], board: [], attacker: 0, cap: 0, result: '' };
  }

  const cardNames = (cards) => cards.map(({ suit, label }) => label + suit).join(' ') || '—';
  const preview = (state) => 'Карты соперника ' + cardNames(state.hands[1]) +
    ' · Колода по порядку ' + cardNames(state.deck);

  function begin(state = prepare()) {
    game = state;
    startTurn(openingAttacker());
    react();
    render();
  }

  function startTurn(attacker) {
    game.attacker = attacker;
    game.cap = Math.min(6, game.hands[1 - attacker].length);
  }

  function canAdd(card) {
    return game.board.length < game.cap && (game.board.length === 0 ||
      game.board.some(({ attack, defense }) => card.rank === attack.rank || card.rank === defense?.rank));
  }

  function attack(index) {
    const card = game.hands[game.attacker].splice(index, 1)[0];
    game.board.push({ attack: card, defense: null });
  }

  function defend(index) {
    game.board.at(-1).defense = game.hands[1 - game.attacker].splice(index, 1)[0];
  }

  function endTurn(taking) {
    const attacker = game.attacker;
    const defender = 1 - attacker;
    if (taking) game.hands[defender].push(...game.board.flatMap(({ attack, defense }) => defense ? [attack, defense] : [attack]));
    game.board = [];
    for (const player of [attacker, defender]) {
      while (game.hands[player].length < 6 && game.deck.length) game.hands[player].push(game.deck.shift());
    }
    const [mine, theirs] = game.hands.map((cards) => cards.length);
    if (!game.deck.length && (!mine || !theirs)) {
      game.result = !mine && !theirs ? 'draw' : !mine ? 'win' : 'loss';
      onFinish(game.result);
      return;
    }
    startTurn(taking ? attacker : defender);
  }

  function cheapFirst(cards) {
    const rank = (card) => card.rank + (card.suit === game.trump ? 10 : 0);
    return cards.map((card, index) => ({ card, index })).sort((a, b) => rank(a.card) - rank(b.card));
  }

  function pickCard(cards, predicate, attacking = false) {
    const options = cheapFirst(cards).filter(({ card }) => predicate(card));
    if (level() === 0) return options[randomInt(options.length || 1)];
    if (level() === 2 && attacking && game.board.length === 0) {
      const pairs = options.find(({ card }) => card.suit !== game.trump &&
        cards.some((other) => other !== card && other.rank === card.rank));
      if (pairs) return pairs;
    }
    return options[0];
  }

  function react() {
    if (game.result) return;
    if (game.attacker === 0) {
      const current = game.board.at(-1);
      if (current && !current.defense) {
        const reply = pickCard(game.hands[1], (card) => trumps(card, current.attack, game.trump));
        if (reply) defend(reply.index);
        else endTurn(true);
      }
    } else {
      const next = pickCard(game.hands[1], canAdd, true);
      if (next) attack(next.index);
      else {
        endTurn(false);
        react();
      }
    }
  }

  function playable(card) {
    if (game.result) return false;
    if (game.attacker === 0) return canAdd(card);
    const current = game.board.at(-1);
    return Boolean(current && !current.defense && trumps(card, current.attack, game.trump));
  }

  function play(index) {
    if (!playable(game.hands[0][index])) return;
    if (game.attacker === 0) attack(index);
    else defend(index);
    react();
    render();
  }

  function render() {
    if (!game) return;
    if (testMode && !game.result) setDiagnostic('durak', preview(game));
    const attacking = game.attacker === 0;
    const hint = game.result ? { win: 'Победа', loss: 'Победил соперник', draw: 'Ничья' }[game.result]
      : !attacking ? 'Отбейте карту или заберите стол'
      : !game.board.length ? 'Ваш ход: выберите карту для атаки'
      : game.hands[0].some(canAdd) ? 'Подкиньте карту того же достоинства или нажмите «Бито»' : 'Нажмите «Бито»';
    header.textContent = hint + ' · Козырь ' + game.trump + ' · В колоде: ' + game.deck.length + ' · У соперника: ' + game.hands[1].length;
    table.replaceChildren(...game.board.map(({ attack, defense }) => {
      const pair = document.createElement('div');
      pair.className = 'durak-pair';
      pair.append(makeCard(attack));
      if (defense) pair.append(makeCard(defense));
      return pair;
    }));
    hand.replaceChildren(...game.hands[0].map((card, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'durak-card';
      button.disabled = !playable(card);
      button.append(makeCard(card));
      button.addEventListener('click', () => play(index));
      return button;
    }));
    pass.hidden = Boolean(game.result || game.attacker !== 0 || !game.board.length);
    take.hidden = Boolean(game.result || attacking || !game.board.at(-1) || game.board.at(-1).defense);
    forfeit.hidden = Boolean(game.result);
  }

  pass.addEventListener('click', () => { if (!pass.hidden) { endTurn(false); react(); render(); } });
  take.addEventListener('click', () => { if (!take.hidden) { endTurn(true); react(); render(); } });
  forfeit.addEventListener('click', () => {
    if (!game || game.result) return;
    game.result = 'loss';
    onFinish(game.result);
    render();
  });
  return { begin, prepare, preview };
}
