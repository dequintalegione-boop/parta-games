export const OPTION_MARKETS = {
  quartz: { name: 'Кварц', base: 124500, movement: 580, profit: 80 },
  beacon: { name: 'Маяк', base: 86200, movement: 360, profit: 75 },
  orbit: { name: 'Орбита', base: 207400, movement: 1000, profit: 85 },
};

export const OPTION_DURATIONS = [5, 10, 15, 30, 60, 120, 180, 300];
export const MAX_OPEN_OPTIONS = 12;

function noise(seed, time) {
  let hash = Math.imul(time ^ seed, 0x9e3779b1);
  hash = Math.imul(hash ^ (hash >>> 16), 0x21f0aaad);
  hash ^= hash >>> 15;
  return (hash >>> 0) / 0x80000000 - 1;
}

// Sampling the same second always gives the same quote, including after reload.
export function optionQuote(market, seed, second) {
  const { base, movement } = OPTION_MARKETS[market];
  const salt = seed ^ base;
  function wave(period) {
    const interval = Math.floor(second / period);
    const progress = (second - interval * period) / period;
    const weight = progress * progress * (3 - 2 * progress);
    return noise(salt, interval) * (1 - weight) + noise(salt, interval + 1) * weight;
  }
  return Math.round(base + movement * (4 * wave(105) + 1.6 * wave(27) + .65 * wave(7) + .23 * noise(salt, second)));
}

export function optionWinPayout(stake, profit) {
  return Number(BigInt(stake) + BigInt(stake) * BigInt(profit) / 100n);
}

export function optionResult(option, seed) {
  const close = optionQuote(option.market, seed, Math.floor(option.expires / 1000));
  if (close === option.entry) return { close, result: 'draw', payout: option.stake };
  const win = (close > option.entry) === (option.direction === 'up');
  return { close, result: win ? 'win' : 'loss', payout: win ? optionWinPayout(option.stake, option.profit) : 0 };
}

export function earlyOptionResult(option, seed, now) {
  const close = optionQuote(option.market, seed, Math.floor(now / 1000));
  const change = (close - option.entry) * (option.direction === 'up' ? 1 : -1);
  const secondsLeft = Math.max(1, (option.expires - now) / 1000);
  const scale = OPTION_MARKETS[option.market].movement * Math.sqrt(secondsLeft) / 5;
  const percent = Math.floor(60 + 50 * Math.tanh(change / scale));
  const payout = Number(BigInt(option.stake) * BigInt(percent) / 100n);
  return { close, payout, closed: now, early: true, result: payout > option.stake ? 'win' : payout === option.stake ? 'draw' : 'loss' };
}
