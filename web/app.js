import { $, menu, closeMenu, closeDialog, modal, ask, download, notify } from './ui.js'
import { button, icon, escape } from './icons.js'
import { uid, checklist, daily, newNote, documentOf, paragraph, summary } from './model.js'
import { book, save, watch, sync, unsaved, conflict, joinShared } from './storage.js'
import { makeEditor, toolbar, clearDone } from './editor.js'
import { createSecret, unlockSecret } from './private.js'
import { settings, syncDialog, fontDialog, lock } from './settings.js'
import { enabled, openVault, shared, legacy } from './vault.js'

const root = $('#workspace')
const query = $('#query')
const phone = matchMedia('(max-width: 760px)')
const colors = ['蓝色', '绿色', '橙色', '紫色', '玫红', '青色', '黄色', '灰色']
const views = [
  ['all', '全部笔记', 'FileText'], ['star', '我的收藏', 'Star'], ['tasks', '待办清单', 'SquareCheck'],
  ['private', '私密笔记', 'LockKeyhole'], ['trash', '回收站', 'Trash2'],
]
const sorts = ['最近编辑', '最早编辑', '最近创建', '标题顺序']
let sort = Number(localStorage.getItem('shiye.sort')) || 0
let view = 'all', selected = localStorage.getItem('shiye.selected'), editor, statusText = '已保存'
let batch = null
const folded = new Set()
const current = () => book.notes.find(n => n.id === selected)
const folder = id => book.folders.find(f => f.id === id)
const tag = id => book.tags.find(t => t.id === id)
const label = () => views.find(row => row[0] === view)?.[1] ?? folder(view)?.name ?? tag(view)?.name ?? '全部笔记'
const dateFormat = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' })
const timeFormat = new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
const shortDate = new Intl.DateTimeFormat('zh-CN', { month: 'long', day: 'numeric' })
const cache = new WeakMap()
function meta(n) {
  if (!cache.has(n)) cache.set(n, summary(n))
  return cache.get(n)
}
function relative(at) {
  const today = new Date()
  const sameDay = d => d.toDateString() === new Date(at).toDateString()
  if (sameDay(today)) return timeFormat.format(at)
  today.setDate(today.getDate() - 1)
  if (sameDay(today)) return '昨天'
  return shortDate.format(at)
}
function matches(n, key) {
  if (key === 'trash') return !!n.deleted
  if (n.deleted) return false
  if (key === 'all') return true
  if (key === 'tasks') return meta(n).total > 0
  if (key === 'star') return n.favorite
  if (key === 'private') return !!n.secret
  return n.folder === key || n.tags.includes(key)
}
function visible() {
  const q = query.value.trim().toLocaleLowerCase()
  return book.notes.filter(n => matches(n, view) && (!q ||
    [n.title, meta(n).preview, folder(n.folder)?.name, ...n.tags.map(id => tag(id)?.name)]
      .join(' ').toLocaleLowerCase().includes(q))).sort((a, b) => {
    const pinned = Number(!!b.pinned) - Number(!!a.pinned)
    if (pinned) return pinned
    if (sort === 1) return a.updated - b.updated
    if (sort === 2) return b.created - a.created
    if (sort === 3) return a.title.localeCompare(b.title, 'zh-CN')
    return b.updated - a.updated
  })
}
function chip(t, action = 'view') {
  const content = `${icon('Hash', 13)}<span>${escape(t.name)}</span>`
  if (!action) return `<span class="chip color-${t.color}">${content}</span>`
  return `<button class="chip color-${t.color}" data-action="${action}" data-id="${t.id}">${content}</button>`
}

function drawNav() {
  const navRow = (id, name, glyph, cls = '') => `<button data-action="view" data-id="${id}" class="nav-row ${view === id ? 'selected' : ''} ${cls}">
    ${icon(glyph, 18)}<span>${escape(name)}</span>
    <small>${book.notes.filter(n => matches(n, id)).length}</small></button>`
  function group(key, name, html) {
    return `<section class="nav-group">
      <div class="nav-label"><button data-action="fold" data-id="${key}">${name}${icon(folded.has(key) ? 'ChevronRight' : 'ChevronDown', 14)}</button>
        ${button(`add-${key}`, `新建${name}`, 'Plus', '', 16)}</div>
      ${folded.has(key) ? '' : html}</section>`
  }
  $('#nav').innerHTML = `<section>${views.map(row => navRow(...row)).join('')}</section>
    ${group('folders', '文件夹', book.folders.map(f =>
      `<div class="folder-row">${navRow(f.id, f.name, 'Folder', 'color-' + f.color)}
        <button class="folder-edit icon-button" aria-label="编辑文件夹" title="编辑文件夹" data-action="edit-folder" data-id="${f.id}">${icon('Ellipsis', 16)}</button></div>`).join(''))}
    ${group('tags', '标签', `<div class="nav-tags">${book.tags.map(t =>
      `<button class="color-${t.color} ${view === t.id ? 'selected' : ''}" data-action="view" data-id="${t.id}">${icon('Hash', 16)}<span>${escape(t.name)}</span></button>`).join('')}</div>`)}`
}
function updateBatch() {
  const total = $('#notes').getElementsByClassName('batch-check').length
  const all = $('#batch-all')
  all.disabled = !total
  all.checked = total > 0 && batch.size === total
  all.indeterminate = batch.size > 0 && batch.size < total
  $('#batch-count').textContent = `已选 ${batch.size} 篇`
  $('[data-action=batch-apply]').disabled = !batch.size
}
function drawList() {
  const notes = visible()
  $('#view-name').innerHTML = `<span>${escape(label())}</span>${folder(view) || tag(view) ? button('edit-current', '编辑分类', 'Pencil', '', 15) : ''}`
  $('[data-action=reset]').hidden = !query.value
  $('[data-action=batch]').disabled = !batch && !notes.length
  $('[data-action=batch]').setAttribute('aria-pressed', String(!!batch))
  $('#batch-bar').hidden = !batch
  if (batch) {
    batch = new Set(notes.filter(n => batch.has(n.id)).map(n => n.id))
    const apply = $('[data-action=batch-apply]')
    apply.className = view === 'trash' ? 'link' : 'danger'
    apply.innerHTML = view === 'trash' ? `${icon('RotateCcw', 16)}恢复` : `${icon('Trash2', 16)}删除`
  }
  $('#notes').innerHTML = notes.map(n => {
    const { preview, total, done } = meta(n)
    const labels = n.tags.map(tag).filter(Boolean).slice(0, 2)
    const title = escape(n.title || '无标题笔记')
    const text = `<span class="snippet-title">${n.secret ? icon('LockKeyhole', 15) : ''}<strong>${title}</strong>
        ${n.pinned ? icon('Pin', 15) : ''}</span>
      <span class="preview">${n.secret ? '内容已加密' : escape(preview || '暂无内容')}</span>`
    const info = `<time>${relative(n.updated)}</time>
      ${labels.map(t => chip(t, batch ? null : 'view')).join('')}
      ${view === 'tasks' ? `<span class="ratio">${done}/${total}</span>` : ''}`
    if (batch) return `<label class="snippet batch-note" data-id="${n.id}">
      <input class="batch-check" type="checkbox" value="${n.id}" aria-label="${title}" ${batch.has(n.id) ? 'checked' : ''}>
      <span>${text}<span class="snippet-meta">${info}</span></span>
    </label>`
    return `<article class="snippet ${selected === n.id ? 'selected' : ''}" data-id="${n.id}">
      <button class="open-note" data-action="open" data-id="${n.id}">${text}</button>
      <div class="snippet-meta" data-action="open" data-id="${n.id}">${info}</div>
      <button class="snippet-more icon-button" data-action="snippet-more" data-id="${n.id}" title="笔记操作" aria-label="笔记操作">${icon('Ellipsis', 16)}</button>
    </article>`
  }).join('') || `<div class="empty">${icon(query.value ? 'Search' : 'NotebookPen', 34)}
    <p>${query.value ? '没有找到相关笔记' : view === 'trash' ? '回收站为空' : '这里还没有笔记'}</p>
    ${query.value ? '<button data-action="reset">清空搜索</button>' : view === 'trash' ? '' : '<button data-action="new">新建笔记</button>'}</div>`
  if (batch) updateBatch()
}
function status(text, error) {
  statusText = text
  const el = $('#save-state')
  if (el) {
    el.innerHTML = icon(unsaved || conflict ? 'CircleAlert' : sync ? 'CloudCheck' : 'CircleCheck', 15) + `<span>${escape(text)}</span>`
    el.classList.toggle('warning', unsaved || conflict || text === '同步暂停')
    el.title = error || (sync ? '设备同步' : '已保存至本机')
  }
  if (error && unsaved) notify(error)
}
function drawDetail() {
  editor?.destroy()
  editor = null
  const note = current()
  const main = $('#detail')
  if (!note) {
    main.innerHTML = `<div class="empty">${icon('BookOpen', 46)}<p>暂无笔记</p>${view === 'trash' ? '' : '<button data-action="new">新建笔记</button>'}</div>`
    root.classList.remove('reading', 'focused')
    return
  }
  const archived = !!note.deleted
  const f = folder(note.folder)
  main.innerHTML = `<header class="detail-header">
    ${button('back', '返回笔记列表', 'ArrowLeft', 'back')}
    <button class="folder-select" data-action="move" ${archived ? 'disabled' : ''}>${icon('FolderOpen', 17)}
      <span>${escape(f?.name || '未分类')}</span>${archived ? '' : icon('ChevronDown', 14)}</button>
    <span class="spacer"></span>
    <button id="save-state" data-action="sync"></button><span class="divider"></span>
    ${archived ? `<button data-action="restore" class="link">恢复</button>${button('remove', '永久删除', 'Trash2')}` :
      `${button('star', note.favorite ? '取消收藏' : '收藏', 'Star', note.favorite ? 'starred' : '', 19)}
       ${button('pin', note.pinned ? '取消置顶' : '置顶', 'Pin', note.pinned ? 'pinned' : '')}
       ${button('focus', '切换专注模式', root.classList.contains('focused') ? 'Minimize2' : 'Maximize2', 'maximize')}
       ${button('more', '更多操作', 'Ellipsis', '', 21)}`}
    </header>
    <div class="paper"><div class="sheet">
      <input id="title" aria-label="笔记标题" placeholder="无标题笔记" maxlength="160" value="${escape(note.title)}" ${archived || note.secret ? 'readonly' : ''}>
      <div id="metadata">
        <time>${icon('CalendarDays', 15)}<span>${dateFormat.format(note.updated)} ${timeFormat.format(note.updated)}</span></time>
        <i class="divider"></i>
        ${note.tags.map(tag).filter(Boolean).map(t => chip(t, archived ? 'view' : 'tag-menu')).join('')}
        ${archived ? '' : button('tag-menu', '添加标签', 'Plus', 'add-tag', 14)}
      </div>
      ${note.secret ? `<div class="locked">${icon('LockKeyhole', 34)}<h2>内容已加密</h2>
        ${note.expires ? `<p>${new Date(note.expires).toLocaleString('zh-CN')} 到期清除</p>` : ''}
        ${archived ? '' : `<button class="primary" data-action="unlock">${icon('KeyRound', 16)}解锁笔记</button>`}</div>` :
        `${archived ? '' : toolbar()}
         ${note.cover ? `<div class="cover"><img src="/lake.webp" alt="湖畔露营">
           ${archived ? '' : button('cover', '移除封面', 'ImageOff')}</div>` : ''}
         <div id="content"></div>`}
    </div></div>
    <footer id="counts"></footer>`
  status(statusText)
  if (!note.secret) {
    editor = makeEditor(note, changed)
    $('#title').oninput = e => { note.title = e.target.value; changed(note) }
    $('#title').onkeydown = e => {
      if (e.key === 'Enter' && !e.isComposing) editor.commands.focus('start')
    }
  }
}

function refresh(pick = false) {
  const rows = visible()
  if (pick || !rows.some(n => n.id === selected)) selected = rows[0]?.id
  if (selected) localStorage.setItem('shiye.selected', selected)
  drawNav()
  drawList()
  drawDetail()
}

function changed(note) {
  note.updated = Date.now()
  delete note.sample
  cache.delete(note)
  save()
  drawList()
  drawNav()
  if ($('#metadata time span')) $('#metadata time span').textContent = `${dateFormat.format(note.updated)} ${timeFormat.format(note.updated)}`
}

function navigate(id) {
  batch = null
  query.value = ''
  view = id
  root.classList.remove('nav-open', 'reading', 'focused')
  refresh(true)
  $('#notes').scrollTop = 0
}

function openNote(id, focus = false) {
  batch = null
  selected = id
  root.classList.add('reading')
  refresh()
  if (focus) $('#title')?.focus()
  $('#notes .selected')?.scrollIntoView({ block: 'nearest' })
}

function create(kind, fields = {}) {
  if (kind === 'daily') {
    const note = daily(book)
    save()
    navigate('all')
    openNote(note.id)
    editor?.commands.focus('end')
    return
  }
  if (view === 'private' && !kind) kind = 'private'
  if (view === 'tasks' && !kind) kind = 'tasks'
  const values = {
    folder: folder(view)?.id || '', tags: tag(view) ? [view] : [], favorite: view === 'star', ...fields,
  }
  function insert(note) {
    query.value = ''
    if (!matches(note, view)) view = 'all'
    book.notes.unshift(note)
    save()
    root.classList.remove('nav-open')
    openNote(note.id, !note.secret && !note.title)
  }
  if (kind === 'private') return createSecret(values, insert)
  if (kind === 'tasks') values.content = documentOf(checklist(['']))
  insert(newNote(values))
}

function changeLabel(key, item, attach) {
  const isFolder = key === 'folders'
  const name = isFolder ? '文件夹' : '标签'
  const choice = item?.color ?? book[key].length % colors.length
  const form = modal(`${item ? '编辑' : '新建'}${name}`, `
    <label>${name}名称<input name="name" maxlength="30" required autofocus value="${escape(item?.name)}"></label>
    <fieldset><legend>颜色</legend><div class="swatches">${colors.map((c, i) =>
      `<label class="swatch color-${i}" title="${c}"><input type="radio" name="color" value="${i}" aria-label="${c}" ${choice === i ? 'checked' : ''}>${icon('Check', 15)}</label>`).join('')}</div></fieldset>`, {
    label: item ? '保存' : '创建',
    extra: item ? button('delete-label', `删除${name}`, 'Trash2', 'danger') : '',
    submit: data => {
      const title = data.name.trim().replace(/^#+/, '').trim()
      if (!title) throw Error('名称不能为空')
      if (book[key].some(other => other !== item && other.name === title)) throw Error(`${name}已存在`)
      const entry = item || { id: uid() }
      Object.assign(entry, { name: title, color: +data.color })
      if (!item) book[key].push(entry)
      folded.delete(key)
      if (attach) {
        if (isFolder) attach.folder = entry.id
        else attach.tags.push(entry.id)
        changed(attach)
      } else save()
      refresh()
    },
  })
  if (item) form.querySelector('.danger').onclick = () => ask(`删除${name}`, `将移除“${item.name}”，保留所有笔记。`, '删除', () => {
    book[key] = book[key].filter(t => t.id !== item.id)
    for (const n of book.notes) {
      if (isFolder && n.folder === item.id) n.folder = ''
      if (!isFolder) n.tags = n.tags.filter(id => id !== item.id)
    }
    if (view === item.id) { batch = null; view = 'all' }
    save()
    refresh()
  }, true)
}

function move(el, note) {
  menu(el, [
    ...[{ name: '未分类', id: '' }, ...book.folders].map(f => [
      f.name, 'Folder', () => { note.folder = f.id; changed(note); refresh() }, f.id === note.folder,
    ]),
    '-', ['新建文件夹', 'FolderPlus', () => changeLabel('folders', null, note)],
  ])
}
function tagMenu(el, note) {
  menu(el, [
    ...book.tags.map(t => [t.name, 'Hash', () => {
      note.tags = note.tags.includes(t.id) ? note.tags.filter(id => id !== t.id) : [...note.tags, t.id]
      changed(note)
      refresh()
    }, note.tags.includes(t.id), 'color-' + t.color]),
    '-', ['新建标签', 'Plus', () => changeLabel('tags', null, note)],
  ])
}

function toggle(note, key) {
  note[key] = !note[key]
  delete note.sample
  save()
  refresh()
}
function archive(note) {
  note.deleted = !note.deleted
  changed(note)
  refresh()
  notify(note.deleted ? '已移入回收站' : '已恢复笔记')
}
function applyBatch() {
  if (!batch?.size) return
  const restore = view === 'trash'
  const ids = new Set(batch)
  const count = `${ids.size} 篇笔记`
  const message = restore ? `确定恢复选中的 ${count}？` : `确定将选中的 ${count} 移入回收站？之后可以恢复。`
  ask(restore ? '批量恢复' : '批量删除', message, restore ? '恢复' : '移入回收站', () => {
    const targets = visible().filter(n => ids.has(n.id) && !!n.deleted === restore)
    if (targets.length !== ids.size) throw Error('列表已变化，请重新选择笔记')
    const before = book.notes
    const updated = Date.now()
    book.notes = before.map(n => {
      if (!ids.has(n.id)) return n
      const next = { ...n, deleted: !restore, updated }
      delete next.sample
      return next
    })
    if (!save()) {
      book.notes = before
      throw Error('未能保存，批量操作已取消')
    }
    batch = null
    refresh()
    notify(restore ? `已恢复 ${count}` : `已将 ${count} 移入回收站`)
  }, !restore)
}
function remove(note) {
  ask('永久删除', `确定永久删除“${note.title || '无标题笔记'}”？此操作无法撤销。`, '永久删除', () => {
    book.notes = book.notes.filter(n => n !== note)
    save()
    refresh()
  }, true)
}
function more(el, note) {
  if (note.deleted) return menu(el, [
    ['恢复笔记', 'RotateCcw', () => archive(note)],
    ['永久删除', 'Trash2', () => remove(note), false, 'danger'],
  ])
  menu(el, [
    [note.pinned ? '取消置顶' : '置顶笔记', note.pinned ? 'PinOff' : 'Pin', () => toggle(note, 'pinned')],
    [note.favorite ? '取消收藏' : '收藏笔记', 'Star', () => toggle(note, 'favorite')],
    ['移动到', 'FolderInput', () => move(el, note)],
    ['编辑标签', 'Tag', () => tagMenu(el, note)],
    !note.secret && ['笔记字体大小', 'Type', fontDialog],
    !note.secret && [note.cover ? '移除封面' : '添加封面', note.cover ? 'ImageOff' : 'Image', () => toggle(note, 'cover')],
    !note.secret && ['创建副本', 'Copy', () => create('normal', {
      title: `${note.title || '无标题笔记'} - 副本`, content: structuredClone(note.content),
      folder: note.folder, tags: [...note.tags], cover: note.cover,
    })],
    !note.secret && ['导出文本', 'Download', () => {
      const lines = []
      function visit(node, prefix = '') {
        if (node.type === 'taskItem') prefix = node.attrs.checked ? '[x] ' : '[ ] '
        if (node.type === 'listItem') prefix = '- '
        if (node.type === 'paragraph' || node.type === 'heading') lines.push(prefix + (node.content || []).map(x => x.text || '\n').join(''))
        else node.content?.forEach(c => visit(c, prefix))
      }
      visit(note.content)
      download(`${note.title || '无标题笔记'}.txt`, [note.title, '', ...lines].join('\n'))
    }],
    '-', ['移入回收站', 'Trash2', () => archive(note), false, 'danger'],
  ])
}

function theme(dark) {
  document.documentElement.classList.toggle('dark', dark)
  const el = $('[data-action=theme]')
  el.innerHTML = icon(dark ? 'Sun' : 'Moon')
  el.title = dark ? '浅色模式' : '深色模式'
  el.setAttribute('aria-label', el.title)
  localStorage.setItem('shiye.theme', dark ? 'dark' : 'light')
}

function compact(on) {
  root.classList.toggle('compact', on)
  const el = $('[data-action=density]')
  el.innerHTML = icon(on ? 'Rows3' : 'List', 19)
  el.title = on ? '摘要列表' : '紧凑列表'
  el.setAttribute('aria-label', el.title)
  localStorage.setItem('shiye.compact', String(on))
}

function focusMode() {
  const big = root.classList.toggle('focused')
  $('[data-action=focus]').innerHTML = icon(big ? 'Minimize2' : 'Maximize2')
}

const actions = {
  nav: () => root.classList.toggle(matchMedia('(max-width: 1050px)').matches ? 'nav-open' : 'collapsed'),
  new: () => create(),
  'new-menu': el => menu(el, [
    ['普通笔记', 'FileText', () => create('normal')],
    ['待办清单', 'SquareCheck', () => create('tasks')],
    ['今日清单', 'CalendarDays', () => create('daily')],
    ['私密笔记', 'LockKeyhole', () => create('private')],
  ]),
  settings: () => settings(refresh),
  lock,
  sync: syncDialog,
  theme: () => theme(!document.documentElement.classList.contains('dark')),
  density: () => compact(!root.classList.contains('compact')),
  batch: () => { batch = batch ? null : new Set(); drawList() },
  'batch-cancel': () => { batch = null; drawList(); $('[data-action=batch]').focus() },
  'batch-apply': applyBatch,
  view: el => navigate(el.dataset.id),
  fold: el => {
    const { id } = el.dataset
    if (folded.has(id)) folded.delete(id)
    else folded.add(id)
    drawNav()
  },
  'add-folders': () => changeLabel('folders'),
  'add-tags': () => changeLabel('tags'),
  'edit-folder': el => changeLabel('folders', folder(el.dataset.id)),
  'edit-current': () => folder(view) ? changeLabel('folders', folder(view)) : changeLabel('tags', tag(view)),
  sort: el => menu(el, sorts.map((name, i) => [name, i === 1 ? 'ArrowUpWideNarrow' : 'ArrowDownWideNarrow', () => {
    sort = i
    localStorage.setItem('shiye.sort', String(sort))
    drawList()
  }, sort === i])),
  reset: () => { batch?.clear(); query.value = ''; refresh(); query.focus() },
  open: el => openNote(el.dataset.id),
  'snippet-more': el => more(el, book.notes.find(n => n.id === el.dataset.id)),
  back: () => root.classList.remove('reading', 'focused'),
  star: () => toggle(current(), 'favorite'),
  pin: () => toggle(current(), 'pinned'),
  focus: focusMode,
  cover: () => toggle(current(), 'cover'),
  move: el => move(el, current()),
  'tag-menu': el => tagMenu(el, current()),
  'clear-done': () => { clearDone(editor); notify('已清除完成项，可撤销') },
  restore: () => archive(current()),
  remove: () => remove(current()),
  more: el => more(el, current()),
  unlock: () => unlockSecret(current(), next => {
    const note = current()
    if (note?.id !== next.id) throw Error('笔记已变更，请重新打开')
    Object.assign(note, next)
    changed(note)
    refresh()
  }),
}

root.addEventListener('click', e => {
  const target = e.target.closest('[data-action]')
  if (!target || target.disabled) return
  const action = actions[target.dataset.action]
  if (typeof action === 'function') action(target)
})
query.oninput = () => { batch?.clear(); refresh(true) }
$('#batch-all').onchange = e => {
  batch.clear()
  for (const box of document.querySelectorAll('#notes .batch-check')) {
    box.checked = e.target.checked
    if (box.checked) batch.add(box.value)
  }
  updateBatch()
}
$('#notes').onchange = e => {
  const box = e.target
  if (!batch || !box.matches('.batch-check')) return
  if (box.checked) batch.add(box.value)
  else batch.delete(box.value)
  updateBatch()
}
$('#notes').oncontextmenu = e => {
  if (batch) return
  const el = e.target.closest('.snippet')
  if (el) {
    e.preventDefault()
    more(el, book.notes.find(n => n.id === el.dataset.id))
  }
}
$('#nav').oncontextmenu = e => {
  const id = e.target.closest('.nav-tags button,.folder-row .nav-row')?.dataset.id
  if (id) {
    e.preventDefault()
    if (tag(id)) changeLabel('tags', tag(id))
    else changeLabel('folders', folder(id))
  }
}
document.addEventListener('keydown', e => {
  if (root.hidden || $('#dialog').open || e.isComposing) return
  if (e.key === 'Escape') {
    closeMenu()
    if (root.classList.contains('focused')) focusMode()
    else if (root.classList.contains('nav-open')) root.classList.remove('nav-open')
    else if (batch) actions['batch-cancel']()
    else if (document.activeElement === query) actions.reset()
    else if (phone.matches) actions.back()
  }
  if (e.ctrlKey || e.metaKey) {
    if (e.key === 's') { e.preventDefault(); save() }
    if (e.key === 'k') { e.preventDefault(); actions.back(); query.focus() }
  }
})

function handleLaunch() {
  const intent = location.hash.slice(1)
  if (!intent) return
  history.replaceState(null, '', location.pathname)
  if (['new', 'tasks', 'daily', 'private'].includes(intent)) create(intent)
  if (intent.startsWith('clip=')) {
    try {
      const clip = JSON.parse(decodeURIComponent(intent.slice(5)))
      const source = new URL(clip.url)
      if (!/^https?:$/.test(source.protocol)) throw Error()
      const title = String(clip.title || source.hostname).slice(0, 150)
      ask('收藏网页', `${title} · ${source.hostname}`, '保存为笔记', () => {
        create('normal', { title, content: documentOf(paragraph(source.origin + source.pathname)) })
      })
    } catch { notify('无法识别网页信息') }
  }
}
for (const el of document.querySelectorAll('[data-icon]')) {
  el.innerHTML = icon(el.dataset.icon)
  if (el.hasAttribute('aria-label')) el.title = el.getAttribute('aria-label')
}
theme(localStorage.getItem('shiye.theme') === 'dark')
compact(localStorage.getItem('shiye.compact') === 'true')
function login(unlock, setup = false) {
  const screen = $('#login')
  const form = $('#login form')
  const submit = form.querySelector('button')
  const error = form.querySelector('.error')
  if (shared) {
    form.querySelector('h1').textContent = setup ? '初始化共享笔记本' : '拾页 · 共享笔记本'
    form.elements.pass.parentElement.firstChild.textContent = '共享密码'
    form.elements.pass.placeholder = setup ? '请设置至少 10 个字符' : '请输入共享密码'
    if (setup) {
      form.elements.pass.autocomplete = 'new-password'
      form.elements.pass.minLength = 10
      form.elements.pass.parentElement.insertAdjacentHTML('beforebegin',
        '<label>一次性设置码<input name="setup" type="password" required autocomplete="off"></label>')
      form.elements.pass.parentElement.insertAdjacentHTML('afterend',
        '<label>确认共享密码<input name="repeat" type="password" required autocomplete="new-password"></label><p>请保存好共享密码，遗忘后无法找回。</p>')
      submit.textContent = '创建空白共享笔记本'
    }
    form.insertAdjacentHTML('beforeend', '<a href="/?local=1">查看此浏览器的旧笔记</a>')
  }
  screen.hidden = false
  const firstField = form.elements.setup || form.elements.pass
  firstField.focus()
  return new Promise(resolve => {
    form.onsubmit = async e => {
      e.preventDefault()
      if (submit.disabled) return
      submit.disabled = true
      error.hidden = true
      try {
        if (setup && form.elements.pass.value !== form.elements.repeat.value) throw Error('两次密码不一致')
        const record = await unlock(form.elements.pass.value, form.elements.trust.checked, form.elements.setup?.value)
        form.reset()
        screen.hidden = true
        resolve(record)
      } catch (err) {
        error.textContent = err.message
        error.hidden = false
        form.elements.pass.select()
      } finally { submit.disabled = false }
    }
  })
}
openVault(login, joinShared).then(async initial => {
  if (shared && !initial?.sync?.code) throw Error('共享配置异常')
  if (legacy) $('.brand strong').textContent = '本机旧笔记'
  if (shared) statusText = '检查同步中'
  await watch(initial, () => {
    batch = null
    closeMenu()
    closeDialog()
    if (!root.hidden) refresh()
  }, status)
  $('[data-action=lock]').hidden = !enabled()
  root.hidden = false
  refresh()
  handleLaunch()
  addEventListener('hashchange', handleLaunch)
}).catch(() => {
  $('#login').hidden = false
  $('#login form').textContent = '无法打开笔记。请检查网络和浏览器存储权限并刷新，不要清除站点数据。'
})
if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {})
