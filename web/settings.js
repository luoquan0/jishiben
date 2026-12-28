import { ask, modal, closeDialog, download, notify } from './ui.js'
import { icon } from './icons.js'
import { book, connect, sync, synchronize, conflict, replaceLocal, save } from './storage.js'
import { validateBook, purgeExpired } from './model.js'

function backup() {
  purgeExpired(book)
  download(`拾页笔记-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(book), 'application/json')
}
function row(id, glyph, label, cls = '') {
  return `<button id="${id}" class="setting-row ${cls}" type="button">${icon(glyph)}${label}<span class="spacer"></span>${icon('ChevronRight', 15)}</button>`
}
function showCode() {
  const form = modal('我的同步码', `<p>在其他设备打开同一个服务地址，再输入此码。持有码的人可以读取和修改整个笔记本，请妥善保管。</p>
    <input aria-label="同步码" readonly><button type="button" id="copy-code" class="primary">复制同步码</button>`)
  const input = form.querySelector('input')
  input.value = sync.code
  form.querySelector('#copy-code').onclick = async () => {
    try {
      await navigator.clipboard.writeText(input.value)
      notify('同步码已复制')
    } catch { input.select() }
  }
}
function resolve(mode) {
  ask('处理同步冲突', '继续前将下载一份本地备份。未选中的版本会被覆盖。', mode === 'pull' ? '使用云端版本' : '保留本地版本', async () => {
    backup()
    await synchronize(mode)
  }, true)
}
export function syncDialog() {
  if (conflict) {
    modal('同步冲突', `<p>本地和云端都有新内容。请选择需要保留的版本。</p>
      ${row('pull', 'Download', '使用云端版本')}${row('push', 'Upload', '保留本地版本')}`)
    document.querySelector('#pull').onclick = () => resolve('pull')
    document.querySelector('#push').onclick = () => resolve('push')
  } else if (sync) {
    modal('设备同步', `<p>端到端加密 · ${sync.dirty ? '有本地修改待上传' : '已连接'}</p>
      ${row('now', 'RefreshCw', '立即同步')}${row('show-code', 'KeyRound', '查看同步码')}${row('disconnect', 'CloudOff', '断开此设备')}`)
    document.querySelector('#now').onclick = async () => {
      try { await synchronize(); closeDialog(); notify('已检查同步') } catch (err) { notify(err.message) }
    }
    document.querySelector('#show-code').onclick = showCode
    document.querySelector('#disconnect').onclick = () => ask('断开同步', '本地笔记会保留。重新连接需要同步码。', '断开', () => replaceLocal(book))
  } else {
    modal('设备同步', `<p>当前仅保存在此浏览器。开启后，笔记本会在设备上加密再上传。</p>
      ${row('start', 'Cloud', '开启同步，生成同步码')}${row('join', 'KeyRound', '已有同步码')}`)
    document.querySelector('#start').onclick = () => {
      modal('开启同步', '<p>本机将保存同步码。请勿在公用设备上开启同步。</p>', {
        label: '开启', submit: async () => { await connect(); showCode() },
      })
    }
    document.querySelector('#join').onclick = () => {
      modal('连接已有笔记本', `<label>同步码<input name="code" required maxlength="64" spellcheck="false" autofocus></label>
        <p>云端版本将替换本地内容，继续前会下载一份本地备份。普通笔记在备份中为明文。</p>`, {
        label: '备份并连接', submit: async ({ code }) => {
          if (!code.trim()) throw Error('请输入同步码')
          backup()
          await connect(code.trim())
        },
      })
    }
  }
}

const sizeKey = 'shiye.fontSize'
const savedSize = Number(localStorage.getItem(sizeKey))
let fontSize = Number.isInteger(savedSize) && savedSize >= 12 && savedSize <= 32 ? savedSize : 16
function previewSize(size) {
  document.documentElement.style.setProperty('--note-size', `${size}px`)
}
previewSize(fontSize)

export function fontDialog() {
  const form = modal('笔记字体大小', `
    <div id="font-preview">拾页笔记 Aa 123</div>
    <div class="font-controls">
      <button type="button" class="icon-button" id="smaller" aria-label="减小字号" title="减小字号">${icon('Minus')}</button>
      <input type="range" name="size" aria-label="正文字号" min="12" max="32" value="${fontSize}">
      <button type="button" class="icon-button" id="larger" aria-label="增大字号" title="增大字号">${icon('Plus')}</button>
      <output></output>
    </div>`, {
    extra: '<button type="button" class="link" id="default-size">恢复默认</button>',
    label: '保存',
    onClose: () => previewSize(fontSize),
    submit: ({ size }) => {
      localStorage.setItem(sizeKey, size)
      fontSize = Number(size)
    },
  })
  const input = form.elements.size
  function update(size) {
    input.value = size
    previewSize(input.value)
    form.querySelector('output').value = `${input.value} px`
    form.querySelector('#smaller').disabled = input.value === input.min
    form.querySelector('#larger').disabled = input.value === input.max
  }
  input.oninput = () => update(input.value)
  form.querySelector('#smaller').onclick = () => update(input.valueAsNumber - 1)
  form.querySelector('#larger').onclick = () => update(input.valueAsNumber + 1)
  form.querySelector('#default-size').onclick = () => update(16)
  update(fontSize)
}

export function settings(refresh) {
  modal('设置', `${row('font-size', 'Type', '笔记字体大小')}${row('devices', 'Cloud', '设备同步')}${row('export', 'Download', '导出本地备份')}${row('import', 'Upload', '恢复本地备份')}
    <input id="choose" type="file" accept=".json,application/json" hidden>
    ${book.notes.some(n => n.sample) ? row('samples', 'Eraser', '移除未编辑的示例笔记') : ''}
    <p class="fine">拾页笔记 1.0 · ${sync ? '已连接同步' : '本地存储'} · ${(new Blob([JSON.stringify(book)]).size / 1024).toFixed(1)} KB</p>`)
  document.querySelector('#font-size').onclick = fontDialog
  document.querySelector('#devices').onclick = syncDialog
  document.querySelector('#export').onclick = () => ask('导出备份', '普通笔记按明文导出，私密正文仍为密文。备份不包含同步码。', '导出', backup)
  const choose = document.querySelector('#choose')
  document.querySelector('#import').onclick = () => choose.click()
  choose.onchange = async () => {
    const file = choose.files[0]
    if (!file) return
    try {
      if (file.size > 4 * 1024 * 1024) throw Error('备份文件不能超过 4 MiB')
      const next = validateBook(JSON.parse(await file.text()))
      purgeExpired(next)
      ask('恢复本地备份', `将用备份中的 ${next.notes.length} 篇笔记替换本地笔记并断开同步。`, '恢复', () => replaceLocal(next), true)
    } catch { notify('无法读取备份，请检查格式和大小') }
  }
  const clear = document.querySelector('#samples')
  if (clear) clear.onclick = () => ask('移除示例', '仅移除从未修改过的示例笔记。', '移除', () => {
    book.notes = book.notes.filter(n => !n.sample)
    save()
    refresh()
  }, true)
}
