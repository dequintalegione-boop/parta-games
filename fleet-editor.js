import { LENGTHS, MAX_FLEET_SIZE, SIDE, randomShips } from './fleet.js';

export function setupFleetEditor(field, { read, write, active }) {
  const panel = document.createElement('div');
  panel.className = 'fleet-editor';
  panel.innerHTML = `<form class="actions">
    <label>Длины кораблей <input type="text" size="13" maxlength="24" placeholder="4, 3, 2, 1"></label>
    <button class="button outline">Применить состав</button>
    <button class="button outline fleet-rotate" type="button">Повернуть</button>
  </form>
  <div class="actions fleet-pieces" aria-label="Корабли"></div>
  <p class="hint" role="status">Перетащите корабль или выберите его и нажмите на клетку.</p>`;
  field.before(panel);
  const input = panel.querySelector('input');
  const message = panel.querySelector('[role=status]');
  const choices = panel.querySelector('.fleet-pieces');
  let selected = -1;
  let drag;
  let signature;
  let lastFleet;
  let skipClick = false;

  function candidate(ship, start, vertical) {
    if (start < 0 || start >= SIDE * SIDE || !ship) return null;
    const line = vertical ? Math.floor(start / SIDE) : start % SIDE;
    if (line + ship.length > SIDE) return null;
    return ship.map((_, index) => start + index * (vertical ? SIDE : 1));
  }

  function ships() { return read(); }
  function vertical(ship) { return ship.length > 1 && ship[1] - ship[0] === SIDE; }
  function cellsAt(index) { return field.children[index]; }

  function mark() {
    const current = ships()?.[selected] ?? [];
    [...field.children].forEach((cell, index) => cell.classList.toggle('fleet-selected', active() && current.includes(index)));
    [...choices.children].forEach((button, index) => button.setAttribute('aria-pressed', String(index === selected)));
  }

  function sync() {
    panel.hidden = !active();
    field.classList.toggle('fleet-placement', !panel.hidden);
    const current = ships();
    if (panel.hidden || !current) {
      selected = -1;
      lastFleet = null;
      mark();
      return;
    }
    const key = current.map((ship) => ship.length).join(', ');
    if (key !== signature || lastFleet === null) {
      signature = key;
      input.value = key;
      choices.replaceChildren(...current.map((ship, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button outline';
        button.textContent = ship.length + ' кл.';
        button.setAttribute('aria-label', 'Корабль ' + (index + 1) + ', клеток ' + ship.length);
        button.addEventListener('click', () => { selected = index; mark(); });
        return button;
      }));
      if (selected >= current.length) selected = -1;
    }
    lastFleet = current;
    mark();
  }

  function placement(start, rotate = false) {
    const current = ships();
    const ship = current?.[selected];
    if (!ship) return null;
    const next = candidate(ship, start, rotate ? !vertical(ship) : vertical(ship));
    const taken = new Set(current.flatMap((cells, index) => index === selected ? [] : cells));
    return next && next.every((cell) => !taken.has(cell)) ? next : null;
  }

  function place(start, rotate = false) {
    const next = placement(start, rotate);
    if (!next) { message.textContent = 'Корабль не помещается или пересекается с другим.'; return; }
    write(ships().map((ship, index) => index === selected ? next : ship));
    message.textContent = 'Корабль переставлен.';
    mark();
  }

  function indexAt(element) {
    return Array.prototype.indexOf.call(field.children, element?.closest('.cell'));
  }

  function clearPreview() {
    for (const cell of field.children) cell.classList.remove('fleet-preview');
  }

  field.addEventListener('pointerdown', (event) => {
    if (!active() || event.button !== 0) return;
    skipClick = false;
    const index = indexAt(event.target);
    const ship = ships()?.findIndex((cells) => cells.includes(index)) ?? -1;
    if (ship < 0) return;
    selected = ship;
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, offset: index - ships()[ship][0], moved: false };
    field.setPointerCapture(event.pointerId);
    mark();
  });
  field.addEventListener('pointermove', (event) => {
    if (drag?.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 5) drag.moved = true;
    if (!drag.moved) return;
    clearPreview();
    const index = indexAt(document.elementFromPoint(event.clientX, event.clientY));
    if (index >= 0) for (const cell of placement(index - drag.offset) ?? []) cellsAt(cell).classList.add('fleet-preview');
  });
  field.addEventListener('pointerup', (event) => {
    if (drag?.id !== event.pointerId) return;
    const index = indexAt(document.elementFromPoint(event.clientX, event.clientY));
    if (drag.moved && index >= 0 && active()) place(index - drag.offset);
    skipClick = true;
    drag = undefined;
    clearPreview();
  });
  for (const name of ['pointercancel', 'lostpointercapture']) {
    field.addEventListener(name, () => { drag = undefined; clearPreview(); });
  }
  field.addEventListener('click', (event) => {
    if (!active()) return;
    if (skipClick && event.detail) { skipClick = false; return; }
    const index = indexAt(event.target);
    if (index < 0) return;
    const ship = ships().findIndex((cells) => cells.includes(index));
    if (ship >= 0) { selected = ship; mark(); }
    else if (selected >= 0) place(index);
  });
  panel.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!active()) return;
    const lengths = input.value.trim().split(/[ ,]+/).map(Number);
    if (!lengths.length || lengths.length > 6 || lengths.some((value) => !Number.isInteger(value) || value < 1 || value > 5) ||
        lengths.reduce((sum, length) => sum + length, 0) > MAX_FLEET_SIZE) {
      message.textContent = 'Укажите от 1 до 6 кораблей длиной 1–5 клеток. Общий размер — до 25 клеток.';
      return;
    }
    selected = -1;
    write(randomShips(lengths));
    message.textContent = 'Состав флота изменён.';
  });
  panel.querySelector('.fleet-rotate').addEventListener('click', () => {
    if (active() && selected >= 0) place(ships()[selected][0], true);
    else message.textContent = 'Сначала выберите корабль.';
  });
  return { sync };
}

export function savedShips(game) {
  if (game?.ships) return game.ships;
  if (!game?.fleet) return null;
  let start = 0;
  return LENGTHS.map((length) => {
    const ship = game.fleet.slice(start, start + length);
    start += length;
    return ship;
  });
}
