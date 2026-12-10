import { randomInt } from './chance.js';

const SIZES = [9, 16, 25, 36];
export const MAX_SECTOR_PAYOUT = 50;

function hiddenMines(total, count, choose) {
  const available = Array.from({ length: total }, (_, index) => index);
  return new Set(Array.from({ length: count }, () => available.splice(choose(available.length), 1)[0]));
}

function multiplier(total, mines, revealed) {
  if (!revealed) return 1;
  let chance = 1;
  for (let index = 0; index < revealed; index++) chance *= (total - mines - index) / (total - index);
  return Math.min(MAX_SECTOR_PAYOUT, Math.floor(.96 / chance * 100) / 100);
}

export function setupSectors(root, settings, finish) {
  const field = root.querySelector('.sector-field');
  const status = root.querySelector('.card-game-status');
  const cash = root.querySelector('.sector-cash');
  const { size, risk } = settings;
  let total, mines, stop, opened, running = false;
  let cells = [];

  function configure() {
    total = Number(size.value);
    mines = Math.max(Number(risk.value) + 1,
      Math.floor(total * [1 / 6, 1 / 4, .4][Number(risk.value)]));
    if (cells.length === total) return;
    field.style.setProperty('--sectors-columns', Math.sqrt(total));
    field.replaceChildren();
    cells = Array.from({ length: total }, (_, index) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'button outline sector-cell';
      cell.textContent = index + 1;
      cell.addEventListener('click', () => {
        if (!running || opened.has(index)) return;
        opened.add(index);
        if (stop.has(index)) complete(0, 'В секторе оказалась мина');
        else if (opened.size === total - mines) complete(multiplier(total, mines, opened.size), 'Открыты все безопасные сектора');
        else render();
      });
      field.append(cell);
      return cell;
    });
  }

  function render() {
    const count = opened?.size ?? 0;
    const current = multiplier(total, mines, count).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
    const first = multiplier(total, mines, 1).toLocaleString('ru-RU', { maximumFractionDigits: 2 });
    status.textContent = running ? 'Безопасных открыто: ' + count + ' · ×' + current
      : 'Мин: ' + mines + ' · Первый безопасный сектор: ×' + first;
    for (const [index, cell] of cells.entries()) {
      cell.disabled = !running || opened?.has(index);
      cell.classList.toggle('sector-open', Boolean(opened?.has(index) && !stop?.has(index)));
      cell.classList.toggle('sector-stop', Boolean(!running && stop?.has(index)));
      const state = !running && stop?.has(index) ? ', мина' : opened?.has(index) ? ', открыт' : '';
      cell.setAttribute('aria-label', 'Сектор ' + (index + 1) + state);
    }
    cash.hidden = !running;
    cash.disabled = !count;
  }

  function complete(payout, message) {
    running = false;
    render();
    finish(payout, message);
  }

  function refresh() {
    if (!running) { stop = undefined; opened = undefined; configure(); render(); }
  }

  size.addEventListener('change', refresh);
  risk.addEventListener('change', refresh);
  cash.addEventListener('click', () => {
    if (running && opened.size) complete(multiplier(total, mines, opened.size), 'Ставка забрана');
  });

  if (!SIZES.includes(Number(size.value))) size.value = '9';
  refresh();
  return {
    begin() {
      configure();
      stop = hiddenMines(total, mines, randomInt);
      opened = new Set();
      running = true;
      render();
    },
  };
}
