import { icon, button, escape } from './icons.js'

export const $ = selector => document.querySelector(selector)
const popup = $('#menu')
const dialog = $('#dialog')
let timer

export function notify(message) {
  clearTimeout(timer)
  $('#toast').textContent = message
  $('#toast').hidden = false
  timer = setTimeout(() => { $('#toast').hidden = true }, 2800)
}

export function closeMenu() {
  popup.hidden = true
  popup.replaceChildren()
}

export function menu(anchor, items) {
  closeMenu()
  for (const item of items) {
    if (!item) continue
    if (item === '-') {
      popup.append(document.createElement('hr'))
      continue
    }
    const [label, glyph, action, checked, style = ''] = item
    const el = document.createElement('button')
    el.className = `option ${style}`
    el.type = 'button'
    el.role = 'menuitem'
    el.innerHTML = `${glyph ? icon(glyph, 16) : ''}<span>${escape(label)}</span>${checked ? icon('Check', 16) : ''}`
    el.onclick = () => {
      closeMenu()
      action()
    }
    popup.append(el)
  }
  const rect = anchor.getBoundingClientRect()
  popup.hidden = false
  const { offsetWidth: w, offsetHeight: h } = popup
  const left = rect.left > innerWidth / 2 ? rect.right - w : rect.left
  popup.style.left = `${Math.min(innerWidth - w - 10, Math.max(10, left))}px`
  popup.style.top = `${Math.max(8, rect.bottom + h + 12 < innerHeight ? rect.bottom + 6 : rect.top - h - 6)}px`
  popup.querySelector('button')?.focus({ preventScroll: true })
}

document.addEventListener('pointerdown', e => {
  if (!popup.contains(e.target)) closeMenu()
})
document.addEventListener('keydown', e => {
  if (popup.hidden) return
  if (e.key === 'Escape') closeMenu()
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault()
    const options = [...popup.querySelectorAll('button')]
    const index = options.indexOf(document.activeElement)
    options[(index + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length].focus()
  }
})
window.addEventListener('resize', closeMenu)
document.addEventListener('scroll', e => {
  if (!popup.hidden && !popup.contains(e.target)) closeMenu()
}, true)

let cleanup
export function closeDialog() {
  cleanup?.()
  cleanup = null
  dialog.close()
  dialog.replaceChildren()
}

export function modal(title, body, options = {}) {
  const { submit, label = '确定', danger, onClose, extra = '' } = options
  closeMenu()
  closeDialog()
  cleanup = onClose
  dialog.innerHTML = `<form autocomplete="off">
    <header><h2>${escape(title)}</h2>${button('close', '关闭', 'X')}</header>
    <section>${body}</section>
    <p class="error" role="alert" hidden></p>
    ${submit ? `<footer>${extra}<span class="spacer"></span>
      <button type="button" data-action="close" class="secondary">取消</button>
      <button class="primary ${danger ? 'destructive' : ''}" type="submit">${label}</button>
    </footer>` : ''}</form>`
  const form = dialog.querySelector('form')
  form.querySelectorAll('[data-action="close"]').forEach(el => { el.onclick = closeDialog })
  form.onsubmit = async event => {
    event.preventDefault()
    if (!submit) return
    const confirm = form.querySelector('[type="submit"]')
    if (confirm.disabled) return
    confirm.disabled = true
    const problem = form.querySelector('.error')
    problem.hidden = true
    try {
      await submit(Object.fromEntries(new FormData(form)), form)
      if (form.isConnected) closeDialog()
    } catch (err) {
      problem.textContent = err.message
      problem.hidden = false
    } finally {
      confirm.disabled = false
    }
  }
  dialog.showModal()
  form.querySelector('[autofocus]')?.focus()
  return form
}
dialog.oncancel = e => { e.preventDefault(); closeDialog() }
dialog.onclick = e => {
  if (e.target === dialog) closeDialog()
}

export function ask(title, message, label, submit, danger = false) {
  modal(title, `<p>${escape(message)}</p>`, { label, submit, danger })
}

export function download(name, value, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([value], { type }))
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}
