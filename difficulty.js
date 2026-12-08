import { read, save } from './storage.js';

export function difficulty(id, anchor, { visible = () => true, change } = {}) {
  const label = document.createElement('label');
  label.className = 'difficulty-control';
  label.textContent = 'Сложность ';
  const select = document.createElement('select');
  select.id = id + '-difficulty';
  select.append(...['Легкий', 'Средний', 'Сложный'].map((name, level) => new Option(name, level)));
  select.value = String(read(id + '-difficulty') ?? 1);
  if (!select.value) select.value = '1';
  label.append(select);
  anchor.after(label);
  const refresh = () => { label.hidden = !visible(); };
  select.addEventListener('change', () => {
    save(id + '-difficulty', Number(select.value));
    change?.();
  });
  refresh();
  return { level: () => Number(select.value), refresh, select };
}

export function pick(items) {
  return items[Math.floor(Math.random() * items.length)];
}
