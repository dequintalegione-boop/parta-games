import { LENGTHS, MAX_FLEET_SIZE, SIDE, CELLS, randomShips, shipCells, surrounding } from './fleet.js';

export function setupFleetEditor(field, { read, write, active }) {
  const panel = document.createElement('div');
  panel.className = 'fleet-editor';
  panel.innerHTML = `<form class="actions">
    <label>Длины кораблей <input type="text" size="13" maxlength="24" placeholder="4, 3, 2, 1"></label>
    <button class="button outline">Применить состав</button>
  </form>
  <div class="actions fleet-pieces" role="group" aria-label="Выбор корабля"></div>
  <div class="actions fleet-tools">
    <button class="button outline fleet-rotate" type="button" disabled>Повернуть</button>
    <button class="button outline fleet-undo" type="button" disabled>Отменить ход</button>
  </div>
  <p class="hint">Перетащите корабль или выберите его и нажмите на клетку. Между кораблями нужна одна пустая клетка, включая диагональ</p>
  <p class="hint fleet-notice" role="status"></p>`;
  (field.closest('.fleets') ?? field).before(panel);
  const input = panel.querySelector('input');
  const message = panel.querySelector('[role=status]');
  const choices = panel.querySelector('.fleet-pieces');
  const rotate = panel.querySelector('.fleet-rotate');
  const undo = panel.querySelector('.fleet-undo');
  let selected = -1;
  let orientation;
  let drag;
  let signature;
  let currentFleet;
  let previousFleet;
  let skipClick = false;
  let committing = false;
  const vertical = (ship) => ship?.length > 1 && ship[1] - ship[0] === SIDE;

  function mark() {
    const current = read();
    const ship = current?.[selected];
    const indexes = new Map((current ?? []).flatMap((cells, index) => cells.map((cell) => [cell, index])));
    [...field.children].forEach((cell, index) => {
      cell.classList.toggle('fleet-selected', active() && Boolean(ship?.includes(index)));
      if (active() && indexes.has(index)) cell.dataset.hull = indexes.get(index) % 3;
      else delete cell.dataset.hull;
    });
    [...choices.children].forEach((button, index) => button.setAttribute('aria-pressed', String(index === selected)));
    rotate.disabled = !ship || ship.length < 2;
    undo.disabled = !previousFleet;
  }

  function clearPreview() {
    for (const cell of field.children) cell.classList.remove('fleet-preview', 'fleet-invalid', 'fleet-buffer');
  }

  function select(index) {
    selected = index;
    orientation = vertical(read()?.[index]);
    message.textContent = '';
    mark();
  }

  function sync() {
    panel.hidden = !active();
    field.classList.toggle('fleet-placement', !panel.hidden);
    const current = read();
    if (panel.hidden || !current) {
      selected = -1;
      currentFleet = null;
      previousFleet = null;
      clearPreview();
      mark();
      return;
    }
    if (!committing && currentFleet && currentFleet !== current && currentFleet.flat().join() !== current.flat().join()) {
      selected = -1;
      previousFleet = null;
      message.textContent = '';
    }
    const key = current.map((ship) => ship.length).join(', ');
    if (key !== signature || !currentFleet) {
      signature = key;
      input.value = key;
      choices.replaceChildren(...current.map((ship, index) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button outline';
        button.textContent = ship.length + ' кл';
        button.setAttribute('aria-label', 'Корабль ' + (index + 1) + ', клеток ' + ship.length);
        button.addEventListener('click', () => select(index));
        return button;
      }));
      if (selected >= current.length) selected = -1;
    }
    currentFleet = current;
    mark();
  }

  function placement(start) {
    const current = read();
    const ship = current?.[selected];
    if (!ship) return null;
    const cells = shipCells(start, ship.length, orientation);
    if (!cells) return null;
    const others = current.flatMap((cells, index) => index === selected ? [] : cells);
    const perimeter = surrounding(cells);
    return { cells, perimeter, valid: others.every((cell) => !perimeter.has(cell)) };
  }

  function commit(ships) {
    committing = true;
    try { write(ships); }
    finally { committing = false; }
  }

  function apply(ships) {
    previousFleet = read();
    commit(ships);
    mark();
  }

  function place(start) {
    const next = placement(start);
    if (!next?.valid) {
      message.textContent = next ? 'Оставьте одну пустую клетку до соседних кораблей' : 'Корабль выходит за край поля';
      return false;
    }
    apply(read().map((ship, index) => index === selected ? next.cells : ship));
    message.textContent = 'Корабль переставлен';
    return true;
  }

  function preview(start) {
    clearPreview();
    if (!active() || selected < 0 || start < 0) return;
    const next = placement(start);
    if (!next) {
      field.children[start]?.classList.add('fleet-invalid');
      return;
    }
    if (next.valid) for (const cell of next.perimeter) field.children[cell].classList.add('fleet-buffer');
    for (const cell of next.cells) field.children[cell].classList.add(next.valid ? 'fleet-preview' : 'fleet-invalid');
  }

  function indexAt(element) {
    return Array.prototype.indexOf.call(field.children, element?.closest('.cell'));
  }

  function anchorAt(index, offset) {
    if (index < 0 || !offset) return index;
    return orientation ? index - offset * SIDE : index % SIDE >= offset ? index - offset : -1;
  }

  field.addEventListener('pointerdown', (event) => {
    if (!active() || event.button !== 0 || drag) return;
    skipClick = false;
    const index = indexAt(event.target);
    const ship = read()?.findIndex((cells) => cells.includes(index)) ?? -1;
    if (ship < 0) return;
    if (ship !== selected) select(ship);
    drag = { id: event.pointerId, x: event.clientX, y: event.clientY, offset: read()[ship].indexOf(index), moved: false };
    field.setPointerCapture(event.pointerId);
  });
  field.addEventListener('pointermove', (event) => {
    if (!drag) {
      if (event.pointerType === 'mouse') preview(indexAt(event.target));
      return;
    }
    if (drag.id !== event.pointerId) return;
    if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 5) drag.moved = true;
    if (!drag.moved) return;
    preview(anchorAt(indexAt(document.elementFromPoint(event.clientX, event.clientY)), drag.offset));
  });
  field.addEventListener('pointerup', (event) => {
    if (drag?.id !== event.pointerId) return;
    const index = indexAt(document.elementFromPoint(event.clientX, event.clientY));
    if (drag.moved && index >= 0 && active()) place(anchorAt(index, drag.offset));
    skipClick = true;
    drag = undefined;
    clearPreview();
  });
  for (const name of ['pointercancel', 'lostpointercapture']) {
    field.addEventListener(name, () => { drag = undefined; clearPreview(); });
  }
  field.addEventListener('pointerleave', () => { if (!drag) clearPreview(); });
  field.addEventListener('focusin', (event) => preview(indexAt(event.target)));
  field.addEventListener('focusout', (event) => { if (!field.contains(event.relatedTarget)) clearPreview(); });
  field.addEventListener('keydown', (event) => {
    if (!active()) return;
    if (event.code === 'KeyR' && !rotate.disabled) { event.preventDefault(); rotate.click(); return; }
    const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -SIDE, ArrowDown: SIDE }[event.key];
    if (!offset) return;
    const index = indexAt(event.target);
    const next = index + offset;
    event.preventDefault();
    if (next >= 0 && next < CELLS && (Math.abs(offset) === SIDE || Math.floor(index / SIDE) === Math.floor(next / SIDE))) {
      field.children[next].focus();
    }
  });
  field.addEventListener('click', (event) => {
    if (!active()) return;
    if (skipClick && event.detail) { skipClick = false; return; }
    const index = indexAt(event.target);
    if (index < 0) return;
    const ship = read().findIndex((cells) => cells.includes(index));
    if (ship >= 0) select(ship);
    else if (selected >= 0) place(index);
  });
  panel.querySelector('form').addEventListener('submit', (event) => {
    event.preventDefault();
    if (!active()) return;
    const lengths = input.value.trim().split(/[ ,]+/).map(Number);
    if (lengths.length > 6 || lengths.some((value) => !Number.isInteger(value) || value < 1 || value > 5) ||
        lengths.reduce((sum, length) => sum + length, 0) > MAX_FLEET_SIZE) {
      message.textContent = 'Укажите от 1 до 6 кораблей длиной 1–5 клеток. Общий размер — до 25 клеток';
      return;
    }
    const ships = randomShips(lengths);
    if (!ships) { message.textContent = 'Этот состав не помещается с зазорами. Попробуйте уменьшить флот'; return; }
    selected = -1;
    apply(ships);
    message.textContent = 'Состав флота изменен';
  });
  rotate.addEventListener('click', () => {
    if (!active() || selected < 0) return;
    orientation = !orientation;
    const start = read()[selected][0];
    if (!place(start)) {
      message.textContent = 'Выбрано ' + (orientation ? 'вертикальное' : 'горизонтальное') + ' направление. Укажите свободную клетку';
      preview(start);
    }
  });
  undo.addEventListener('click', () => {
    if (!active() || !previousFleet) return;
    const last = previousFleet;
    previousFleet = null;
    selected = -1;
    clearPreview();
    commit(last);
    message.textContent = 'Последнее изменение отменено';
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
