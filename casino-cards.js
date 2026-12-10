import { cardFace, deck52 } from './cards.js';

export const pokerPayouts = [
  ['Флеш-рояль', 250], ['Стрит-флеш', 50], ['Каре', 25], ['Фулл-хаус', 9], ['Флеш', 6],
  ['Стрит', 4], ['Тройка', 3], ['Две пары', 2], ['Пара валетов или старше', 1], ['Без комбинации', 0],
];

function blackjackScore(hand) {
  const low = hand.reduce((sum, { rank }) => sum + (rank === 14 ? 1 : Math.min(rank, 10)), 0);
  const soft = low <= 11 && hand.some(({ rank }) => rank === 14);
  return { total: low + (soft ? 10 : 0), soft };
}

export function blackjackValue(hand) {
  return blackjackScore(hand).total;
}

export function dealerDraws(hand, level) {
  const { total, soft } = blackjackScore(hand);
  return total < (level === 0 ? 16 : 17) || (level === 2 && total === 17 && soft);
}

export function pokerRank(hand) {
  const ranks = hand.map(({ rank }) => rank).sort((a, b) => a - b);
  const counts = new Map();
  for (const rank of ranks) counts.set(rank, (counts.get(rank) ?? 0) + 1);
  const groups = [...counts.values()].sort((a, b) => b - a);
  const flush = hand.every(({ suit }) => suit === hand[0].suit);
  const straight = counts.size === 5 && (ranks[4] - ranks[0] === 4 || ranks.join(',') === '2,3,4,5,14');
  if (flush && straight) return pokerPayouts[ranks[0] === 10 ? 0 : 1];
  if (groups[0] === 4) return pokerPayouts[2];
  if (groups[0] === 3 && groups[1] === 2) return pokerPayouts[3];
  if (flush) return pokerPayouts[4];
  if (straight) return pokerPayouts[5];
  if (groups[0] === 3) return pokerPayouts[6];
  if (groups[0] === 2 && groups[1] === 2) return pokerPayouts[7];
  if (groups[0] === 2 && [...counts].some(([rank, count]) => rank >= 11 && count === 2)) return pokerPayouts[8];
  return pokerPayouts[9];
}

export function setupBlackjack(root, finish, level = () => 1) {
  const info = root.querySelector('.card-game-status');
  const playerHand = root.querySelector('.player-hand');
  const houseHand = root.querySelector('.house-hand');
  const actions = root.querySelector('.card-actions');
  let deck, house, player, ended = true;

  function render() {
    playerHand.replaceChildren(...player.map(cardFace));
    houseHand.replaceChildren(...house.map((card, index) => cardFace(index === 0 || ended ? card : null)));
    actions.hidden = ended;
    info.textContent = 'Твои очки: ' + blackjackValue(player) + (ended ? ' · Дилер: ' + blackjackValue(house) : '');
  }

  function result(factor, note) {
    if (ended) return;
    ended = true;
    render();
    finish(factor, note);
  }

  function stand() {
    if (ended) return;
    while (dealerDraws(house, level())) house.push(deck.pop());
    const own = blackjackValue(player);
    const other = blackjackValue(house);
    if (other > 21 || own > other) result(2, 'Победа');
    else if (own === other) result(1, 'Ничья');
    else result(0, 'Победил дилер');
  }

  root.querySelector('.card-hit').addEventListener('click', () => {
    if (ended) return;
    player.push(deck.pop());
    if (blackjackValue(player) > 21) result(0, 'Перебор');
    else if (blackjackValue(player) === 21) stand();
    else render();
  });
  root.querySelector('.card-stand').addEventListener('click', stand);

  return {
    begin() {
      deck = deck52();
      player = [deck.pop(), deck.pop()];
      house = [deck.pop(), deck.pop()];
      ended = false;
      const natural = blackjackValue(player) === 21;
      const houseNatural = blackjackValue(house) === 21;
      if (natural && !houseNatural) result(2.5, 'Блэкджек!');
      else if (natural && houseNatural) result(1, 'Блэкджек у обоих');
      else if (houseNatural) result(0, 'У дилера блэкджек');
      else render();
    },
  };
}

export function setupPoker(root, finish) {
  const hand = root.querySelector('.player-hand');
  const draw = root.querySelector('.poker-draw');
  const info = root.querySelector('.card-game-status');
  const listing = root.querySelector('ul');
  let deck, cards, held, ended = true;
  listing.replaceChildren(...pokerPayouts.filter(([, payout]) => payout).map(([name, payout]) => {
    const item = document.createElement('li');
    item.textContent = name + ' · ×' + payout;
    return item;
  }));

  function showSelection() {
    const remaining = cards.length - held.size;
    draw.textContent = remaining ? 'Обменять карты (' + remaining + ')' : 'Сыграть без обмена';
    info.textContent = 'Оставлено ' + held.size + ' из ' + cards.length + ' · ' + pokerRank(cards)[0];
  }

  function render() {
    hand.replaceChildren(...cards.map((card, index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'durak-card poker-card';
      button.disabled = ended;
      button.setAttribute('aria-pressed', held.has(index));
      button.append(cardFace(card));
      button.addEventListener('click', () => {
        if (ended) return;
        if (held.has(index)) held.delete(index);
        else held.add(index);
        button.setAttribute('aria-pressed', held.has(index));
        showSelection();
      });
      return button;
    }));
    draw.hidden = ended;
  }

  draw.addEventListener('click', () => {
    if (ended) return;
    cards = cards.map((card, index) => held.has(index) ? card : deck.pop());
    ended = true;
    const [rank, payout] = pokerRank(cards);
    info.textContent = 'Итог: ' + rank;
    render();
    finish(payout, rank);
  });

  return {
    begin() {
      deck = deck52();
      cards = deck.splice(0, 5);
      held = new Set();
      ended = false;
      showSelection();
      render();
    },
  };
}
