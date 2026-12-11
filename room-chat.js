import { read, save } from './storage.js';

const MAX_LENGTH = 160;
const MAX_NAME = 32;
const MAX_MESSAGES = 50;
const time = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });
const nameOf = (value) => typeof value === 'string' && value.length <= MAX_NAME
  ? value.replace(/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/g, '').trim().replace(/\s+/gu, ' ') : '';

export function setupChat(room) {
  const byId = (id) => document.getElementById(id);
  const widget = byId('chat-widget');
  const panel = byId('chat-panel');
  const toggle = byId('chat-toggle');
  const badge = byId('chat-unread');
  const participants = byId('room-participants');
  const form = panel.querySelector('form');
  const input = form.elements[0];
  const list = panel.querySelector('.chat-log');
  const status = panel.querySelector('.chat-status');
  const nameForm = byId('player-name-form');
  const nameInput = nameForm.elements.displayName;
  const nameStatus = byId('player-name-status');
  let active, connected = false, unread = 0, peer = '';
  let messages = [];
  let own = nameOf(read('player-name'));
  nameInput.value = own;

  const key = () => 'chat:' + active;
  const peerName = () => peer || 'Соперник';

  function persist() { if (active) save(key(), { messages, unread }); }

  function scroll() { list.scrollTop = list.scrollHeight; }

  function updateBadge() {
    badge.hidden = !unread;
    badge.textContent = unread;
    toggle.toggleAttribute('data-unread', Boolean(unread));
    toggle.setAttribute('aria-label', unread ? 'Чат комнаты, непрочитанных: ' + unread : 'Чат комнаты');
  }

  function setStatus(message = '') {
    status.hidden = !message;
    status.textContent = message;
  }

  function showPeople() {
    participants.hidden = !connected;
    participants.textContent = 'Участники: ' + (own || 'Вы') + ' и ' + peerName();
    byId('chat-peer').textContent = 'Собеседник: ' + peerName();
  }

  function markRead() {
    if (!unread || panel.hidden || document.hidden) return;
    unread = 0;
    persist();
    updateBadge();
  }

  function showPanel(open, restoreFocus = false) {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      markRead();
      scroll();
      byId('chat-heading').focus({ preventScroll: true });
    } else if (restoreFocus && connected) toggle.focus();
  }

  function renderMessage({ text, own: mine, timestamp, author }) {
    const item = document.createElement('li');
    if (mine) item.className = 'chat-own';
    const name = document.createElement('strong');
    name.textContent = nameOf(author) || (mine ? 'Вы' : 'Соперник');
    const when = document.createElement('time');
    when.textContent = time.format(timestamp);
    const message = document.createElement('p');
    message.textContent = text;
    item.append(name, when, message);
    return item;
  }

  function add(text, mine) {
    const message = { text, own: mine, timestamp: Date.now(), author: mine ? own : peer };
    messages.push(message);
    if (messages.length > MAX_MESSAGES) {
      messages.shift();
      list.firstElementChild?.remove();
    }
    if (!mine && (panel.hidden || document.hidden)) unread = Math.min(MAX_MESSAGES, unread + 1);
    persist();
    list.append(renderMessage(message));
    byId('chat-empty').hidden = true;
    updateBadge();
    scroll();
  }

  room.onConnection((link) => {
    const entering = link.connected && (!connected || active !== link.id);
    if (active !== link.id) {
      active = link.id;
      peer = '';
      const history = active ? read(key()) : null;
      const saved = Array.isArray(history) ? history : history?.messages;
      messages = Array.isArray(saved) ? saved : [];
      unread = Number.isInteger(history?.unread) ? Math.min(messages.length, Math.max(0, history.unread)) : 0;
      list.replaceChildren(...messages.map(renderMessage));
      byId('chat-empty').hidden = Boolean(messages.length);
      showPanel(false);
      updateBadge();
    }
    connected = Boolean(link.connected);
    widget.hidden = !connected;
    if (!connected) showPanel(false);
    if (entering) {
      setStatus();
      room.send('chat-name', own);
    }
    showPeople();
  });

  room.onMessage('chat-name', (value, source) => {
    if (!connected || source.id !== active || typeof value !== 'string' || value.length > MAX_NAME) return;
    peer = nameOf(value);
    showPeople();
  });

  room.onMessage('chat', (text, source) => {
    if (!connected || source.id !== active || typeof text !== 'string' || text.length > MAX_LENGTH || !text.trim()) return;
    add(text.trim(), false);
  });

  nameForm.addEventListener('submit', (event) => {
    event.preventDefault();
    own = nameOf(nameInput.value);
    nameInput.value = own;
    save('player-name', own);
    if (connected) room.send('chat-name', own);
    showPeople();
    nameStatus.hidden = false;
    nameStatus.textContent = read('player-name') !== own ? 'Имя используется в этой вкладке'
      : own ? 'Имя сохранено' : 'Имя сброшено';
  });
  window.addEventListener('storage', () => {
    const next = nameOf(read('player-name'));
    if (next === own) return;
    own = next;
    if (document.activeElement !== nameInput) nameInput.value = own;
    if (connected) room.send('chat-name', own);
    showPeople();
  });

  toggle.addEventListener('click', () => { if (connected) showPanel(panel.hidden); });
  byId('chat-close').addEventListener('click', () => showPanel(false, true));
  widget.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && panel.hidden) return;
    event.stopPropagation();
    if (event.key === 'Escape') {
      event.preventDefault();
      showPanel(false, true);
    }
  });
  document.addEventListener('visibilitychange', markRead);
  window.addEventListener('hashchange', () => showPanel(false));
  document.addEventListener('fullscreenchange', () => {
    (document.fullscreenElement ?? document.body).append(widget);
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim().slice(0, MAX_LENGTH);
    if (!text || !connected) return;
    try {
      if (!room.send('chat', text)) throw new Error();
    } catch { setStatus('Соединение прервано. Сообщение не отправлено'); return; }
    setStatus();
    add(text, true);
    input.value = '';
    input.focus();
  });
}
