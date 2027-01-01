import React, { useState } from 'react'
import {
  ArrowDown,
  ArrowUp,
  ChevronsUpDown,
  ChevronDown,
  ChevronRight,
  ChartNoAxesCombined,
  SlidersHorizontal,
  Settings2,
  Plus,
  X,
  Inbox,
  Info,
  Download,
} from 'lucide-react'
import {
  questionKey,
  questionLabel,
  questionStats,
  formatRate,
  isSection,
} from './questions'
import { round, exportRates } from './data'

function QuestionRow({ entry, n, edit }) {
  const [expanded, toggle] = useState(false)
  const { q, max, rate, count, type, conflict, full, zero } = entry
  const level =
    rate == null ? '' : rate >= 85 ? 'good' : rate >= 60 ? 'mid' : 'low'
  const kind = /选/.test(type)
    ? 'choice'
    : /填空/.test(type)
      ? 'blank'
      : type
        ? 'written'
        : ''
  return (
    <div className={'question-row ' + (expanded ? 'expanded' : '')}>
      <button
        className="question-grid question-line"
        aria-expanded={expanded}
        onClick={() => toggle(!expanded)}
      >
        <b>{questionLabel(q)}</b>
        <span className={'kind ' + kind}>{type || '未分类'}</span>
        <span>{max && !conflict ? max + ' 分' : '—'}</span>
        <span className="samples">
          {count} <small>/ {n}</small>
        </span>
        <span className={'rate ' + level}>
          {rate != null ? (
            <>
              <i>
                <i style={{ width: rate + '%' }} />
              </i>
              <strong>{formatRate(rate)}</strong>
            </>
          ) : (
            <span>
              {conflict ? '分值冲突' : !max ? '待设分值' : '暂无得分'}
            </span>
          )}
        </span>
        <ChevronRight size={15} className="expander" />
      </button>
      {expanded && (
        <div className="question-details">
          {rate != null && (
            <div className="breakdown">
              <span>
                满分 <b>{full}</b> 人
              </span>
              <span>
                部分得分 <b>{count - full - zero}</b> 人
              </span>
              <span>
                零分 <b>{zero}</b> 人
              </span>
            </div>
          )}
          <div className="between">
            <span>
              {conflict
                ? '已确认的分值不一致，请核对本题满分。'
                : !max
                  ? '补充本题满分后即可计算得分率。'
                  : !count
                    ? '暂无已确认的小题得分。'
                    : '实得 ' +
                      entry.total +
                      ' 分 ÷ 应得 ' +
                      entry.possible +
                      ' 分'}
              {n > count ? ' · 缺 ' + (n - count) + ' 份得分' : ''}
            </span>
            <button
              className="plain orange"
              aria-label={'设置' + questionLabel(q) + '分值'}
              onClick={() => edit(entry.id)}
            >
              设置分值
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
export function QuestionPanel({ exam, n, edit, preferences, onPreference }) {
  const questions = questionStats(exam)
  const types = [...new Set(questions.map((entry) => entry.type || '未分类'))]
  const filter = types.includes(preferences.questionType)
    ? preferences.questionType
    : ''
  const sort = preferences.rateSort || 0
  const visible = questions.filter(
    (t) => !filter || (t.type || '未分类') === filter,
  )
  if (sort)
    visible.sort((a, b) =>
      a.rate == null
        ? b.rate == null
          ? 0
          : 1
        : b.rate == null
          ? -1
          : sort * (a.rate - b.rate),
    )
  const Sort = sort === 0 ? ChevronsUpDown : sort === 1 ? ArrowUp : ArrowDown
  const missingMax = questions.filter((t) => !t.max || t.conflict).length
  const ids = new Set(questions.map((t) => t.id))
  const omitted = exam.rows.filter(
    (r) =>
      r.status === '已完成' &&
      !r.items.some(
        (t) => ids.has(questionKey(t.q)) && Number.isFinite(t.points),
      ),
  ).length
  return (
    <section className="panel table question-panel">
      <div className="between tools">
        <h3>
          <ChartNoAxesCombined size={20} />
          小题得分率<span className="count">{visible.length}</span>
        </h3>
        <div className="row">
          <label className="select">
            <SlidersHorizontal size={15} />
            <span>{filter || '全部题型'}</span>
            <ChevronDown size={14} />
            <select
              aria-label="筛选题型"
              value={filter}
              onChange={(e) => onPreference({ questionType: e.target.value })}
            >
              <option value="">全部题型</option>
              {types.map((t) => (
                <option value={t} key={t}>
                  {t}
                </option>
              ))}
            </select>
          </label>
          <button className="point-action" onClick={() => edit()}>
            <Settings2 size={16} />
            设置分值
          </button>
        </div>
      </div>
      {!!questions.length && (
        <div className="rate-hint">
          <Info size={15} />
          <span>
            得分率 = 实得总分 ÷（本题满分 × 有效份数）。缺失不计，零分计入。
          </span>
        </div>
      )}
      {missingMax > 0 && (
        <div className="point-warning">
          有 {missingMax} 道小题需要核对满分。
          <button
            className="plain orange"
            onClick={() => edit(questions.find((t) => !t.max || t.conflict).id)}
          >
            去设置
          </button>
        </div>
      )}
      {omitted > 0 && (
        <div className="point-warning">
          {omitted} 份已确认考卷没有小题得分，可在工作台补录或重新分析。
        </div>
      )}
      {visible.length ? (
        <>
          <div className="question-grid head">
            <button
              className="plain"
              onClick={() => onPreference({ rateSort: 0 })}
            >
              题号{!sort && <ArrowUp size={14} />}
            </button>
            <span>题型</span>
            <span>满分</span>
            <span>有效份数</span>
            <button
              className="plain sort-rate"
              aria-label="按得分率排序"
              title="按得分率升序、降序或恢复题号顺序"
              onClick={() =>
                onPreference({ rateSort: sort === 0 ? 1 : sort === 1 ? -1 : 0 })
              }
            >
              得分率
              <Sort size={14} />
            </button>
          </div>
          {visible.map((entry) => (
            <QuestionRow key={entry.id} entry={entry} n={n} edit={edit} />
          ))}
          <div className="between question-footer">
            <small>共 {visible.length} 道小题</small>
            <button
              className="plain orange"
              onClick={() => exportRates(exam, visible, n)}
            >
              <Download size={16} />
              导出小题统计
            </button>
          </div>
        </>
      ) : (
        <div className="empty">
          <Inbox />
          暂无小题得分记录
          <button className="plain orange" onClick={() => edit()}>
            设置本次考试的小题分值
          </button>
        </div>
      )}
    </section>
  )
}

export function PointSettings({ exam, save, focusId, busy }) {
  const [items, setItems] = useState(() =>
    questionStats(exam).map(({ id, q, type, max, high, conflict }) => ({
      id,
      q,
      type,
      max: conflict ? '' : (max ?? ''),
      high,
    })),
  )
  const [existing] = useState(
    () =>
      new Set(exam.rows.flatMap((r) => r.items.map((t) => questionKey(t.q)))),
  )
  const [error, say] = useState('')
  const [focus, setFocus] = useState(focusId)
  const total = round(items.reduce((n, t) => n + (Number(t.max) || 0), 0))
  function patch(i, changes) {
    setItems(items.map((t, index) => (i === index ? { ...t, ...changes } : t)))
    say('')
  }
  function append() {
    const no =
      items.reduce(
        (n, t) =>
          Math.max(n, Number(questionKey(t.q).match(/^\d{1,5}/)?.[0]) || 0),
        0,
      ) + 1
    const id = 'new-' + Date.now()
    setItems([
      ...items,
      {
        id,
        q: '第 ' + no + ' 题',
        type: items.at(-1)?.type || '',
        max: items.at(-1)?.max ?? '',
        high: 0,
      },
    ])
    setFocus(id)
    say('')
  }
  function submit(event) {
    event.preventDefault()
    const questions = items.map((t) => ({
      q: t.q.trim(),
      type: t.type.trim(),
      max: t.max === '' ? null : Number(t.max),
    }))
    if (questions.some((t) => !questionKey(t.q) || isSection(t.q)))
      return say('请为每道小题填写完整题号，例如 13（1）。')
    const ids = new Set(questions.map((t) => questionKey(t.q)))
    if (ids.size !== items.length)
      return say('题号重复。若各大题重新编号，请加上大题序号。')
    if (
      [...ids].some((q) => /^\d+\(\d+\)$/.test(q) && ids.has(q.split('(')[0]))
    )
      return say('同一道题只需设置各小问的分值，请移除重复的整题。')
    if (questions.some((t) => !t.max && !existing.has(questionKey(t.q))))
      return say('请填写新增小题的满分。')
    save(questions)
  }
  return (
    <form onSubmit={submit} className="point-settings">
      <small>
        同一题号共用满分，保存后将更新本场考试的统计，并用于后续阅卷。请按最小计分项填写，例如
        13（1）、13（2）。
      </small>
      <div className="point-fields field-head">
        <span>题号</span>
        <span>题型</span>
        <span>满分</span>
      </div>
      <div className="point-list">
        {items.map(({ id, q, type, max, high }, i) => {
          const locked = existing.has(id)
          return (
            <div key={id} className="point-fields">
              <input
                aria-label={'题号 ' + (i + 1)}
                value={q}
                required
                readOnly={locked}
                onChange={(e) => patch(i, { q: e.target.value })}
                placeholder="第 1 题"
              />
              <input
                aria-label={'题型 ' + (i + 1)}
                value={type}
                list="question-types"
                maxLength={40}
                onChange={(e) => patch(i, { type: e.target.value })}
                placeholder="选填"
              />
              <input
                aria-label={'满分 ' + (i + 1)}
                autoFocus={id === focus}
                type="number"
                inputMode="decimal"
                min={Math.max(0.01, high)}
                max={exam.max}
                step=".01"
                value={max}
                placeholder="待设置"
                onChange={(e) => patch(i, { max: e.target.value })}
              />
              {!locked && (
                <button
                  type="button"
                  aria-label={'移除 ' + q}
                  className="plain"
                  onClick={() => setItems(items.filter((x) => x.id !== id))}
                >
                  <X />
                </button>
              )}
            </div>
          )
        })}
        <datalist id="question-types">
          {['选择题', '填空题', '解答题', '判断题', '计算题', '简答题'].map(
            (x) => (
              <option key={x} value={x} />
            ),
          )}
        </datalist>
      </div>
      <div className="between">
        <button className="plain orange" type="button" onClick={append}>
          <Plus />
          添加小题
        </button>
        <span>
          已设置 {total} / {exam.max} 分
        </span>
      </div>
      {total > exam.max && (
        <small className="orange">
          小题分值合计超过试卷满分，请核对是否重复。
        </small>
      )}
      {error && (
        <span className="danger" role="alert">
          {error}
        </span>
      )}
      <footer>
        <button disabled={busy} className="primary">
          保存分值
        </button>
      </footer>
    </form>
  )
}
