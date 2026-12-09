import { setupFleetEditor, savedShips } from './fleet-editor.js';
import { setupRoomDirectory } from './room-directory.js';
import { setupNetworkWager } from './net-wager.js';
import { derivePassword, makePassword } from './credentials.js';
import { testMode } from './test-state.js';
import { recordGame } from './profile.js';
import { collectCandidates, decodeSignal, encodeSignal } from './lan.js';
import { CELLS, MAX_FLEET_SIZE, SIDE, legalFleet, newRound, randomShips } from './fleet.js';
import { read, save } from './storage.js';

const byId = (id) => document.getElementById(id);
const validCell = (cell) => Number.isInteger(cell) && cell >= 0 && cell < CELLS;
const hits = (shots) => shots.filter((shot) => shot.hit).length;

export function setupRoom() {
  const receive = byId('signal-receive');
  const input = byId('signal-in');
  const output = byId('signal-out');
  const status = byId('room-status');
  const leaveButton = byId('leave-room');
  const identity = read('player') ?? crypto.randomUUID();
  save('player', identity);
  let room = testMode ? null : read('room');
  const rebuildingFleet = Boolean(room?.game && !room.game.ready && !legalFleet(savedShips(room.game)));
  if (rebuildingFleet) {
    room.game.ships = randomShips(savedShips(room.game)?.map((ship) => ship.length)) ?? randomShips();
    room.game.fleet = room.game.ships.flat();
    save('room', room);
  }
  let peer, channel, exchange, timeout;
  let directory, listedJoin;
  let mode = '';
  let auth = null;
  let online = false;
  let busy = false;
  let peerWagers = false;
  let peerTransfers = false;
  let peerCards = false;
  let revealedFleet = null;
  let battleWager;
  let fleetRequested = false;
  const messageListeners = new Map();
  const connectionListeners = new Set();
  let lastConnection = '';
  let removal = null;
  let removalTimer;
  const removalChecks = [];

  function connection() {
    return { connected: online && channel?.readyState === 'open', id: room?.id, identity, starter: room?.starter, opponent: room?.opponent, wagers: peerWagers, transfers: peerTransfers, cards: peerCards, managed: room?.managed === true, moderating: Boolean(removal) };
  }

  function notifyConnection() {
    const next = connection();
    const key = JSON.stringify(next);
    if (key === lastConnection) return;
    lastConnection = key;
    for (const listener of connectionListeners) listener(next);
  }

  function persist() {
    save('room', room);
  }

  function say(message) {
    status.textContent = message;
  }

  function closePeer(keepListed = false) {
    if (!keepListed) directory?.release();
    clearTimeout(timeout);
    clearTimeout(removalTimer);
    removal = null;
    timeout = undefined;
    const previous = peer;
    peer = undefined;
    channel = undefined;
    auth = null;
    peerWagers = false;
    peerTransfers = false;
    peerCards = false;
    revealedFleet = null;
    fleetRequested = false;
    online = false;
    previous?.close();
  }

  function disconnected(current, message, allowReopen = true) {
    if (peer !== current) return;
    if (removal?.sent && room.starter === identity) {
      finishRemoval(true);
      return;
    }
    const reopen = allowReopen && directory?.active() && !online && room?.starter === identity && !room.opponent;
    if (reopen) directory.pause();
    closePeer(reopen);
    mode = '';
    busy = false;
    say(message);
    render();
    if (reopen) void invite(true, true);
  }

  function createPeer(keepListed = false) {
    closePeer(keepListed);
    const current = new RTCPeerConnection({ iceServers: [] });
    peer = current;
    current.addEventListener('connectionstatechange', () => {
      if (peer !== current) return;
      if (current.connectionState === 'failed' || current.connectionState === 'closed') {
        disconnected(current, 'Связь потеряна. Пригласите соперника снова, чтобы продолжить');
      }
      if (current.connectionState === 'disconnected' && !timeout) {
        timeout = setTimeout(() => {
          if (current.connectionState === 'disconnected') {
            disconnected(current, 'Соперник отключился. Комната и партия сохранены на этом устройстве');
          }
          timeout = undefined;
        }, 5000);
      }
    });
    return current;
  }

  function waitForConnection(current) {
    clearTimeout(timeout);
    timeout = setTimeout(() => {
      disconnected(current, 'Устройства не соединились. Проверьте локальную сеть и создайте новое приглашение');
    }, 35000);
  }

  function useChannel(current, dataChannel) {
    channel = dataChannel;
    channel.addEventListener('open', () => {
      if (peer !== current) return;
      clearTimeout(timeout);
      timeout = undefined;
      mode = '';
      if (auth?.role === 'guest') {
        send({ type: 'room-password', password: auth.password });
        auth.password = '';
      } else if (!auth || auth.verified) sendHello();
      if (auth && !online) waitForConnection(current);
      if (online) retryShot();
      else say('Проверяем подключение');
      render();
    });
    channel.addEventListener('close', () =>
      disconnected(current, 'Соперник отключился. Комната и партия сохранены на этом устройстве'));
    channel.addEventListener('message', ({ data }) => {
      if (peer !== current || typeof data !== 'string' || data.length > 1500) return;
      try {
        const message = JSON.parse(data);
        if (message && typeof message === 'object') handleMessage(message);
      } catch {
        // A malformed message cannot change the room.
      }
    });
  }

  function send(message) {
    if (channel?.readyState !== 'open') return false;
    channel.send(JSON.stringify({ room: room.id, round: room.game.round, ...message }));
    return true;
  }

  function sendHello() {
    send({
      type: 'hello', id: identity, starter: room.starter,
      ready: room.game.ready, rematch: room.game.rematch, wagers: 1, transfers: 1, cards: 1, management: room.managed ? 2 : undefined,
    });
  }

  async function checkPassword(current, message) {
    if (auth.checking || typeof message.password !== 'string' || message.password.length > 128) return;
    auth.checking = true;
    const { hash, salt } = room.password;
    let valid = false;
    try { valid = await derivePassword(message.password, salt) === hash; } catch {}
    if (peer !== current || !auth) return;
    if (valid) {
      auth.verified = true;
      sendHello();
      return;
    }
    send({ type: 'password-denied' });
    setTimeout(() => disconnected(current, 'Соперник ввел неверный пароль. Создайте новое приглашение'), 800);
  }

  function makeRoom(id, starter = '', label = '', password = null, managed = false) {
    return { id, starter, label, password, managed, locked: Boolean(password), opponent: '', game: newRound() };
  }

  async function invite(resume, advertise = false) {
    if (testMode || busy || online || (resume && (!room || (room.locked && !room.password) || (room.managed && room.starter !== identity)))) return;
    try {
      busy = true;
      output.value = '';
      mode = 'offer';
      input.value = '';
      say('Создаем приглашение');
      render();
      const passwordInput = byId('room-password');
      const phrase = passwordInput.value;
      passwordInput.value = '';
      const selectedRoom = resume ? room : makeRoom(crypto.randomUUID(), identity, byId('room-name').value.trim(),
        phrase ? await makePassword(phrase) : null, byId('room-managed').checked);
      const current = createPeer(advertise);
      if (selectedRoom.password) auth = { role: 'owner', verified: false, checking: false };
      exchange = crypto.randomUUID();
      useChannel(current, current.createDataChannel('parta'));
      const description = await collectCandidates(current, await current.createOffer());
      room = selectedRoom;
      persist();
      output.value = encodeSignal(description, room.id, exchange, {
        label: room.label || 'Морской бой', locked: Boolean(room.locked),
        managed: room.managed, manager: room.managed ? identity : undefined,
      });
      say('Передайте приглашение сопернику. Затем вставьте его ответ');
      void directory?.host(output.value, advertise);
    } catch (error) {
      closePeer();
      mode = '';
      say(error.message || 'Не удалось создать приглашение');
    } finally {
      busy = false;
      render();
    }
  }

  function showJoin(offer = '', shortCode) {
    if (testMode || busy || online) return;
    closePeer();
    mode = 'join';
    listedJoin = shortCode;
    output.value = '';
    input.value = offer;
    byId('join-password').value = '';
    byId('join-managed').checked = false;
    inspectInvitation();
    say('Вставьте приглашение, полученное от соперника');
    render();
    if (!shortCode) { input.focus(); return; }
    const invitation = decodeSignal(offer, 'offer');
    if (invitation.locked) {
      say('Введите пароль выбранной комнаты');
      byId('join-password').focus();
    } else if (invitation.managed) {
      say('Подтвердите правила выбранной комнаты');
      byId('join-managed').focus();
    } else receive.requestSubmit();
  }

  async function acceptAnswer(code) {
    const answer = decodeSignal(code, 'answer');
    if (answer.room !== room.id || answer.exchange !== exchange || answer.managed !== Boolean(room.managed)) {
      throw new Error('Ответ относится к другому приглашению');
    }
    const current = peer;
    await current.setRemoteDescription({ type: 'answer', sdp: answer.sdp });
    if (peer !== current) return;
    if (channel?.readyState !== 'open') waitForConnection(current);
    mode = '';
    if (!online) say('Соединяем устройства');
  }

  async function receiveListedAnswer(code) {
    if (mode !== 'offer' || !peer || busy) return false;
    busy = true;
    render();
    try { await acceptAnswer(code); }
    catch (error) { say(error.message || 'Не удалось принять ответ из списка'); }
    finally { busy = false; render(); }
    return true;
  }

  async function submit(event) {
    event.preventDefault();
    if (testMode || busy) return;
    const previousMode = mode;
    const previousRoom = room;
    busy = true;
    render();
    try {
      if (mode === 'join') {
        const invitation = decodeSignal(input.value, 'offer');
        const passwordInput = byId('join-password');
        if (invitation.managed && !byId('join-managed').checked) {
          throw new Error('Для входа подтвердите правила комнаты');
        }
        if (room?.id === invitation.room && (Boolean(room.managed) !== invitation.managed ||
            invitation.managed && room.starter !== invitation.manager)) {
          throw new Error('Правила приглашения не совпадают с сохраненной комнатой');
        }
        if (invitation.locked === true && !passwordInput.value) throw new Error('Введите пароль комнаты');
        if (room?.id === invitation.room && room.password) {
          throw new Error('Для этой защищенной комнаты приглашение создает ее владелец');
        }
        const current = createPeer();
        if (invitation.locked === true) auth = { role: 'guest', password: passwordInput.value };
        passwordInput.value = '';
        current.addEventListener('datachannel', ({ channel: offered }) => {
          if (peer === current && offered.label === 'parta') useChannel(current, offered);
        });
        await current.setRemoteDescription({ type: 'offer', sdp: invitation.sdp });
        const description = await collectCandidates(current, await current.createAnswer());
        if (room?.id !== invitation.room) room = makeRoom(invitation.room, invitation.manager, '', null, invitation.managed);
        room.label = invitation.label || room.label;
        room.locked = invitation.locked === true || Boolean(room.locked);
        output.value = encodeSignal(description, room.id, invitation.exchange, { managed: room.managed });
        mode = 'answer';
        if (listedJoin) {
          await directory.submit(listedJoin, output.value);
          if (peer === current && !online) {
            waitForConnection(current);
            say('Ответ передан. Соединяем устройства');
          }
        } else say('Передайте ответ сопернику. Комната откроется после подключения');
        persist();
      } else if (mode === 'offer' && peer) await acceptAnswer(input.value);
    } catch (error) {
      if (previousMode === 'join') {
        closePeer();
        room = previousRoom;
        mode = 'join';
        output.value = '';
      }
      say(error.message || 'Не удалось подключиться');
    } finally {
      busy = false;
      render();
    }
  }

  function handleHello(message) {
    if (online || typeof message.id !== 'string' || message.id === identity ||
        !/^[a-f0-9-]{36}$/.test(message.id)) return;
    if (message.management !== (room.managed ? 2 : undefined)) {
      disconnected(peer, 'Для управляемой комнаты обновите приложение на обоих устройствах', false);
      return;
    }
    if (room.managed && room.starter !== identity && message.id !== room.starter) {
      disconnected(peer, 'Устройства не согласовали правила комнаты');
      return;
    }
    if (room.opponent && room.opponent !== message.id) {
      send({ type: 'reserved' });
      disconnected(peer, 'Эта комната сохранена для предыдущего соперника');
      return;
    }
    const game = room.game;
    if (message.round === game.round + 1 && game.winner && game.rematch) {
      room.game = newRound(message.round, savedShips(room.game).map((ship) => ship.length));
    } else if (message.round !== game.round &&
        !(message.round === game.round - 1 && message.rematch && !game.winner)) {
      disconnected(peer, 'Устройства сохранили разные партии. Создайте новую комнату');
      return;
    }
    room.opponent = message.id;
    room.starter ||= message.starter || message.id;
    online = true;
    peerWagers = message.wagers === 1;
    peerTransfers = message.transfers === 1;
    peerCards = message.cards === 1;
    clearTimeout(timeout);
    timeout = undefined;
    if (message.round === room.game.round) {
      room.game.otherReady = message.ready === true;
      room.game.otherRematch = message.rematch === true;
    }
    persist();
    say('Соперник подключен по локальной сети');
    if (room.game.winner && room.game.rematch && room.game.otherRematch) switchRound();
    if (message.round < room.game.round && room.game.ready) send({ type: 'ready' });
    retryShot();
    render();
  }

  function myTurn(game) {
    if (!game.ready || !game.otherReady || game.winner) return false;
    const balance = game.outgoing.length - game.incoming.length;
    return balance === (room.starter === identity ? 0 : -1);
  }

  function retryShot() {
    const game = room.game;
    if (game.pending !== null) {
      send({ type: 'shot', cell: game.pending, sequence: game.outgoing.length });
    }
  }

  function handleShot(message) {
    const game = room.game;
    if (!validCell(message.cell) || !Number.isInteger(message.sequence) || message.sequence < 0) return;
    const previous = game.incoming[message.sequence];
    if (previous) {
      if (previous.cell === message.cell) send({ type: 'result', ...previous, sequence: message.sequence });
      return;
    }
    if (!battleWager?.allow() || !game.ready || !game.otherReady || game.winner || message.sequence !== game.incoming.length ||
        myTurn(game) || game.incoming.some(({ cell }) => cell === message.cell)) return;
    const hit = game.fleet.includes(message.cell);
    const shot = { cell: message.cell, hit, end: hit && hits(game.incoming) + 1 === game.fleet.length };
    game.incoming.push(shot);
    if (shot.end) {
      game.winner = room.opponent;
      void recordGame({ game: 'battle', result: 'loss', id: room.id + ':battle:' + game.round, ...battleWager?.finish('loss') });
    }
    persist();
    send({ type: 'result', ...shot, sequence: message.sequence });
  }

  function handleResult(message) {
    const game = room.game;
    if (game.pending === null || game.pending !== message.cell || message.sequence !== game.outgoing.length ||
        typeof message.hit !== 'boolean' || typeof message.end !== 'boolean') return;
    game.outgoing.push({ cell: message.cell, hit: message.hit, end: message.end });
    game.pending = null;
    if (message.end) {
      game.winner = identity;
      void recordGame({ game: 'battle', result: 'win', id: room.id + ':battle:' + game.round, ...battleWager?.finish('win') });
    }
    persist();
  }

  function switchRound() {
    revealedFleet = null;
    fleetRequested = false;
    room.game = newRound(room.game.round + 1, savedShips(room.game).map((ship) => ship.length));
    persist();
    send({ type: 'round' });
  }

  function resetRemoval(message) {
    clearTimeout(removalTimer);
    removal = null;
    say(message);
    render();
  }

  function beginRemoval(id) {
    removal = { id, sent: false };
    removalTimer = setTimeout(() => {
      resetRemoval('Исключение не подтверждено. Проверьте связь и версии приложения');
    }, 6500);
    render();
  }

  function finishRemoval(owner) {
    closePeer();
    room = owner ? makeRoom(crypto.randomUUID(), identity, room.label, room.password, room.managed) : null;
    persist();
    mode = '';
    busy = false;
    say(owner ? 'Участник исключен. Для другой игры создайте новое приглашение'
      : 'Создатель исключил вас из комнаты');
    render();
  }

  async function checkRemoval() {
    try { return (await Promise.all(removalChecks.map((check) => check()))).every(Boolean); } catch { return false; }
  }

  async function requestRemoval() {
    if (!online || room.starter !== identity || removal) return;
    if (!window.confirm('Исключить участника и завершить текущую комнату?')) return;
    const id = crypto.randomUUID();
    beginRemoval(id);
    if (!await checkRemoval()) {
      if (removal?.id === id) resetRemoval('Сначала завершите раунды со ставками');
      return;
    }
    if (removal?.id === id) send({ type: 'remove-check', id });
  }

  async function handleRemoval(message) {
    const { type, id } = message;
    if (typeof id !== 'string' || !/^[0-9a-f-]{36}$/.test(id)) return;
    if (type === 'remove-check' && room.starter === room.opponent && !removal) {
      beginRemoval(id);
      const accepted = await checkRemoval();
      if (removal?.id !== id) return;
      send({ type: 'remove-reply', id, accepted });
      if (!accepted) resetRemoval('Сначала завершите раунды со ставками');
    } else if (type === 'remove-reply' && room.starter === identity && removal?.id === id) {
      if (message.accepted !== true || !await checkRemoval()) {
        if (removal?.id === id) resetRemoval('Сначала завершите раунды со ставками');
        return;
      }
      if (removal?.id !== id) return;
      if (!send({ type: 'remove-final', id })) {
        resetRemoval('Связь потеряна. Исключение не подтверждено');
        return;
      }
      removal.sent = true;
      clearTimeout(removalTimer);
      removalTimer = setTimeout(() => finishRemoval(true), 500);
    } else if (type === 'remove-final' && room.starter === room.opponent && removal?.id === id) {
      finishRemoval(false);
    }
  }

  function handleMessage(message) {
    if (message.room !== room?.id) return;
    if (!online && auth?.role === 'owner' && !auth.verified) {
      if (message.type === 'room-password') void checkPassword(peer, message);
      return;
    }
    if (!online && auth?.role === 'guest' && message.type === 'password-denied') {
      disconnected(peer, 'Неверный пароль комнаты. Попросите новое приглашение');
      return;
    }
    if (message.type === 'hello') {
      if (!online && auth?.role === 'guest') sendHello();
      handleHello(message);
      return;
    }
    if (message.type === 'reserved') {
      disconnected(peer, 'Эта комната сохранена для предыдущего соперника');
      return;
    }
    if (!online) return;
    if (room.managed && message.round === room.game.round && message.type === 'managed-fleet-request' &&
        room.starter === room.opponent && room.game.ready) {
      send({ type: 'managed-fleet', cells: room.game.fleet });
      say('Ваш флот показан создателю по правилам комнаты');
      return;
    }
    if (room.managed && message.round === room.game.round && message.type === 'managed-fleet' &&
        room.starter === identity && fleetRequested && Array.isArray(message.cells) &&
        message.cells.length >= 1 && message.cells.length <= MAX_FLEET_SIZE && message.cells.every(validCell) &&
        new Set(message.cells).size === message.cells.length) {
      fleetRequested = false;
      revealedFleet = message.cells;
      say('Флот участника показан по правилам комнаты');
      renderBattle();
      return;
    }
    if (['remove-check', 'remove-reply', 'remove-final'].includes(message.type)) {
      void handleRemoval(message);
      return;
    }
    if (message.type === 'room-data') {
      messageListeners.get(message.topic)?.(message.payload, connection());
      return;
    }
    const game = room.game;
    if (message.type === 'round' && message.round === game.round + 1 && game.winner && game.rematch) {
      switchRound();
    }
    if (message.round !== room.game.round) return;
    if (message.type === 'ready') {
      game.otherReady = true;
      persist();
    } else if (message.type === 'shot') {
      handleShot(message);
    } else if (message.type === 'result') {
      handleResult(message);
    } else if (message.type === 'rematch' && game.winner) {
      game.otherRematch = true;
      persist();
      if (game.rematch) switchRound();
    }
    render();
  }

  function fire(cell) {
    const game = room.game;
    if (!online || !battleWager?.allow() || !myTurn(game) || game.pending !== null ||
        game.outgoing.some((shot) => shot.cell === cell)) return;
    game.pending = cell;
    persist();
    retryShot();
    render();
  }

  function grid(id, attack) {
    const field = byId(id);
    return Array.from({ length: CELLS }, (_, index) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      if (attack) {
        cell.addEventListener('click', () => fire(index));
      }
      cell.className = 'cell';
      field.append(cell);
      return cell;
    });
  }

  const ownCells = grid('own-fleet', false);
  const targetCells = grid('enemy-fleet', true);
  const fleetEditor = setupFleetEditor(byId('own-fleet'), {
    read: () => savedShips(room?.game),
    active: () => Boolean(room?.opponent && room.game && !room.game.ready),
    write: (ships) => {
      room.game.ships = ships;
      room.game.fleet = ships.flat();
      persist();
      renderBattle();
    },
  });

  function renderGrid(cells, shots, fleet, canFire) {
    const played = new Map(shots.map((shot) => [shot.cell, shot]));
    cells.forEach((cell, index) => {
      const shot = played.get(index);
      const ship = fleet.includes(index);
      cell.classList.toggle('ship', ship);
      cell.classList.toggle('hit', shot?.hit === true);
      cell.classList.toggle('miss', shot?.hit === false);
      cell.textContent = shot ? (shot.hit ? '×' : '·') : '';
      if (cell instanceof HTMLButtonElement) cell.disabled = !canFire || Boolean(shot);
      const location = String.fromCharCode(1040 + index % SIDE) + (1 + Math.floor(index / SIDE));
      const label = shot ? (shot.hit ? 'попадание' : 'мимо') : ship ? 'корабль' : '';
      cell.setAttribute('aria-label', label ? location + ': ' + label : location);
    });
  }

  function renderBattle() {
    battleWager?.render();
    const game = room?.game;
    byId('battle').hidden = !game || !room.opponent;
    if (byId('battle').hidden) return;
    let message = 'Проверьте расположение флота и подтвердите готовность';
    if (game.winner) message = game.winner === identity ? 'Победа!' : 'Ваш флот потоплен';
    else if (!online) message = 'Партия на паузе. Подключите соперника снова';
    else if (game.ready && !game.otherReady) message = 'Ждем готовности соперника';
    else if (game.pending !== null) message = 'Ждем результат выстрела';
    else if (game.ready) message = myTurn(game) ? 'Ваш ход' : 'Ход соперника';
    byId('battle-status').textContent = message;
    byId('shuffle').hidden = game.ready;
    byId('ready').hidden = game.ready;
    byId('ready').disabled = !online;
    byId('rematch').hidden = !game.winner;
    byId('rematch').disabled = !online || game.rematch || battleWager?.blocking();
    byId('rematch').textContent = game.rematch ? 'Ждем соперника' : 'Сыграть еще';
    renderGrid(ownCells, game.incoming, game.fleet, !game.ready);
    fleetEditor.sync();
    renderGrid(targetCells, game.outgoing, revealedFleet ?? [], online && battleWager?.allow() && myTurn(game) && game.pending === null);
  }

  function inspectInvitation() {
    let invitation;
    try { if (mode === 'join') invitation = decodeSignal(input.value, 'offer'); } catch {}
    const locked = invitation?.locked === true;
    const managed = invitation?.managed === true;
    byId('join-managed-wrap').hidden = !managed;
    byId('join-managed').disabled = !managed;
    byId('join-managed').required = managed;
    byId('join-password-wrap').hidden = !locked;
    byId('join-password').disabled = !locked;
    byId('join-password').required = locked;
  }

  function render() {
    byId('room-title').textContent = room?.label || 'Комната';
    byId('room-create-form').hidden = mode !== 'create';
    inspectInvitation();
    byId('create-room').hidden = online;
    byId('room-kazik').hidden = !online;
    leaveButton.hidden = !peer;
    leaveButton.disabled = busy || Boolean(removal);
    byId('remove-guest').hidden = !online || room?.starter !== identity;
    byId('remove-guest').disabled = Boolean(removal);
    notifyConnection();
    byId('join-room').hidden = online;
    byId('create-room').disabled = testMode || busy || !window.RTCPeerConnection;
    byId('join-room').disabled = byId('create-room').disabled;
    byId('resume-room').hidden = online || !room || (room.locked && !room.password) || (room.managed && room.starter !== identity);
    byId('resume-room').disabled = byId('create-room').disabled;
    receive.hidden = !['offer', 'join'].includes(mode);
    byId('signal-send').hidden = !output.value || !['offer', 'answer'].includes(mode);
    byId('signal-output-label').textContent = mode === 'answer' ? 'Ответ для соперника' : 'Приглашение для соперника';
    byId('signal-input-label').textContent = mode === 'offer' ? 'Ответ соперника' : 'Приглашение от соперника';
    byId('submit-code').textContent = mode === 'offer' ? 'Принять ответ' : listedJoin ? 'Войти в комнату' : 'Создать ответ';
    byId('submit-code').disabled = busy;
    renderBattle();
    directory?.draw();
  }

  directory = setupRoomDirectory({ enabled: () => !testMode, mayJoin: () => !testMode && !busy && !online && Boolean(window.RTCPeerConnection),
    fill: showJoin, answer: receiveListedAnswer, occupied: () => online });

  byId('create-room').addEventListener('click', () => {
    closePeer();
    mode = 'create';
    say('Придумайте название. Пароль нужен только для закрытой комнаты');
    render();
    byId('room-name').focus();
  });
  byId('room-create-form').addEventListener('submit', (event) => {
    event.preventDefault();
    void invite(false);
  });
  input.addEventListener('input', () => {
    listedJoin = undefined;
    byId('join-managed').checked = false;
    inspectInvitation();
  });
  byId('resume-room').addEventListener('click', () => invite(true));
  byId('join-room').addEventListener('click', () => showJoin());
  leaveButton.addEventListener('click', () => {
    if (!peer || busy || removal) return;
    closePeer();
    mode = '';
    listedJoin = undefined;
    exchange = undefined;
    input.value = '';
    output.value = '';
    say('Вы вышли из комнаты. Партия сохранена на этом устройстве');
    render();
    const resume = byId('resume-room');
    (resume.hidden ? byId('create-room') : resume).focus();
  });
  byId('remove-guest').addEventListener('click', () => void requestRemoval());
  receive.addEventListener('submit', submit);
  byId('copy-code').addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(output.value);
      say('Код скопирован');
    } catch {
      output.focus();
      output.select();
      say('Скопируйте выделенный код');
    }
  });
  byId('save-code').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([output.value], { type: 'text/plain' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = mode === 'answer' ? 'parta-answer.txt' : 'parta-invitation.txt';
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  byId('load-code').addEventListener('change', async ({ target }) => {
    const file = target.files[0];
    target.value = '';
    if (!file) return;
    if (file.size > 64000) { say('Файл подключения слишком большой'); return; }
    try { input.value = await file.text(); listedJoin = undefined; byId('join-managed').checked = false; inspectInvitation(); }
    catch { say('Файл подключения не удалось прочитать'); }
  });
  byId('shuffle').addEventListener('click', () => {
    if (room.game.ready) return;
    room.game.ships = randomShips(savedShips(room.game).map((ship) => ship.length)) ?? randomShips();
    room.game.fleet = room.game.ships.flat();
    persist();
    renderBattle();
  });
  byId('ready').addEventListener('click', () => {
    if (!online || room.game.ready || !legalFleet(savedShips(room.game))) return;
    room.game.ready = true;
    persist();
    send({ type: 'ready' });
    renderBattle();
  });
  byId('rematch').addEventListener('click', () => {
    if (!online || battleWager?.blocking()) return;
    room.game.rematch = true;
    persist();
    send({ type: 'rematch' });
    if (room.game.otherRematch) switchRound();
    renderBattle();
  });

  if (testMode) say('Сетевые комнаты доступны в обычном режиме');
  else if (!window.RTCPeerConnection) say('Этот браузер не поддерживает прямое подключение');
  else if (rebuildingFleet) say('Сохраненный флот переставлен по правилу пустой клетки. Проверьте расстановку перед боем');
  else if (room) say('Сохраненная комната доступна на этом устройстве');
  render();
  const api = {
    connection,
    requestFleet() {
      if (!connection().connected || !room.managed || room.starter !== identity || !room.game.otherReady) return false;
      fleetRequested = send({ type: 'managed-fleet-request' });
      return fleetRequested;
    },
    onRemovalCheck(check) { removalChecks.push(check); },
    onConnection(listener) {
      connectionListeners.add(listener);
      listener(connection());
    },
    onMessage(topic, listener) { messageListeners.set(topic, listener); },
    send(topic, payload) {
      return connection().connected && send({ type: 'room-data', topic, payload });
    },
  };
  battleWager = setupNetworkWager(api, 'battle', () => ({
    round: room?.game.round,
    started: Boolean(room?.game.outgoing.length || room?.game.incoming.length || room?.game.pending != null),
    visible: Boolean(room?.opponent),
  }), renderBattle);
  return api;
}
