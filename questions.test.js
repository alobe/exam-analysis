import test from 'node:test'
import assert from 'node:assert/strict'
import { seed, result, stats } from './data.js'
import { upgradeDemo } from './demo.js'
import {
  questionStats,
  questionGuide,
  questionKey,
  formatRate,
  confirmRow,
  reviewItems,
} from './questions.js'

const paper = (items, status = '已完成') => ({ items, status })
const base = { max: 100, rows: [] }
test('区分小问，统一全半角题号，保留重新编号的大题前缀', () => {
  for (const q of [
    '第 １３ 题（１）',
    '13(1)',
    '013.01',
    '13-1',
    '第13题第1问',
  ])
    assert.equal(questionKey(q), '13(1)')
  assert.notEqual(questionKey('一、1'), questionKey('二、1'))
  const questions = questionStats({
    ...base,
    rows: [
      paper([
        { q: '二、填空题', points: 10 },
        { q: '第 13 题', points: 9 },
        { q: '13(2)', points: 4, max: 5 },
        { q: '13(1)', points: 5, max: 5 },
        { q: '第 3 题', points: 1, max: 2 },
      ]),
    ],
  })
  assert.deepEqual(
    questions.map((t) => t.id),
    ['3', '13(1)', '13(2)'],
  )
  assert.deepEqual(
    questions.map((t) => t.rate),
    [50, 100, 80],
  )
})
test('零分进入分母，缺失、未复核、分析失败和重复题号不重复计数', () => {
  const exam = {
    ...base,
    rows: [
      paper([
        { q: '1', points: 5, max: 5 },
        { q: '第 1 题', points: 5 },
      ]),
      paper([{ q: '1', points: 0 }]),
      paper([{ q: '1', points: 2.5 }]),
      paper([{ q: '1', points: null }]),
      paper([]),
      paper([{ q: '1', points: 5, max: 50 }], '待复核'),
      paper([{ q: '1', points: 5 }], '分析失败'),
    ],
  }
  const [first] = questionStats(exam)
  assert.deepEqual(
    [
      first.total,
      first.possible,
      first.count,
      first.full,
      first.zero,
      first.rate,
    ],
    [7.5, 15, 3, 1, 1, 50],
  )
  assert.equal(formatRate(first.rate), '50%')
  const [zero] = questionStats({
    ...base,
    rows: [paper([{ q: '1', points: 0, max: 5 }])],
  })
  assert.equal(formatRate(zero.rate), '0%')
  assert.equal(
    formatRate(
      questionStats({ ...base, questions: [{ q: '1', max: 5 }] })[0].rate,
    ),
    '—',
  )
})
test('分值缺失时不用最高分推测，补充分值后更新历史统计，冲突需复核', () => {
  const exam = { ...base, rows: [paper([{ q: '3', points: 4 }])] }
  assert.equal(questionStats(exam)[0].rate, null)
  const questions = [{ q: '第 3 题', max: 5, type: '解答题' }]
  assert.equal(questionStats({ ...exam, questions })[0].rate, 80)
  assert.equal(
    questionStats({ ...exam, questions: [{ q: '3', max: 2 }] })[0].rate,
    null,
  )
  const conflict = {
    ...base,
    rows: [
      paper([{ q: '3', max: 4, points: 1 }]),
      paper([{ q: '3', max: 5, points: 4 }]),
    ],
  }
  assert.ok(questionStats(conflict)[0].conflict)
  assert.equal(questionStats({ ...conflict, questions })[0].rate, 50)
  const guide = questionGuide({ ...exam, questions })
  const [item] = reviewItems(
    paper([{ q: '3', max: 6, points: 3 }], '待复核'),
    guide,
  )
  assert.equal(item.detectedMax, 6)
  assert.equal(item.max, 5)
  const confirmed = confirmRow(
    { ...exam, questions },
    { ...exam.rows[0], items: [{ q: '3', max: 8, points: 4 }] },
  )
  assert.equal(questionStats(confirmed)[0].rate, 50)
})
test('处理小数与不完整的视觉模型返回值', () => {
  const response = result(
    {
      items: [
        { q: '3(1)', points: 0, max: 2, type: '填空题' },
        { q: '3(2)', points: null, max: null },
        { q: '3(3)', points: 0.3, maxPoints: 0.5 },
      ],
    },
    100,
  )
  assert.deepEqual(
    response.items.map((t) => [t.points, t.max]),
    [
      [0, 2],
      [null, null],
      [0.3, 0.5],
    ],
  )
  assert.equal(
    questionStats({ ...base, rows: [paper(response.items)] })[2].rate,
    60,
  )
  assert.equal(questionStats({ ...base, rows: [response] }).length, 0)
})
test('旧版示例迁移只升级原始示例明细，不拆分用户考卷', () => {
  const exam = seed().exams[0]
  assert.equal(questionStats(exam).length, 20)
  for (const r of exam.rows)
    assert.equal(
      r.items.reduce((n, t) => n + t.points, 0),
      r.score,
    )
  assert.equal(stats(exam).avg, 81.1)
  const unchanged = {
    ...exam.rows[0],
    items: ['一、选择题', '二、填空题', '三、解答题'].map((q, i) => ({
      q,
      points: [38, 19, 39][i],
    })),
  }
  const submitted = { ...unchanged, file: 'paper.jpg' }
  const custom = {
    ...unchanged,
    items: unchanged.items.map((t) => ({ ...t, note: '教师记录' })),
  }
  const legacy = {
    ...exam,
    demoVersion: undefined,
    rows: [unchanged, submitted, custom],
  }
  upgradeDemo(legacy)
  assert.equal(unchanged.items.length, 20)
  assert.equal(submitted.items.length, 3)
  assert.equal(custom.items.length, 3)
  assert.deepEqual(questionStats({ ...base, rows: [submitted] }), [])
})
