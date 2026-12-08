import { recordGame } from './profile.js';
const DIAGONALS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const SIZE = 8;
const indexOf = (row, column) => row >= 0 && row < SIZE && column >= 0 && column < SIZE
  ? row * SIZE + column : -1;
const dark = (index) => (Math.floor(index / SIZE) + index % SIZE) % 2 === 1;

export function setupCheckers() {
  const field = document.getElementById('checkers-field');
  const status = document.getElementById('checkers-status');
  const cells = Array.from({ length: 64 }, (_, index) => {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cell ' + (dark(index) ? 'dark' : 'light');
    cell.disabled = !dark(index);
    cell.addEventListener('click', () => select(index));
    field.append(cell);
    return cell;
  });
  let board, player, chosen, chain, captured, moves, positions, over;

  function options(index, captures) {
    const piece = board[index];
    const y = Math.floor(index / SIZE);
    const x = index % SIZE;
    const moves = [];
    for (const [dy, dx] of DIAGONALS) {
      if (!captures && !piece.king && dy !== (piece.color === 'white' ? -1 : 1)) continue;
      let jumped = -1;
      for (let distance = 1; distance < 8; distance++) {
        const to = indexOf(y + dy * distance, x + dx * distance);
        if (to < 0) break;
        const occupant = board[to];
        if (occupant) {
          if (!captures || jumped >= 0 || occupant.color === piece.color || captured.has(to)) break;
          jumped = to;
        } else {
          if (!captures || jumped >= 0) moves.push({ from: index, to, jumped });
          if (!piece.king) break;
        }
      }
    }
    return moves;
  }

  function allMoves(captures) {
    return board.flatMap((piece, index) => piece?.color === player ? options(index, captures) : []);
  }

  function refreshMoves() {
    moves = allMoves(true);
    if (!moves.length) moves = allMoves(false);
    if (!moves.length) {
      over = player === 'white' ? 'Победили чёрные.' : 'Победили белые.';
      void recordGame({ game: 'checkers', result: 'win' });
      return;
    }
    const position = player + board.map((piece) => !piece ? '-' : piece.color === 'white'
      ? (piece.king ? 'W' : 'w') : (piece.king ? 'B' : 'b')).join('');
    const count = (positions.get(position) ?? 0) + 1;
    positions.set(position, count);
    if (count === 3) {
      over = 'Ничья: позиция повторилась трижды.';
      void recordGame({ game: 'checkers', result: 'draw' });
    }
  }

  function select(index) {
    if (over) return;
    const move = moves.find(({ from, to }) => from === chosen && to === index);
    if (move) {
      const piece = board[chosen];
      board[chosen] = null;
      board[index] = piece;
      if (piece.color === 'white' ? index < 8 : index >= 56) piece.king = true;
      if (move.jumped >= 0) {
        captured.add(move.jumped);
        const more = options(index, true);
        if (more.length) {
          chain = true;
          chosen = index;
          moves = more;
          render();
          return;
        }
      }
      for (const taken of captured) board[taken] = null;
      captured.clear();
      chain = false;
      chosen = -1;
      player = player === 'white' ? 'black' : 'white';
      refreshMoves();
    } else if (!chain && moves.some(({ from }) => from === index)) {
      chosen = index;
    }
    render();
  }

  function render() {
    status.textContent = over || (chain ? 'Продолжите взятие.' : (player === 'white' ? 'Ход белых.' : 'Ход чёрных.') +
      (moves.some(({ jumped }) => jumped >= 0) ? ' Взятие обязательно.' : ''));
    cells.forEach((cell, index) => {
      const piece = board[index];
      const target = !over && moves.some(({ from, to }) => from === chosen && to === index);
      cell.classList.toggle('selected', index === chosen);
      cell.classList.toggle('target', target);
      cell.replaceChildren();
      if (piece) {
        const counter = document.createElement('span');
        counter.className = 'checker ' + piece.color;
        if (captured.has(index)) counter.style.opacity = '.4';
        counter.textContent = piece.king ? '◆' : '';
        cell.append(counter);
      }
      const coordinates = 'abcdefgh'[index % SIZE] + (SIZE - Math.floor(index / SIZE));
      const label = piece ? (piece.color === 'white' ? 'белая ' : 'чёрная ') + (piece.king ? 'дамка' : 'шашка') : 'пусто';
      cell.setAttribute('aria-label', coordinates + ', ' + label + (target ? ', доступен ход' : ''));
    });
  }

  function reset() {
    board = Array.from({ length: 64 }, (_, index) =>
      dark(index) && (index < 24 || index >= 40) ? { color: index < 24 ? 'black' : 'white', king: false } : null);
    player = 'white';
    chosen = -1;
    chain = false;
    captured = new Set();
    positions = new Map();
    over = '';
    refreshMoves();
    render();
  }

  document.getElementById('new-checkers').addEventListener('click', reset);
  reset();
}
