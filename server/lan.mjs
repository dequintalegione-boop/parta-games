import { createReadStream } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer as httpServer } from 'node:http';
import { createServer as httpsServer } from 'node:https';
import { randomBytes, randomInt } from 'node:crypto';
import { extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { decodeSignal } from '../lan.js';

const { values } = parseArgs({ options: {
  host: { type: 'string' }, port: { type: 'string' }, cert: { type: 'string' }, key: { type: 'string' },
  'behind-https-proxy': { type: 'boolean' },
} });
const tls = Boolean(values.cert && values.key);
if (Boolean(values.cert) !== Boolean(values.key)) throw new Error('Укажите оба параметра: --cert и --key.');
const host = values.host ?? (tls ? '0.0.0.0' : '127.0.0.1');
const port = Number(values.port ?? (tls ? 8443 : 3000));
if (!tls && !values['behind-https-proxy'] && !['127.0.0.1', '::1', 'localhost'].includes(host)) {
  throw new Error('Для доступа из локальной сети нужны --cert и --key.');
}
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Некорректный порт.');

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const API = '/__parta/rooms';
const LIFETIME = 120_000;
const JOIN_WINDOW = 45_000;
const MAX_ROOMS = 250;
const CODE_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
const rooms = new Map();
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.webmanifest': 'application/manifest+json',
  '.png': 'image/png', '.webp': 'image/webp',
};
const statusError = (status, message) => Object.assign(new Error(message), { status });
const hostToken = () => randomBytes(32).toString('base64url');

function json(response, status, body) {
  response.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff' });
  response.end(JSON.stringify(body));
}

function clock() {
  const now = Date.now();
  for (const [code, room] of rooms) {
    if (room.expires <= now) rooms.delete(code);
    else if (room.state === 'connecting' && room.answerUntil <= now) rooms.delete(code);
  }
  return now;
}

function codeForRoom() {
  let code;
  do code = Array.from({ length: 6 }, () => CODE_ALPHABET[randomInt(CODE_ALPHABET.length)]).join('');
  while (rooms.has(code));
  return code;
}

function summary(room) {
  return { code: room.code, label: room.label, locked: room.locked, state: room.state };
}

async function body(request) {
  if (!/^application\/json(?:;|$)/i.test(request.headers['content-type'] ?? '')) {
    throw statusError(415, 'Ожидается JSON.');
  }
  if (Number(request.headers['content-length']) > 70_000) {
    request.resume();
    throw statusError(413, 'Код комнаты слишком большой.');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > 70_000) {
      // Drain the remainder without retaining it so the connection can receive the error response.
      continue;
    }
    chunks.push(chunk);
  }
  if (size > 70_000) throw statusError(413, 'Код комнаты слишком большой.');
  try {
    const value = JSON.parse(Buffer.concat(chunks).toString());
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error();
    return value;
  } catch { throw statusError(400, 'Не удалось прочитать данные.'); }
}

function readSignal(value, type) {
  try {
    if (typeof value !== 'string') throw new Error();
    return decodeSignal(value, type);
  } catch { throw statusError(400, 'Некорректный код подключения.'); }
}

function own(request, room) {
  if (request.headers.authorization !== 'Bearer ' + room.token) throw statusError(403, 'Доступен только владельцу комнаты.');
}

async function directory(request, response, path) {
  const method = request.method;
  const now = clock();
  const origin = request.headers.origin;
  const scheme = tls || values['behind-https-proxy'] ? 'https://' : 'http://';
  const authority = values['behind-https-proxy'] ?
    request.headers['x-forwarded-host']?.split(',')[0].trim() || request.headers.host : request.headers.host;
  if (request.headers['sec-fetch-site'] === 'cross-site' || (origin && origin !== scheme + authority)) {
    throw statusError(403, 'Откройте «Парту» по адресу локальной службы.');
  }
  if (path === API && method === 'GET') return json(response, 200, { rooms: [...rooms.values()].map(summary) });
  if (path === API && method === 'POST') {
    const { offer } = await body(request);
    const signal = readSignal(offer, 'offer');
    if (rooms.size >= MAX_ROOMS) throw statusError(503, 'Список комнат заполнен.');
    const code = codeForRoom();
    const token = hostToken();
    const room = { code, token, offer, signal, label: signal.label || 'Морской бой', locked: signal.locked === true,
      expires: now + LIFETIME, state: 'waiting' };
    rooms.set(code, room);
    return json(response, 201, { code, token });
  }
  const match = /^\/([2-9A-HJ-NP-Z]{6})(\/answer)?$/.exec(path.slice(API.length));
  const room = match && rooms.get(match[1]);
  if (!room) throw statusError(404, 'Комната уже закрылась или код введён неверно.');
  if (method === 'GET' && !match[2]) {
    if (room.state !== 'waiting') throw statusError(409, 'Свободное место уже занято.');
    return json(response, 200, { offer: room.offer });
  }
  if (method === 'POST' && match[2]) {
    const { answer } = await body(request);
    const signal = readSignal(answer, 'answer');
    if (rooms.get(room.code) !== room || room.state !== 'waiting') throw statusError(409, 'Свободное место уже занято.');
    if (signal.room !== room.signal.room || signal.exchange !== room.signal.exchange || signal.managed !== room.signal.managed) {
      throw statusError(400, 'Ответ относится к другому приглашению.');
    }
    room.state = 'connecting';
    room.answer = answer;
    room.answerUntil = Date.now() + JOIN_WINDOW;
    return json(response, 200, { accepted: true });
  }
  if (match[2]) throw statusError(405, 'Метод недоступен.');
  own(request, room);
  if (method === 'DELETE') {
    rooms.delete(room.code);
    return json(response, 200, { closed: true });
  }
  if (method === 'PUT') {
    const { connected, offer } = await body(request);
    if (rooms.get(room.code) !== room) throw statusError(404, 'Комната уже закрылась.');
    room.expires = Date.now() + LIFETIME;
    if (offer !== undefined) {
      const signal = readSignal(offer, 'offer');
      if (signal.room !== room.signal.room || signal.managed !== room.signal.managed ||
          signal.manager !== room.signal.manager || room.locked !== (signal.locked === true)) {
        throw statusError(400, 'Новое приглашение относится к другой комнате.');
      }
      room.offer = offer;
      room.signal = signal;
      room.state = 'waiting';
      delete room.answer;
    }
    if (connected === true) {
      room.state = 'full';
      delete room.answer;
    }
    return json(response, 200, { answer: room.answer });
  }
  throw statusError(405, 'Метод недоступен.');
}

async function handle(request, response) {
  try {
    const path = new URL(request.url, 'http://parta.local').pathname;
    if (path === API || path.startsWith(API + '/')) {
      await directory(request, response, path);
      return;
    }
    const asset = path === '/' ? '/index.html' : path;
    if (!['GET', 'HEAD'].includes(request.method) ||
        !/^\/(?:[a-z][a-z0-9.-]*|assets\/(?:covers\/)?[a-z0-9.-]+|vendor\/[a-z][a-z0-9.-]*)$/.test(asset) ||
        !Object.hasOwn(types, extname(asset))) throw statusError(404, 'Файл не найден.');
    const file = resolve(ROOT, '.' + asset);
    const info = await stat(file).catch(() => null);
    if (!info?.isFile()) throw statusError(404, 'Файл не найден.');
    response.writeHead(200, {
      'Content-Type': types[extname(asset)], 'Content-Length': info.size, 'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
    });
    if (request.method === 'HEAD') response.end();
    else createReadStream(file).on('error', () => response.destroy()).pipe(response);
  } catch (error) {
    if (!response.headersSent) json(response, error.status ?? 500, { error: error.status ? error.message : 'Ошибка локальной службы.' });
    else response.destroy();
  }
}

const options = { requestTimeout: 10_000, headersTimeout: 7_000 };
const server = tls
  ? httpsServer({ ...options, cert: await readFile(values.cert), key: await readFile(values.key) }, handle)
  : httpServer(options, handle);
server.listen(port, host, () => {
  const address = host.includes(':') ? '[' + host + ']' : host;
  console.log('Парта слушает ' + (tls ? 'https://' : 'http://') + address + ':' + port);
});
