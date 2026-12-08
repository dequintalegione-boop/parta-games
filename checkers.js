import { difficulty, pick } from './difficulty.js';
import { setupLocalWager } from './local-wager.js';
import { setupBoardLink } from './board-link.js';
import { testMode } from './test-state.js';
import { setDiagnostic } from './diagnostics.js';
import { recordGame } from './profile.js';
const DIAGONALS = [[1, 1], [1, -1], [-1, 1], [-1, -1]];
const SIZE = 8;
const indexOf = (row, column) => row >= 0 && row < SIZE && column >= 0 && column < SIZE
  ? row * SIZE + column : -1;
const dark = (index) => (Math.floor(index / SIZE) + index % SIZE) % 2 === 1;

export function setupCheckers(room) {
  const mode = document.getElementById('checkers-mode');
  const again = document.getElementById('new-checkers');
  const network = () => mode.value === 'lan';
  const versusBot = () => mode.value === 'bot';
  const level = difficulty('checkers', mode.parentElement, { visible: versusBot });
  let timer;
  const wager = setupLocalWager('checkers', {
    eligible: () => !network(), sides: () => versusBot() ? [] : [['white', 'Белые'], ['black', 'Чёрные']],
    start: () => { clearTimeout(timer); reset(); render(); },
    goal: 'Победа выбранной стороны даёт двойную ставку. При ничьей ставка возвращается.',
  });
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
  const SQUARES = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-_';
  let board, player, chosen, chain, captured, moves, positions, over;
  let quietKings, path, result, ended, link;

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
      result = player === 'white' ? 'guest' : 'host';
      return;
    }
    const position = player + board.map((piece) => !piece ? '-' : piece.color === 'white'
      ? (piece.king ? 'W' : 'w') : (piece.king ? 'B' : 'b')).join('');
    const count = (positions.get(position) ?? 0) + 1;
    positions.set(position, count);
    if (count === 3 || quietKings >= 30) {
      over = count === 3 ? 'Ничья: позиция повторилась трижды.' : 'Ничья: по 15 ходов дамками без взятия.';
      result = 'draw';
    }
  }

  function apply(move) {
    const { from, to, jumped } = move;
    const piece = board[from];
    const wasKing = piece.king;
    board[from] = null;
    board[to] = piece;
    if (piece.color === 'white' ? to < 8 : to >= 56) piece.king = true;
    if (jumped >= 0) {
      captured.add(jumped);
      const more = options(to, true);
      if (more.length) {
        chain = true;
        chosen = to;
        moves = more;
        return;
      }
    }
    quietKings = wasKing && !captured.size ? quietKings + 1 : 0;
    for (const taken of captured) board[taken] = null;
    captured.clear();
    chain = false;
    chosen = -1;
    player = player === 'white' ? 'black' : 'white';
    refreshMoves();
  }

  function finish() {
    if (result && !ended) {
      ended = true;
      const localResult = result === 'draw' ? 'draw' : versusBot() && player === 'white' ? 'loss' : 'win';
      const stake = wager.finish((target) => localResult === 'draw' ? 'draw' : player !== (target || 'white') ? 'win' : 'loss');
      void recordGame({ game: 'checkers', result: localResult, ...stake });
    }
  }

  function select(index) {
    if (over || (versusBot() && player === 'black') || (network() && !link.myTurn())) return;
    const move = moves.find(({ from, to }) => from === chosen && to === index);
    if (move) {
      if (!path) path = SQUARES[chosen];
      path += SQUARES[index];
      apply(move);
      if (!chain) {
        const completed = path;
        path = '';
        if (network()) link.turn(completed);
        else {
          finish();
          if (!over && versusBot()) timer = setTimeout(botTurn, 300);
        }
      }
    } else if (!chain && moves.some(({ from }) => from === index)) {
      chosen = index;
    }
    render();
  }

  function botTurn() {
    if (!versusBot() || player !== 'black' || over) return;
    const strength = level.level();
    function rating({ from, to, jumped }) {
      const piece = board[from];
      const promotion = !piece.king && to >= 56 ? 9 : 0;
      const capture = jumped >= 0 ? (board[jumped].king ? 9 : 5) : 0;
      const center = 3.5 - Math.abs(to % SIZE - 3.5);
      const progress = piece.king ? 0 : (Math.floor(to / SIZE) - Math.floor(from / SIZE)) * .4;
      if (strength < 2) return promotion + capture + progress;
      const snapshot = board;
      board = [...snapshot];
      board[from] = null;
      board[to] = { ...piece, king: piece.king || Boolean(promotion) };
      if (jumped >= 0) board[jumped] = null;
      const replies = board.flatMap((item, index) => item?.color === 'white' && !captured.has(index) ? options(index, true) : []);
      const danger = replies.some((reply) => reply.jumped === to) ? (board[to].king ? 13 : 7)
        : replies.length ? 2 : 0;
      const continuation = jumped >= 0 && options(to, true).length ? 5 : 0;
      board = snapshot;
      return promotion + capture + progress + center * .55 + continuation - danger;
    }

    do {
      const values = strength ? moves.map(rating) : moves.map(() => 0);
      const best = Math.max(...values);
      apply(pick(moves.filter((_, index) => values[index] === best)));
    } while (chain);
    finish();
    render();
  }

  function replay(history, validateOnly) {
    const original = [board, player, chosen, chain, captured, moves, positions, over, quietKings, path, result, ended];
    reset();
    let valid = true;
    for (const turn of history) {
      if (over || turn.length < 2) { valid = false; break; }
      for (let step = 1; step < turn.length; step++) {
        const from = SQUARES.indexOf(turn[step - 1]);
        const to = SQUARES.indexOf(turn[step]);
        const move = moves.find((move) => move.from === from && move.to === to);
        if (!move) { valid = false; break; }
        apply(move);
        if (chain !== (step < turn.length - 1)) { valid = false; break; }
      }
      if (!valid) break;
    }
    const outcome = valid && (result || true);
    if (validateOnly || !valid) {
      [board, player, chosen, chain, captured, moves, positions, over, quietKings, path, result, ended] = original;
    }
    return outcome;
  }

  function render() {
    if (!link) return;
    if (testMode) {
      const coordinate = (index) => 'abcdefgh'[index % SIZE] + (SIZE - Math.floor(index / SIZE));
      setDiagnostic('checkers', over || 'Доступные ходы: ' +
        moves.map(({ from, to, jumped }) => coordinate(from) + (jumped === -1 ? '–' : '×') + coordinate(to)).join(', '));
    }
    status.textContent = over || (network() && !link.connected() ? 'Подключите соперника.' : chain ? 'Продолжите взятие.' : (player === 'white' ? 'Ход белых.' : 'Ход чёрных.') +
      (moves.some(({ jumped }) => jumped >= 0) ? ' Взятие обязательно.' : ''));
    level.refresh();
    if (!over && versusBot() && player === 'black') status.textContent = 'Ход компьютера.';
    document.getElementById('checkers-lan').hidden = !network() || link.connected();
    again.disabled = network() && (!link.connected() || link.nextRequested() || !link.mayRestart());
    again.textContent = network() && link.nextRequested() ? 'Ждём соперника' : 'Новая игра';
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
    result = '';
    ended = false;
    quietKings = 0;
    path = '';
    refreshMoves();
  }

  reset();
  link = setupBoardLink(room, 'checkers', { replay, update: render });
  mode.addEventListener('change', () => {
    clearTimeout(timer);
    wager.forfeit();
    wager.render();
    reset();
    link.mode(network());
  });
  again.addEventListener('click', () => {
    if (network()) link.newGame();
    else { clearTimeout(timer); wager.forfeit(); reset(); render(); }
  });
  render();
}
