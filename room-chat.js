import { read, save } from './storage.js';

const MAX_LENGTH = 160;
const MAX_MESSAGES = 50;
const time = new Intl.DateTimeFormat('ru-RU', { hour: '2-digit', minute: '2-digit' });

export function setupChat(room) {
  const panel = document.getElementById('chat-template').content.firstElementChild.cloneNode(true);
  const form = panel.querySelector('form');
  const input = form.elements[0];
  const button = form.elements[1];
  const list = panel.querySelector('.chat-log');
  const status = panel.querySelector('.chat-status');
  let active;
  let messages = [];

  function place() {
    const target = location.hash === '#kazik' ? 'chat-kazik' : 'chat-room';
    document.getElementById(target).append(panel);
  }

  function renderMessage({ text, own, timestamp }) {
    const item = document.createElement('li');
    if (own) item.className = 'chat-own';
    const author = document.createElement('strong');
    author.textContent = own ? 'Вы' : 'Соперник';
    const when = document.createElement('time');
    when.textContent = time.format(timestamp);
    const message = document.createElement('p');
    message.textContent = text;
    item.append(author, when, message);
    return item;
  }

  function add(text, own) {
    const message = { text, own, timestamp: Date.now() };
    messages.push(message);
    if (messages.length > MAX_MESSAGES) {
      messages.shift();
      list.firstElementChild?.remove();
    }
    save('chat:' + active, messages);
    list.append(renderMessage(message));
    list.scrollTop = list.scrollHeight;
  }

  room.onConnection(({ id, connected }) => {
    if (active !== id) {
      active = id;
      messages = active ? (read('chat:' + active) ?? []) : [];
      list.replaceChildren(...messages.map(renderMessage));
      list.scrollTop = list.scrollHeight;
    }
    panel.hidden = !connected && !messages.length;
    button.disabled = !connected;
    input.disabled = !connected;
    status.textContent = connected ? '' : 'Подключите соперника, чтобы продолжить переписку.';
  });

  room.onMessage('chat', (text) => {
    if (typeof text !== 'string' || text.length > MAX_LENGTH || !text.trim()) return;
    add(text.trim(), false);
  });

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    const text = input.value.trim().slice(0, MAX_LENGTH);
    if (!text) return;
    if (!room.send('chat', text)) {
      status.textContent = 'Соединение прервано. Сообщение не отправлено.';
      return;
    }
    add(text, true);
    input.value = '';
    input.focus();
  });
  window.addEventListener('hashchange', place);
  place();
}
