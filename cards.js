import { randomInt } from './chance.js';

export const SUITS = ['♠', '♥', '♣', '♦'];
const LABELS = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'В', 'Д', 'К', 'Т'];

export function shuffle(items) {
  for (let index = items.length - 1; index > 0; index--) {
    const pick = randomInt(index + 1);
    [items[index], items[pick]] = [items[pick], items[index]];
  }
  return items;
}

export function deck52() {
  return shuffle(SUITS.flatMap((suit) => LABELS.map((label, index) => ({ suit, rank: index + 2, label }))));
}

export function cardFace(card) {
  const face = document.createElement('span');
  face.className = 'card-face';
  if (!card) {
    face.classList.add('card-back');
    face.textContent = '◆';
    face.setAttribute('role', 'img');
    face.setAttribute('aria-label', 'Закрытая карта');
  } else {
    face.classList.toggle('red', card.suit === '♥' || card.suit === '♦');
    face.textContent = card.label + card.suit;
  }
  return face;
}
