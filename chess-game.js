import { setupLocalWager } from './local-wager.js';
import { Chess } from './vendor/chess.js';
import { setupBoardLink } from './board-link.js';
import { recordGame } from './profile.js';
import { setDiagnostic } from './diagnostics.js';
import { testMode } from './test-state.js';

const byId = (id) => document.getElementById(id);
const FILES = 'abcdefgh';
const SIGNS = { p: '♟', n: '♞', b: '♝', r: '♜', q: '♛', k: '♚' };
const NAMES = { p: 'пешка', n: 'конь', b: 'слон', r: 'ладья', q: 'ферзь', k: 'король' };
const side = (turn) => turn === 'w' ? 'белые' : 'чёрные';

function play(engine, move) {
  return engine.move({ from: move.slice(0, 2), to: move.slice(2, 4), promotion: move[4] });
}

export function setupChess(room) {
  const field = byId('chess-field');
  const mode = byId('chess-mode');
  const again = byId('new-chess');
  const dialog = byId('chess-promotion');
  let engine = new Chess();
  let selected = '';
  let pending = '';
  let ended = false;
  let link;
  const network = () => mode.value === 'lan';
  const wager = setupLocalWager('chess', {
    eligible: () => !network(), sides: () => [['w', 'Белые'], ['b', 'Чёрные']],
    start: () => { replay([]); render(); },
    goal: 'Победа выбранной стороны даёт двойную ставку. При ничьей ставка возвращается.',
  });
  const cells = Array.from({ length: 64 }, (_, index) => {
    const row = Math.floor(index / 8);
    const column = index % 8;
    const square = FILES[column] + (8 - row);
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cell ' + ((row + column) % 2 ? 'dark' : 'light');
    cell.addEventListener('click', () => select(square));
    field.append(cell);
    return { cell, square };
  });

  function select(square) {
    if (engine.isGameOver() || (network() && !link.myTurn())) return;
    if (selected === square) selected = '';
    else if (engine.get(square)?.color === engine.turn()) selected = square;
    else if (selected) {
      const match = engine.moves({ square: selected, verbose: true }).filter((move) => move.to === square);
      if (match.some((move) => move.promotion)) {
        pending = selected + square;
        dialog.returnValue = '';
        dialog.showModal();
        return;
      }
      if (match.length) commit(selected + square);
    }
    render();
  }

  function score() {
    if (!engine.isGameOver() || ended) return;
    ended = true;
    const result = engine.isDraw() ? 'draw' : network() &&
      (engine.turn() === 'w') === link.isHost() ? 'loss' : 'win';
    const stake = network() ? link.settle(result) : wager.finish((target) =>
      engine.isDraw() ? 'draw' : engine.turn() !== target ? 'win' : 'loss');
    void recordGame({ game: 'chess', result, id: network() ? link.roundId() : undefined, ...stake });
  }

  function commit(move) {
    if (network()) {
      if (link.turn(move)) score();
    } else {
      play(engine, move);
      selected = '';
      score();
    }
  }

  function replay(moves, validateOnly) {
    const next = new Chess();
    try { for (const move of moves) play(next, move); } catch { return false; }
    if (!validateOnly) {
      const oldLength = engine.history().length;
      engine = next;
      selected = '';
      if (!moves.length) ended = false;
      else if (moves.length > oldLength) score();
    }
    return true;
  }

  function render() {
    if (!link) return;
    const turn = engine.turn();
    const moves = selected ? engine.moves({ square: selected, verbose: true }) : [];
    const ended = engine.isGameOver();
    byId('chess-status').textContent = engine.isCheckmate() ? 'Мат. Победили ' + side(turn === 'b' ? 'w' : 'b') + '.'
      : engine.isStalemate() ? 'Пат. Ничья.' : engine.isDraw() ? 'Ничья.'
      : (network() && !link.connected() ? 'Подключите соперника.' : 'Ходят ' + side(turn) + (engine.isCheck() ? '. Шах.' : '.'));
    byId('chess-lan').hidden = !network() || link.connected();
    again.disabled = network() && (!link.connected() || link.nextRequested() || !link.mayRestart());
    again.textContent = network() && link.nextRequested() ? 'Ждём соперника' : 'Новая игра';
    for (const { cell, square } of cells) {
      const piece = engine.get(square);
      cell.textContent = piece ? SIGNS[piece.type] : '';
      cell.dataset.piece = piece?.color ?? '';
      cell.setAttribute('aria-label', square + ': ' + (piece ? NAMES[piece.type] + ', ' + side(piece.color) : 'пусто'));
      cell.classList.toggle('selected', selected === square);
      cell.classList.toggle('target', moves.some((move) => move.to === square));
    }
    if (testMode) setDiagnostic('chess', ended ? 'Партия завершена.' : 'Допустимые ходы: ' + engine.moves().join(', '));
  }

  link = setupBoardLink(room, 'chess', { replay, update: render });
  dialog.addEventListener('close', () => {
    if (pending && /^[qrbn]$/.test(dialog.returnValue)) commit(pending + dialog.returnValue);
    pending = '';
    render();
  });
  mode.addEventListener('change', () => {
    wager.forfeit();
    wager.render();
    replay([]);
    link.mode(network());
  });
  again.addEventListener('click', () => {
    if (network()) link.newGame();
    else { wager.forfeit(); replay([]); render(); }
  });
  render();
}
