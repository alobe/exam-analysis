// A question's full number identifies it within an exam. Keep section prefixes
// when numbering restarts, and distinguish sibling parts such as 13(1) and 13(2).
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
  return m ? '第 ' + m[1] + ' 题' + (m[2] ? '（' + m[2] + '）' : '') : q
}

// Section totals from old imports have no individual item data.
export function isSection(q) {
  return /^(?:(?:第?[一二三四五六七八九十百]+|第?\d+大题)[、.:]?)?(?:单项选择|多项选择|单选|多选|选择|填空|解答|计算|判断|简答|应用|证明|综合|阅读理解|作文)(?:题)?(?:总分|合计|小计)?$/.test(
    questionKey(q),
  )
}

const compare = new Intl.Collator('zh-CN', { numeric: true })
export function questionStats(exam) {
  const map = new Map()
  const parents = new Set()
  const catalog = (item) => {
    const id = questionKey(item.q)
    if (!id || isSection(id)) return null
    const child = id.match(/^(\d+)\(\d+\)$/)
    if (child) parents.add(child[1])
    if (!map.has(id))
      map.set(id, {
        id,
        q: item.q,
        type: '',
        max: null,
        observed: new Set(),
        scores: [],
      })
    const entry = map.get(id)
    if (!entry.type && item.type) entry.type = item.type
    return entry
  }
  for (const def of exam.questions || []) {
    const entry = catalog(def)
    if (entry && def.max > 0) entry.max = def.max
  }
  for (const row of exam.rows) {
    if (row.status !== '已完成') continue
    const seen = new Set()
    for (const item of row.items) {
      const entry = catalog(item)
      if (!entry || seen.has(entry.id)) continue
      seen.add(entry.id)
      if (item.max > 0) entry.observed.add(item.max)
      if (Number.isFinite(item.points) && item.points >= 0)
        entry.scores.push(item.points)
    }
  }
  return [...map.values()]
    .filter((x) => !parents.has(x.id))
    .sort((a, b) => compare.compare(a.id, b.id))
    .map(({ observed, scores, ...entry }) => {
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
  return questionStats(exam).map(({ q, type, max, conflict }) => ({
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

export function reviewItems(row, guide) {
  const byKey = new Map(guide.map((item) => [questionKey(item.q), item]))
  const items = row.items.map((item) => {
    const def = byKey.get(questionKey(item.q))
    const mismatch = def?.max && item.max && def.max !== item.max
    return {
      ...item,
      type: def?.type || item.type || '',
      max: def?.max ?? item.max ?? null,
      ...(mismatch && row.status !== '已完成' ? { detectedMax: item.max } : {}),
    }
  })
  return items
}

// Shared maximums are authoritative. Changing one during review updates the
// question definition for this exam without altering anyone's earned points.
export function confirmRow(exam, row) {
  const definitions = new Map(
    (exam.questions || []).map((d) => [questionKey(d.q), d]),
  )
  const current = new Map(questionStats(exam).map((d) => [d.id, d]))
  for (const { q, max, type } of row.items) {
    if (!max || isSection(q)) continue
    const id = questionKey(q)
    const prev = current.get(id)
    if (prev && (prev.max !== max || prev.conflict)) {
      definitions.set(id, { q: prev.q, max, type: prev.type || type || '' })
    }
  }
  return {
    ...exam,
    questions: [...definitions.values()],
    rows: exam.rows.map((r) => (r.id === row.id ? row : r)),
  }
}
