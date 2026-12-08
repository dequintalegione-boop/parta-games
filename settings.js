import { CELLS, randomFleet } from './fleet.js';
import { read, save } from './storage.js';
import { setTestMode, saveTestOptions, testMode, testOptions } from './test-state.js';
import { coins, creditTestCoins } from './wallet.js';

const byId = (id) => document.getElementById(id);
const toHex = (bytes) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

async function keyFor(phrase, salt) {
  const data = await crypto.subtle.importKey('raw', new TextEncoder().encode(phrase), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 150_000,
    salt: new TextEncoder().encode(salt),
  }, data, 256);
  return toHex(new Uint8Array(bits));
}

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
        if (await keyFor(phrase, current.salt) !== current.hash) {
          error.textContent = 'Неверный пароль.';
          return;
        }
      } else {
        const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
        save('test-password', { salt, hash: await keyFor(phrase, salt) });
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
      await creditTestCoins(amount);
      status.textContent = 'В песочницу добавлено ' + coins.format(amount) + ' монет.';
    } catch (failure) {
      status.textContent = failure.message || 'Ошибка сохранения тестового баланса.';
    }
  });

  const tweak = byId('test-odds');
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
    status.textContent = 'Настройки будут применены к следующим тестовым раундам.';
  });
  byId('test-reset-odds').addEventListener('click', () => {
    tweak.reset();
    saveTestOptions({});
    status.textContent = 'Тестовые результаты снова случайные.';
  });

  const field = byId('test-fleet');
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
