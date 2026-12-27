import test from 'node:test'
import assert from 'node:assert/strict'
import { makeCode, protect, reveal, syncKeys } from '../web/crypto.js'
import { starterBook, daily, summary, validateBook, withoutDone, purgeExpired, uid } from '../web/model.js'

test('daily tasks follow local dates, reuse the same day and keep a single label', () => {
  const book = starterBook()
  const first = daily(book, new Date(2026, 11, 28, 0, 5))
  assert.equal(daily(book, new Date(2026, 11, 28, 23, 55)), first)
  assert.notEqual(daily(book, new Date(2026, 11, 29, 0, 5)), first)
  assert.equal(book.tags.filter(t => t.name === '每日').length, 1)
})

test('checked tasks can be removed without losing the surrounding document', () => {
  const book = validateBook(starterBook())
  const n = book.notes[0]
  const cleared = { ...n, content: withoutDone(n.content) }
  assert.equal(summary(cleared).done, 0)
  assert.equal(summary(cleared).total, 3)
  assert.equal(summary(n).total, 5)
  assert.ok(summary(cleared).preview.includes('集合出发'))
  assert.throws(() => validateBook({ ...book, notes: [n, n] }))
})

test('private notes never preview text, expire on time, and cannot be moved between identities', async () => {
  const pass = 'test-only-long-pass', id = uid()
  const value = { credential: 'test-only-credential' }
  const secret = await protect(pass, value, id)
  assert.equal(JSON.stringify(secret).includes(value.credential), false)
  assert.deepEqual(await reveal(pass, secret, id), value)
  await assert.rejects(reveal(pass, secret, uid()))
  const note = { id, secret, expires: 100 }
  const book = { notes: [note, { id: uid(), secret, expires: 0 }] }
  assert.equal(summary(note).preview, '')
  assert.equal(purgeExpired(book, 99), false)
  assert.equal(purgeExpired(book, 100), true)
  assert.equal(book.notes.length, 1)
})

test('the same sync code recovers the notebook but the server capability is not the code', async () => {
  const code = makeCode()
  const keys = await syncKeys(code)
  const other = await syncKeys(code)
  assert.notEqual(keys.token, code)
  assert.equal(keys.token, other.token)
  const book = starterBook()
  const packed = await keys.lock(book)
  assert.deepEqual(await other.unlock(packed), book)
  await assert.rejects((await syncKeys(makeCode())).unlock(packed))
  await assert.rejects(syncKeys('incorrect'))
})
