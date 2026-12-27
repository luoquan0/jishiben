import { createElement, Settings, CalendarDays, LockKeyhole, Plus, BookmarkPlus, BookOpen } from 'lucide'

const $ = s => document.querySelector(s)
const glyphs = { new: Plus, daily: CalendarDays, private: LockKeyhole, clip: BookmarkPlus, '': BookOpen }
const icon = node => createElement(node, { width: 18, height: 18, 'stroke-width': 1.8 })
let origin

function service(value) {
  const url = new URL(value)
  const local = ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  if (!(url.protocol === 'https:' || (url.protocol === 'http:' && local)) ||
      url.username || url.password || url.pathname !== '/' || url.search || url.hash) throw Error()
  return url.origin
}

async function start() {
  const config = await chrome.storage.local.get('origin')
  origin = service(config.origin || 'http://127.0.0.1:18632')
  $('p').textContent = origin
  $('#settings').append(icon(Settings))
  $('#settings').onclick = () => {
    $('form').hidden = !$('form').hidden
    $('main').hidden = !$('form').hidden
    $('form').elements.url.value = origin
    $('p').textContent = origin
  }
  $('form').onsubmit = async event => {
    event.preventDefault()
    try {
      origin = service($('form').elements.url.value.trim())
      await chrome.storage.local.set({ origin })
      $('#settings').click()
    } catch { $('p').textContent = '请输入 HTTPS 根地址或本机地址' }
  }
  for (const button of document.querySelectorAll('main button')) {
    const { intent } = button.dataset
    button.prepend(icon(glyphs[intent]))
    button.onclick = async () => {
      let hash = intent
      if (intent === 'clip') {
        try {
          const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
          const page = new URL(tab.url)
          if (!['http:', 'https:'].includes(page.protocol)) throw Error()
          const data = { title: (tab.title || page.hostname).slice(0, 150), url: page.origin + page.pathname.slice(0, 2000) }
          hash = `clip=${encodeURIComponent(JSON.stringify(data))}`
        } catch {
          $('p').textContent = '当前页面无法收藏'
          return
        }
      }
      await chrome.tabs.create({ url: origin + '/' + (hash ? '#' + hash : '') })
      window.close()
    }
  }
}
start()
