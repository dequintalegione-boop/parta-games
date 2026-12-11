import { randomInt } from './chance.js';

export const COLUMNS = 6;
export const ROWS = 5;
export const MAX_CANDY_STAKE = 1_000_000;
export const MAX_CANDY_PAYOUT = 5_000;
export const BONUS_TURNS = 10;
export const CANDY_BONUSES = {
  classic: { title: 'Классический', turns: 10, price: 75, floor: 2 },
  deluxe: { title: 'Усиленный', turns: 15, price: 120, floor: 5 },
};
export const boostedCost = (stake) => Math.ceil(stake * 5 / 4);
const MAX_TUMBLES = 36;
const MULTIPLIERS = [2, 2, 3, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 50, 100];

// Awards are expressed in hundredths of the original stake.
export const CANDIES = [
  { icon: '🍇', label: 'Виноград', weight: 150, pay: [20, 55, 180] },
  { icon: '🫐', label: 'Черника', weight: 145, pay: [25, 65, 200] },
  { icon: '🍓', label: 'Клубника', weight: 132, pay: [35, 85, 250] },
  { icon: '🍋', label: 'Лимон', weight: 120, pay: [45, 115, 350] },
  { icon: '🍑', label: 'Персик', weight: 106, pay: [55, 145, 500] },
  { icon: '🍈', label: 'Дыня', weight: 96, pay: [70, 190, 700] },
  { icon: '🍩', label: 'Пончик', weight: 86, pay: [100, 270, 1000] },
  { icon: '🧁', label: 'Кекс', weight: 73, pay: [160, 430, 1800] },
  { icon: '🍬', label: 'Карамель', weight: 67, pay: [250, 850, 5000] },
];
export const SCATTER = CANDIES.length;
const NORMAL_WEIGHT = CANDIES.reduce((sum, candy) => sum + candy.weight, 0);

function drawSymbol(free, boosted, floor, rng) {
  const starWeight = !free && boosted ? 45 : 25;
  let draw = rng(NORMAL_WEIGHT + starWeight + (free ? 18 : 0));
  for (const [index, candy] of CANDIES.entries()) {
    if (draw < candy.weight) return index;
    draw -= candy.weight;
  }
  if (draw < starWeight) return SCATTER;
  return -Math.max(floor, MULTIPLIERS[rng(MULTIPLIERS.length)]);
}

export function collapseCandyGrid(board, removed, draw) {
  const next = new Array(COLUMNS * ROWS);
  const falling = [];
  for (let col = 0; col < COLUMNS; col++) {
    let dst = ROWS - 1;
    for (let row = ROWS - 1; row >= 0; row--) {
      const pos = row * COLUMNS + col;
      if (removed.has(pos)) continue;
      const to = dst-- * COLUMNS + col;
      next[to] = board[pos];
      if (to !== pos) falling.push({ to, rows: (to - pos) / COLUMNS });
    }
    const distance = dst + 1;
    while (dst >= 0) {
      const to = dst-- * COLUMNS + col;
      next[to] = draw();
      falling.push({ to, rows: distance });
    }
  }
  return { board: next, falling };
}

export function resolveCandySpin({ stake, free = false, boosted = false, floor = 2,
  rng = randomInt, draw = () => drawSymbol(free, boosted, floor, rng) }) {
  if (!Number.isSafeInteger(stake) || stake < 1 || stake > MAX_CANDY_STAKE) {
    throw new RangeError('Ставка: от 1 до 1 000 000 игровых монет');
  }
  let board = Array.from({ length: COLUMNS * ROWS }, draw);
  let falling = board.map((_, to) => ({ to, rows: 1 + Math.floor(to / COLUMNS) }));
  let awards = 0;
  let scatterCount = 0;
  const frames = [];
  for (let cascade = 0; cascade <= MAX_TUMBLES; cascade++) {
    const grouped = Array.from({ length: CANDIES.length }, () => []);
    board.forEach((value, i) => { if (grouped[value]) grouped[value].push(i); });
    scatterCount = board.filter((value) => value === SCATTER).length;
    const wins = grouped.flatMap((cells, symbol) => cells.length < 8 ? [] : [{
      symbol, cells, award: CANDIES[symbol].pay[cells.length < 10 ? 0 : cells.length < 12 ? 1 : 2],
    }]);
    const removed = new Set(wins.flatMap(({ cells }) => cells));
    awards += wins.reduce((sum, win) => sum + win.award, 0);
    frames.push({ board, falling, wins, awards });
    if (!removed.size || cascade === MAX_TUMBLES || awards >= MAX_CANDY_PAYOUT * 100) break;
    ({ board, falling } = collapseCandyGrid(board, removed, draw));
  }
  const scatterAward = scatterCount >= 6 ? 10000 : scatterCount === 5 ? 1500 : scatterCount === 4 ? 300 : 0;
  const multiplier = free && awards ? board.reduce((sum, value) => value < 0 ? sum - value : sum, 0) : 0;
  const total = Math.min(MAX_CANDY_PAYOUT * 100, awards * (multiplier || 1) + scatterAward);
  return {
    frames, scatterCount, multiplier, scatterAward,
    bonusTurns: free ? (scatterCount >= 3 ? 5 : 0) : (scatterCount >= 4 ? BONUS_TURNS : 0),
    payout: Math.floor(stake * total / 100),
  };
}
