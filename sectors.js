import { randomInt } from './chance.js';

const count = 6;
export const MAX_SECTOR_PAYOUT = 2.25;

export function setupSectors(root, finish) {
  const field = root.querySelector('.sector-field');
  const status = root.querySelector('.card-game-status');
  const cash = root.querySelector('.sector-cash');
  let stop, opened, running = false;
  const cells = Array.from({ length: count }, (_, index) => {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'button outline sector-cell';
    cell.textContent = index + 1;
    cell.addEventListener('click', () => {
      if (!running || opened.has(index)) return;
      opened.add(index);
      if (index === stop) complete(0, 'Закрылся проигрышный сектор.');
      else if (opened.size === count - 1) complete(MAX_SECTOR_PAYOUT, 'Открыты все безопасные сектора.');
      else render();
    });
    field.append(cell);
    return cell;
  });

  function render() {
    const openedCount = opened.size;
    status.textContent = running ? 'Безопасных открыто: ' + openedCount + ' · ×' +
      (1 + openedCount / 4).toLocaleString('ru-RU') : 'Раунд завершён.';
    for (const [index, cell] of cells.entries()) {
      cell.disabled = !running || opened.has(index);
      cell.classList.toggle('sector-open', opened.has(index) && index !== stop);
      cell.classList.toggle('sector-stop', !running && index === stop);
    }
    cash.hidden = !running;
    cash.disabled = openedCount === 0;
  }

  function complete(multiplier, message) {
    running = false;
    render();
    finish(multiplier, message);
  }

  cash.addEventListener('click', () => {
    if (running && opened.size) complete(1 + opened.size / 4, 'Выход из раунда.');
  });

  return {
    begin() {
      stop = randomInt(count);
      opened = new Set();
      running = true;
      render();
    },
  };
}
