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
  const names =
    '陈思远 林雨桐 张浩然 王梓涵 李明轩 赵一诺 周子墨 刘诗涵 孙嘉怡 吴俊杰 徐子涵 丁可欣 许嘉豪 蒋星辰 郑若曦 叶清扬 何雨欣 马小川 杨嘉诚 沈佳宁 朱悦 罗晨 黄晓东 彭一凡 杜思源 夏明月 郭小雨 余文博 高卓 方逸凡 魏可 唐沐阳 谢思琪 潘思远 梁嘉慧 田心 邹子轩 陈思彤 姚安琪 袁宇航 徐安然 韩笑'.split(
      ' ',
    )
  const scores = [
    96, 88, 75, 92, 84, 58, 89, 79, 98, 94, 86, 77, 90, 83, 82, 82, 84, 74, 78,
    67, 92, 86, 95, 85, 79, 73, 60, 65, 68, 85, 82, 83, 94, 78, 76, 85, 84, 81,
    56, 91, 88, 64,
  ]
  const rows = names.map((name, i) => {
    const score = scores[i]
    const points = [Math.round(score * 0.4), Math.round(score * 0.2)]
    return {
      id: uid(),
      name,
      num: String(20260101 + i),
      score,
      status: '已完成',
      items: ['一、选择题', '二、填空题', '三、解答题'].map((q, k) => ({
        q,
        points: points[k] ?? score - points[0] - points[1],
      })),
    }
  })
  const exam = {
    id: uid(),
    title: '高一数学期中考试',
    cls: '高一（3）班',
    date: '2026-11-12',
    max: 100,
    rows,
    demo: true,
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
  const items = Array.isArray(data.items)
    ? data.items.slice(0, 300).map((i) => ({
        q: str(i?.q),
        points: number(i?.points),
        note: str(i?.note),
      }))
    : []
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
  const questions = [
    ...new Set(exam.rows.flatMap((r) => r.items.map((t) => t.q))),
  ]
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
    ...exam.rows.map((r) => [
      exam.title,
      exam.cls,
      exam.date,
      r.name,
      r.num,
      exam.max,
      r.status === '已完成' ? r.score : '',
      r.status,
      r.note,
      ...questions.map((q) =>
        r.status === '已完成' ? r.items.find((t) => t.q === q)?.points : '',
      ),
    ]),
  ]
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
  a.download = exam.title + '-成绩.csv'
  a.href = URL.createObjectURL(
    new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }),
  )
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
