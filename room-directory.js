const API = './__parta/rooms';
const REFRESH = 4000;

async function request(path = '', { method = 'GET', token, data, keepalive = false } = {}) {
  const headers = {};
  if (token) headers.Authorization = 'Bearer ' + token;
  if (data) headers['Content-Type'] = 'application/json';
  const response = await fetch(API + path, { method, headers, body: data ? JSON.stringify(data) : undefined,
    cache: 'no-store', credentials: 'same-origin', keepalive, signal: AbortSignal.timeout(6000) });
  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    throw Object.assign(new Error(result?.error || 'Локальная служба недоступна.'), { status: response.status });
  }
  return result;
}

export function setupRoomDirectory({ enabled, mayJoin, fill, answer, occupied }) {
  const section = document.getElementById('room-directory');
  const list = document.getElementById('nearby-rooms');
  const status = document.getElementById('nearby-status');
  const shortForm = document.getElementById('nearby-code-form');
  const codeInput = document.getElementById('nearby-code');
  const codeLabel = document.getElementById('published-room-code');
  const publishOption = document.getElementById('list-room');
  const refresh = document.getElementById('nearby-refresh');
  const summary = section.querySelector('summary');
  let available = false;
  let firstList = true;
  let loading = false;
  let joining = false;
  let generation = 0;
  let token;
  let code;
  let seenAnswer;
  let reading = false;
  let renewing = false;
  let choices = [];
  let previous = '';

  function draw() {
    shortForm.hidden = !available;
    publishOption.parentElement.hidden = !available;
    const items = choices.map((room) => ({ ...room, own: room.code === code, enabled: room.state === 'waiting' &&
      room.code !== code && mayJoin() && !joining }));
    const key = JSON.stringify(items);
    if (previous === key) return;
    previous = key;
    list.replaceChildren(...items.map((room) => {
      const row = document.createElement('li');
      const info = document.createElement('div');
      const heading = document.createElement('strong');
      const details = document.createElement('p');
      heading.textContent = room.label;
      details.className = 'hint';
      details.textContent = (room.locked ? 'С паролем' : 'Открытая') + ' · ' +
        (room.state === 'full' ? '2 из 2 занято' : room.state === 'connecting' ? 'Идёт подключение' : '1 из 2 занято') +
        ' · ' + room.code + (room.own ? ' · Ваша комната' : '');
      info.append(heading, details);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'button outline';
      button.textContent = 'Войти';
      button.disabled = !room.enabled;
      button.setAttribute('aria-label', 'Войти в комнату ' + room.label + ', код ' + room.code);
      button.addEventListener('click', () => void connect(room.code));
      row.append(info, button);
      return row;
    }));
  }

  async function load() {
    if (loading || !enabled()) return;
    loading = true;
    try {
      const { rooms } = await request();
      if (!Array.isArray(rooms)) throw new Error();
      const rank = { waiting: 0, connecting: 1, full: 2 };
      choices = rooms.sort((a, b) => rank[a.state] - rank[b.state] || a.label.localeCompare(b.label, 'ru', { numeric: true }));
      available = true;
      if (firstList) {
        section.open = true;
        firstList = false;
      }
      status.textContent = choices.length ? 'Комнат в сети: ' + choices.length : 'Пока нет запущенных комнат.';
    } catch {
      available = false;
      choices = [];
      status.textContent = 'Для списка откройте «Парту» по адресу локальной службы. Вход по приглашению доступен ниже.';
    } finally {
      loading = false;
      draw();
    }
  }

  async function connect(value) {
    if (joining || !mayJoin()) return;
    const selected = value.trim().toUpperCase();
    joining = true;
    draw();
    try {
      const { offer } = await request('/' + encodeURIComponent(selected));
      if (!mayJoin()) return;
      codeInput.value = '';
      fill(offer, selected);
    } catch (error) {
      status.textContent = error.message || 'Не удалось получить приглашение.';
    } finally {
      joining = false;
      draw();
    }
  }

  async function pulse() {
    if (!token || reading || renewing) return;
    reading = true;
    const current = token;
    const path = '/' + code;
    try {
      const { answer: signal } = await request(path, { method: 'PUT', token: current, data: { connected: occupied() } });
      if (token !== current || renewing || !signal || seenAnswer === signal) return;
      if (await answer(signal)) seenAnswer = signal;
    } catch (error) {
      if (token === current && error.status === 404) {
        release();
        status.textContent = 'Запись комнаты закрылась. Можно создать новое приглашение.';
      }
    } finally { reading = false; }
  }

  async function host(offer, force) {
    if (!enabled() || (!force && !(available && publishOption.checked))) return;
    const current = ++generation;
    try {
      if (force && token) {
        try {
          await request('/' + code, { method: 'PUT', token, data: { offer } });
          seenAnswer = null;
          void load();
          return;
        } catch (error) {
          if (error.status !== 404) throw error;
        }
      }
      const registration = await request('', { method: 'POST', data: { offer } });
      if (generation !== current) {
        void request('/' + registration.code, { method: 'DELETE', token: registration.token }).catch(() => {});
        return;
      }
      code = registration.code;
      token = registration.token;
      seenAnswer = null;
      codeLabel.hidden = false;
      codeLabel.textContent = 'Короткий код комнаты: ' + code;
      section.open = true;
      void load();
    } catch (error) {
      if (generation === current) {
        release();
        status.textContent = error.message || 'Не удалось добавить комнату в список.';
      }
    } finally { renewing = false; }
  }

  function release(keepalive = false) {
    generation++;
    renewing = false;
    const current = token;
    const path = '/' + code;
    code = undefined;
    token = undefined;
    seenAnswer = undefined;
    codeLabel.hidden = true;
    if (current) void request(path, { method: 'DELETE', token: current, keepalive }).then(load).catch(() => {});
    draw();
  }

  const roomPage = document.getElementById('room');
  function visit() {
    if (!roomPage.hidden || location.hash === '#room') void load();
    draw();
  }
  summary.addEventListener('click', () => { if (!section.open) void load(); });
  refresh.addEventListener('click', () => void load());
  shortForm.addEventListener('submit', (event) => {
    event.preventDefault();
    void connect(codeInput.value);
  });
  setInterval(() => {
    void pulse();
    if (section.open && !roomPage.hidden && !document.hidden) void load();
  }, REFRESH);
  window.addEventListener('hashchange', visit);
  window.addEventListener('pagehide', () => release(true));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) { visit(); void pulse(); } });
  if (!enabled()) section.hidden = true;
  else visit();
  return { host, release, draw, pause: () => { renewing = true; }, active: () => Boolean(token),
    submit: (roomCode, response) => request('/' + roomCode + '/answer', { method: 'POST', data: { answer: response } }) };
}
