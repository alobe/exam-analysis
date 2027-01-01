import { demoRows } from './demo.js'
import {
  questionId,
  formatRate,
  questionLabel,
  fullLabel,
  parsePath,
  pathText,
} from './questions.js'
import { directModel } from './model.js'
export const isPages = import.meta.env?.MODE === 'pages'
export const uid = () =>
  crypto.randomUUID?.() ??
  Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-')
export const round = (n) => Math.round(n * 100) / 100
export const defaults = {
  base: 'https://api.openai.com/v1',
  model: 'gpt-4o-mini',
  mode: 'read',
}
export function seed() {
  const rows = demoRows(uid)
  const exam = {
    id: uid(),
    title: '高一数学期中考试',
    cls: '高一（3）班',
    date: '2026-11-12',
    max: 100,
    rows,
    demo: true,
    demoVersion: 3,
  }
  return { exams: [exam], current: exam.id, config: defaults }
}
export function stats({ rows, max }) {
  const scores = rows.filter((r) => r.status === '已完成').map((r) => r.score)
  const n = scores.length
  const pass = scores.filter((s) => s * 100 >= max * 60).length
  const bins = [0, 0, 0, 0, 0]
  for (const s of scores)
    bins[[60, 70, 80, 90, 101].findIndex((v) => s * 100 < v * max)]++
  return {
    n,
    avg: n ? +(scores.reduce((a, b) => a + b, 0) / n).toFixed(1) : '—',
    high: n ? Math.max(...scores) : '—',
    low: n ? Math.min(...scores) : '—',
    rate: n ? +((pass * 100) / n).toFixed(1) : '—',
    bins,
    pass,
  }
}
export function result(data, max) {
  const str = (v) =>
    ['number', 'string'].includes(typeof v)
      ? String(v).trim().slice(0, 2000)
      : ''
  const number = (v) =>
    str(v) && Number.isFinite(+v) && +v >= 0 && +v <= max ? round(+v) : null
  const items = []
  function collect(list, parent = [], inheritedType = '', depth = 0) {
    if (!Array.isArray(list) || depth > 12) return
    for (const i of list) {
      if (items.length >= 300) break
      if (!i || typeof i !== 'object') continue
      const children = [i.children, i.items, i.questions].find(
        (v) => Array.isArray(v) && v.length,
      )
      const q = str(i.q ?? i.number ?? i.title)
      const type = str(i.type).slice(0, 40) || inheritedType
      const source = i.path ?? [i.section, i.group, i.parent].filter(Boolean)
      const path = parsePath(source)
        .slice(0, 12)
        .map((x) => x.slice(0, 120))
      const location = path.length ? path : parent
      if (children) {
        collect(children, q ? [...location, q] : location, type, depth + 1)
        continue
      }
      items.push({
        path: location,
        q,
        type,
        points: number(i.points),
        max: number(i.max ?? i.maxPoints ?? i.fullScore ?? i.max_score) || null,
        note: str(i.note),
        ...(i.summary === true || i.kind === 'subtotal'
          ? { summary: true }
          : {}),
      })
    }
  }
  collect(data.items ?? data.questions)
  return {
    name: str(data.name),
    num: str(data.num),
    score: number(data.score),
    items,
    note: str(data.note),
    status: '待复核',
  }
}
export async function modelApi(payload) {
  if (isPages) return directModel(payload)
  const res = await fetch('/api/model', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  })
  if (res.headers.get('content-type')?.includes('json')) {
    const data = await res.json()
    if (!res.ok) throw Error(data.error)
    return data
  }
  throw Error('请求未成功，请检查网络和图片大小')
}
export async function photo(file) {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type) || file.size > 20 * 1024 ** 2)
    throw Error('请使用 20 MB 以内的 JPG、PNG 或 WebP 图片')
  const img = await createImageBitmap(file)
  const canvas = document.createElement('canvas')
  const scale = Math.min(1, 2400 / Math.max(img.width, img.height))
  canvas.width = Math.max(1, Math.round(img.width * scale))
  canvas.height = Math.max(1, Math.round(img.height * scale))
  const ctx = canvas.getContext('2d')
  ctx.fillStyle = 'white'
  ctx.fillRect(0, 0, canvas.width, canvas.height)
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
  img.close()
  return canvas.toDataURL('image/jpeg', 0.89)
}
export function exportCSV(exam) {
  const labels = new Map()
  for (const t of [
    ...(exam.questions || []),
    ...exam.rows.flatMap((r) => r.items),
  ]) {
    const id = questionId(t)
    if (t.q && !labels.has(id)) labels.set(id, fullLabel(t))
  }
  const questions = [...labels.values()]
  const grid = [
    [
      '考试',
      '班级',
      '日期',
      '姓名',
      '学号',
      '满分',
      '确认得分',
      '状态',
      '备注',
      ...questions,
    ],
    ...exam.rows.map((r) => {
      const confirmed = r.status === '已完成'
      const points = new Map(r.items.map((t) => [questionId(t), t.points]))
      return [
        exam.title,
        exam.cls,
        exam.date,
        r.name,
        r.num,
        exam.max,
        confirmed ? r.score : '',
        r.status,
        r.note,
        ...[...labels.keys()].map((id) => (confirmed ? points.get(id) : '')),
      ]
    }),
  ]
  downloadCSV(exam.title + '-成绩.csv', grid)
}

export function exportRates(exam, entries, n) {
  const grid = [
    [
      '考试',
      '班级',
      '所属大题 / 题组',
      '题号',
      '题型',
      '满分',
      '有效份数',
      '缺失份数',
      '实得总分',
      '应得总分',
      '得分率',
      '满分人数',
      '部分得分人数',
      '零分人数',
    ],
    ...entries.map((t) => [
      exam.title,
      exam.cls,
      pathText(t.path),
      questionLabel(t.q),
      t.type,
      t.conflict ? '分值冲突' : t.max,
      t.count,
      n - t.count,
      t.total,
      t.rate == null ? '' : t.possible,
      t.rate == null ? '' : formatRate(t.rate),
      t.rate == null ? '' : t.full,
      t.rate == null ? '' : t.count - t.full - t.zero,
      t.zero,
    ]),
  ]
  downloadCSV(exam.title + '-小题得分率.csv', grid)
}

function downloadCSV(filename, grid) {
  const csv = grid
    .map((row) =>
      row
        .map(
          (v) =>
            '"' +
            String(v ?? '')
              .replace(/^(?=\s*[=+@-])/, "'")
              .replaceAll('"', '""') +
            '"',
        )
        .join(','),
    )
    .join('\r\n')
  const a = document.createElement('a')
  a.download = filename
  a.href = URL.createObjectURL(
    new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }),
  )
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
