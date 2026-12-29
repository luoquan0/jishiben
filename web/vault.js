import { gcm } from '@noble/ciphers/aes.js'
import { encode, decode, seal, unseal, protect, reveal, makeCode } from './crypto.js'
import { uid } from './model.js'

export const legacy = document.body.hasAttribute('data-shared') && new URLSearchParams(location.search).get('local') === '1'
export const shared = document.body.hasAttribute('data-shared') && !legacy
const name = shared ? 'shiye.shared.v1' : 'shiye.book.v1'
const context = 'shiye-local-v1'
const encoder = new TextEncoder()
const read = () => JSON.parse(localStorage.getItem(name) || 'null')
let gate, key
export const enabled = () => !!gate
export const remembered = () => !!gate?.device

// A non-exportable browser key keeps the remembered login out of localStorage backups.
async function deviceKey() {
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open('shiye-device', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('keys')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  try {
    const fresh = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('keys', 'readwrite')
      const store = tx.objectStore('keys')
      const request = store.get(context)
      request.onsuccess = () => { if (!request.result) store.put(fresh, context) }
      tx.oncomplete = () => resolve(request.result || fresh)
      tx.onabort = () => reject(tx.error)
    })
  } finally { db.close() }
}

async function remember(code) {
  try { return encode(await seal(await deviceKey(), code, context)) }
  catch { throw Error('无法记住此设备，请取消勾选后重试') }
}

function unpack(record, secret) {
  if (!record?.gate) return record
  const plain = gcm(secret, decode(record.iv), encoder.encode(context)).decrypt(decode(record.data))
  return { ...JSON.parse(new TextDecoder().decode(plain)), version: record.version }
}

function write(record, nextGate, secret) {
  if (!nextGate) return localStorage.setItem(name, JSON.stringify(record))
  // Keep editing saves synchronous, including the last keystroke before closing a tab.
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const data = gcm(secret, iv, encoder.encode(context)).encrypt(encoder.encode(JSON.stringify(record)))
  localStorage.setItem(name, JSON.stringify({ version: record.version, gate: nextGate, iv: encode(iv), data: encode(data) }))
}

export function saveRecord(record, previous) {
  const current = read()
  if (current?.version !== previous || current?.gate?.session !== gate?.session)
    throw Error('其他窗口修改了笔记，请先导出备份，再刷新页面')
  write(record, gate, key)
}

export function listen(onChange) {
  function check() {
    const record = read()
    if (!record || record.gate?.session !== gate?.session) {
      document.body.hidden = true
      location.reload()
      return
    }
    gate = record.gate
    onChange(unpack(record, key))
  }
  addEventListener('storage', e => { if (e.key === name || e.key === null) check() })
  addEventListener('pageshow', e => { if (e.persisted) check() })
}

export async function openVault(login, join) {
  const record = read()
  if (shared && !record) {
    const response = await fetch('/api/shared', { cache: 'no-store', redirect: 'error' })
    if (!response.ok) throw Error('无法连接共享笔记本')
    const wrapped = response.status === 204 ? null : await response.json()
    return login(async (pass, trust, setup) => {
      const initial = await join(wrapped, pass, setup)
      const code = makeCode()
      const next = { session: uid(), wrapped: await protect(pass, code, context), device: trust ? await remember(code) : undefined }
      if (read()) throw Error('其他窗口已登录，请刷新')
      const secret = decode(code)
      write(initial, next, secret)
      gate = next
      key = secret
      return initial
    }, !wrapped)
  }
  if (shared && !record.gate) throw Error('共享缓存异常')
  if (!record?.gate) return record
  gate = record.gate
  if (gate.device) {
    try {
      key = decode(await unseal(await deviceKey(), decode(gate.device), context))
      const latest = read()
      if (latest?.gate?.session !== gate.session || !latest.gate.device) {
        location.reload()
        return new Promise(() => {})
      }
      return unpack(latest, key)
    } catch { /* Browser keys may have been cleared independently. */ }
  }
  return login(async (pass, trust) => {
    const code = await reveal(pass, gate.wrapped, context)
    const device = trust ? await remember(code) : undefined
    const latest = read()
    if (latest?.gate?.session !== gate.session) throw Error('启动密码状态已变更，请刷新')
    key = decode(code)
    const result = unpack(latest, key)
    gate = { ...gate, device }
    localStorage.setItem(name, JSON.stringify({ ...latest, gate }))
    return result
  })
}

export async function configure({ current, pass, repeat, trust }, active, version) {
  const session = gate?.session
  if (gate) await reveal(current, gate.wrapped, context)
  let next, secret
  if (pass !== undefined) {
    if (pass !== repeat) throw Error('两次密码不一致')
    const code = makeCode()
    const wrapped = await protect(pass, code, context)
    next = { session: uid(), wrapped, device: trust ? await remember(code) : undefined }
    secret = decode(code)
  }
  if (!active.isConnected) return
  const record = read()
  if (!record || record.gate?.session !== session || record.version !== version) throw Error('笔记状态已变更，请重试')
  const updated = uid()
  write({ ...unpack(record, key), version: updated }, next, secret)
  gate = next
  key = secret
  return updated
}

export function lockNow() {
  const record = read()
  if (gate && record?.gate?.session === gate.session) {
    record.gate.session = uid()
    delete record.gate.device
    localStorage.setItem(name, JSON.stringify(record))
    gate = null
    key = null
  }
  document.body.hidden = true
  location.reload()
}
