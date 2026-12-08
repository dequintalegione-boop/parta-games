import { setupLocalWager } from './local-wager.js';
import { randomInt } from './chance.js';
import { recordGame } from './profile.js';
import { setDiagnostic } from './diagnostics.js';
import { testMode } from './test-state.js';

const byId = (id) => document.getElementById(id);
const label = ([left, right]) => left + ' | ' + right;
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
  let stock, hands, chain, turn, passed, visible, selected, outcome, scores, nextRound;
  const wager = setupLocalWager('domino', {
    start: () => start(!nextRound),
    sides: () => Array.from({ length: Number(count.value) }, (_, index) => [index, 'Игрок ' + (index + 1)]),
    goal: 'Победа выбранного игрока даёт двойную ставку. При ничьей ставка возвращается.',
  });

  function start(resetScores) {
    const players = Number(count.value);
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
    if (!visible || outcome || !ends(hands[turn][index]).includes(edge)) return;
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
      outcome = (blocked ? 'Рыба. ' : '') + 'Победил игрок ' + (winning + 1) + '. Очки за раунд: ' + award + '.';
      void recordGame({ game: 'domino', result: 'win', ...wager.finish((target) => Number(target) === winning ? 'win' : 'loss') });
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
      face.textContent = value;
      item.append(face);
    }
    return item;
  }

  function render() {
    byId('domino-status').textContent = outcome || 'Ход игрока ' + (turn + 1) + ' · Базар: ' + stock.length;
    byId('domino-score').textContent = scores.map((value, index) => (index + 1) + ': ' + value).join(' · ');
    byId('new-domino').textContent = nextRound ? 'Следующий раунд' : 'Новая игра';
    line.replaceChildren(...chain.map((tile) => piece(tile, 'span')));
    hand.hidden = !visible;
    hand.replaceChildren(...(visible ? hands[turn] : []).map((tile, index) => {
      const button = piece(tile, 'button');
      button.type = 'button';
      button.disabled = !ends(tile).length;
      button.addEventListener('click', () => choose(index));
      return button;
    }));
    reveal.hidden = visible || Boolean(outcome);
    draw.hidden = !visible || options() || !stock.length;
    pass.hidden = !visible || options() || Boolean(stock.length);
    placement.hidden = selected === null;
    if (testMode) setDiagnostic('domino', 'Руки: ' + hands.map((items, index) =>
      (index + 1) + ' — ' + items.map(label).join(', ')).join(' · ') + '. Базар: ' + stock.map(label).join(', '));
  }

  count.addEventListener('change', () => { wager.forfeit(); wager.render(); start(true); });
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
