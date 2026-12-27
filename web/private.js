import { modal, closeDialog, notify } from './ui.js'
import { protect, reveal } from './crypto.js'
import { newNote } from './model.js'
import { button, escape } from './icons.js'

let privateForm
let idle
function lock() {
  if (privateForm?.isConnected) closeDialog()
  privateForm = null
  clearTimeout(idle)
}
function arm() {
  clearTimeout(idle)
  idle = setTimeout(lock, 120000)
}
document.addEventListener('visibilitychange', () => { if (document.hidden) lock() })
window.addEventListener('pagehide', lock)

function password(name, label, placeholder, copy = false) {
  return `<label>${label}<span class="password-field"><input type="password" name="${name}" placeholder="${placeholder}"
    autocomplete="new-password" ${name === 'pass' ? 'required minlength="10"' : ''}>
    ${button('peek', '显示或隐藏', 'Eye', '', 16)}${copy ? button('copy', '复制密码', 'Copy', '', 16) : ''}</span></label>`
}

function bind(form) {
  privateForm = form
  arm()
  form.oninput = arm
  form.onclick = async e => {
    arm()
    const el = e.target.closest('button')
    if (!el) return
    const input = el.closest('.password-field')?.querySelector('input')
    if (el.dataset.action === 'peek') input.type = input.type === 'password' ? 'text' : 'password'
    if (el.dataset.action === 'copy') {
      try {
        await navigator.clipboard.writeText(input.value)
        notify('已复制到系统剪贴板')
      } catch { notify('无法访问剪贴板') }
    }
  }
}

function cleanup() {
  clearTimeout(idle)
  if (privateForm) {
    for (const el of privateForm.querySelectorAll('input,textarea')) el.value = ''
  }
  privateForm = null
}

function privateEditor(note, content, pass, onSave) {
  const creating = !note.secret
  const form = modal(creating ? '新建私密笔记' : '私密笔记', `
    <label>标题（可见）<input name="title" placeholder="例如：测试环境" maxlength="100" value="${escape(note.title)}" autofocus></label>
    <label>账号<input name="account" placeholder="选填" value="${escape(content.account)}" spellcheck="false"></label>
    ${password('credential', '临时密码', '选填', true)}
    <label>私密内容<textarea rows="4" name="body" placeholder="备忘内容" spellcheck="false">${escape(content.body)}</textarea></label>
    <label>到期清除<select name="duration">
      ${!creating && note.expires ? `<option value="keep">保持至 ${new Date(note.expires).toLocaleString('zh-CN')}</option>` : ''}
      <option value="0">不自动清除</option><option value="10">10 分钟后</option>
      <option value="60">1 小时后</option><option value="1440">1 天后</option><option value="10080">7 天后</option>
    </select></label>
    ${creating ? password('pass', '解锁口令', '至少 10 个字符，忘记后无法恢复') +
      password('repeat', '确认口令', '再次输入解锁口令') : ''}`, {
    label: '加密保存', onClose: cleanup,
    submit: async (v, active) => {
      if (!v.body.trim() && !v.credential && !v.account.trim()) throw Error('请填写需要加密的内容')
      if (creating && v.pass !== v.repeat) throw Error('两次口令不一致')
      const expires = v.duration === 'keep' ? note.expires : Number(v.duration) ? Date.now() + Number(v.duration) * 60000 : 0
      const secret = await protect(pass || v.pass, { account: v.account, credential: v.credential, body: v.body }, note.id)
      if (!active.isConnected) return
      if (expires && expires <= Date.now()) throw Error('笔记已到期')
      const next = { ...note, title: v.title.trim() || '私密笔记', secret, expires, updated: Date.now() }
      delete next.content
      onSave(next)
    },
  })
  form.elements.credential.value = content.credential || ''
  bind(form)
}

export function createSecret(fields, onSave) {
  privateEditor(newNote(fields), {}, null, onSave)
}

export function unlockSecret(note, onSave) {
  const form = modal('解锁私密笔记', password('pass', '解锁口令', '输入此笔记的解锁口令'), {
    label: '解锁', onClose: cleanup,
    submit: async ({ pass }, active) => {
      const content = await reveal(pass, note.secret, note.id)
      if (!active.isConnected) return
      if (note.expires && note.expires <= Date.now()) throw Error('笔记已到期')
      privateEditor(note, content, pass, onSave)
    },
  })
  form.elements.pass.focus()
  bind(form)
}
