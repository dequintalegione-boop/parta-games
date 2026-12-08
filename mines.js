import { difficulty, computerChallenge, pick } from './difficulty.js';
import { setupLocalWager } from './local-wager.js';
import { testMode } from './test-state.js';
import { setDiagnostic } from './diagnostics.js';
import { recordGame } from './profile.js';
import { read, save } from './storage.js';

const SIZE = 9;
const MINE_COUNTS = [6, 10, 15];
const TOTAL = SIZE * SIZE;

function neighbors(index) {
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
  const level = difficulty('mines', start, { change: restart });
  const challenge = computerChallenge(level.select.parentElement);
  challenge.addEventListener('change', restart);
  let mines, opened, flags, result, flagMode, started, countMines, rival;
  function restart() { wager.forfeit(); reset(); }
  let best = read('mines-best');
  const wager = setupLocalWager('mines', {
    start: reset, goal: 'Откройте все безопасные клетки, чтобы получить двойную ставку.',
  });
  const cells = Array.from({ length: TOTAL }, (_, index) => {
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

  function reset() {
    mines = null;
    countMines = MINE_COUNTS[level.level()];
    rival = challenge.checked ? { opened: new Set(), flags: new Set(), lost: false } : null;
    opened = new Set();
    flags = new Set();
    result = '';
    flagMode = false;
    render();
  }

  function place(first) {
    const safe = new Set([first, ...neighbors(first)]);
    const choices = cells.map((_, index) => index).filter((index) => !safe.has(index));
    mines = new Set();
    while (mines.size < countMines) {
      mines.add(choices.splice(Math.floor(Math.random() * choices.length), 1)[0]);
    }
    started = Date.now();
  }

  function count(index) {
    return neighbors(index).filter((neighbor) => mines.has(neighbor)).length;
  }

  function reveal(index, openedCells, marked) {
    const queue = [index];
    while (queue.length) {
      const next = queue.pop();
      if (openedCells.has(next) || marked.has(next)) continue;
      openedCells.add(next);
      if (!count(next)) queue.push(...neighbors(next));
    }
  }

  function computerTurn() {
    if (!rival || rival.lost || rival.opened.size === TOTAL - countMines) return;
    const { opened, flags } = rival;
    const candidates = cells.map((_, index) => index).filter((index) => !opened.has(index) && !flags.has(index));
    if (!candidates.length) return;
    const strength = level.level();
    let target = pick(candidates);
    if (strength) {
      const knowledge = [...opened].map((cell) => {
        const around = neighbors(cell);
        const unknown = around.filter((index) => !opened.has(index) && !flags.has(index));
        return { unknown, remaining: count(cell) - around.filter((index) => flags.has(index)).length };
      }).filter(({ unknown }) => unknown.length);
      const safe = knowledge.find(({ remaining }) => !remaining);
      const mine = knowledge.find(({ unknown, remaining }) => unknown.length === remaining);
      if (safe) target = pick(safe.unknown);
      else if (mine) {
        for (const cell of mine.unknown) flags.add(cell);
        return;
      } else if (strength === 2) {
        const risk = (index) => Math.max(countMines / TOTAL, ...knowledge.filter(({ unknown }) =>
          unknown.includes(index)).map(({ unknown, remaining }) => remaining / unknown.length));
        const minimum = Math.min(...candidates.map(risk));
        target = pick(candidates.filter((index) => risk(index) === minimum));
      }
    }
    if (mines.has(target)) rival.lost = true;
    else reveal(target, opened, flags);
  }

  function play(index, mark) {
    if (result || opened.has(index)) return;
    if (mark) {
      if (flags.has(index)) flags.delete(index);
      else if (flags.size < countMines) flags.add(index);
    } else if (!flags.has(index)) {
      if (!mines) {
        place(index);
        if (rival) reveal(index, rival.opened, rival.flags);
      } else computerTurn();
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
            save('mines-best', best);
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
    if (rival) status.textContent += ' · Компьютер: ' + (rival.lost ? 'попал на мину' :
      rival.opened.size === TOTAL - countMines ? 'открыл всё поле' : rival.opened.size + ' / ' + (TOTAL - countMines) + ' открыто');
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
  start.addEventListener('click', restart);
  reset();
}
