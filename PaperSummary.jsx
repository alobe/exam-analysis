import React from 'react'
import { ScanLine } from 'lucide-react'
import { describePaper } from './paper'
import { address, pathKey, pathText } from './questions'

export function PaperSummary({ paper, exam }) {
  const counts = describePaper(paper.items)
  return (
    <div className="paper-summary">
      <div>
        <ScanLine size={17} />
        <b>识别结果</b>
        {counts.groups > 0 && <span>{counts.groups} 道大题</span>}
        <span>{counts.questions} 道小题</span>
        <span>{counts.types} 种题型</span>
        {paper.paperMax && <span>满分 {paper.paperMax} 分</span>}
      </div>
      {(counts.missingMax > 0 ||
        counts.missingType > 0 ||
        paper.duplicates > 0) && (
        <small>
          {counts.missingMax > 0 && (
            <span>{counts.missingMax} 道题未识别出满分</span>
          )}
          {counts.missingType > 0 && (
            <span>{counts.missingType} 道题未识别出题型</span>
          )}
          {paper.duplicates > 0 && (
            <span>已合并 {paper.duplicates} 条重复题号，请核对</span>
          )}
        </small>
      )}
      {!!paper.paperMax && paper.paperMax !== exam.max && (
        <small>卷面满分与本场设置的 {exam.max} 分不同，请核对。</small>
      )}
    </div>
  )
}

// Keep parent marks visible and editable even when the image gives no marks
// for individual subparts. Never count a parent twice in the total.
export function SectionMarks({
  sections,
  items,
  update,
  limit,
  observed = [],
}) {
  if (!sections.length) return null
  const totals = new Map()
  const paperMax = new Map(observed.map((s) => [pathKey(s.path), s.max]))
  for (const item of items) {
    const { path } = address(item)
    for (let i = 1; i <= path.length; i++) {
      const id = pathKey(path.slice(0, i))
      const total = totals.get(id) || { cents: 0, missing: 0 }
      if (Number(item.max) > 0) total.cents += Math.round(item.max * 100)
      else total.missing++
      totals.set(id, total)
    }
  }
  const active = sections.flatMap(({ path, max }, i) => {
    const total = totals.get(pathKey(path))
    if (!total) return []
    const sum = total.cents / 100
    const read = paperMax.get(pathKey(path))
    return [
      {
        path,
        max,
        i,
        sum,
        missing: total.missing,
        detected: read && read !== +max ? read : null,
        mismatch: !!max && (sum > max || (!total.missing && sum !== +max)),
      },
    ]
  })
  if (!active.length) return null
  const conflicts = active.filter((s) => s.mismatch).length
  const differences = active.filter((s) => s.detected).length
  return (
    <details className="section-marks">
      <summary>
        大题与题组满分（{active.length}）
        {differences > 0 && (
          <span className="orange">{differences} 处与卷面不符 </span>
        )}
        {conflicts > 0 && (
          <span className="danger">{conflicts} 处与小题合计不符</span>
        )}
      </summary>
      {active.map(({ path, max, i, sum, missing, mismatch, detected }) => (
        <div key={i}>
          <b>{pathText(path)}</b>
          <span className={mismatch ? 'danger' : ''}>
            {missing ? missing + ' 道待设分值' : '小题合计 ' + sum + ' 分'}
          </span>
          {detected && <span className="orange">卷面 {detected} 分</span>}
          {update ? (
            <input
              aria-label={'大题满分 ' + pathText(path)}
              type="number"
              inputMode="decimal"
              step=".01"
              min=".01"
              max={limit}
              value={max}
              placeholder="待设"
              onChange={(e) =>
                update(
                  sections.map((s, j) =>
                    i === j ? { ...s, max: e.target.value } : s,
                  ),
                )
              }
            />
          ) : (
            <strong>{max}</strong>
          )}{' '}
          分
        </div>
      ))}
    </details>
  )
}
