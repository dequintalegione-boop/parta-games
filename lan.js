const PREFIX = 'parta1:';
const ICE_TIMEOUT = 8000;

export function decodeSignal(code, type) {
  try {
    const input = code.trim();
    if (!input.startsWith(PREFIX) || input.length > 64000) throw new Error();
    const signal = JSON.parse(atob(input.slice(PREFIX.length)));
    const validId = (id) => typeof id === 'string' && /^[a-f0-9-]{36}$/.test(id);
    if (signal.type !== type || !validId(signal.room) || !validId(signal.exchange) ||
        typeof signal.sdp !== 'string' || !signal.sdp.startsWith('v=0')) throw new Error();
    if (signal.label !== undefined) {
      signal.label = decodeURIComponent(signal.label);
      if (signal.label.length > 40) throw new Error();
    }
    return signal;
  } catch {
    throw new Error(type === 'offer' ? 'Проверьте код приглашения.' : 'Проверьте код ответа.');
  }
}

export function encodeSignal(description, room, exchange, metadata) {
  const { type, sdp } = description;
  const details = metadata ? { label: encodeURIComponent(metadata.label), locked: metadata.locked } : {};
  return PREFIX + btoa(JSON.stringify({ type, sdp, room, exchange, ...details }));
}

export async function collectCandidates(peer, description) {
  await peer.setLocalDescription(description);
  if (peer.iceGatheringState !== 'complete') {
    await new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timer);
        peer.removeEventListener('icegatheringstatechange', check);
        resolve();
      };
      const check = () => {
        if (peer.iceGatheringState === 'complete' || peer.signalingState === 'closed') finish();
      };
      const timer = setTimeout(finish, ICE_TIMEOUT);
      peer.addEventListener('icegatheringstatechange', check);
      check();
    });
  }
  const local = peer.localDescription;
  if (!local?.sdp.includes('a=candidate:')) {
    throw new Error('Браузер не нашёл доступный сетевой интерфейс. Проверьте подключение к локальной сети.');
  }
  return local;
}
