import { randomInt } from './chance.js';

export const CASES = {
  prism: { name: 'Призма', price: 90, key: 150, tint: '#769aea', names: [
    ['Синий штрих', 'Полярный песок'], ['Холодный спектр', 'Стеклянная рябь'],
    ['Неоновый иней', 'Фиолетовый лёд'], ['Северный свет', 'Осколок кометы'], ['Белая радуга', 'Грань света'],
  ] },
  ember: { name: 'Пепел', price: 180, key: 220, tint: '#db896b', names: [
    ['Уголь', 'Ржавый песок'], ['Красная глина', 'Обожжённый графит'],
    ['Искры', 'Разлом лавы'], ['Огненная цапля', 'Вулканический шёлк'], ['Сердце печи', 'Солнечная вспышка'],
  ] },
  orbit: { name: 'Орбита', price: 300, key: 340, tint: '#b88de6', names: [
    ['Графит', 'Лунная пыль'], ['Синяя орбита', 'Затмение'],
    ['Звёздная сеть', 'Коралл туманности'], ['Розовый квазар', 'Дальний сигнал'], ['Млечный след', 'Горизонт событий'],
  ] },
};
export const RARITIES = [
  { name: 'Обычный', weight: 7992, color: '#91b5ff', resale: 25 },
  { name: 'Редкий', weight: 1598, color: '#c59bff', resale: 90 },
  { name: 'Особый', weight: 320, color: '#ff9ce7', resale: 230 },
  { name: 'Секретный', weight: 64, color: '#ffa19b', resale: 640 },
  { name: 'Коллекционный', weight: 26, color: '#ffe094', resale: 1800 },
];
const WEAR = [
  { name: 'Закалённый в боях', weight: 18, resale: 65 },
  { name: 'Поношенный', weight: 20, resale: 80 },
  { name: 'После полевых испытаний', weight: 32, resale: 100 },
  { name: 'Немного поношенный', weight: 22, resale: 120 },
  { name: 'Прямо с завода', weight: 8, resale: 155 },
];

function weightedIndex(items, rng) {
  let n = rng(items.reduce((sum, item) => sum + item.weight, 0));
  return items.findIndex((item) => (n -= item.weight) < 0);
}

export function caseSkin(item) {
  const box = Object.hasOwn(CASES, item.box) ? CASES[item.box] : null;
  const rarity = RARITIES[item.rarity], wear = WEAR[item.wear];
  const name = box?.names[item.rarity]?.[item.variant];
  if (!name || !rarity || !wear) return null;
  return { name, caseName: box.name, rarity: rarity.name, color: rarity.color, wear: wear.name,
    value: Math.floor((box.price + box.key) * rarity.resale * wear.resale / 10000) };
}

export function rollSkin(box, rng = randomInt) {
  if (!Object.hasOwn(CASES, box)) throw new Error('Неизвестный кейс');
  return { box, rarity: weightedIndex(RARITIES, rng), variant: rng(2), wear: weightedIndex(WEAR, rng) };
}

export function buildCaseReel(winner, draw = rollSkin) {
  // The animation is presentation only: it never changes the already awarded skin.
  const target = 22;
  const items = Array.from({ length: 28 }, (_, i) => i === target ? winner : draw(winner.box));
  return { items, target };
}
