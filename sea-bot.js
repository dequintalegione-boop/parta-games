import { setupFleetEditor } from './fleet-editor.js';
import { CELLS, SIDE, LENGTHS, randomShips, surrounding } from './fleet.js';
import { difficulty, pick } from './difficulty.js';
import { setupLocalWager } from './local-wager.js';
import { recordGame } from './profile.js';

const squares = Array.from({ length: CELLS }, (_, index) => index);
const neighbors = (cell) => [cell - SIDE, cell + SIDE, cell % SIDE ? cell - 1 : -1,
  cell % SIDE < SIDE - 1 ? cell + 1 : -1].filter((index) => index >= 0 && index < CELLS);
const buildFleet = (lengths = LENGTHS) => ({ ships: randomShips(lengths), shots: new Map() });

function chooseShot(shots, lengths, sunk, level) {
  const sunkCells = [...shots.keys()].filter((index) => shots.get(index) === 'sunk');
  const blocked = level ? surrounding(sunkCells) : new Set();
  const open = squares.filter((index) => !shots.has(index) && !blocked.has(index));
  if (!level) return pick(open);
  const hits = [...shots.keys()].filter((index) => shots.get(index) === 'hit');
  const adjacent = open.filter((index) => neighbors(index).some((cell) => shots.get(cell) === 'hit'));
  if (level === 1) return pick(adjacent.length ? adjacent : open);

  const density = Array(CELLS).fill(0);
  const remaining = [...lengths];
  for (const length of sunk) remaining.splice(remaining.indexOf(length), 1);
  for (const length of remaining) {
    for (const first of squares) {
      for (const stride of length === 1 ? [1] : [1, SIDE]) {
        if ((stride === 1 ? first % SIDE : Math.floor(first / SIDE)) + length > SIDE) continue;
        const cells = Array.from({ length }, (_, step) => first + step * stride);
        if (cells.some((cell) => blocked.has(cell) || shots.get(cell) === 'miss')) continue;
        const count = cells.filter((cell) => shots.get(cell) === 'hit').length;
        if (hits.length && !count) continue;
        for (const cell of cells) density[cell] += 1 + count ** 2 * 20;
      }
    }
  }
  const maximum = Math.max(...open.map((cell) => density[cell]));
  return pick(open.filter((cell) => density[cell] === maximum));
}

export function setupSeaBot() {
  const page = document.getElementById('sea-bot');
  const get = (name) => page.querySelector('#sea-bot-' + name);
  const start = get('start');
  const shuffle = get('shuffle');
  const status = get('status');
  let own, enemy, phase, timer, level;
  const settings = difficulty('sea-bot', shuffle);
  const wager = setupLocalWager('sea-bot', { start: () => begin(),
    goal: 'Потопите флот компьютера, чтобы получить двойную ставку' });

  function makeField(name) {
    return squares.map((index) => {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'cell';
      if (name === 'enemy') button.addEventListener('click', () => fire(index));
      get(name).append(button);
      return button;
    });
  }

  const friendly = makeField('own');
  const hostile = makeField('enemy');
  const lengths = () => own?.ships.map((ship) => ship.length) ?? LENGTHS;
  const editor = setupFleetEditor(get('own'), { read: () => own?.ships, active: () => phase === 'ready',
    write: (ships) => { own.ships = ships; render(); } });

  function render() {
    for (const [fleet, field, yours] of [[own, friendly, true], [enemy, hostile, false]]) {
      field.forEach((button, index) => {
        const shot = fleet.shots.get(index);
        const ship = (yours || phase === 'win' || phase === 'loss') && fleet.ships.some((cells) => cells.includes(index));
        button.className = 'cell' + (shot === 'miss' ? ' miss' : shot ? ' hit' : ship ? ' ship' : '');
        button.textContent = shot === 'miss' ? '·' : shot === 'hit' ? '×' : shot === 'sunk' ? '■' : '';
        button.setAttribute('aria-label', (Math.floor(index / SIDE) + 1) + ', ' + (index % SIDE + 1) + ': ' +
          ({ miss: 'мимо', hit: 'попадание', sunk: 'потоплен' }[shot] ?? (ship ? 'корабль' : 'пусто или не проверено')));
        button.setAttribute('aria-disabled', String(yours ? phase !== 'ready' : Boolean(shot) || phase !== 'player'));
      });
    }
    editor.sync();
    start.textContent = phase === 'ready' ? 'Начать бой' : 'Новая игра';
    shuffle.disabled = phase !== 'ready';
    settings.select.disabled = phase === 'player' || phase === 'bot';
    status.textContent = { ready: 'Флот готов к бою', player: 'Ваш ход', bot: 'Компьютер выбирает клетку',
      win: 'Вы потопили флот компьютера!', loss: 'Компьютер потопил ваш флот' }[phase];
  }

  function begin() {
    clearTimeout(timer);
    if (phase !== 'ready') own = buildFleet(lengths());
    enemy = buildFleet(lengths());
    phase = 'player';
    level = settings.level();
    render();
  }

  function shoot(fleet, index) {
    const ship = fleet.ships.find((cells) => cells.includes(index));
    fleet.shots.set(index, ship ? 'hit' : 'miss');
    if (ship?.every((cell) => fleet.shots.has(cell))) {
      for (const cell of ship) fleet.shots.set(cell, 'sunk');
    }
    return fleet.ships.every((cells) => fleet.shots.get(cells[0]) === 'sunk');
  }

  function finish(result) {
    phase = result;
    void recordGame({ game: 'battle', result, ...wager.finish(result) });
    render();
  }

  function fire(index) {
    if (phase !== 'player' || enemy.shots.has(index)) return;
    if (shoot(enemy, index)) { finish('win'); return; }
    phase = 'bot';
    render();
    timer = setTimeout(() => {
      const sunk = own.ships.filter((cells) => own.shots.get(cells[0]) === 'sunk').map((cells) => cells.length);
      const target = chooseShot(own.shots, lengths(), sunk, level);
      if (shoot(own, target)) { finish('loss'); return; }
      phase = 'player';
      render();
    }, 420);
  }

  start.addEventListener('click', () => {
    wager.forfeit();
    if (phase === 'ready') begin();
    else {
      clearTimeout(timer);
      own = buildFleet(lengths());
      enemy = buildFleet(lengths());
      phase = 'ready';
      render();
    }
  });
  shuffle.addEventListener('click', () => { own = buildFleet(lengths()); render(); });
  own = buildFleet();
  enemy = buildFleet();
  phase = 'ready';
  render();
}
