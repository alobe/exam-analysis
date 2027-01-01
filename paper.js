// Both upload flows use the same hierarchy. The structure-only path explicitly
// projects out all names, student scores, answers and annotations.
import {
  address,
  isSection,
  parentIds,
  pathKey,
  pathText,
  parsePath,
  questionId,
  questionKey,
  questionStats,
} from './questions.js'

function text(value, limit = 2000) {
  return typeof value === 'string' || typeof value === 'number'
    ? String(value).trim().slice(0, limit)
    : ''
}
function points(value, limit = 10000) {
  const raw = text(value)
    .normalize('NFKC')
    .replace(/\s*分$/, '')
  if (!/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(raw) || +raw > limit) return null
  return Math.round(+raw * 100) / 100
}
function itemMax(item) {
  return (
    points(
      item.max ??
        item.maxPoints ??
        item.fullScore ??
        item.max_score ??
        item.maxScore,
    ) || null
  )
}

const cleanPath = (value) => parsePath(value).map((part) => part.slice(0, 120))
const listOf = (item) =>
  [item.items, item.questions, item.children, item.subquestions].find(
    (v) => Array.isArray(v) && v.length,
  )

function decode(data, studentMax) {
  const items = []
  const sections = new Map()
  const sectionTypes = new Map()
  function recordSection(path, max) {
    if (!path.length || !max) return
    const id = pathKey(path)
    const known = sections.get(id)
    sections.set(id, { path, max: known && known.max !== max ? null : max })
  }
  function collect(
    list,
    parent = [],
    inheritedType = '',
    sectionList = false,
    depth = 0,
  ) {
    if (!Array.isArray(list)) return
    for (const item of list) {
      if (!item || typeof item !== 'object') continue
      const children = listOf(item)
      const q = text(
        item.q ??
          item.number ??
          item.title ??
          item.label ??
          (children || sectionList ? item.name : undefined),
        120,
      )
      const type = text(item.type, 40) || inheritedType
      const explicit = cleanPath(
        item.path ?? [item.section, item.group, item.parent].filter(Boolean),
      )
      const path = explicit.length ? explicit : parent
      if (depth > 12 || path.length > 12 || items.length >= 300) {
        throw Error('本次识别结果过长，请分段上传清晰的试卷照片。')
      }
      const max = itemMax(item)
      if (
        children ||
        sectionList ||
        item.summary === true ||
        item.kind === 'subtotal'
      ) {
        const branch =
          q && questionKey(path.at(-1)) !== questionKey(q) ? [...path, q] : path
        recordSection(branch, max)
        if (branch.length && type) sectionTypes.set(pathKey(branch), type)
        if (children) collect(children, branch, type, false, depth + 1)
        continue
      }
      if (!q && !type && !max && !text(item.points)) continue
      if (!path.length && isSection({ q, type, max })) continue
      const leaf = { path, q, type, max }
      for (let end = path.length; end > 0 && !leaf.type; end--) {
        leaf.type = sectionTypes.get(pathKey(path.slice(0, end))) || ''
      }
      if (studentMax != null) {
        leaf.points = points(item.points, studentMax)
        leaf.note = text(item.note)
      }
      items.push(leaf)
    }
  }
  collect(data.sections, [], '', true)
  collect(listOf(data))
  // Some models emit both a parent total and its children as ordinary items.
  const parents = parentIds(items)
  const leaves = items.filter((item) => {
    if (!parents.has(questionId(item))) return true
    const { path, q } = address(item)
    recordSection([...path, q], item.max)
    return false
  })
  return {
    paperMax: points(data.paperMax ?? data.totalMax ?? data.fullScore) || null,
    sections: [...sections.values()].filter(
      (s) => s.max && parents.has(pathKey(s.path)),
    ),
    items: leaves,
  }
}

export function studentPaper(data, max) {
  const detected = points(data.paperMax ?? data.totalMax ?? data.fullScore)
  const limit = Math.max(max, detected || 0)
  return {
    name: text(data.name),
    num: text(data.num),
    score: points(data.score, limit),
    ...decode(data, limit),
    note: text(data.note),
    status: '待复核',
  }
}

export function scanPaper(data) {
  const { items, sections, paperMax } = decode(data)
  const unique = new Map()
  let duplicates = 0
  for (const raw of items) {
    const item = { ...raw, ...address(raw) }
    if (!questionKey(item.q)) {
      unique.set('unnumbered-' + unique.size, item)
      continue
    }
    const id = questionId(item)
    const first = unique.get(id)
    if (!first) {
      unique.set(id, item)
      continue
    }
    duplicates++
    // Never resolve conflicting repeated readings by averaging or picking one.
    if (first.max && item.max && item.max !== first.max)
      first.maxConflict = true
    if (first.type && item.type && item.type !== first.type)
      first.typeConflict = true
    first.max = first.maxConflict ? null : first.max || item.max
    first.type = first.typeConflict ? '' : first.type || item.type
  }
  if (!unique.size)
    throw Error(
      '没有识别到可计分的题目，请确认照片包含完整题号，或更换清晰的照片后重试。',
    )
  return {
    title: text(data.title, 48),
    paperMax,
    sections,
    items: [...unique.values()],
    duplicates,
  }
}

export function describePaper(items) {
  const groups = new Set(),
    types = new Set()
  let missingMax = 0,
    missingType = 0
  for (const item of items) {
    const { path } = address(item)
    if (path.length) groups.add(pathKey(path.slice(0, 1)))
    if (item.type?.trim()) types.add(item.type.trim())
    else missingType++
    if (!item.max) missingMax++
  }
  return {
    groups: groups.size,
    questions: items.length,
    types: types.size,
    missingMax,
    missingType,
  }
}

// Imported items are suggestions until the teacher applies this entire edit.
// A second scan can fill gaps, but existing type/point decisions win by default.
export function prepareQuestions(exam, scan) {
  const current = questionStats(exam)
  const table = new Map(
    current.map(({ id, path, q, type, max, high, conflict }) => [
      id,
      {
        id,
        saved: true,
        path: pathText(path),
        q,
        type,
        max: conflict ? '' : (max ?? ''),
        high,
      },
    ]),
  )
  if (scan) {
    for (const [i, item] of scan.items.entries()) {
      const id = questionId(item)
      const saved = table.get(id)
      const max = item.max && item.max <= 10000 ? item.max : ''
      if (!saved) {
        const temp = 'scan-' + i
        table.set(temp, {
          id: temp,
          path: pathText(item.path),
          q: item.q,
          type: item.type,
          max,
          high: 0,
          scanned: true,
        })
        continue
      }
      if (!saved.type) saved.type = item.type
      if (!saved.max && max >= saved.high) saved.max = max
      if (
        (item.type && item.type !== saved.type) ||
        (max && max !== saved.max)
      ) {
        saved.suggestion = { type: item.type, max }
      }
    }
  }
  return [...table.values()]
}
