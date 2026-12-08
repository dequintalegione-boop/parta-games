import { difficulty, pick } from './difficulty.js';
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

const MATERIAL = { p: 100, n: 320, b: 330, r: 500, q: 900, k: 0 };

function chessValue(engine, opponentMoves) {
  if (!opponentMoves.length) return engine.isCheck() ? 100000 : 0;
  let score = 0;
  for (const [rank, row] of engine.board().entries()) {
    for (const [file, piece] of row.entries()) {
      if (!piece) continue;
      const center = 7 - Math.abs(3.5 - rank) - Math.abs(3.5 - file);
      const placement = piece.type === 'p' ? (piece.color === 'b' ? rank - 1 : 6 - rank) * 4
        : piece.type === 'k' ? -center : center * 4;
      score += (piece.color === 'b' ? 1 : -1) * (MATERIAL[piece.type] + placement);
    }
  }
  return score;
}

function computerMove(engine, level) {
  const moves = engine.moves({ verbose: true });
  if (!level || moves.length < 2) return pick(moves);
  if (level === 1) {
    const value = (move) => (move.san.endsWith('#') ? 100000 : 0) +
      (MATERIAL[move.captured] ?? 0) + (MATERIAL[move.promotion] ?? 0) - (move.captured ? MATERIAL[move.piece] * .12 : 0);
    const best = Math.max(...moves.map(value));
    return pick(moves.filter((move) => value(move) === best));
  }

  let best = -Infinity;
  let selected = moves[0];
  for (const move of moves) {
    engine.move(move);
    const replies = engine.moves({ verbose: true });
    let worst = chessValue(engine, replies);
    if (replies.length) {
      worst = Infinity;
      for (const reply of replies) {
        engine.move(reply);
        const value = engine.isCheckmate() ? -100000 : chessValue(engine, [true]);
        engine.undo();
        worst = Math.min(worst, value);
        if (worst < best) break;
      }
    }
    engine.undo();
    if (worst > best) { best = worst; selected = move; }
  }
  return selected;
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
  const versusBot = () => mode.value === 'bot';
  const level = difficulty('chess', mode.parentElement, { visible: versusBot });
  let timer;
  const wager = setupLocalWager('chess', {
    eligible: () => !network(), sides: () => versusBot() ? [] : [['w', 'Белые'], ['b', 'Чёрные']],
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
    if (engine.isGameOver() || (versusBot() && engine.turn() === 'b') || (network() && !link.myTurn())) return;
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
    const result = engine.isDraw() ? 'draw' : versusBot() && engine.turn() === 'w' ? 'loss' : 'win';
    const stake = wager.finish((target) => result === 'draw' ? 'draw' : engine.turn() !== (target || 'w') ? 'win' : 'loss');
    void recordGame({ game: 'chess', result, ...stake });
  }

  function commit(move) {
    if (network()) {
      link.turn(move);
    } else {
      play(engine, move);
      selected = '';
      score();
      if (versusBot() && !engine.isGameOver()) {
        const round = engine;
        const strength = level.level();
        timer = setTimeout(() => {
          if (round !== engine || !versusBot() || engine.turn() !== 'b') return;
          engine.move(computerMove(engine, strength));
          score();
          render();
        }, 280);
      }
    }
  }

  function replay(moves, validateOnly) {
    const next = new Chess();
    try { for (const move of moves) play(next, move); } catch { return false; }
    if (!validateOnly) {
      clearTimeout(timer);
      engine = next;
      selected = '';
      if (!moves.length) ended = false;
    }
    if (next.isCheckmate()) return next.turn() === 'b' ? 'host' : 'guest';
    return next.isDraw() ? 'draw' : true;
  }

  function render() {
    if (!link) return;
    const turn = engine.turn();
    const moves = selected ? engine.moves({ square: selected, verbose: true }) : [];
    const ended = engine.isGameOver();
    byId('chess-status').textContent = engine.isCheckmate() ? 'Мат. Победили ' + side(turn === 'b' ? 'w' : 'b') + '.'
      : engine.isStalemate() ? 'Пат. Ничья.' : engine.isDraw() ? 'Ничья.'
      : (network() && !link.connected() ? 'Подключите соперника.' : 'Ходят ' + side(turn) + (engine.isCheck() ? '. Шах.' : '.'));
    level.refresh();
    if (!ended && versusBot() && turn === 'b') byId('chess-status').textContent = 'Ход компьютера.';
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
