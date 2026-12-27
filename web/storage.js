import { makeCode, syncKeys } from './crypto.js'
import { starterBook, validateBook, purgeExpired, uid } from './model.js'

const storageKey = 'shiye.book.v1'
const read = () => JSON.parse(localStorage.getItem(storageKey) || 'null')
const initial = read()
export let book = initial ? validateBook(initial.book) : starterBook()
export let sync = initial?.sync || null
let version = initial?.version
let timer, busy = false
let refresh = () => {}, status = () => {}
export let conflict = false
export let unsaved = false

function persist(nextBook, nextSync) {
  if (read()?.version !== version) throw Error('其他窗口修改了笔记，请先导出备份，再刷新页面')
  const next = uid()
  localStorage.setItem(storageKey, JSON.stringify({ book: nextBook, sync: nextSync, version: next }))
  book = nextBook
  sync = nextSync
  version = next
  unsaved = false
}

export function save() {
  try {
    persist(book, sync && { ...sync, dirty: true })
  } catch (err) {
    unsaved = true
    status('无法保存', err.name === 'QuotaExceededError' ? '设备空间不足，请导出备份' : err.message)
    return false
  }
  status(conflict ? '同步冲突' : sync ? '待同步' : '已保存')
  if (sync && !conflict) {
    clearTimeout(timer)
    timer = setTimeout(background, 1200)
  }
  return true
}

export function watch(onRefresh, onStatus) {
  refresh = onRefresh
  status = onStatus
  if (purgeExpired(book) || !initial) save()
  addEventListener('storage', event => {
    if (event.key !== storageKey || unsaved) return
    const latest = read()
    if (!latest || version === latest.version) return
    const changed = JSON.stringify(book) !== JSON.stringify(latest.book)
    if (changed) book = validateBook(latest.book)
    version = latest.version
    sync = latest.sync
    conflict = false
    if (changed) refresh()
    status(sync ? (sync.dirty ? '待同步' : '已同步') : '已保存')
  })
  addEventListener('beforeunload', e => {
    if (unsaved) { e.preventDefault(); e.returnValue = true }
  })
  addEventListener('online', background)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) background()
  })
  setInterval(() => {
    if (purgeExpired(book)) { save(); refresh() }
    if (!document.hidden) background()
  }, 20000)
  background()
}

async function request(keys, method, etag, body) {
  const headers = { Authorization: `Bearer ${keys.token}` }
  if (method === 'PUT') {
    headers['Content-Type'] = 'application/octet-stream'
    if (etag) headers['If-Match'] = etag
    else headers['If-None-Match'] = '*'
  } else if (etag) headers['If-None-Match'] = etag
  const response = await fetch('/api/sync', {
    method, headers, body, cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15000),
  })
  if (response.status === 304) return null
  const errors = { 404: '未找到笔记本，请核对服务地址和同步码', 412: '存在同步冲突', 413: '超过 4 MiB 同步上限', 507: '服务端容量已满' }
  if (!response.ok) throw Error(errors[response.status] || '同步服务暂不可用')
  const tag = response.headers.get('etag')
  if (!tag) throw Error('同步服务响应无效')
  if (method === 'PUT') return { tag }
  const remote = validateBook(await keys.unlock(new Uint8Array(await response.arrayBuffer())))
  return { tag, remote }
}

export async function connect(code = '') {
  if (busy || sync || unsaved) throw Error('请先保存本地更改并等待同步结束')
  busy = true
  const rev = version
  try {
    const secret = code || makeCode()
    const keys = await syncKeys(secret)
    const { tag, remote } = code ? await request(keys, 'GET') : await request(keys, 'PUT', null, await keys.lock(book))
    if (rev !== version) throw Error('本地笔记已更新，请重试')
    const dirty = remote ? purgeExpired(remote) : false
    persist(remote || book, { code: secret, tag, dirty })
    conflict = false
    refresh()
    status('已同步')
    return secret
  } finally { busy = false }
}

export function replaceLocal(next) {
  persist(validateBook(next), null)
  conflict = false
  refresh()
  status('已保存')
}

export async function synchronize(force = '') {
  if (busy || !sync || unsaved || (conflict && !force)) return
  busy = true
  const before = sync
  const rev = version
  try {
    const keys = await syncKeys(before.code)
    if (rev !== version) return
    if (before.dirty && force !== 'pull') {
      let tag = before.tag
      if (force === 'push') tag = (await request(keys, 'GET')).tag
      if (rev !== version) return
      const result = await request(keys, 'PUT', tag, await keys.lock(book))
      if (sync?.code !== before.code || sync.tag !== before.tag) return
      persist(book, { ...sync, tag: result.tag, dirty: version !== rev })
    } else {
      const result = await request(keys, 'GET', force ? undefined : before.tag)
      if (version !== rev) return
      if (result) {
        const dirty = purgeExpired(result.remote)
        persist(result.remote, { ...before, tag: result.tag, dirty })
        refresh()
      }
    }
    conflict = false
    status(sync.dirty ? '待同步' : '已同步')
  } catch (err) {
    if (err.message === '存在同步冲突') conflict = true
    status(conflict ? '同步冲突' : '同步暂停', err.message)
    throw err
  } finally { busy = false }
}
function background() {
  if (!sync) return
  if (!navigator.onLine) return status('离线保存')
  synchronize().catch(() => {})
}
