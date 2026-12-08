import { coins } from './wallet.js';

const choices = [
  ['×0.5', (amount) => amount / 2],
  ['+50%', (amount) => amount * 1.5],
  ['×2', (amount) => amount * 2],
  ['Всё', (_, available) => available],
];

export function stakeControls(input, available) {
  const shortcuts = document.createElement('fieldset');
  shortcuts.className = 'stake-shortcuts';
  shortcuts.setAttribute('aria-label', 'Быстро изменить сумму ставки');
  for (const [label, calculate] of choices) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'button outline';
    button.textContent = label;
    button.addEventListener('click', () => {
      if (input.disabled) return;
      const funds = Math.max(0, available());
      const next = calculate(Math.max(0, input.valueAsNumber || 0), funds);
      input.value = funds > 0 ? Math.max(1, Math.min(funds, Math.floor(next))) : '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    shortcuts.append(button);
  }
  return shortcuts;
}

export function stakeSummary(available) {
  return 'Доступно ' + coins.format(available) + ' монет';
}
