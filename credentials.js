const toHex = (bytes) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');

export async function derivePassword(phrase, salt) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(phrase), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', iterations: 150_000,
    salt: new TextEncoder().encode(salt),
  }, key, 256);
  return toHex(new Uint8Array(bits));
}

export async function makePassword(phrase) {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  return { salt, hash: await derivePassword(phrase, salt) };
}
