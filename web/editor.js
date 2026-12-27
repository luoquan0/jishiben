import { Editor } from '@tiptap/core'
import StarterKit from '@tiptap/starter-kit'
import Highlight from '@tiptap/extension-highlight'
import { TaskItem, TaskList } from '@tiptap/extension-list'
import { $, menu, modal } from './ui.js'
import { button, icon, escape } from './icons.js'
import { withoutDone, summary } from './model.js'

const controls = [
  ['bold', '粗体', 'Bold'], ['italic', '斜体', 'Italic'], ['underline', '下划线', 'Underline'],
  ['strike', '删除线', 'Strikethrough'], ['highlight', '高亮', 'Highlighter'], null,
  ['bulletList', '无序列表', 'List'], ['orderedList', '有序列表', 'ListOrdered'],
  ['taskList', '待办清单', 'ListChecks'], null,
  ['blockquote', '引用', 'Quote'], ['code', '行内代码', 'Code'], ['link', '链接', 'Link2'],
  null, ['undo', '撤销', 'Undo2'], ['redo', '重做', 'Redo2'],
]
const headings = ['正文', '大标题', '小标题', '三级标题']

export function toolbar() {
  return `<div id="toolbar" role="toolbar" aria-label="正文格式">
    <button class="heading-picker" type="button" data-action="format-heading"><span>正文</span>${icon('ChevronDown', 14)}</button>
    <i class="divider"></i>
    ${controls.map(item => item ? button('format-' + item[0], item[1], item[2], '', 17) : '<i class="divider"></i>').join('')}
    ${button('format-more', '更多格式', 'Ellipsis')}
  </div>`
}

function refreshBar(editor) {
  if (!$('#toolbar')) return
  for (const el of document.querySelectorAll('#toolbar .icon-button')) {
    const key = el.dataset.action.slice(7)
    if (key === 'undo' || key === 'redo') el.disabled = !editor.can()[key]()
    else el.classList.toggle('active', editor.isActive(key))
  }
  const level = editor.getAttributes('heading').level || 0
  $('.heading-picker span').textContent = headings[level]
}

function run(editor, el, key = el.dataset.action.slice(7)) {
  if (key === 'more') {
    menu(el, controls.filter(item => item && !$(`#toolbar [data-action=format-${item[0]}]`).offsetWidth)
      .map(([key, label, glyph]) => [label, glyph, () => run(editor, el, key), editor.isActive(key)]))
  } else if (key === 'heading') {
    menu(el, headings.map((label, level) => [
      label, null, () => {
        const chain = editor.chain().focus()
        if (level) chain.setHeading({ level }).run()
        else chain.setParagraph().run()
      }, level ? editor.isActive('heading', { level }) : editor.isActive('paragraph'),
    ]))
  } else if (key === 'link') {
    const current = editor.getAttributes('link').href || ''
    modal('编辑链接', `<label>链接地址<input name="href" type="url" placeholder="https://" value="${escape(current)}" autofocus></label>`, {
      label: '应用', submit: ({ href }) => {
        const chain = editor.chain().focus().extendMarkRange('link')
        if (!href) return chain.unsetLink().run()
        if (!/^https?:\/\//i.test(href)) throw Error('请输入 HTTP 或 HTTPS 地址')
        if (editor.state.selection.empty && !current) {
          chain.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run()
        } else chain.setLink({ href }).run()
      },
    })
  } else {
    const method = ['undo', 'redo'].includes(key) ? key : 'toggle' + key[0].toUpperCase() + key.slice(1)
    editor.chain().focus()[method]().run()
  }
}

export function makeEditor(note, changed) {
  const editor = new Editor({
    element: $('#content'), content: note.content, editable: !note.deleted, injectCSS: false,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        link: { openOnClick: false, autolink: true, defaultProtocol: 'https' },
        trailingNode: false,
      }),
      Highlight, TaskList, TaskItem.configure({ a11y: { checkboxLabel: node => node.textContent || '待办事项' } }),
    ],
    editorProps: { attributes: { 'aria-label': '笔记正文', role: 'textbox', 'aria-multiline': 'true', spellcheck: 'false' } },
    onUpdate({ editor }) {
      note.content = editor.getJSON()
      changed(note)
      updateCounts(note)
    },
    onTransaction({ editor }) { refreshBar(editor) },
  })
  const bar = $('#toolbar')
  if (bar) {
    refreshBar(editor)
    bar.onmousedown = e => e.preventDefault()
    bar.onclick = e => {
      const el = e.target.closest('button')
      if (el) run(editor, el)
    }
  }
  $('#content').onclick = event => {
    const a = event.target.closest('a')
    if (a) {
      event.preventDefault()
      if (/^https?:/.test(a.href)) window.open(a.href, '_blank', 'noopener,noreferrer')
    }
  }
  updateCounts(note)
  return editor
}

export function updateCounts(note) {
  const { count, total, done } = summary(note)
  const progress = !total ? '' : `<span class="progress-info">${icon('SquareCheck', 15)}${done} / ${total} 已完成</span>
    <progress value="${done}" max="${total}"></progress>
    ${done && !note.deleted ? '<button data-action="clear-done">清除已完成</button>' : ''}`
  $('#counts').innerHTML = `${progress}<span class="spacer"></span><span>${count} 字</span>`
}

export function clearDone(editor) {
  editor.chain().focus().setContent(withoutDone(editor.getJSON())).run()
}
