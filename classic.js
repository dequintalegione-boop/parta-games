import { recordGame } from './profile.js';
import { read, save } from './storage.js';

const byId = (id) => document.getElementById(id);
const lines = [[0, 1, 2], [3, 4, 5], [6, 7, 8], [0, 3, 6], [1, 4, 7], [2, 5, 8], [0, 4, 8], [2, 4, 6]];

function buttons(id, count, activate) {
  const field = byId(id);
  return Array.from({ length: count }, (_, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'cell';
    button.addEventListener('click', () => activate(index));
    field.append(button);
    return button;
  });
}

function setupTicTacToe() {
  const cells = buttons('ttt-field', 9, play);
  const mode = byId('ttt-mode');
  const status = byId('ttt-status');
  const win = (board, mark) => lines.find((line) => line.every((index) => board[index] === mark));
  let board, mark;

  function score(turn, depth) {
    if (win(board, '○')) return 10 - depth;
    if (win(board, '×')) return depth - 10;
    const options = [];
    for (const [index, cell] of board.entries()) {
      if (cell) continue;
      board[index] = turn;
      options.push(score(turn === '○' ? '×' : '○', depth + 1));
      board[index] = '';
    }
    if (!options.length) return 0;
    return turn === '○' ? Math.max(...options) : Math.min(...options);
  }

  function robot() {
    let best = -Infinity;
    let selected = -1;
    for (const [index, cell] of board.entries()) {
      if (cell) continue;
      board[index] = '○';
      const value = score('×', 0);
      board[index] = '';
      if (value > best) {
        best = value;
        selected = index;
      }
    }
    if (selected !== -1) board[selected] = '○';
  }

  function play(index) {
    if (board[index] || win(board, '×') || win(board, '○')) return;
    board[index] = mark;
    if (mode.value === 'bot') {
      if (!win(board, '×')) robot();
    } else mark = mark === '×' ? '○' : '×';
    const result = win(board, '×') ? 'win' : win(board, '○') ? (mode.value === 'bot' ? 'loss' : 'win')
      : board.every(Boolean) ? 'draw' : null;
    if (result) void recordGame({ game: 'ttt', result });
    render();
  }

  function render() {
    const winX = win(board, '×');
    const winO = win(board, '○');
    const complete = board.every(Boolean);
    status.textContent = winX ? 'Крестики победили.' : winO ? 'Нолики победили.' : complete ? 'Ничья.' : 'Ход: ' + mark;
    cells.forEach((cell, index) => {
      cell.textContent = board[index];
      cell.setAttribute('aria-label', 'Клетка ' + (index + 1) + ': ' + (board[index] || 'пусто'));
      cell.setAttribute('aria-disabled', Boolean(board[index] || winX || winO || complete));
      cell.classList.toggle('win', (winX ?? winO ?? []).includes(index));
    });
  }

  function reset() {
    board = Array(9).fill('');
    mark = '×';
    render();
  }

  mode.addEventListener('change', reset);
  byId('new-ttt').addEventListener('click', reset);
  reset();
}

function setupFifteen() {
  const cells = buttons('fifteen-field', 16, move);
  const status = byId('fifteen-status');
  let tiles, empty, moves;
  let solved = false;

  function adjacent(index) {
    return [index % 4 ? index - 1 : -1, index % 4 < 3 ? index + 1 : -1, index - 4, index + 4]
      .filter((neighbor) => neighbor >= 0 && neighbor < 16);
  }

  function swap(index) {
    [tiles[index], tiles[empty]] = [tiles[empty], tiles[index]];
    empty = index;
  }

  function goal() {
    return tiles.every((value, index) => value === (index + 1) % 16);
  }

  function move(index) {
    if (solved || !adjacent(empty).includes(index)) return;
    swap(index);
    moves++;
    solved = goal();
    const best = read('fifteen-best');
    if (solved) {
      if (!best || moves < best) save('fifteen-best', moves);
      void recordGame({ game: 'fifteen', result: 'win', detail: moves });
    }
    render();
  }

  function render() {
    const best = read('fifteen-best');
    status.textContent = (solved ? 'Собрано! ' : '') + 'Ходы: ' + moves + (best ? ' · Рекорд: ' + best : '');
    cells.forEach((cell, index) => {
      cell.textContent = tiles[index] || '';
      cell.classList.toggle('empty', tiles[index] === 0);
      cell.setAttribute('aria-label', String(tiles[index] || 'Пустая клетка'));
      cell.setAttribute('aria-disabled', solved || !adjacent(empty).includes(index));
    });
  }

  function reset() {
    tiles = Array.from({ length: 16 }, (_, index) => (index + 1) % 16);
    empty = 15;
    let previous = -1;
    for (let turn = 0; turn < 93; turn++) {
      const options = adjacent(empty).filter((index) => index !== previous);
      previous = empty;
      swap(options[Math.floor(Math.random() * options.length)]);
    }
    solved = false;
    moves = 0;
    render();
  }

  byId('new-fifteen').addEventListener('click', reset);
  reset();
}

export function setupClassic() {
  setupTicTacToe();
  setupFifteen();
}
