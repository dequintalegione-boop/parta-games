export const SIDE = 8;
export const CELLS = SIDE * SIDE;
export const LENGTHS = [4, 3, 2, 1];
export const MAX_FLEET_SIZE = 25;

export function randomShips(lengths = LENGTHS) {
  const ships = [];
  const occupied = new Set();
  const ordered = [...lengths].sort((a, b) => b - a);
  for (const length of ordered) {
    const placements = [];
    for (let row = 0; row < SIDE; row++) {
      for (let column = 0; column < SIDE; column++) {
        for (const vertical of length === 1 ? [false] : [false, true]) {
          if ((vertical ? row : column) + length > SIDE) continue;
          const cells = Array.from({ length }, (_, step) =>
            row * SIDE + column + step * (vertical ? SIDE : 1));
          if (cells.every((cell) => !occupied.has(cell))) placements.push(cells);
        }
      }
    }
    if (!placements.length) {
      return ordered.map((shipLength, row) => Array.from({ length: shipLength }, (_, column) => row * SIDE + column));
    }
    const placement = placements[Math.floor(Math.random() * placements.length)];
    ships.push(placement);
    for (const cell of placement) occupied.add(cell);
  }
  return ships;
}

export function randomFleet() {
  return randomShips().flat();
}

export function newRound(round = 1, lengths = LENGTHS) {
  const ships = randomShips(lengths);
  return {
    round, ships, fleet: ships.flat(), ready: false, otherReady: false,
    incoming: [], outgoing: [], pending: null, winner: '', rematch: false, otherRematch: false,
  };
}
