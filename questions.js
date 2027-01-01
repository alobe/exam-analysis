// A number is local to its parent. A type describes the work being assessed,
// never the identity or the position of the question.
export function questionKey(value) {
  const text = String(value ?? '')
    .normalize('NFKC')
    .replace(/\s+/g, '')
    .replace(/[、.。:]$/, '')
  const m = text.match(
    /^第?(\d+)(?:小?题)?(?:\((\d+)\)|[.-](\d+)|第?(\d+)(?:小题|问))?$/,
  )
  if (!m) return text
  const sub = m[2] ?? m[3] ?? m[4]
  return (
    m[1].replace(/^0+(?=\d)/, '') +
    (sub ? '(' + sub.replace(/^0+(?=\d)/, '') + ')' : '')
  )
}

export function questionLabel(q) {
  const id = questionKey(q)
  const m = id.match(/^(\d+)(?:\((\d+)\))?$/)
  if (m) return '第 ' + m[1] + ' 题' + (m[2] ? '（' + m[2] + '）' : '')
  return /^\(\d+\)$/.test(id) ? '（' + id.slice(1, -1) + '）' : q
}

export function parsePath(value) {
  const parts = Array.isArray(value)
    ? value
    : String(value || '').split(/[\/／›>＞]/)
  return parts.map((x) => String(x ?? '').trim()).filter(Boolean)
}

export const pathText = (path) => parsePath(path).join(' / ')

// A flat 13(1) and a nested "第13题" -> "（1）" denote the same leaf.
export function address(item) {
  const path = parsePath(item.path)
  const q = String(item.q ?? '').trim()
  const part = questionKey(q).match(/^(\d+)\((\d+)\)$/)
  if (!part) return { path, q }
  if (questionKey(path.at(-1)) !== part[1]) path.push(questionLabel(part[1]))
  return { path, q: '（' + part[2] + '）' }
}

function keyPart(value) {
  return questionKey(value).replace(/^(?:\((\d+)\)|第?(\d+)问)$/, '$1$2')
}
export const pathKey = (path) => JSON.stringify(path.map(keyPart))
function numberParts(item) {
  const { path, q } = address(item)
  return [...path, q].map(keyPart)
}
export const questionId = (item) => JSON.stringify(numberParts(item))

export function fullLabel(item) {
  const { path, q } = address(item)
  if (
    /^\d+$/.test(questionKey(path.at(-1))) &&
    /^\(\d+\)$/.test(questionKey(q))
  ) {
    const number = path.pop()
    return [...path, questionLabel(questionKey(number) + questionKey(q))].join(
      ' / ',
    )
  }
  return [...path, questionLabel(q)].join(' / ')
}

// Pre-structure imports sometimes contained section totals only. A teacher can
// still use any standalone label (including 作文) in an explicitly defined path.
export function isSection(item) {
  return (
    item.summary === true ||
    (item.path == null &&
      !item.type &&
      !item.max &&
      /^(?:(?:第?[一二三四五六七八九十百]+|第?\d+大题)[、.:].+题|.+(?:合计|小计|总分))$/.test(
        questionKey(item.q),
      ))
  )
}

export function parentIds(items) {
  const parents = new Set()
  for (const item of items) {
    const { path } = address(item)
    for (let i = 1; i <= path.length; i++)
      parents.add(pathKey(path.slice(0, i)))
  }
  return parents
}

// A printed section total is a cross-check, never another earned score.
// It must not be split equally among unmarked children.
export function sectionMarks(items, saved = [], observed = []) {
  const branches = parentIds(items)
  const marks = new Map()
  for (const { path, max } of [...saved, ...observed]) {
    const id = pathKey(path)
    if (branches.has(id) && max > 0 && !marks.has(id))
      marks.set(id, { path, max })
  }
  return [...marks.values()]
}

export function structureError(items) {
  const ids = new Set()
  const parents = parentIds(items)
  for (const item of items) {
    if (!questionKey(item.q)) return '请填写小题号或题目名称。'
    const id = questionId(item)
    if (ids.has(id)) return fullLabel(item) + ' 重复，请核对所属大题和小题号。'
    if (parents.has(id))
      return fullLabel(item) + ' 已有子题，请移除整题小计，避免重复计分。'
    ids.add(id)
  }
  return ''
}

const compare = new Intl.Collator('zh-CN', { numeric: true })
export function questionStats(exam) {
  const map = new Map()
  const catalog = (item) => {
    if (!questionKey(item.q) || isSection(item)) return null
    const id = questionId(item)
    if (!map.has(id))
      map.set(id, {
        id,
        ...address(item),
        type: item.type || '',
        max: null,
        observed: new Set(),
        scores: [],
        scoredRows: [],
      })
    const entry = map.get(id)
    if (!entry.defined && !entry.type && item.type) entry.type = item.type
    return entry
  }
  for (const def of exam.questions || []) {
    const entry = catalog(def)
    if (entry) {
      entry.defined = true
      if (def.max > 0) entry.max = def.max
    }
  }
  for (const [rowIndex, row] of exam.rows.entries()) {
    if (row.status !== '已完成') continue
    const seen = new Set()
    for (const item of row.items) {
      const entry = catalog(item)
      if (!entry || seen.has(entry.id)) continue
      seen.add(entry.id)
      if (item.max > 0) entry.observed.add(item.max)
      if (Number.isFinite(item.points) && item.points >= 0) {
        entry.scores.push(item.points)
        entry.scoredRows.push(rowIndex)
      }
    }
  }
  const parents = parentIds(map.values())
  const entries = [...map.values()].filter((x) => !parents.has(x.id))
  // Preserve named sections in paper order. Within each branch use natural
  // numbering, including when some questions have their own children.
  const siblings = new Map()
  const paths = new Map()
  for (const entry of entries) {
    const parts = numberParts(entry)
    paths.set(entry.id, parts)
    for (let i = 0; i < parts.length; i++) {
      const key = JSON.stringify(parts.slice(0, i))
      if (!siblings.has(key)) siblings.set(key, new Set())
      siblings.get(key).add(parts[i])
    }
  }
  const indices = new Map()
  for (const [parent, names] of siblings) {
    const ordered = [...names]
    if (ordered.every((x) => /^\d+$/.test(x))) ordered.sort(compare.compare)
    indices.set(parent, new Map(ordered.map((v, i) => [v, i])))
  }
  return entries
    .sort((a, b) => {
      const left = paths.get(a.id),
        right = paths.get(b.id)
      const i = left.findIndex((key, i) => key !== right[i])
      if (i < 0) return 0
      const ranks = indices.get(JSON.stringify(left.slice(0, i)))
      return ranks.get(left[i]) - ranks.get(right[i])
    })
    .map(({ observed, scores, defined, ...entry }) => {
      const high = scores.reduce((n, s) => Math.max(n, s), 0)
      const max = entry.max ?? (observed.size === 1 ? [...observed][0] : null)
      const conflict =
        (!entry.max && observed.size > 1) ||
        (max != null && (high > max || max > exam.max))
      const count = scores.length
      const totalCents = scores.reduce((sum, s) => sum + Math.round(s * 100), 0)
      const possibleCents = Math.round(max * 100) * count
      const rate =
        possibleCents && !conflict ? (totalCents * 100) / possibleCents : null
      return {
        ...entry,
        max,
        conflict,
        count,
        high,
        rate,
        total: totalCents / 100,
        possible: possibleCents / 100,
        full: scores.filter((s) => s === max).length,
        zero: scores.filter((s) => s === 0).length,
      }
    })
}

export function questionGuide(exam) {
  return questionStats(exam).map(({ path, q, type, max, conflict }) => ({
    path,
    q,
    type,
    max: conflict ? null : max,
  }))
}

export function formatRate(rate) {
  if (rate == null) return '—'
  if (rate > 0 && rate < 0.05) return '<0.1%'
  if (rate < 100 && rate >= 99.95) return '>99.9%'
  return +rate.toFixed(1) + '%'
}

// Roll up actual and possible points, never average percentages. The denominator
// is specific to each scored leaf because some papers may be missing a score.
export function groupedQuestions(entries, view, sort = 0, sections = []) {
  const root = []
  const groups = new Map()
  for (const entry of entries) {
    const path =
      view === 'type'
        ? [entry.type || '未分类']
        : view === 'flat'
          ? []
          : entry.path
    let children = root
    for (let i = 0; i < path.length; i++) {
      const label = path[i]
      const id =
        view === 'type'
          ? 'type:' + label
          : 'path:' + pathKey(path.slice(0, i + 1))
      if (!groups.has(id)) {
        const group = {
          id,
          label,
          children: [],
          size: 0,
          papers: new Set(),
          max: 0,
          total: 0,
          possible: 0,
          incomplete: false,
        }
        children.push(group)
        groups.set(id, group)
      }
      const group = groups.get(id)
      group.size++
      for (const i of entry.scoredRows) group.papers.add(i)
      if (!entry.max || entry.conflict) group.max = null
      else if (group.max != null) group.max += Math.round(entry.max * 100)
      if (entry.rate != null) {
        group.total += Math.round(entry.total * 100)
        group.possible += Math.round(entry.possible * 100)
      } else if (entry.count) group.incomplete = true
      children = group.children
    }
    children.push(entry)
  }
  for (const group of groups.values()) {
    group.rate =
      group.possible && !group.incomplete
        ? (group.total * 100) / group.possible
        : null
    if (group.max != null) group.max /= 100
    group.total /= 100
    group.possible /= 100
  }
  for (const section of sections) {
    const group = groups.get('path:' + pathKey(section.path))
    if (!group) continue
    group.printed = section.max
    if (group.max == null) group.max = section.max
    else if (section.max !== group.max) {
      group.incomplete = true
      group.rate = null
    }
  }
  if (sort) {
    const byRate = (a, b) =>
      a.rate == null
        ? b.rate == null
          ? 0
          : 1
        : b.rate == null
          ? -1
          : sort * (a.rate - b.rate)
    root.sort(byRate)
    for (const group of groups.values()) group.children.sort(byRate)
  }
  return { root, groups }
}

export function reviewItems(row, guide) {
  const byKey = new Map(guide.map((item) => [questionId(item), item]))
  return row.items.map((item) => {
    let def = byKey.get(questionId(item))
    let ambiguous = false
    // Older model integrations may omit the section. Match a partial number
    // only when exactly one question in the entire exam has that suffix.
    if (!def && !parsePath(item.path).length && !isSection(item)) {
      const suffix = numberParts(item)
      const candidates = guide.filter((d) => {
        const parts = numberParts(d)
        return (
          parts.length > suffix.length &&
          suffix.every((v, i) => v === parts.at(i - suffix.length))
        )
      })
      if (candidates.length === 1) def = candidates[0]
      else if (candidates.length > 1) ambiguous = true
    }
    const mismatch = def?.max && item.max && def.max !== item.max
    const differentType = def?.type && item.type && def.type !== item.type
    return {
      ...item,
      ...address(def || item),
      type: def?.type || item.type || '',
      max: def?.max ?? item.max ?? null,
      ...(isSection(item) ? { summary: true } : {}),
      ...(ambiguous ? { ambiguous: true } : {}),
      ...(mismatch && row.status !== '已完成' ? { detectedMax: item.max } : {}),
      ...(differentType && row.status !== '已完成'
        ? { detectedType: item.type }
        : {}),
    }
  })
}

// Apply address edits to every matching record atomically. Do not change earned
// scores, notes, or student totals when renaming or moving a question.
export function applyQuestions(exam, edits, sections = exam.sections) {
  const questions = edits.map(({ q, path, type, max }) => ({
    ...address({ q, path }),
    type,
    max,
  }))
  const replacements = new Map(edits.map((t, i) => [t.id, questions[i]]))
  return {
    ...exam,
    questions,
    sections: sectionMarks(questions, sections),
    rows: exam.rows.map((row) => ({
      ...row,
      items: row.items.map((item) => {
        const update = replacements.get(questionId(item))
        if (!update || isSection(item)) return item
        if (row.status !== '已完成')
          return { ...item, path: update.path, q: update.q }
        return { ...item, ...update, max: update.max ?? item.max }
      }),
    })),
  }
}

// Shared maximums and types apply to the full exam.
export function confirmRow(exam, row) {
  const definitions = new Map(
    questionGuide(exam).map((d) => [questionId(d), d]),
  )
  for (const item of row.items) {
    if (isSection(item)) continue
    const id = questionId(item)
    const prev = definitions.get(id)
    definitions.set(id, {
      ...address(prev || item),
      max: item.max || prev?.max || null,
      type: item.type ?? prev?.type ?? '',
    })
  }
  return {
    ...exam,
    questions: [...definitions.values()],
    sections: sectionMarks(definitions.values(), exam.sections, row.sections),
    rows: exam.rows.map((r) => (r.id === row.id ? row : r)),
  }
}
