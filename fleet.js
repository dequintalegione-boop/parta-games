export const SIDE = 8;
export const CELLS = SIDE * SIDE;
export const LENGTHS = [4, 3, 2, 1];
export const MAX_FLEET_SIZE = 25;

export function shipCells(start, length, vertical) {
  if (!Number.isInteger(start) || start < 0 || start >= CELLS) return null;
  const line = vertical ? Math.floor(start / SIDE) : start % SIDE;
  if (line + length > SIDE) return null;
  return Array.from({ length }, (_, index) => start + index * (vertical ? SIDE : 1));
}

export function surrounding(cells) {
  const perimeter = new Set();
  for (const cell of cells) {
    const row = Math.floor(cell / SIDE);
    const column = cell % SIDE;
    for (let y = Math.max(0, row - 1); y <= Math.min(SIDE - 1, row + 1); y++) {
      for (let x = Math.max(0, column - 1); x <= Math.min(SIDE - 1, column + 1); x++) {
        perimeter.add(y * SIDE + x);
      }
    }
  }
  return perimeter;
}

export function legalFleet(ships) {
  if (!ships?.length || ships.length > 6 || ships.reduce((total, ship) => total + ship.length, 0) > MAX_FLEET_SIZE) return false;
  const blocked = new Set();
  for (const ship of ships) {
    if (!ship.length || ship.length > 5) return false;
    const expected = shipCells(ship[0], ship.length, ship[1] - ship[0] === SIDE);
    if (!expected || ship.some((cell, index) => cell !== expected[index] || blocked.has(cell))) return false;
    for (const cell of surrounding(ship)) blocked.add(cell);
  }
  return true;
}

const bitset = (cells) => [...cells].reduce((mask, cell) => mask | 1n << BigInt(cell), 0n);
const placements = Array.from({ length: 5 }, (_, index) => {
  const length = index + 1;
  return Array.from({ length: CELLS }, (_, cell) => cell).flatMap((start) =>
    (length === 1 ? [false] : [false, true]).flatMap((vertical) => {
      const cells = shipCells(start, length, vertical);
      return cells ? [{ cells, occupied: bitset(cells), blocked: bitset(surrounding(cells)) }] : [];
    }));
});

export function randomShips(lengths = LENGTHS) {
  if (!lengths.length || lengths.length > 6 || lengths.some((length) => !Number.isInteger(length) || length < 1 || length > 5)
    || lengths.reduce((total, length) => total + length, 0) > MAX_FLEET_SIZE) return null;
  const ordered = [...lengths].sort((a, b) => b - a);
  const choices = new Map(ordered.map((length) => [length, [...placements[length - 1]]]));
  for (const candidates of choices.values()) {
    for (let index = candidates.length - 1; index > 0; index--) {
      const swap = Math.floor(Math.random() * (index + 1));
      [candidates[index], candidates[swap]] = [candidates[swap], candidates[index]];
    }
  }

  function place(index, blocked, start) {
    if (index === ordered.length) return [];
    const candidates = choices.get(ordered[index]);
    for (let slot = start; slot < candidates.length; slot++) {
      const figure = candidates[slot];
      if (figure.occupied & blocked) continue;
      const rest = place(index + 1, blocked | figure.blocked, ordered[index + 1] === ordered[index] ? slot + 1 : 0);
      if (rest) return [[...figure.cells], ...rest];
    }
    return null;
  }
  return place(0, 0n, 0);
}

export function randomFleet() {
  return randomShips().flat();
}

export function newRound(round = 1, lengths = LENGTHS) {
  const ships = randomShips(lengths) ?? randomShips();
  return {
    round, ships, fleet: ships.flat(), ready: false, otherReady: false,
    incoming: [], outgoing: [], pending: null, winner: '', rematch: false, otherRematch: false,
  };
}
