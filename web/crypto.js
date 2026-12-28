const encoder = new TextEncoder()
const decoder = new TextDecoder()
const bytes = n => crypto.getRandomValues(new Uint8Array(n))

export function encode(buffer) {
  let str = ''
  for (let i = 0; i < buffer.length; i += 16384) str += String.fromCharCode(...buffer.subarray(i, i + 16384))
  return btoa(str).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

export function decode(str) {
  return Uint8Array.from(atob(str.replaceAll('-', '+').replaceAll('_', '/')), c => c.charCodeAt(0))
}

export function requireSecure() {
  if (!globalThis.crypto?.subtle) throw Error('加密功能需要 HTTPS 或本机地址')
}

async function passKey(pass, salt) {
  requireSecure()
  const key = await crypto.subtle.importKey('raw', encoder.encode(pass), 'PBKDF2', false, ['deriveKey'])
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', iterations: 600000, salt, hash: 'SHA-256' }, key,
    { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'],
  )
}

export async function seal(key, content, context) {
  const iv = bytes(12)
  const ciphertext = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: encoder.encode(context) }, key, encoder.encode(JSON.stringify(content)),
  )
  const out = new Uint8Array(iv.length + ciphertext.byteLength)
  out.set(iv)
  out.set(new Uint8Array(ciphertext), iv.length)
  return out
}

export async function unseal(key, packed, context) {
  const plaintext = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: packed.slice(0, 12), additionalData: encoder.encode(context) }, key, packed.slice(12),
  )
  return JSON.parse(decoder.decode(plaintext))
}

export async function protect(pass, content, id) {
  if (pass.length < 10) throw Error('解锁口令至少需要 10 个字符')
  const salt = bytes(16)
  const key = await passKey(pass, salt)
  return { salt: encode(salt), data: encode(await seal(key, content, `secret:1:${id}`)) }
}

export async function reveal(pass, secret, id) {
  const key = await passKey(pass, decode(secret.salt))
  try {
    return await unseal(key, decode(secret.data), `secret:1:${id}`)
  } catch {
    throw Error('口令不正确或数据已损坏')
  }
}

export const makeCode = () => encode(bytes(32))

// The server receives a capability independent from the encryption key.
export async function syncKeys(code) {
  requireSecure()
  if (!/^[a-zA-Z0-9_-]{43}$/.test(code) || encode(decode(code)) !== code) throw Error('同步码格式不正确')
  const ikm = await crypto.subtle.importKey('raw', decode(code), 'HKDF', false, ['deriveBits', 'deriveKey'])
  const params = info => ({ name: 'HKDF', hash: 'SHA-256', salt: encoder.encode('shiye-v1'), info: encoder.encode(info) })
  const key = await crypto.subtle.deriveKey(params('book'), ikm, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
  const auth = new Uint8Array(await crypto.subtle.deriveBits(params('access'), ikm, 256))
  return {
    token: Array.from(auth, x => x.toString(16).padStart(2, '0')).join(''),
    lock: obj => seal(key, obj, 'book:1'),
    unlock: data => unseal(key, data, 'book:1'),
  }
}
