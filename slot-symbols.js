export const symbols = [
  { icon: '●', name: 'Жемчуг', weight: 28, payout: 4, color: '#496b57' },
  { icon: '▲', name: 'Янтарь', weight: 25, payout: 6, color: '#97682c' },
  { icon: '◆', name: 'Кристалл', weight: 22, payout: 9, color: '#44748c' },
  { icon: '♥', name: 'Рубин', weight: 15, payout: 15, color: '#9e444d' },
  { icon: '✦', name: 'Звезда', weight: 7, payout: 30, color: '#a77227' },
  { icon: '7', name: 'Семерка', weight: 3, payout: 100, color: '#754e78' },
];
export function symbolIndex(sample, weights) {
  return symbols.findIndex(({ weight }, index) => (sample -= weights?.[index] ?? weight) < 0);
}

export function validWeights(weights) {
  return Array.isArray(weights) && weights.length === symbols.length &&
    weights.every((weight) => Number.isInteger(weight) && weight >= 0 && weight <= 1000) &&
    weights.reduce((sum, weight) => sum + weight, 0) === 1000;
}
