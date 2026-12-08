import { setupNetworkWager } from './net-wager.js';
import { read, save } from './storage.js';

export function setupBoardLink(room, game, { replay, update }) {
  let connection = {};
  let match = { round: 1, moves: [], again: false };
  let opponentAgain = false;
  let enabled = false;
  const topic = 'board:' + game;
  const key = () => topic + ':' + connection.id;

  const wager = setupNetworkWager(room, game, () => ({
    round: match.round, started: Boolean(match.moves.length), visible: enabled,
  }), update);

  function persist() { save(key(), match); }
  function render() { wager.render(); update(); }

  function publish() {
    room.send(topic, { round: match.round, count: match.moves.length, tail: match.moves.slice(-8), again: match.again });
  }

  function switchRound(notify = true) {
    match = { round: match.round + 1, moves: [], again: false };
    opponentAgain = false;
    persist();
    if (enabled) replay(match.moves);
    if (notify) publish();
  }

  room.onConnection((next) => {
    if (next.id !== connection.id) {
      match = next.id ? (read(topic + ':' + next.id) ?? { round: 1, moves: [], again: false })
        : { round: 1, moves: [], again: false };
      opponentAgain = false;
    }
    connection = next;
    if (enabled) replay(match.moves);
    wager.sync();
    if (next.connected) publish();
    render();
  });

  room.onMessage(topic, (message) => {
    if (!message || !Number.isInteger(message.count) || message.count < 0 ||
        !Array.isArray(message.tail) || message.tail.length > 8 || message.tail.length > message.count) return;
    if (message.round === match.round + 1 && match.again) switchRound(false);
    if (message.round !== match.round) return;
    opponentAgain = message.again === true;
    if (message.count > match.moves.length) {
      if (message.count !== match.moves.length + 1 || !message.tail.length ||
          message.tail.some((move) => typeof move !== 'string' || move.length > 40)) return;
      const incoming = message.tail.at(-1);
      const hostTurn = match.moves.length % 2 === 0;
      if (hostTurn === (connection.starter === connection.identity)) return;
      const moves = [...match.moves, incoming];
      if (!wager.allow() || !replay(moves, !enabled)) return;
      match.moves = moves;
      persist();
    }
    if (match.again && opponentAgain) switchRound();
    render();
  });

  return {
    mode(value) {
      enabled = value;
      if (enabled) {
        replay(match.moves);
        if (connection.connected) publish();
      }
      render();
    },
    myTurn() {
      return Boolean(wager.allow() && connection.connected && (match.moves.length % 2 === 0) === (connection.starter === connection.identity));
    },
    connected() { return Boolean(connection.connected); },
    isHost() { return connection.starter === connection.identity; },
    roundId() { return key() + ':' + match.round; },
    nextRequested() { return match.again; },
    mayRestart() { return !wager.blocking(); },
    settle(result) { return wager.finish(result); },
    newGame() {
      if (!connection.connected || wager.blocking()) return;
      match.again = true;
      persist();
      if (opponentAgain) switchRound();
      else publish();
      render();
    },
    turn(move) {
      if (!this.myTurn()) return false;
      const moves = [...match.moves, move];
      if (!replay(moves)) return false;
      match.moves = moves;
      persist();
      publish();
      render();
      return true;
    },
  };
}
