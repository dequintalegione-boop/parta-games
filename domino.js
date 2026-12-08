import { difficulty, pick } from './difficulty.js';
import { setupLocalWager } from './local-wager.js';
import { randomInt } from './chance.js';
import { recordGame } from './profile.js';
import { setDiagnostic } from './diagnostics.js';
import { testMode } from './test-state.js';

const byId = (id) => document.getElementById(id);
const label = ([left, right]) => left + ' | ' + right;
const PIPS = [
  [], [5], [1, 9], [1, 5, 9], [1, 3, 7, 9], [1, 3, 5, 7, 9], [1, 3, 4, 6, 7, 9],
];
const total = (hand) => hand.reduce((sum, [a, b]) => sum + a + b, 0);

function tiles() {
  const stock = [];
  for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) stock.push([a, b]);
  for (let index = stock.length - 1; index > 0; index--) {
    const pick = randomInt(index + 1);
    [stock[index], stock[pick]] = [stock[pick], stock[index]];
  }
  return stock;
}

export function setupDomino() {
  const count = byId('domino-count');
  const line = byId('domino-line');
  const hand = byId('domino-hand');
  const reveal = byId('domino-reveal');
  const draw = byId('domino-draw');
  const pass = byId('domino-pass');
  const placement = byId('domino-placement');
  const board = line.closest('.domino-table');
  const edges = [...board.querySelectorAll('[data-domino-edge]')];
  const versusBot = () => count.value === 'bot';
  const playerName = (index) => versusBot() ? ['Вы', 'Компьютер'][index] : 'Игрок ' + (index + 1);
  const level = difficulty('domino', count.parentElement, { visible: versusBot });
  let timer;
  let drag;
  let stock, hands, chain, turn, passed, visible, selected, outcome, scores, nextRound;
  const wager = setupLocalWager('domino', {
    start: () => start(!nextRound),
    sides: () => versusBot() ? [] : Array.from({ length: Number(count.value) }, (_, index) => [index, playerName(index)]),
    goal: 'Победа выбранного игрока даёт двойную ставку. При ничьей ставка возвращается.',
  });

  function start(resetScores) {
    clearTimeout(timer);
    const players = versusBot() ? 2 : Number(count.value);
    stock = tiles();
    if (resetScores) scores = Array(players).fill(0);
    hands = Array.from({ length: players }, () => stock.splice(0, players === 4 ? 6 : 7));
    chain = [];
    passed = 0;
    visible = false;
    selected = null;
    outcome = '';
    nextRound = false;
    turn = hands.map((items) => Math.max(...items.map(([a, b]) => (a === b ? 20 : 0) + a + b)))
      .reduce((first, rank, index, ranks) => rank > ranks[first] ? index : first, 0);
    render();
    scheduleBot();
  }

  function ends(tile) {
    if (!chain.length) return ['right'];
    const fits = [];
    if (tile.includes(chain[0][0])) fits.push('left');
    if (tile.includes(chain.at(-1)[1])) fits.push('right');
    return fits;
  }

  function options() { return hands[turn].some((tile) => ends(tile).length); }

  function choose(index) {
    const available = ends(hands[turn][index]);
    if (available.length === 1) place(index, available[0]);
    else if (available.length) { selected = index; render(); }
  }

  function place(index, edge) {
    const candidate = hands[turn][index];
    if (!visible || outcome || !candidate || !ends(candidate).includes(edge)) return;
    const tile = hands[turn].splice(index, 1)[0];
    if (edge === 'left') {
      chain.unshift(tile[1] === chain[0][0] ? tile : [...tile].reverse());
    } else chain.push(!chain.length || tile[0] === chain.at(-1)[1] ? tile : [...tile].reverse());
    passed = 0;
    if (!hands[turn].length) finish(false);
    else handoff();
  }

  function handoff() {
    turn = (turn + 1) % hands.length;
    visible = false;
    selected = null;
    render();
    scheduleBot();
  }

  function scheduleBot() {
    if (versusBot() && turn === 1 && !outcome) timer = setTimeout(botTurn, 420);
  }

  function botTurn() {
    if (!versusBot() || turn !== 1 || outcome) return;
    if (!options() && stock.length) {
      hands[turn].push(stock.shift());
      render();
      scheduleBot();
      return;
    }
    if (!options()) {
      if (++passed >= hands.length) finish(true);
      else handoff();
      return;
    }

    const remaining = hands[turn];
    const choices = remaining.flatMap((tile, index) => ends(tile).map((edge) => ({ tile, index, edge })));
    const strength = level.level();
    const value = ({ tile, index, edge }) => {
      const current = edge === 'left' ? chain[0]?.[0] : chain.at(-1)?.[1];
      const next = current === undefined ? tile[1] : tile.find((face) => face !== current) ?? current;
      const matching = remaining.filter((piece, other) => other !== index && piece.includes(next)).length;
      return total([tile]) + (strength === 2 ? matching * 3 : 0);
    };
    const best = strength ? Math.max(...choices.map(value)) : 0;
    const move = pick(strength ? choices.filter((choice) => value(choice) === best) : choices);
    visible = true;
    place(move.index, move.edge);
  }

  function finish(blocked) {
    const points = hands.map(total);
    const least = Math.min(...points);
    const winners = blocked ? points.flatMap((sum, index) => sum === least ? [index] : []) : [turn];
    if (winners.length > 1) {
      outcome = 'Рыба. Ничья.';
      void recordGame({ game: 'domino', result: 'draw', ...wager.finish('draw') });
    } else {
      const winning = winners[0];
      const award = points.reduce((sum, value) => sum + value, 0) - points[winning];
      scores[winning] += award;
      outcome = (blocked ? 'Рыба. ' : '') + (versusBot() && winning === 0 ? 'Вы победили.' : 'Победил ' + playerName(winning).toLowerCase() + '.') + ' Очки за раунд: ' + award + '.';
      void recordGame({ game: 'domino', result: versusBot() && winning === 1 ? 'loss' : 'win', ...wager.finish((target) => Number(target || '0') === winning ? 'win' : 'loss') });
    }
    selected = null;
    visible = false;
    nextRound = true;
    render();
  }

  function piece(tile, tag) {
    const item = document.createElement(tag);
    item.className = 'domino-piece';
    if (tag === 'span') item.setAttribute('role', 'img');
    item.setAttribute('aria-label', label(tile));
    for (const value of tile) {
      const face = document.createElement('span');
      face.className = 'domino-face';
      face.setAttribute('aria-hidden', 'true');
      for (const pip of PIPS[value]) {
        const dot = document.createElement('i');
        dot.style.gridArea = Math.ceil(pip / 3) + ' / ' + ((pip - 1) % 3 + 1);
        face.append(dot);
      }
      item.append(face);
    }
    return item;
  }

  function dropAt(x, y, available) {
    const target = document.elementFromPoint(x, y);
    const edge = target?.closest('[data-domino-edge]')?.dataset.dominoEdge;
    if (edge) return available.includes(edge) ? edge : null;
    return target && board.contains(target) && available.length === 1 ? available[0] : null;
  }

  function clearDrag() {
    drag?.ghost?.remove();
    drag = null;
    for (const edge of edges) edge.classList.remove('domino-fit', 'domino-target');
  }

  function bindTile(button, tile, index) {
    let dragged = false;
    button.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || drag) return;
      dragged = false;
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY, available: ends(tile) };
      button.setPointerCapture(event.pointerId);
    });
    button.addEventListener('pointermove', (event) => {
      if (drag?.id !== event.pointerId) return;
      const { clientX: x, clientY: y } = event;
      if (!drag.ghost && Math.hypot(x - drag.x, y - drag.y) < 7) return;
      if (!drag.ghost) {
        dragged = true;
        drag.ghost = piece(tile, 'span');
        drag.ghost.classList.add('domino-ghost');
        drag.ghost.setAttribute('aria-hidden', 'true');
        document.body.append(drag.ghost);
      }
      drag.ghost.style.left = x + 'px';
      drag.ghost.style.top = y + 'px';
      const target = dropAt(x, y, drag.available);
      for (const edge of edges) {
        const name = edge.dataset.dominoEdge;
        edge.classList.toggle('domino-fit', drag.available.includes(name));
        edge.classList.toggle('domino-target', name === target);
      }
    });
    button.addEventListener('pointerup', (event) => {
      if (drag?.id !== event.pointerId) return;
      const edge = drag.ghost && dropAt(event.clientX, event.clientY, drag.available);
      clearDrag();
      if (edge) place(index, edge);
    });
    for (const type of ['pointercancel', 'lostpointercapture']) {
      button.addEventListener(type, (event) => { if (drag?.id === event.pointerId) clearDrag(); });
    }
    button.addEventListener('click', (event) => { if (!dragged || !event.detail) choose(index); });
  }

  function render() {
    clearDrag();
    byId('domino-status').textContent = outcome || (versusBot() ? (turn ? 'Ход компьютера' : 'Ваш ход') : 'Ход игрока ' + (turn + 1)) + ' · Базар: ' + stock.length;
    byId('domino-score').textContent = scores.map((value, index) => (index + 1) + ': ' + value).join(' · ');
    byId('new-domino').textContent = nextRound ? 'Следующий раунд' : 'Новая игра';
    line.replaceChildren(...chain.map((tile) => piece(tile, 'span')));
    if (!chain.length) line.textContent = 'Первая костяшка';
    for (const edge of edges) edge.hidden = !chain.length;
    hand.hidden = !visible;
    hand.replaceChildren(...(visible ? hands[turn] : []).map((tile, index) => {
      const button = piece(tile, 'button');
      button.type = 'button';
      button.disabled = !ends(tile).length;
      bindTile(button, tile, index);
      return button;
    }));
    reveal.hidden = visible || Boolean(outcome) || (versusBot() && turn === 1);
    draw.hidden = !visible || options() || !stock.length;
    pass.hidden = !visible || options() || Boolean(stock.length);
    placement.hidden = selected === null;
    if (testMode) setDiagnostic('domino', 'Руки: ' + hands.map((items, index) =>
      (index + 1) + ' — ' + items.map(label).join(', ')).join(' · ') + '. Базар: ' + stock.map(label).join(', '));
  }

  count.addEventListener('change', () => { wager.forfeit(); wager.render(); level.refresh(); start(true); });
  byId('new-domino').addEventListener('click', () => { wager.forfeit(); start(!nextRound); });
  reveal.addEventListener('click', () => { visible = true; render(); });
  draw.addEventListener('click', () => {
    if (!visible || options() || !stock.length) return;
    hands[turn].push(stock.shift());
    render();
  });
  pass.addEventListener('click', () => {
    if (!visible || options() || stock.length) return;
    passed++;
    if (passed >= hands.length) finish(true);
    else handoff();
  });
  byId('domino-left').addEventListener('click', () => place(selected, 'left'));
  byId('domino-right').addEventListener('click', () => place(selected, 'right'));
  start(true);
}
