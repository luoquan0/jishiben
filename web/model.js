export const uid = () => {
  if (crypto.randomUUID) return crypto.randomUUID()
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 15) | 64
  bytes[8] = (bytes[8] & 63) | 128
  return Array.from(bytes, (b, i) => ([4, 6, 8, 10].includes(i) ? '-' : '') + b.toString(16).padStart(2, '0')).join('')
}
export const text = (value, marks) => ({ type: 'text', text: value, ...(marks && { marks }) })
export const paragraph = (value = '') => ({ type: 'paragraph', content: value ? [text(value)] : [] })
export const documentOf = (...content) => ({ type: 'doc', content })
const heading = value => ({ type: 'heading', attrs: { level: 2 }, content: [text(value)] })
export const checklist = (items, done = 0) => ({
  type: 'taskList',
  content: items.map((value, i) => ({
    type: 'taskItem', attrs: { checked: i < done }, content: [paragraph(value)],
  })),
})

export function newNote(fields = {}) {
  const now = Date.now()
  return {
    id: uid(), created: now, updated: now, title: '', tags: [], folder: '',
    content: documentOf(paragraph()), ...fields,
  }
}

export function daily(book, date = new Date()) {
  const day = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-')
  const existing = book.notes.find(n => n.day === day && !n.deleted)
  if (existing) return existing
  let label = book.tags.find(t => t.name === '每日')
  if (!label) {
    label = { id: uid(), name: '每日', color: 5 }
    book.tags.push(label)
  }
  const note = newNote({
    day, title: `${day} 每日清单`, tags: [label.id], content: documentOf(checklist([''])),
  })
  book.notes.unshift(note)
  return note
}

export function starterBook() {
  const folders = ['工作笔记', '生活日常', '学习成长', '灵感收集'].map((name, color) => ({ id: uid(), name, color }))
  const tags = ['旅行', '计划', '工作', '灵感', '阅读', '生活'].map((name, color) => ({ id: uid(), name, color }))
  function seed(title, folder, labels, age, content, extra = {}) {
    const at = Date.now() - age * 60000
    return newNote({
      title, folder: folders[folder].id, tags: labels.map(i => tags[i].id),
      content, created: at, updated: at, sample: true, ...extra,
    })
  }
  return {
    format: 1, folders, tags,
    notes: [
      seed('周末露营计划', 1, [0, 1], 1, documentOf(
        paragraph('趁着周末天气好，约上朋友去湖边露营，放慢节奏，好好享受大自然。'),
        heading('装备清单'),
        checklist(['帐篷、天幕和防潮垫', '睡袋和折叠桌椅', '便携炉具、气罐和餐具', '露营灯、充电宝和驱蚊水', '相机和备用电池'], 2),
        heading('行程安排'),
        { type: 'bulletList', content: ['09:00  集合出发，沿途采购食材', '11:30  到达营地，搭帐篷、准备午餐', '16:00  湖边散步，等日落，拍合照'].map(value => ({ type: 'listItem', content: [paragraph(value)] })) },
        { type: 'blockquote', content: [paragraph('离开前记得带走所有垃圾，让湖边和来时一样干净。')] },
      ), { pinned: true, favorite: true, cover: true }),
      seed('产品迭代周会', 0, [2], 95, documentOf(
        paragraph('本周重点：优化首页交互，梳理新版需求优先级。'),
        heading('会议结论'), paragraph('简化首次使用流程，下周三前完成原型评审。'),
        checklist(['整理用户访谈记录', '和研发确认排期', '更新版本发布文档'], 1),
      ), { pinned: true }),
      seed('今日待办', 1, [1, 5], 180, documentOf(
        checklist(['取快递，顺路买一束花', '整理书桌', '预约周四的羽毛球场地', '睡前读书半小时'], 1),
      )),
      seed('《原子习惯》读书笔记', 2, [4], 1480, documentOf(
        paragraph('把想做的事变得足够简单，从每天两分钟开始。'),
        heading('关于环境'), paragraph('把书放在枕边，把跑鞋放在门口。想培养的习惯，最好一眼就能看到。'),
      ), { favorite: true }),
      seed('一些有趣的想法', 3, [3], 1710, documentOf(
        paragraph('做一个记录城市声音的小地图，留住那些转瞬即逝的声音。'),
        paragraph('旧书店的门铃、雨天的屋檐、地铁站清晨第一班车。'),
      )),
      seed('手冲咖啡记录', 1, [5], 3000, documentOf(
        paragraph('埃塞俄比亚 · 耶加雪菲，水温 92°C，粉水比 1:15。'),
        paragraph('前段花香很清晰，放凉之后有一点柑橘的味道。'),
      )),
      seed('下周工作安排', 0, [2, 1], 4800, documentOf(
        paragraph('跟进设计走查反馈，和团队同步上线进度。'),
        checklist(['完成首页走查', '确认交付时间', '汇总本月数据']),
      )),
      seed('摄影构图练习', 2, [4], 7200, documentOf(
        paragraph('试着用同一支定焦镜头，观察每天经过的街道。'),
      )),
      seed('明信片设计草稿', 3, [3], 8900, documentOf(
        paragraph('用三种颜色画一组四季风景，背面留一小块写日期。'),
      )),
    ],
  }
}

export function summary(note) {
  if (note.secret) return { preview: '', done: 0, total: 0, count: 0 }
  let total = 0, done = 0
  const lines = []
  function walk(node) {
    if (node.type === 'taskItem') {
      total++
      if (node.attrs.checked) done++
    }
    if (node.text) lines.push(node.text)
    node.content?.forEach(walk)
  }
  walk(note.content)
  const preview = lines.join(' ')
  return { preview, total, done, count: preview.replace(/\s/g, '').length }
}

export function withoutDone(node) {
  if (!node.content) return node
  const content = node.content
    .filter(child => !(child.type === 'taskItem' && child.attrs.checked))
    .map(withoutDone)
    .filter(child => child.type !== 'taskList' || child.content.length)
  if (node.type === 'doc' && !content.length) content.push(paragraph())
  return { ...node, content }
}

export function purgeExpired(book, now = Date.now()) {
  const before = book.notes.length
  book.notes = book.notes.filter(n => !n.secret || !n.expires || n.expires > now)
  return before !== book.notes.length
}

export function validateBook(data) {
  const entries = a => Array.isArray(a) && a.every(v => typeof v?.id === 'string' && /^[\da-f-]{36}$/.test(v.id)) &&
    new Set(a.map(v => v.id)).size === a.length
  const collection = a => entries(a) && a.every(v => typeof v.name === 'string' &&
    Number.isInteger(v.color) && v.color >= 0 && v.color < 8)
  if (!data || data.format !== 1 || !collection(data.tags) || !collection(data.folders) ||
    !entries(data.notes) || !data.notes.every(n => typeof n.title === 'string' &&
      Array.isArray(n.tags) && n.tags.every(t => typeof t === 'string') &&
      typeof n.folder === 'string' && Number.isFinite(new Date(n.updated).getTime()) && Number.isFinite(n.updated) && Number.isFinite(n.created) &&
      (n.secret ? typeof n.secret.data === 'string' && typeof n.secret.salt === 'string' && !n.content :
        n.content?.type === 'doc' && Array.isArray(n.content.content)))) {
    throw Error('笔记本格式不正确')
  }
  data.notes.forEach(summary)
  return data
}
