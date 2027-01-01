import assert from 'node:assert/strict'
import test from 'node:test'
import { bodyFor, parseResponse } from './model.js'
import {
  applyQuestions,
  confirmRow,
  groupedQuestions,
  questionGuide,
  questionStats,
  reviewItems,
  sectionMarks,
  structureError,
  questionId,
} from './questions.js'
import {
  scanPaper,
  describePaper,
  prepareQuestions,
  studentPaper,
} from './paper.js'

const raw = (paper) =>
  JSON.stringify({
    choices: [{ message: { content: '\n' + JSON.stringify(paper) + '\n' } }],
  })
const blank = {
  title: '语文阶段练习',
  paperMax: '３０分',
  sections: [
    { path: ['一、阅读'], max: 20 },
    { path: ['二、积累'], max: 10 },
  ],
  items: [
    { path: ['一、阅读', '材料甲'], q: '1', type: '单选题', max: '２．５ 分' },
    { path: ['一、阅读', '材料甲'], q: '2', type: '简答题', max: 7.5 },
    { path: ['一、阅读', '材料乙'], q: '1', type: '简答题', max: 10 },
    { path: ['二、积累'], q: '1', type: '填空题', max: null },
    { path: ['二、积累'], q: '2', type: '填空题', max: null },
  ],
}
const empty = { max: 30, rows: [] }
test('单独识别只给模型发送本次照片和结构任务，不携带已有题目或评分标准', () => {
  const config = {
    model: 'vision',
    images: ['pageA', 'pageB'],
    max: 6543,
    rule: '旧评分规则',
    questions: [{ q: '旧题号', type: '旧题型', max: 13 }],
    reasoning_effort: 'medium',
  }
  const request = JSON.parse(bodyFor({ ...config, mode: 'structure' }))
  const { content } = request.messages[0]
  assert.match(content[0].text, /仅识别试卷结构/)
  assert.doesNotMatch(content[0].text, /旧题号|旧评分规则|旧题型|6543/)
  assert.deepEqual(
    content.slice(1).map((x) => x.image_url.url),
    config.images,
  )
  assert.equal(request.reasoning_effort, 'medium')
  for (const mode of ['read', 'grade']) {
    const prompt = JSON.parse(bodyFor({ ...config, mode })).messages[0]
      .content[0].text
    assert.match(prompt, /未作答题/)
    assert.match(prompt, /旧题号/)
    assert.match(prompt, /独立读取/)
  }
})
test('空白卷无需学生姓名、批阅结果或总分，题组内重号独立，未知的小题满分不均摊', () => {
  const scan = scanPaper(parseResponse(raw(blank), false, 'structure'))
  assert.equal(scan.paperMax, 30)
  assert.deepEqual(describePaper(scan.items), {
    groups: 2,
    questions: 5,
    types: 3,
    missingType: 0,
    missingMax: 2,
  })
  assert.deepEqual(
    scan.items.map((x) => x.max),
    [2.5, 7.5, 10, null, null],
  )
  assert.equal(structureError(scan.items), '')
  const exam = applyQuestions(empty, scan.items, scan.sections)
  assert.deepEqual(exam.rows, [])
  const tree = groupedQuestions(
    questionStats(exam),
    'structure',
    0,
    exam.sections,
  )
  assert.deepEqual(
    tree.root.map((g) => [g.max, g.rate]),
    [
      [20, null],
      [10, null],
    ],
  )
  assert.deepEqual(
    questionGuide(exam).map((t) => t.max),
    [2.5, 7.5, 10, null, null],
  )
  assert.deepEqual(sectionMarks(scan.items, scan.sections), blank.sections)
  const pending = studentPaper(parseResponse(raw(blank), false, 'read'), 30)
  assert.equal(pending.score, null)
  assert.equal(pending.status, '待复核')
  assert.ok(pending.items.every((item) => item.points === null))
  assert.deepEqual(confirmRow(empty, pending).sections, blank.sections)
})
test('样卷即使带批分，也不会把学生姓名、学号、实得分和评语作为题目设置', () => {
  const scan = scanPaper({
    name: '张同学',
    num: '秘密编号',
    score: 98,
    note: '总评内容',
    items: [
      {
        path: ['甲'],
        q: 1,
        max: null,
        type: '作文',
        points: 98,
        note: '评语内容',
      },
    ],
  })
  assert.deepEqual(scan.items, [
    { path: ['甲'], q: '1', type: '作文', max: null },
  ])
  assert.doesNotMatch(
    JSON.stringify(scan),
    /张同学|秘密编号|98|评语内容|总评内容/,
  )
  assert.equal(scan.paperMax, null)
})
test('识别嵌套大题和小问，跨页重复不重复计分，冲突留空核对', () => {
  const scan = scanPaper({
    sections: [
      {
        title: '应用',
        max: 10,
        questions: [
          {
            q: '13',
            max: 10,
            children: [
              { q: '（1）', max: 4, type: '作图题' },
              { q: '（2）', max: 6, type: '计算题' },
            ],
          },
        ],
      },
    ],
    items: [
      { path: ['应用'], q: '13', max: 10 },
      { path: ['应用'], q: '13(1)', type: '作图题', max: 4 },
      { path: ['应用'], q: '13(2)', type: '证明题', max: 8 },
    ],
  })
  assert.equal(scan.items.length, 2)
  assert.equal(scan.duplicates, 2)
  assert.equal(scan.items[0].max, 4)
  assert.equal(scan.items[1].max, null)
  assert.equal(scan.items[1].type, '')
  assert.deepEqual(
    scan.sections.map((t) => t.max),
    [10, 10],
  )
})
test('再次识别默认保护已确认值，保留未出现在扫描页的题与学生的得分', () => {
  const old = { path: ['一、阅读', '材料甲'], q: '1', type: '选择题', max: 5 }
  const other = { path: ['原有大题'], q: 'A', type: '默写', max: 1 }
  const exam = {
    ...empty,
    questions: [old, other],
    rows: [
      {
        id: 's',
        status: '已完成',
        score: 5,
        items: [
          { ...old, points: 4 },
          { ...other, points: 1 },
        ],
      },
    ],
  }
  const scan = scanPaper(blank)
  const records = prepareQuestions(exam, scan)
  assert.equal(records.length, 6)
  assert.equal(records[0].high, 4)
  assert.equal(records[0].max, 5)
  assert.equal(records[0].type, '选择题')
  assert.deepEqual(records[0].suggestion, { type: '单选题', max: 2.5 })
  const saved = applyQuestions(
    exam,
    records.map((t) => ({ ...t, max: t.max || null })),
    scan.sections,
  )
  assert.equal(saved.rows[0].score, 5)
  assert.deepEqual(
    saved.rows[0].items.map((x) => x.points),
    [4, 1],
  )
  assert.equal(
    questionStats(saved).find((x) => x.id === questionId(old)).rate,
    80,
  )
  assert.equal(questionGuide(saved).length, 6)
  const pending = studentPaper(
    { score: 2, items: [{ ...old, points: 2, max: 2.5 }] },
    30,
  )
  assert.equal(reviewItems(pending, questionGuide(saved))[0].detectedMax, 2.5)
})
test('空结果和无效结构均不会被当作考卷保存', () => {
  for (const data of [
    {},
    { items: [] },
    { items: [null, {}] },
    { sections: [{ path: ['甲'], max: 10 }] },
  ]) {
    assert.throws(() => scanPaper(data), /没有识别到/)
  }
  assert.throws(() => parseResponse(raw({}), false, 'read'), /总分或题目/)
})

test('明确的组内统一题型用于补缺，小题的单独题型优先，已有满分不被扫描覆盖', () => {
  const scan = scanPaper({
    paperMax: 150,
    sections: [{ path: ['一、基础'], max: 10, type: '单选题' }],
    items: [
      { path: ['一、基础'], q: '1', max: 4 },
      { path: ['一、基础'], q: '2', max: 6, type: '填空题' },
    ],
  })
  assert.deepEqual(
    scan.items.map((t) => t.type),
    ['单选题', '填空题'],
  )
  const saved = [{ path: ['一、基础'], max: 8 }]
  assert.deepEqual(sectionMarks(scan.items, saved, scan.sections), saved)
  const tree = groupedQuestions(
    questionStats({ ...empty, questions: scan.items }),
    'structure',
    0,
    saved,
  )
  assert.equal(tree.root[0].incomplete, true)
  assert.equal(tree.root[0].rate, null)
  assert.equal(studentPaper({ score: 138, paperMax: 150 }, 100).score, 138)
  assert.equal(studentPaper({ score: 138 }, 100).score, null)
})
