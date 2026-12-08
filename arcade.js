import { difficulty, computerChallenge, scoreResult } from './difficulty.js';
import { setupLocalWager } from './local-wager.js';
import { recordGame } from './profile.js';
import { read, save } from './storage.js';

const STEP = 1 / 120;

export function setupArcade(id, { create, step, paint, scoreLabel, goal, target, keys, touch, computer }) {
  const page = document.getElementById(id);
  const canvas = page.querySelector('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const score = page.querySelector('.arcade-score');
  const status = page.querySelector('.arcade-status');
  const start = page.querySelector('.arcade-start');
  const pause = page.querySelector('.arcade-pause');
  const held = new Map();
  const pressed = new Set();
  const input = {
    has: (action) => [...held.values()].includes(action),
    pressed: (action) => pressed.has(action),
  };
  const settings = difficulty(id, start);
  const challenge = computerChallenge(settings.select.parentElement);
  let rival;
  let strength = settings.level();
  let best = read(id + '-best') ?? 0;
  let game = create(strength);
  let state = 'idle';
  let request = 0;
  let lastFrame, accumulator;
  const wager = setupLocalWager(id, { start: begin, goal });
  const stateText = {
    idle: 'Готово к старту.',
    running: 'Игра идёт.',
    paused: 'Пауза.',
    over: 'Игра окончена.',
  };

  function draw() {
    paint(ctx, game);
    const line = scoreLabel + ': ' + game.score + ' · Рекорд: ' + Math.max(best, game.score) + (game.level ? ' · Уровень ' + game.level : '');
    const combined = line + (rival ? ' · Компьютер: ' + rival.game.score : '');
    if (score.textContent !== combined) score.textContent = combined;
  }

  function showState() {
    status.textContent = stateText[state] + (state === 'over' && rival ?
      ' ' + scoreResult(game.score, rival.game.score) : '');
    start.textContent = state === 'idle' ? 'Начать' : 'Новая игра';
    pause.disabled = state !== 'running' && state !== 'paused';
    pause.textContent = state === 'paused' ? 'Продолжить' : 'Пауза';
  }

  function resume() {
    lastFrame = 0;
    accumulator = 0;
    state = 'running';
    showState();
    request = requestAnimationFrame(frame);
  }

  function begin() {
    cancelAnimationFrame(request);
    held.clear();
    pressed.clear();
    strength = settings.level();
    game = create(strength);
    rival = challenge.checked ? { game: structuredClone(game), alive: true } : null;
    canvas.focus({ preventScroll: true });
    draw();
    resume();
  }

  function finish() {
    state = 'over';
    held.clear();
    pressed.clear();
    if (game.score > best) {
      best = game.score;
      save(id + '-best', best);
    }
    const stake = wager.finish(game.score >= target ? 'win' : 'loss');
    void recordGame({ game: id, result: 'end', detail: game.score, ...stake });
    showState();
  }

  function frame(now) {
    if (state !== 'running') return;
    if (lastFrame) accumulator += Math.min((now - lastFrame) / 1000, 0.06);
    lastFrame = now;
    while (accumulator >= STEP) {
      accumulator -= STEP;
      const alive = step(game, input, STEP);
      if (rival?.alive) {
        const action = computer(rival.game, strength);
        rival.alive = step(rival.game, {
          has: (name) => action === name,
          pressed: (name) => action === name,
        }, STEP);
      }
      pressed.clear();
      if (!alive) {
        finish();
        draw();
        return;
      }
    }
    draw();
    request = requestAnimationFrame(frame);
  }

  function suspend() {
    if (state !== 'running') return;
    cancelAnimationFrame(request);
    state = 'paused';
    held.clear();
    pressed.clear();
    showState();
  }

  function command(action, startIfIdle = true) {
    if (state === 'idle' && startIfIdle) begin();
    if (state === 'running') pressed.add(action);
  }

  function bindPointer(element, actionForEvent) {
    element.addEventListener('pointerdown', (event) => {
      if (event.button !== 0) return;
      const action = actionForEvent(event);
      event.preventDefault();
      canvas.focus({ preventScroll: true });
      element.setPointerCapture(event.pointerId);
      command(action);
      if (state === 'running') held.set(event.pointerId, action);
    });
    for (const name of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      element.addEventListener(name, ({ pointerId }) => held.delete(pointerId));
    }
  }

  for (const button of page.querySelectorAll('[data-arcade-action]')) {
    const action = button.dataset.arcadeAction;
    bindPointer(button, () => action);
    button.addEventListener('click', (event) => { if (!event.detail) command(action); });
  }

  bindPointer(canvas, (event) => {
    const bounds = canvas.getBoundingClientRect();
    return touch((event.clientX - bounds.left) / bounds.width);
  });

  window.addEventListener('keydown', (event) => {
    if (page.hidden || event.altKey || event.ctrlKey || event.metaKey ||
        event.target.closest('input, textarea, select, dialog')) return;
    const action = keys[event.key];
    if (!action || (event.key === ' ' && event.target.closest('button, a, summary'))) return;
    event.preventDefault();
    if (event.repeat) return;
    command(action);
    if (state === 'running') held.set(event.code, action);
  });
  window.addEventListener('keyup', (event) => held.delete(event.code));
  window.addEventListener('blur', () => held.clear());
  window.addEventListener('hashchange', () => { if (location.hash !== '#' + id) suspend(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden) suspend(); });
  start.addEventListener('click', () => { wager.forfeit(); begin(); });
  pause.addEventListener('click', () => {
    if (state === 'paused') {
      canvas.focus({ preventScroll: true });
      resume();
    } else suspend();
  });
  draw();
  showState();
}
