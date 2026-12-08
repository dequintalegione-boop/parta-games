import { difficulty, computerChallenge, pick } from './difficulty.js';
import { setupLocalWager } from './local-wager.js';
import { setupBoardLink } from './board-link.js';
import { testMode } from './test-state.js';
import { setDiagnostic } from './diagnostics.js';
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

function setupTicTacToe(room) {
  const cells = buttons('ttt-field', 9, play);
  const mode = byId('ttt-mode');
  const status = byId('ttt-status');
  const win = (board, mark) => lines.find((line) => line.every((index) => board[index] === mark));
  let board = Array(9).fill('');
  let mark = '×';
  let ended = false;
  let link;
  const again = byId('new-ttt');
  const network = () => mode.value === 'lan';
  const wager = setupLocalWager('ttt', {
    eligible: () => !network(),
    sides: () => mode.value === 'local' ? [['×', 'Крестики'], ['○', 'Нолики']] : [],
    start: () => { replay([]); render(); },
    goal: 'Победа даёт двойную ставку. При ничьей ставка возвращается.',
  });

  const tttLevel = difficulty('ttt', mode.parentElement, { visible: () => mode.value === 'bot' });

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
    const open = board.flatMap((cell, index) => cell ? [] : [index]);
    if (!open.length) return;
    if (tttLevel.level() < 2) {
      const completes = (index, symbol) => lines.some((line) => line.includes(index) &&
        line.every((cell) => cell === index || board[cell] === symbol));
      const best = tttLevel.level() ? open.find((index) => completes(index, '○')) ??
        open.find((index) => completes(index, '×')) : undefined;
      board[best ?? pick(open)] = '○';
      return;
    }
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
    if (network()) {
      link.turn(String(index));
      return;
    }
    board[index] = mark;
    if (mode.value === 'bot') {
      if (!win(board, '×')) robot();
    } else mark = mark === '×' ? '○' : '×';
    finish();
    render();
  }

  function finish() {
    if (ended) return;
    const winner = win(board, '×') ? '×' : win(board, '○') ? '○' : '';
    const result = winner ? (mode.value !== 'bot' || winner === '×' ? 'win' : 'loss')
      : board.every(Boolean) ? 'draw' : null;
    if (!result) return;
    ended = true;
    const stake = wager.finish((target) => !winner ? 'draw' : winner === (target || '×') ? 'win' : 'loss');
    void recordGame({ game: 'ttt', result, ...stake });
  }

  function replay(moves, validateOnly) {
    const next = Array(9).fill('');
    for (const [ply, move] of moves.entries()) {
      const index = Number(move);
      if (!/^[0-8]$/.test(move) || next[index] || win(next, '×') || win(next, '○')) return false;
      next[index] = ply % 2 ? '○' : '×';
    }
    if (!validateOnly) {
      board = next;
      mark = moves.length % 2 ? '○' : '×';
      if (!moves.length) ended = false;
    }
    return win(next, '×') ? 'host' : win(next, '○') ? 'guest' : next.every(Boolean) ? 'draw' : true;
  }

  function render() {
    if (!link) return;
    const winX = win(board, '×');
    const winO = win(board, '○');
    const complete = board.every(Boolean);
    if (testMode && !complete && !winX && !winO) {
      const winsNext = (symbol) => lines.flatMap((line) => {
        const spaces = line.filter((index) => !board[index]);
        return spaces.length === 1 && line.filter((index) => board[index] === symbol).length === 2 ? spaces : [];
      });
      const winning = [...new Set(winsNext(mark))].map((index) => index + 1);
      const blocks = [...new Set(winsNext(mark === '×' ? '○' : '×'))].map((index) => index + 1);
      setDiagnostic('ttt', 'Нумерация клеток слева направо. Победа за один ход: ' + (winning.join(', ') || '—')
        + '. Блокировка: ' + (blocks.join(', ') || '—') + '.');
    } else if (testMode) setDiagnostic('ttt', 'Партия завершена.');
    status.textContent = winX ? 'Крестики победили.' : winO ? 'Нолики победили.' : complete ? 'Ничья.' :
      (network() && !link.connected() ? 'Подключите соперника.' : 'Ход: ' + mark);
    byId('ttt-lan').hidden = !network() || link.connected();
    again.disabled = network() && (!link.connected() || link.nextRequested() || !link.mayRestart());
    again.textContent = network() && link.nextRequested() ? 'Ждём соперника' : 'Новая игра';
    cells.forEach((cell, index) => {
      cell.textContent = board[index];
      cell.setAttribute('aria-label', 'Клетка ' + (index + 1) + ': ' + (board[index] || 'пусто'));
      cell.setAttribute('aria-disabled', Boolean(board[index] || winX || winO || complete || (network() && !link.myTurn())));
      cell.classList.toggle('win', (winX ?? winO ?? []).includes(index));
    });
  }

  link = setupBoardLink(room, 'ttt', { replay, update: render });
  mode.addEventListener('change', () => {
    wager.forfeit();
    wager.render();
    tttLevel.refresh();
    replay([]);
    link.mode(network());
  });
  again.addEventListener('click', () => {
    if (network()) link.newGame();
    else { wager.forfeit(); replay([]); render(); }
  });
  render();
}

function setupFifteen() {
  const cells = buttons('fifteen-field', 16, move);
  const status = byId('fifteen-status');
  let tiles, empty, moves, reversePath;
  let solved = false;
  let rival;
  const wager = setupLocalWager('fifteen', {
    start: reset, goal: 'Соберите поле за 120 ходов или быстрее, чтобы получить двойную ставку.',
  });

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

  function computerTurn() {
    if (!rival || !rival.path.length) return;
    const strength = level.level();
    if (strength === 0 && rival.ticks++ % 2) return;
    const advance = () => {
      const index = rival.path.pop();
      [rival.tiles[index], rival.tiles[rival.empty]] = [0, rival.tiles[index]];
      rival.empty = index;
      if (rival.tiles.every((value, cell) => value === (cell + 1) % 16)) rival.path.length = 0;
    };
    advance();
    if (strength === 2 && rival.path.length && ++rival.ticks % 3 === 0) advance();
  }

  function move(index) {
    if (solved || !adjacent(empty).includes(index)) return;
    if (reversePath.at(-1) === index) reversePath.pop();
    else reversePath.push(empty);
    swap(index);
    moves++;
    computerTurn();
    solved = goal();
    const best = read('fifteen-best');
    if (solved) {
      if (!best || moves < best) save('fifteen-best', moves);
      void recordGame({ game: 'fifteen', result: 'win', detail: moves, ...wager.finish('win') });
    } else if (moves === 120) wager.finish('loss');
    render();
  }

  function render() {
    if (testMode) {
      const next = tiles[reversePath.at(-1)];
      setDiagnostic('fifteen', next && !solved ? 'Ход по известному пути к решению: передвинь плитку ' + next + '.'
        : 'Поле собрано.');
    }
    const best = read('fifteen-best');
    status.textContent = (solved ? 'Собрано! ' : '') + 'Ходы: ' + moves + (best ? ' · Рекорд: ' + best : '');
    if (rival) status.textContent += ' · Компьютер: ' + (rival.path.length ?
      rival.tiles.filter((value, index) => value === (index + 1) % 16).length + ' из 16 на месте' : 'собрал поле');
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
    reversePath = [];
    for (let turn = 0; turn < [19, 93, 181][level.level()]; turn++) {
      const options = adjacent(empty).filter((index) => index !== previous);
      previous = empty;
      reversePath.push(empty);
      swap(options[Math.floor(Math.random() * options.length)]);
    }
    solved = false;
    moves = 0;
    rival = challenge.checked ? { tiles: [...tiles], empty, path: [...reversePath], ticks: 0 } : null;
    render();
  }

  const again = byId('new-fifteen');
  const level = difficulty('fifteen', again, { change: () => { wager.forfeit(); reset(); } });
  const challenge = computerChallenge(level.select.parentElement);
  challenge.addEventListener('change', () => { wager.forfeit(); reset(); });
  again.addEventListener('click', () => { wager.forfeit(); reset(); });
  reset();
}

export function setupClassic(room) {
  setupTicTacToe(room);
  setupFifteen();
}
