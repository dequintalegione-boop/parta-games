import { setupLocalWager } from './local-wager.js';
import { testMode } from './test-state.js';
import { setDiagnostic } from './diagnostics.js';
import { recordGame } from './profile.js';
import { read, save } from './storage.js';


function neighbors(index, SIZE) {
  const row = Math.floor(index / SIZE);
  const column = index % SIZE;
  const cells = [];
  for (let y = Math.max(0, row - 1); y <= Math.min(SIZE - 1, row + 1); y++) {
    for (let x = Math.max(0, column - 1); x <= Math.min(SIZE - 1, column + 1); x++) {
      if (y * SIZE + x !== index) cells.push(y * SIZE + x);
    }
  }
  return cells;
}

export function setupMines() {
  const field = document.getElementById('mine-field');
  const status = document.getElementById('mines-status');
  const flagButton = document.getElementById('flag');
  const start = document.getElementById('new-mines');
  const sizeInput = document.getElementById('mine-size');
  const countInput = document.getElementById('mine-count');
  let SIZE, TOTAL, cells, mines, opened, flags, result, flagMode, started, countMines, best;
  function restart() { wager.forfeit(); reset(); }
  const wager = setupLocalWager('mines', {
    start: reset, goal: 'Откройте все безопасные клетки, чтобы получить двойную ставку.',
  });
  function buildField() {
    field.style.setProperty('--mine-size', SIZE);
    field.replaceChildren();
    cells = Array.from({ length: TOTAL }, (_, index) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'cell';
      cell.addEventListener('click', () => play(index, flagMode));
      cell.addEventListener('contextmenu', (event) => {
        event.preventDefault();
        play(index, true);
      });
      field.append(cell);
      return cell;
    });
  }

  function reset() {
    mines = null;
    SIZE = Number(sizeInput.value);
    TOTAL = SIZE * SIZE;
    countInput.max = String(Math.min(Math.floor(TOTAL * .35), TOTAL - 9));
    countMines = Math.max(1, Math.min(Number(countInput.max), Math.trunc(countInput.valueAsNumber || 10)));
    countInput.value = String(countMines);
    best = read(bestKey());
    buildField();
    opened = new Set();
    flags = new Set();
    result = '';
    flagMode = false;
    render();
  }

  function bestKey() {
    return SIZE === 9 && countMines === 10 ? 'mines-best' : 'mines-best-' + SIZE + '-' + countMines;
  }

  function place(first) {
    const safe = new Set([first, ...neighbors(first, SIZE)]);
    const choices = cells.map((_, index) => index).filter((index) => !safe.has(index));
    mines = new Set();
    while (mines.size < countMines) {
      mines.add(choices.splice(Math.floor(Math.random() * choices.length), 1)[0]);
    }
    started = Date.now();
  }

  function count(index) {
    return neighbors(index, SIZE).filter((neighbor) => mines.has(neighbor)).length;
  }

  function reveal(index, openedCells, marked) {
    const queue = [index];
    while (queue.length) {
      const next = queue.pop();
      if (openedCells.has(next) || marked.has(next)) continue;
      openedCells.add(next);
      if (!count(next)) queue.push(...neighbors(next, SIZE));
    }
  }

  function play(index, mark) {
    if (result || opened.has(index)) return;
    if (mark) {
      if (flags.has(index)) flags.delete(index);
      else if (flags.size < countMines) flags.add(index);
    } else if (!flags.has(index)) {
      if (!mines) place(index);
      if (mines.has(index)) {
        result = 'Мина! Попробуйте ещё раз.';
        void recordGame({ game: 'mines', result: 'loss', ...wager.finish('loss') });
      } else {
        reveal(index, opened, flags);
        if (opened.size === TOTAL - countMines) {
          const seconds = Math.max(1, Math.round((Date.now() - started) / 1000));
          result = 'Поле открыто! Время: ' + seconds + ' с.';
          void recordGame({ game: 'mines', result: 'win', detail: seconds, ...wager.finish('win') });
          if (!best || seconds < best) {
            best = seconds;
            save(bestKey(), best);
          }
        }
      }
    }
    render();
  }

  function render() {
    if (testMode) {
      setDiagnostic('mines', mines
        ? 'Мины, строка:столбец · ' + [...mines].sort((a, b) => a - b).map((cell) =>
          (Math.floor(cell / SIZE) + 1) + ':' + (cell % SIZE + 1)).join(', ')
        : 'Мины расставятся после первого хода.');
    }
    status.textContent = result || 'Флаги: ' + flags.size + ' / ' + countMines;
    if (best) status.textContent += ' · Рекорд: ' + best + ' с';
    flagButton.setAttribute('aria-pressed', flagMode);
    flagButton.textContent = flagMode ? '⚑ Режим флагов включён' : '⚑ Поставить флаг';
    cells.forEach((cell, index) => {
      const open = opened.has(index);
      const mine = Boolean(result && mines?.has(index));
      const flag = flags.has(index) && !mine;
      const number = open ? count(index) : 0;
      cell.textContent = mine ? '✹' : flag ? '⚑' : number || '';
      cell.classList.toggle('open', open);
      cell.classList.toggle('mark', mine || flag);
      cell.setAttribute('aria-disabled', Boolean(result || open));
      const label = mine ? 'мина' : flag ? 'флаг' : open ? 'мин рядом: ' + number : 'закрыто';
      cell.setAttribute('aria-label', (Math.floor(index / SIZE) + 1) + ', ' + (index % SIZE + 1) + ': ' + label);
    });
  }

  flagButton.addEventListener('click', () => { flagMode = !flagMode; render(); });
  sizeInput.addEventListener('change', restart);
  countInput.addEventListener('change', restart);
  start.addEventListener('click', restart);
  reset();
}
