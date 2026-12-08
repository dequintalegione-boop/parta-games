import { recordGame } from './profile.js';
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

  function recordOutcome(outcome) {
    if (typeof outcome !== 'string' || match.finished || !connection.id) return;
    const side = connection.starter === connection.identity ? 'host' : 'guest';
    const result = outcome === 'draw' ? 'draw' : outcome === side ? 'win' : 'loss';
    const stake = wager.finish(result);
    match.finished = true;
    persist();
    void recordGame({ game, result, id: key() + ':' + match.round, ...stake });
  }

  function apply(moves) {
    const outcome = replay(moves, !enabled);
    if (!outcome) return false;
    match.moves = moves;
    persist();
    recordOutcome(outcome);
    return true;
  }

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
    if (enabled || (next.id && match.moves.length && !match.finished)) {
      recordOutcome(replay(match.moves, !enabled));
    }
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
      if (match.finished || !wager.allow() || !apply(moves)) return;
    }
    if (match.again && opponentAgain) switchRound();
    render();
  });

  return {
    mode(value) {
      enabled = value;
      if (enabled) {
        recordOutcome(replay(match.moves));
        if (connection.connected) publish();
      }
      render();
    },
    myTurn() {
      return Boolean(!match.finished && wager.allow() && connection.connected && (match.moves.length % 2 === 0) === (connection.starter === connection.identity));
    },
    connected() { return Boolean(connection.connected); },
    nextRequested() { return match.again; },
    mayRestart() { return !wager.blocking(); },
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
      if (!apply(moves)) return false;
      publish();
      render();
      return true;
    },
  };
}
