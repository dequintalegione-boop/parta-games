import { testMode } from './test-state.js';

const GAMES = {
  slots: 'Слоты', roulette: 'Рулетка', duel: 'Рулетка · вдвоем',
  'dice-duel': 'Кубик · вдвоем', 'coin-duel': 'Монетка · вдвоем', 'slots-duel': 'Слоты · вдвоем',
  blackjack: 'Блэкджек', poker: 'Покер', sectors: 'Девять секторов', plinko: 'Плинко', binary: 'Бинарные опционы', candy: 'Фруктовый каскад',
  'durak-net': 'Дурак · вдвоем',
  dice: 'Кубик', coin: 'Монетка', rocket: 'Ракетка', durak: 'Дурак',
  'moon-flight': 'Звездный вираж', 'cloud-tower': 'Облачная вышка',
  snake: 'Змейка', 'tank-arena': 'Танчики', 'color-match': 'Цветной ход',
  mines: 'Сапер', battle: 'Морской бой', tetris: 'Тетрис',
  chess: 'Шахматы', domino: 'Домино', billiards: 'Бильярд',
  checkers: 'Шашки', ttt: 'Крестики-нолики', fifteen: 'Пятнашки',
};
const RESULTS = { win: 'Победа', loss: 'Поражение', draw: 'Ничья', end: 'Завершено' };
const STATS = [
  ['played', 'Партий'], ['won', 'Побед'], ['lost', 'Поражений'], ['drawn', 'Ничьих'],
  ['staked', 'Поставлено монет'], ['paid', 'Получено монет'],
];
const COOKIE = testMode ? 'parta_test_profile' : 'parta_profile';
const FLIGHTS = testMode ? 'parta_test_flights' : 'parta_flights';
const number = new Intl.NumberFormat('ru-RU');
const date = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'short', timeStyle: 'short' });
export const formatMultiplier = (amount) =>
  amount.toLocaleString('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + '×';

function readCookie(name, fallback) {
  try {
    const value = document.cookie.split('; ').find((part) => part.startsWith(name + '='));
    return value ? JSON.parse(decodeURIComponent(value.slice(name.length + 1))) : fallback;
  } catch {
    return fallback;
  }
}

function writeCookie(name, value) {
  const secure = location.protocol === 'https:' ? '; Secure' : '';
  const path = location.pathname.replace(/[^/]*$/, '') || '/';
  document.cookie = name + '=' + encodeURIComponent(JSON.stringify(value))
    + '; Path=' + path + '; Max-Age=31536000; SameSite=Strict' + secure;
}

function readProfile() {
  return readCookie(COOKIE, { played: 0, won: 0, lost: 0, drawn: 0, staked: 0, paid: 0, recent: [] });
}

export function recentFlights() {
  return readCookie(FLIGHTS, []);
}

export function recordGame({ game, result, stake = 0, payout = 0, detail = null, id = crypto.randomUUID() }) {
  function record() {
    try {
      const profile = readProfile();
      if (profile.recent.some((entry) => entry[0] === id)) return;
      profile.played++;
      if (result === 'win') profile.won++;
      if (result === 'loss') profile.lost++;
      if (result === 'draw') profile.drawn++;
      profile.staked += stake;
      profile.paid += payout;
      profile.recent = [[id, game, result, Date.now(), stake, payout, detail], ...profile.recent].slice(0, 20);
      writeCookie(COOKIE, profile);
      if (game === 'rocket') writeCookie(FLIGHTS, [detail, ...recentFlights()].slice(0, 10));
      window.dispatchEvent(new Event('parta-profile'));
    } catch {
      // A blocked cookie must not interrupt gameplay or payouts.
    }
  }

  if (navigator.locks) return navigator.locks.request(COOKIE, record).catch(() => {});
  record();
  return Promise.resolve();
}

export function recordBet(game, stake, payout, extra = {}) {
  const result = payout > stake ? 'win' : payout === stake ? 'draw' : 'loss';
  return recordGame({ game, result, stake, payout, ...extra });
}

function describe(game, detail) {
  if (game === 'rocket' && detail) {
    return 'Падение ' + formatMultiplier(detail[0]) + (detail[1] ? ' · Забрано на ' + formatMultiplier(detail[1]) : '');
  }
  if ((game === 'tetris' || game === 'moon-flight') && detail !== null) return number.format(detail) + ' очков';
  if (game === 'cloud-tower' && detail !== null) return number.format(detail) + ' м';
  if (game === 'mines' && detail !== null) return number.format(detail) + ' с';
  if (game === 'fifteen' && detail !== null) return number.format(detail) + ' ходов';
  if ((game === 'roulette' || game === 'duel' || game === 'dice') && detail !== null) return 'Выпало ' + detail;
  return '';
}

export function setupProfile() {
  const summaries = document.getElementById('profile-stats');
  const list = document.getElementById('profile-history');
  const empty = document.getElementById('profile-empty');

  function render() {
    const profile = readProfile();
    summaries.replaceChildren(...STATS.map(([key, name]) => {
      const stat = document.createElement('div');
      const term = document.createElement('dt');
      const value = document.createElement('dd');
      term.textContent = name;
      value.textContent = number.format(profile[key]);
      stat.append(term, value);
      return stat;
    }));
    empty.hidden = Boolean(profile.recent.length);
    list.replaceChildren(...profile.recent.map(([, game, result, timestamp, stake, payout, detail]) => {
      const item = document.createElement('li');
      const title = document.createElement('strong');
      const when = document.createElement('time');
      const outcome = document.createElement('span');
      const body = document.createElement('small');
      title.textContent = GAMES[game] ?? 'Игра';
      when.dateTime = new Date(timestamp).toISOString();
      when.textContent = date.format(timestamp);
      outcome.textContent = RESULTS[result] ?? RESULTS.end;
      outcome.dataset.result = result;
      body.textContent = [describe(game, detail), stake ? 'Ставка ' + number.format(stake) + ' · Выплата ' + number.format(payout) : '']
        .filter(Boolean).join(' · ');
      body.hidden = !body.textContent;
      item.append(title, outcome, body, when);
      return item;
    }));
  }

  window.addEventListener('parta-profile', render);
  window.addEventListener('focus', render);
  window.addEventListener('hashchange', () => { if (location.hash === '#profile') render(); });
  render();
}
