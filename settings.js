import { diagnostic } from './diagnostics.js';
import { derivePassword, makePassword } from './credentials.js';
import { CELLS, randomFleet } from './fleet.js';
import { read, save } from './storage.js';
import { setTestMode, saveTestOptions, testMode, testOptions } from './test-state.js';
import { coins, adjustTestCoins } from './wallet.js';

const byId = (id) => document.getElementById(id);
export function setupSettings() {
  const version = byId('game-version');
  const dialog = byId('test-dialog');
  const form = byId('test-unlock');
  const error = byId('test-error');
  const password = byId('test-password');
  let taps = 0;
  let previousTap = 0;

  version.addEventListener('click', () => {
    const now = performance.now();
    taps = now - previousTap > 1100 ? 1 : taps + 1;
    previousTap = now;
    if (taps !== 4 || testMode) return;
    taps = 0;
    const configured = Boolean(read('test-password'));
    byId('test-instructions').textContent = configured
      ? 'Введите локальный пароль песочницы.'
      : 'Придумайте пароль для песочницы на этом устройстве. Минимум 8 символов.';
    password.autocomplete = configured ? 'current-password' : 'new-password';
    password.value = '';
    error.textContent = '';
    dialog.showModal();
  });

  version.addEventListener('keydown', (event) => {
    if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
      event.preventDefault();
      version.click();
    }
  });

  byId('test-cancel').addEventListener('click', () => dialog.close());
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const submit = form.querySelector('button[type=submit]');
    const phrase = password.value;
    submit.disabled = true;
    try {
      const current = read('test-password');
      if (current) {
        if (await derivePassword(phrase, current.salt) !== current.hash) {
          error.textContent = 'Неверный пароль.';
          return;
        }
      } else {
        save('test-password', await makePassword(phrase));
        if (!read('test-password')) throw new Error();
      }
      setTestMode(true);
      location.reload();
    } catch {
      error.textContent = 'Браузер не смог сохранить настройки песочницы.';
    } finally {
      submit.disabled = false;
    }
  });

  if (!testMode) return;
  document.body.dataset.testMode = '';
  byId('test-banner').hidden = false;
  byId('test-settings').hidden = false;
  if (location.hash === '#profile') byId('profile-settings').open = true;
  byId('test-disable').addEventListener('click', () => {
    setTestMode(false);
    location.reload();
  });

  const status = byId('test-setup-status');
  const addCoins = byId('test-add-coins');
  addCoins.addEventListener('submit', async (event) => {
    event.preventDefault();
    const amount = byId('test-coins').valueAsNumber;
    try {
      const debit = event.submitter?.value === 'debit';
      await adjustTestCoins(debit ? -amount : amount);
      status.textContent = debit ? 'В песочнице списано ' + coins.format(amount) + ' монет.'
        : 'В песочницу добавлено ' + coins.format(amount) + ' монет.';
    } catch (failure) {
      status.textContent = failure.message || 'Ошибка сохранения тестового баланса.';
    }
  });

  const tweak = byId('test-odds');
  const reports = byId('game-diagnostic');
  const tools = byId('game-tools');
  const labels = [...tweak.querySelectorAll('[data-test-game]')];
  for (const select of tweak.querySelectorAll('[name^=slot]:not([name=slots])')) {
    select.replaceChildren(new Option('По сценарию', ''), ...[
      'Жемчуг', 'Янтарь', 'Кристалл', 'Рубин', 'Звезда', 'Семёрка',
    ].map((text, index) => new Option(text, index)));
  }
  let currentGame = 'slots';
  const pages = new Set(['kazik', 'mines', 'room', 'fifteen', 'ttt', 'tetris', 'checkers', 'chess', 'domino', 'billiards']);
  function placeTools() {
    const page = location.hash.slice(1);
    const inGame = pages.has(page);
    const target = byId(inGame ? 'test-game-controls' : 'test-profile-controls');
    if (tweak.parentElement !== target) target.append(addCoins, tweak, status);
    tools.hidden = !inGame;
    tweak.hidden = inGame && page !== 'kazik';
    for (const label of labels) label.hidden = inGame && label.dataset.testGame !== currentGame;
    reports.textContent = diagnostic(page === 'kazik' ? currentGame : page)
      || 'Тестовые действия и баланс доступны только в этой вкладке.';
  }
  window.addEventListener('hashchange', placeTools);
  window.addEventListener('parta-diagnostics', placeTools);
  window.addEventListener('parta-kazik-game', ({ detail }) => { currentGame = detail; placeTools(); });
  placeTools();
  const fields = [...tweak.querySelectorAll('input, select')];
  const options = testOptions();
  for (const field of fields) if (options[field.name] !== undefined) field.value = options[field.name];
  tweak.addEventListener('submit', (event) => {
    event.preventDefault();
    const values = {};
    for (const field of fields) {
      if (field.value !== '') values[field.name] = Number(field.value);
    }
    saveTestOptions(values);
    status.textContent = 'Настройки сохранены для тестового раунда.';
    window.dispatchEvent(new Event('parta-test-options'));
  });
  byId('test-reset-odds').addEventListener('click', () => {
    tweak.reset();
    saveTestOptions({});
    status.textContent = 'Тестовые результаты снова случайные.';
    window.dispatchEvent(new Event('parta-test-options'));
  });

  const field = byId('test-fleet');
  const trainingLink = byId('room-training-link');
  trainingLink.hidden = false;
  trainingLink.addEventListener('click', () => { byId('profile-settings').open = true; });
  const reveal = byId('test-fleet-reveal');
  let fleet = randomFleet();
  const fired = new Set();

  const cells = Array.from({ length: CELLS }, (_, index) => {
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.className = 'cell';
    cell.addEventListener('click', () => {
      fired.add(index);
      renderFleet();
    });
    field.append(cell);
    return cell;
  });

  function renderFleet() {
    cells.forEach((cell, index) => {
      const ship = fleet.includes(index);
      const played = fired.has(index);
      cell.classList.toggle('ship', reveal.checked && ship);
      cell.classList.toggle('hit', played && ship);
      cell.classList.toggle('miss', played && !ship);
      cell.textContent = played ? (ship ? '×' : '·') : '';
      const state = played ? (ship ? 'попадание' : 'мимо') : reveal.checked && ship ? 'корабль' : 'скрыто';
      cell.setAttribute('aria-label', 'Клетка ' + (index + 1) + ', ' + state);
    });
  }

  reveal.addEventListener('change', renderFleet);
  byId('test-fleet-reset').addEventListener('click', () => {
    fired.clear();
    fleet = randomFleet();
    renderFleet();
  });
  renderFleet();
}
