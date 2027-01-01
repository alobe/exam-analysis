import test from 'node:test'
import assert from 'node:assert/strict'
import { seed, result, stats } from './data.js'
import { upgradeDemo } from './demo.js'
import {
  questionStats,
  questionGuide,
  questionKey,
  questionId,
  groupedQuestions,
  structureError,
  fullLabel,
  applyQuestions,
  pathText,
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
    ['3', '13(1)', '13(2)'].map((q) => questionId({ q })),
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

test('同一题型跨大题汇总，重号不合并，多层题组按应得分加权', () => {
  const items = [
    {
      path: ['一、阅读', '材料甲'],
      q: '1',
      type: '信息提取',
      max: 2,
      points: 2,
    },
    { path: ['一、阅读', '材料甲'], q: '2', type: '辨析题', max: 8, points: 2 },
    {
      path: ['一、阅读', '材料乙'],
      q: '1',
      type: '信息提取',
      max: 3,
      points: 0,
    },
    { path: ['二、写作'], q: '1', type: '辨析题', max: 2, points: 2 },
    { path: [], q: '作文', type: '写作', max: 10, points: 5 },
  ]
  const exam = {
    ...base,
    rows: [
      paper(items),
      paper(items.map((t, i) => ({ ...t, points: [0, null, 3, null, 10][i] }))),
    ],
  }
  assert.equal(structureError(items), '')
  const entries = questionStats(exam)
  assert.equal(entries.length, 5)
  assert.equal(new Set(entries.map((t) => t.id)).size, 5)
  const { root, groups } = groupedQuestions(entries, 'structure')
  assert.deepEqual(
    root.map((t) => t.label || t.q),
    ['一、阅读', '二、写作', '作文'],
  )
  assert.deepEqual(
    [...groups.values()].map((t) => [
      t.label,
      t.size,
      t.max,
      t.total,
      t.possible,
    ]),
    [
      ['一、阅读', 3, 13, 7, 18],
      ['材料甲', 2, 10, 4, 12],
      ['材料乙', 1, 3, 3, 6],
      ['二、写作', 1, 2, 2, 2],
    ],
  )
  assert.equal(formatRate(root[0].rate), '38.9%')
  assert.equal(formatRate(root[0].children[0].rate), '33.3%')
  const types = groupedQuestions(entries, 'type').root
  assert.deepEqual(
    types.map((t) => [t.label, t.size, t.rate]),
    [
      ['信息提取', 2, 50],
      ['辨析题', 2, 40],
      ['写作', 1, 75],
    ],
  )
  assert.equal(groupedQuestions(entries, 'flat', 1).root[0].rate, 25)
  assert.equal(
    groupedQuestions(entries, 'structure', -1).root[0].label,
    '二、写作',
  )
})

test('自定义题号、多层题组、题型和成绩随结构变更保留', () => {
  const source = {
    path: ['甲卷', '听力', '对话一'],
    q: 'A',
    type: '听辨',
    max: 5,
    points: 1.5,
    note: '得分依据',
  }
  const other = { ...source, path: ['乙卷', '听力', '对话一'], points: 4.5 }
  const exam = {
    ...base,
    rows: [paper([source, other]), paper([source], '待复核')],
  }
  const entries = questionStats(exam)
  assert.equal(entries.length, 2)
  const edits = entries.map((t, i) =>
    i
      ? t
      : {
          ...t,
          path: ['第一部分', '材料 A'],
          q: '判断理由',
          type: '开放题',
          max: 3,
        },
  )
  const changed = applyQuestions(exam, edits)
  assert.equal(questionStats(changed)[0].rate, 50)
  assert.equal(questionStats(changed)[1].rate, 90)
  for (const row of changed.rows) {
    assert.equal(fullLabel(row.items[0]), '第一部分 / 材料 A / 判断理由')
    assert.equal(row.items[0].note, '得分依据')
    assert.equal(row.items[0].points, 1.5)
  }
  assert.equal(changed.rows[0].items[1].points, 4.5)
  assert.equal(pathText(questionGuide(changed)[0].path), '第一部分 / 材料 A')
  assert.equal(questionGuide(changed)[0].type, '开放题')
  assert.equal(source.path[0], '甲卷')
  assert.match(structureError([source, { ...source, type: '新题型' }]), /重复/)
  assert.match(
    structureError([source, { path: ['甲卷', '听力'], q: '对话一' }]),
    /整题小计/,
  )
  assert.equal(
    questionId({ path: ['三', '第 13 题'], q: '（1）' }),
    questionId({ path: ['三'], q: '13.1' }),
  )
})

test('可读取嵌套的模型输出，只保留末级得分，题号信息不足时提示归属', () => {
  const output = result(
    {
      score: 6,
      items: [
        {
          q: '甲',
          type: '选择题',
          points: 4,
          children: [
            { q: '1', points: 2, max: 2 },
            { q: '2', type: '多项选择', points: 2, max: 3 },
          ],
        },
        { q: '乙', items: [{ q: '1', type: '作图题', points: 2, max: 4 }] },
      ],
    },
    100,
  )
  assert.deepEqual(
    output.items.map((x) => [...x.path, x.q, x.type]),
    [
      ['甲', '1', '选择题'],
      ['甲', '2', '多项选择'],
      ['乙', '1', '作图题'],
    ],
  )
  const guide = questionGuide({ ...base, rows: [paper(output.items)] })
  assert.deepEqual(
    guide.map((t) => t.max),
    [2, 3, 4],
  )
  const [first, second] = reviewItems(
    paper([{ q: '1' }, { q: '2' }], '待复核'),
    guide,
  )
  assert.ok(first.ambiguous)
  assert.equal(first.max, null)
  assert.equal(second.max, 3)
  assert.deepEqual(second.path, ['甲'])
  assert.equal(second.type, '多项选择')
})

test('父题小计不和小问重复统计，分值未知时不虚报整组得分率', () => {
  const items = [
    { path: ['甲'], q: '1', max: 10, points: 8 },
    { path: ['甲', '第 1 题'], q: '（1）', max: 4, points: 3 },
    { path: ['甲', '第 1 题'], q: '（2）', max: null, points: 5 },
    { path: ['乙'], q: '1', max: 4, points: 4 },
  ]
  const entries = questionStats({ ...base, rows: [paper(items)] })
  assert.equal(entries.length, 3)
  const { root } = groupedQuestions(entries, 'structure')
  assert.equal(root[0].rate, null)
  assert.equal(root[0].incomplete, true)
  assert.equal(root[1].rate, 100)
  assert.equal(root[0].papers.size, 1)
})

test('只迁移未修改的旧版示例，保留自建试卷与用户自定义分值', () => {
  const demo = seed().exams[0]
  const before = demo.rows[0]
  const items = before.items.map(({ path, ...t }, i) =>
    i < 8 ? { ...t, type: '选择题' } : t,
  )
  const original = { ...before, items }
  const modified = {
    ...before,
    items: items.map((t, i) => (i ? t : { ...t, type: '我的题型' })),
  }
  const exam = { ...demo, demoVersion: 2, rows: [original, modified] }
  upgradeDemo(exam)
  assert.equal(original.items[0].path[0], '一、选择题')
  assert.equal(modified.items[0].path, undefined)
  assert.equal(modified.items[0].type, '我的题型')
  assert.equal(exam.demoVersion, 3)
  const custom = {
    ...demo,
    demoVersion: 2,
    rows: [{ ...before, items }],
    questions: [{ q: '1', max: 3 }],
  }
  upgradeDemo(custom)
  assert.equal(custom.rows[0].items[0].path, undefined)
})

test('已复核的题目结构按考试保存，后续批次不依赖某位学生的考卷', () => {
  const row = {
    id: 'r',
    ...paper([
      { path: ['识图与作图'], q: 'A', points: 2, max: 4, type: '作图题' },
    ]),
  }
  const exam = confirmRow({ ...base, rows: [row] }, row)
  const guide = questionGuide({ ...exam, rows: [] })
  assert.deepEqual(guide, [
    { path: ['识图与作图'], q: 'A', type: '作图题', max: 4 },
  ])
  assert.equal(guide[0].points, undefined)
})

test('待复核的原始题型和分值与设置不同时，保留原值供人工核对', () => {
  const detected = { path: ['阅读'], q: '1', type: '判断题', max: 2, points: 1 }
  const row = paper([detected], '待复核')
  const target = {
    id: questionId(detected),
    path: ['文段'],
    q: '1',
    type: '多选题',
    max: 5,
  }
  const exam = applyQuestions({ ...base, rows: [row] }, [target])
  const [item] = reviewItems(exam.rows[0], questionGuide(exam))
  assert.equal(item.type, '多选题')
  assert.equal(item.detectedType, '判断题')
  assert.equal(item.max, 5)
  assert.equal(item.detectedMax, 2)
  assert.equal(item.points, 1)
})
