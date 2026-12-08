export const SIDE = 8;
export const CELLS = SIDE * SIDE;
export const LENGTHS = [4, 3, 2, 1];
export const FLEET_SIZE = LENGTHS.reduce((total, length) => total + length, 0);

export function randomShips() {
  const ships = [];
  const occupied = new Set();
  for (const length of LENGTHS) {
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
    const placement = placements[Math.floor(Math.random() * placements.length)];
    ships.push(placement);
    for (const cell of placement) occupied.add(cell);
  }
  return ships;
}

export function randomFleet() {
  return randomShips().flat();
}

export function newRound(round = 1) {
  return {
    round, fleet: randomFleet(), ready: false, otherReady: false,
    incoming: [], outgoing: [], pending: null, winner: '', rematch: false, otherRematch: false,
  };
}
