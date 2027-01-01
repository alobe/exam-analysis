// The example has 12 five-point objective questions and 8 five-point subparts.
// Keep each student's original total. Only generate details for synthetic data.
const names =
  '陈思远 林雨桐 张浩然 王梓涵 李明轩 赵一诺 周子墨 刘诗涵 孙嘉怡 吴俊杰 徐子涵 丁可欣 许嘉豪 蒋星辰 郑若曦 叶清扬 何雨欣 马小川 杨嘉诚 沈佳宁 朱悦 罗晨 黄晓东 彭一凡 杜思源 夏明月 郭小雨 余文博 高卓 方逸凡 魏可 唐沐阳 谢思琪 潘思远 梁嘉慧 田心 邹子轩 陈思彤 姚安琪 袁宇航 徐安然 韩笑'.split(
    ' ',
  )
const scores = [
  96, 88, 75, 92, 84, 58, 89, 79, 98, 94, 86, 77, 90, 83, 82, 82, 84, 74, 78,
  67, 92, 86, 95, 85, 79, 73, 60, 65, 68, 85, 82, 83, 94, 78, 76, 85, 84, 81,
  56, 91, 88, 64,
]

function exampleItems(i) {
  let seed = (i + 1) * 3781
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296
  const items = Array.from({ length: 20 }, (_, j) => ({
    path: [j < 8 ? '一、选择题' : j < 12 ? '二、填空题' : '三、解答题'],
    q:
      j < 12
        ? '第 ' + (j + 1) + ' 题'
        : '第 ' +
          (13 + Math.floor((j - 12) / 2)) +
          ' 题（' +
          (1 + (j % 2)) +
          '）',
    type: j < 6 ? '单选题' : j < 8 ? '多选题' : j < 12 ? '填空题' : '解答题',
    max: 5,
    points: 5,
  }))
  let loss = 100 - scores[i]
  const wrong = Math.min(Math.floor(loss / 5), Math.round(loss * 0.117))
  const order = [0.45, 0.7, 0.65, 1.05, 1.25, 0.58, 1.45, 2, 0.8, 1.1, 1.3, 2.1]
    .map((weight, index) => ({ index, rank: random() * weight }))
    .sort((a, b) => b.rank - a.rank)
  for (const { index } of order.slice(0, wrong)) {
    items[index].points = 0
    loss -= 5
  }
  while (loss > 0) {
    const item = items[12 + Math.floor(Math.sqrt(random()) * 8)]
    if (item.points > 0) {
      item.points--
      loss--
    }
  }
  return items
}

export function demoRows(uid) {
  return names.map((name, i) => ({
    id: uid(),
    name,
    num: String(20260101 + i),
    score: scores[i],
    status: '已完成',
    items: exampleItems(i),
  }))
}

export function upgradeDemo(exam) {
  if (!exam.demo || exam.max !== 100 || exam.demoVersion >= 3) return
  for (const row of exam.rows) {
    const i = Number(row.num) - 20260101
    if (
      !Number.isInteger(i) ||
      i < 0 ||
      i >= names.length ||
      row.file ||
      row.name !== names[i] ||
      row.score !== scores[i] ||
      row.status !== '已完成' ||
      ![3, 20].includes(row.items.length)
    )
      continue
    if (row.items.length === 20) {
      const expected = exampleItems(i)
      if (
        !exam.questions?.length &&
        row.items.every(
          (item, j) =>
            !item.path &&
            !item.note &&
            item.type === (j < 8 ? '选择题' : expected[j].type) &&
            ['q', 'max', 'points'].every(
              (key) => item[key] === expected[j][key],
            ),
        )
      )
        row.items = expected
      continue
    }
    const a = Math.round(row.score * 0.4),
      b = Math.round(row.score * 0.2)
    if (
      ['一、选择题', '二、填空题', '三、解答题'].every(
        (q, j) =>
          row.items[j].q === q &&
          row.items[j].points === [a, b, row.score - a - b][j] &&
          !row.items[j].note &&
          !row.items[j].max,
      )
    ) {
      row.items = exampleItems(i)
    }
  }
  exam.demoVersion = 3
}
