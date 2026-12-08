import { shuffle } from './cards.js';
import { setupLocalWager } from './local-wager.js';
import { recordGame } from './profile.js';

const COLORS = ['Лист', 'Лёд', 'Персик', 'Слива'];
const TARGET = 12;

export function setupColorMatch() {
  const byId = (id) => document.getElementById(id);
  const surface = byId('color-top');
  const hand = byId('color-hand');
  const status = byId('color-status');
  const drawButton = byId('color-draw');
  let deck, used, hands, top, targetColor, scores, ended;
  const wager = setupLocalWager('color-match', {
    start: reset, goal: 'Первым набери 12 очков, чтобы получить двойную ставку.',
  });

  function draw() {
    if (!deck.length) {
      deck = shuffle(used.splice(0));
    }
    return deck.pop();
  }

  function reset() {
    deck = shuffle(COLORS.flatMap((_, color) =>
      Array.from({ length: 10 }, (_, index) => ({ color, rank: index === 9 ? 0 : (index % 8) + 1 }))));
    used = [];
    hands = [deck.splice(0, 5), deck.splice(0, 5)];
    const first = deck.findIndex(({ rank }) => rank > 0);
    top = deck.splice(first, 1)[0];
    targetColor = top.color;
    scores = [0, 0];
    ended = '';
    render();
  }

  function canPlay(card) {
    return card.rank === 0 ? targetColor === card.color : targetColor === card.color || top.rank === card.rank;
  }

  function play(side, index) {
    const card = hands[side][index];
    if (!card || !canPlay(card)) return;
    const points = card.rank !== 0 && card.rank === top.rank && card.color === targetColor ? 2 : 1;
    hands[side].splice(index, 1);
    used.push(top);
    top = card;
    targetColor = card.rank === 0 ? (card.color + 1) % COLORS.length : card.color;
    scores[side] += points;
    const next = draw();
    if (next) hands[side].push(next);
    if (scores[side] >= TARGET) {
      ended = side === 0 ? 'Победа.' : 'Победил компьютер.';
      const result = side === 0 ? 'win' : 'loss';
      void recordGame({ game: 'color-match', result, ...wager.finish(result) });
    }
  }

  function bot() {
    if (ended) return;
    const exact = hands[1].findIndex((card) => card.rank > 0 && card.color === targetColor && card.rank === top.rank);
    const index = exact >= 0 ? exact : hands[1].findIndex(canPlay);
    if (index >= 0) play(1, index);
    else {
      const next = draw();
      if (next) {
        hands[1].push(next);
        if (canPlay(next)) play(1, hands[1].length - 1);
      }
    }
    if (!ended && !deck.length && !used.length && hands.every((cards) => cards.every((card) => !canPlay(card)))) {
      ended = 'Ничья: доступные ходы закончились.';
      void recordGame({ game: 'color-match', result: 'draw', ...wager.finish('draw') });
    }
  }

  function tile(card, button = false) {
    const element = document.createElement(button ? 'button' : 'span');
    element.className = 'color-game-card';
    element.dataset.color = card.color;
    element.textContent = COLORS[card.color] + ' · ' + (card.rank || 'Перелив');
    return element;
  }

  function render() {
    surface.replaceChildren(tile(top));
    status.textContent = (ended || 'Цвет хода: ' + COLORS[targetColor] + '.') +
      ' Ты: ' + scores[0] + ' · Компьютер: ' + scores[1] + ' · Цель: ' + TARGET;
    drawButton.disabled = Boolean(ended) || hands[0].some(canPlay);
    hand.replaceChildren(...hands[0].map((card, index) => {
      const button = tile(card, true);
      button.type = 'button';
      button.disabled = Boolean(ended) || !canPlay(card);
      button.addEventListener('click', () => { if (!ended) { play(0, index); bot(); render(); } });
      return button;
    }));
  }

  drawButton.addEventListener('click', () => {
    if (ended || hands[0].some(canPlay)) return;
    const next = draw();
    if (next) {
      hands[0].push(next);
      if (canPlay(next)) { render(); return; }
    }
    bot();
    render();
  });
  byId('new-color-match').addEventListener('click', () => { wager.forfeit(); reset(); });
  reset();
}
