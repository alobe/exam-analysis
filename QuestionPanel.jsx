import React, { useState, useMemo } from 'react'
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
  PenLine,
  X,
  Inbox,
  Info,
  Download,
  ScanLine,
} from 'lucide-react'
import {
  questionKey,
  questionLabel,
  questionStats,
  formatRate,
  questionId,
  pathText,
  parsePath,
  pathKey,
  fullLabel,
  groupedQuestions,
  structureError,
  sectionMarks,
} from './questions'
import { prepareQuestions } from './paper'
import { PaperSummary, SectionMarks } from './PaperSummary'
import { round, exportRates, uid } from './data'

function QuestionRow({ entry, n, edit, depth, showPath }) {
  const [expanded, toggle] = useState(false)
  const { q, max, rate, count, type, conflict, full, zero } = entry
  const level =
    rate == null ? '' : rate >= 85 ? 'good' : rate >= 60 ? 'mid' : 'low'
  const kind = /多(项)?选/.test(type)
    ? 'multiple'
    : /选/.test(type)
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
        style={{ '--depth': Math.min(depth, 4) }}
        aria-expanded={expanded}
        onClick={() => toggle(!expanded)}
      >
        <span className="question-name">
          {showPath && !!entry.path.length && (
            <small>{pathText(entry.path)}</small>
          )}
          <b>{questionLabel(q)}</b>
          <small className="mobile-type">{type || '未分类'}</small>
        </span>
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
              aria-label={'设置' + fullLabel(entry) + '分值'}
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
function GroupRow({ group, depth, folded, toggle, children, n }) {
  const { label, size, max, rate, incomplete, total, possible } = group
  return (
    <div className={'question-group' + (depth ? ' subgroup' : '')}>
      <button
        type="button"
        className="question-grid group-line"
        aria-expanded={!folded}
        style={{ '--depth': Math.min(depth, 4) }}
        onClick={toggle}
        title={
          rate == null
            ? incomplete
              ? '部分小题满分待核对'
              : '暂无有效得分'
            : '实得 ' + total + ' 分 ÷ 应得 ' + possible + ' 分'
        }
      >
        <span className="group-title">
          <ChevronDown size={16} />
          <span className="group-name">
            <b>{label}</b>
            <small>{size} 小题</small>
          </span>
        </span>
        <span className="group-max">{max != null ? max + ' 分' : '—'}</span>
        <span
          className="group-papers"
          title="组内至少有一道小题已录入得分的考卷份数"
        >
          {group.papers.size} <small>/ {n}</small>
        </span>
        <strong className="group-rate">
          {incomplete ? '待核对' : formatRate(rate)}
        </strong>
      </button>
      {children}
    </div>
  )
}

function flatten(nodes) {
  return nodes.flatMap((node) =>
    node.children ? flatten(node.children) : node,
  )
}

export function QuestionPanel({
  exam,
  n,
  edit,
  preferences,
  onPreference,
  scan,
}) {
  const questions = useMemo(
    () => questionStats(exam),
    [exam.questions, exam.rows, exam.max],
  )
  const types = [...new Set(questions.map((entry) => entry.type || '未分类'))]
  const filter = types.includes(preferences.questionType)
    ? preferences.questionType
    : ''
  const view = preferences.questionView || 'structure'
  const sort = preferences.rateSort || 0
  const visible = questions.filter(
    (t) => !filter || (t.type || '未分类') === filter,
  )
  const { root, groups } = groupedQuestions(
    visible,
    view,
    sort,
    filter ? [] : exam.sections,
  )
  const folded = new Set(preferences.foldedGroups || [])
  const anyFolded = [...groups.keys()].some((id) => folded.has(id))
  function fold(ids, closed) {
    const next = new Set(folded)
    for (const id of ids) {
      if (closed) next.add(id)
      else next.delete(id)
    }
    onPreference({ foldedGroups: [...next] })
  }
  function rows(nodes, depth = 0) {
    return nodes.map((node) =>
      node.children ? (
        <GroupRow
          key={node.id}
          group={node}
          n={n}
          depth={depth}
          folded={folded.has(node.id)}
          toggle={() => fold([node.id], !folded.has(node.id))}
        >
          {!folded.has(node.id) && rows(node.children, depth + 1)}
        </GroupRow>
      ) : (
        <QuestionRow
          key={node.id}
          entry={node}
          n={n}
          edit={edit}
          depth={depth}
          showPath={view !== 'structure'}
        />
      ),
    )
  }
  const Sort = sort === 0 ? ChevronsUpDown : sort === 1 ? ArrowUp : ArrowDown
  const missingMax = questions.filter((t) => !t.max || t.conflict)
  const omitted = n - new Set(questions.flatMap((t) => t.scoredRows)).size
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
          <button className="point-action auto-detect" onClick={scan}>
            <ScanLine size={16} />
            识别试卷
          </button>
          <button
            className="point-action"
            title="编辑大题、小题、题型与满分"
            onClick={() => edit()}
          >
            <Settings2 size={16} />
            结构与分值
          </button>
        </div>
      </div>
      {!!visible.length && (
        <div className="between group-tools">
          <div className="view-switch" role="group" aria-label="统计视图">
            {[
              ['structure', '按试卷结构'],
              ['type', '按题型'],
              ['flat', '全部小题'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                aria-pressed={view === id}
                onClick={() => onPreference({ questionView: id })}
              >
                {label}
              </button>
            ))}
          </div>
          {!!groups.size && (
            <button
              type="button"
              className="plain fold-all"
              onClick={() => fold(groups.keys(), !anyFolded)}
            >
              {anyFolded ? '全部展开' : '全部收起'}
            </button>
          )}
        </div>
      )}
      {missingMax.length > 0 && (
        <div className="point-warning">
          有 {missingMax.length} 道小题需要核对满分。
          <button
            className="plain orange"
            onClick={() => edit(missingMax[0].id)}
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
              title="按得分率升序、降序或恢复题号顺序，分组时各层独立排序"
              onClick={() =>
                onPreference({ rateSort: sort === 0 ? 1 : sort === 1 ? -1 : 0 })
              }
            >
              得分率
              <Sort size={14} />
            </button>
          </div>
          {rows(root)}
          <div className="between question-footer">
            <small>共 {visible.length} 道小题</small>
            <button
              className="plain orange"
              onClick={() => exportRates(exam, flatten(root), n)}
            >
              <Download size={16} />
              导出小题统计
            </button>
          </div>
          <div className="rate-hint">
            <Info size={15} />
            <span>
              得分率 = 实得总分 ÷ 对应的满分总和。缺失不计，零分计入。
              {filter && '汇总仅含当前题型。'}
            </span>
          </div>
        </>
      ) : (
        <div className="empty">
          <Inbox />
          上传一份试卷，自动识别大题、小题、题型和分值
          <button className="plain orange" onClick={scan}>
            上传试卷识别结构
          </button>
        </div>
      )}
    </section>
  )
}

export function QuestionSuggestions({ items }) {
  const paths = new Set(items.map((t) => pathText(t.path)).filter(Boolean))
  const types = new Set([
    ...items.map((t) => t.type).filter(Boolean),
    '选择题',
    '单选题',
    '多选题',
    '填空题',
    '判断题',
    '计算题',
    '简答题',
    '解答题',
    '证明题',
    '写作',
  ])
  return (
    <>
      <datalist id="question-paths">
        {[...paths].map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
      <datalist id="question-types">
        {[...types].map((x) => (
          <option key={x} value={x} />
        ))}
      </datalist>
    </>
  )
}

export function PointSettings({
  exam,
  save,
  focusId,
  busy,
  scan,
  creating,
  fromReview,
  back,
}) {
  const [items, setItems] = useState(() => prepareQuestions(exam, scan))
  const [sections, setSections] = useState(() =>
    sectionMarks(items, exam.sections, scan?.sections),
  )
  const [title, setTitle] = useState(exam.title)
  const [cls, setClass] = useState(exam.cls)
  const fixedMax = exam.rows.some((r) => r.status === '已完成')
  const [limit, setLimit] = useState(() =>
    !fixedMax && !exam.questions?.length && scan?.paperMax
      ? scan.paperMax
      : exam.max,
  )
  const hasExisting = !!scan && items.some((t) => !t.scanned)
  const [existing] = useState(
    () => new Set(exam.rows.flatMap((r) => r.items.map(questionId))),
  )
  const [error, say] = useState('')
  const [rename, setRename] = useState(null)
  const branches = new Map()
  for (const item of items) {
    const parts = parsePath(item.path)
    for (let i = 1; i <= parts.length; i++) {
      const path = parts.slice(0, i)
      const key = pathKey(path)
      if (!branches.has(key)) branches.set(key, { path, count: 0 })
      branches.get(key).count++
    }
  }
  function chooseBranch(id) {
    setRename({ id, name: branches.get(id).path.at(-1) })
    say('')
  }
  function renameBranch() {
    const { id, name } = rename
    if (!name.trim() || /[\/／›>＞]/.test(name))
      return say('请填写当前层级的名称，不含分隔符。')
    const depth = branches.get(id).path.length
    const updated = items.map((t) => {
      const path = parsePath(t.path)
      if (pathKey(path.slice(0, depth)) !== id) return t
      path[depth - 1] = name.trim()
      return { ...t, path: pathText(path) }
    })
    setItems(updated)
    setSections(
      sections.map((section) => {
        const path = [...section.path]
        if (pathKey(path.slice(0, depth)) !== id) return section
        path[depth - 1] = name.trim()
        return { ...section, path }
      }),
    )
    setRename(null)
    say('')
  }
  const [focus, setFocus] = useState({ id: focusId, field: 'max' })
  const total = round(items.reduce((n, t) => n + (Number(t.max) || 0), 0))
  function patch(i, changes) {
    setItems(items.map((t, index) => (i === index ? { ...t, ...changes } : t)))
    say('')
  }
  function append(newGroup, after = items.length - 1) {
    const last = items[after]
    const sections = new Set(
      items.map((item) => parsePath(item.path)[0]).filter(Boolean),
    )
    let next = sections.size + 1
    while (sections.has('第 ' + next + ' 大题')) next++
    const path = newGroup ? '第 ' + next + ' 大题' : last?.path || ''
    const group = pathKey(parsePath(path))
    const siblingNames = new Set(
      items
        .filter((t) => pathKey(parsePath(t.path)) === group)
        .map((t) => questionKey(t.q)),
    )
    let no = 1
    const sub = /^\(\d+\)$/.test(questionKey(last?.q))
    if (!newGroup) {
      for (const name of siblingNames) {
        const number = name.match(/^\(?(\d{1,5})\)?$/)
        if (number) no = Math.max(no, Number(number[1]) + 1)
      }
    }
    const t = {
      id: uid(),
      path,
      q: sub && !newGroup ? '（' + no + '）' : '第 ' + no + ' 题',
      type: newGroup ? '' : last?.type || '',
      max: newGroup ? '' : (last?.max ?? ''),
      high: 0,
    }
    setItems([...items.slice(0, after + 1), t, ...items.slice(after + 1)])
    setFocus({ id: t.id, field: newGroup ? 'path' : 'q' })
    say('')
  }
  function submit(event) {
    event.preventDefault()
    if (rename) {
      renameBranch()
      return
    }
    const questions = items.map((t) => ({
      id: t.id,
      path: parsePath(t.path),
      q: t.q.trim(),
      type: t.type.trim(),
      max: t.max === '' ? null : Number(t.max),
    }))
    const problem = structureError(questions)
    if (problem) return say(problem)
    if (scan && !questions.length) return say('请至少保留一个计分项。')
    if (!scan && items.some((t) => !t.max && !existing.has(t.id) && !t.saved))
      return say('请填写新增小题的满分。')
    if (!title.trim() || !cls.trim()) return say('请填写考试名称和班级。')
    save(questions, {
      sections: sections.map((s) => ({ ...s, max: +s.max || null })),
      max: +limit,
      title: title.trim(),
      cls: cls.trim(),
    })
  }
  return (
    <form onSubmit={submit} className="point-settings">
      {scan ? (
        <>
          <PaperSummary paper={scan} exam={exam} />
          <div className="target-exam">
            {creating ? (
              <>
                <label>
                  考试名称
                  <input
                    required
                    maxLength={48}
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <label>
                  班级
                  <input
                    required
                    maxLength={48}
                    placeholder="请输入班级"
                    value={cls}
                    onChange={(e) => setClass(e.target.value)}
                  />
                </label>
              </>
            ) : (
              <span>
                <small>应用到本场考试</small>
                <b>
                  {title} · {cls}
                </b>
              </span>
            )}
            <label>
              试卷满分
              <input
                type="number"
                inputMode="decimal"
                min={1}
                max={10000}
                step=".01"
                required
                value={limit}
                disabled={fixedMax}
                onChange={(e) => setLimit(e.target.value)}
              />
            </label>
          </div>
          {!fixedMax && !!scan.paperMax && +limit !== scan.paperMax && (
            <button
              type="button"
              className="plain orange apply-max"
              onClick={() => setLimit(scan.paperMax)}
            >
              使用卷面满分 {scan.paperMax} 分
            </button>
          )}
          <small>
            {creating
              ? '确认后新建正式考试，示例数据保持不变。'
              : hasExisting
                ? '新题将加入本场考试，原有题目和得分保留。冲突时默认沿用本场设置。'
                : '核对题目结构后，后续阅卷将自动使用本场设置。'}
            {fromReview && '原卷仍保留为待复核，本次仅保存结构。'}
            无法确认的小题满分可留空。
          </small>
        </>
      ) : (
        <small>
          每行填写一个计分项。大题可留空，多级用「/」分隔，如「二、阅读 /
          材料甲」。题型可自填。修改题号或归属会同步更新本场考卷，保留学生得分。
        </small>
      )}
      <SectionMarks
        observed={scan?.sections}
        items={items}
        sections={sections}
        update={setSections}
        limit={limit}
      />
      {rename && (
        <div className="rename-group">
          <label>
            选择大题或题组
            <select
              value={rename.id}
              onChange={(e) => chooseBranch(e.target.value)}
            >
              {[...branches].map(([key, branch]) => (
                <option key={key} value={key}>
                  {pathText(branch.path)}
                </option>
              ))}
            </select>
          </label>
          <label>
            本级新名称
            <input
              autoFocus
              required
              value={rename.name}
              maxLength={120}
              onFocus={(e) => e.target.select()}
              onChange={(e) => setRename({ ...rename, name: e.target.value })}
            />
          </label>
          <div className="row">
            <button
              type="button"
              className="plain"
              onClick={() => {
                setRename(null)
                say('')
              }}
            >
              取消
            </button>
            <button type="submit">
              应用到 {branches.get(rename.id).count} 道小题
            </button>
          </div>
        </div>
      )}
      <div className="point-fields field-head">
        <span>所属大题 / 题组</span>
        <span>小题号</span>
        <span>题型</span>
        <span>满分</span>
      </div>
      <div className="point-list">
        <fieldset className="point-inputs" disabled={!!rename}>
          {!items.length && (
            <div className="start-structure">
              可按考卷添加大题和小题，也可在识别考卷后复核题目结构。
            </div>
          )}
          {items.map(({ id, path, q, type, max, high, suggestion }, i) => (
            <div
              key={id}
              className={
                'point-fields' +
                (scan && (!max || !type || suggestion) ? ' check-item' : '')
              }
            >
              <input
                className="parent-field"
                aria-label={'所属大题 ' + (i + 1)}
                autoFocus={id === focus.id && focus.field === 'path'}
                onFocus={(e) => {
                  if (id === focus.id && focus.field === 'path')
                    e.target.select()
                }}
                value={path}
                list="question-paths"
                maxLength={600}
                onChange={(e) => patch(i, { path: e.target.value })}
                placeholder="大题 / 题组（选填）"
              />
              <input
                aria-label={'题号 ' + (i + 1)}
                required
                value={q}
                maxLength={120}
                autoFocus={id === focus.id && focus.field === 'q'}
                onChange={(e) => patch(i, { q: e.target.value })}
                placeholder="第 1 题"
              />
              <input
                aria-label={'题型 ' + (i + 1)}
                list="question-types"
                value={type}
                maxLength={40}
                onChange={(e) => patch(i, { type: e.target.value })}
                placeholder="自定义"
              />
              <input
                aria-label={'满分 ' + (i + 1)}
                autoFocus={id === focus.id && focus.field === 'max'}
                type="number"
                inputMode="decimal"
                min={Math.max(0.01, high)}
                max={limit}
                step=".01"
                value={max}
                placeholder="待设置"
                onChange={(e) => patch(i, { max: e.target.value })}
              />
              <div className="point-controls">
                <button
                  type="button"
                  aria-label={'在第 ' + (i + 1) + ' 行后添加同组小题'}
                  title="在下方添加同组小题"
                  className="plain"
                  onClick={() => append(false, i)}
                >
                  <Plus />
                </button>
                {!existing.has(id) && (
                  <button
                    type="button"
                    aria-label={'移除第 ' + (i + 1) + ' 行'}
                    className="plain"
                    onClick={() => {
                      setItems(items.filter((x) => x.id !== id))
                      say('')
                    }}
                  >
                    <X />
                  </button>
                )}
              </div>
              {suggestion && (
                <small className="item-difference">
                  卷面识别为{' '}
                  {[suggestion.type, suggestion.max && suggestion.max + ' 分']
                    .filter(Boolean)
                    .join(' · ')}
                  {suggestion.max && suggestion.max < high ? (
                    '，低于已有得分，请核对。'
                  ) : (
                    <button
                      type="button"
                      className="plain orange"
                      onClick={() =>
                        patch(i, {
                          type: suggestion.type || type,
                          max: suggestion.max || max,
                          suggestion: null,
                        })
                      }
                    >
                      采用卷面值
                    </button>
                  )}
                </small>
              )}
            </div>
          ))}
        </fieldset>
      </div>
      <QuestionSuggestions items={items} />
      <div className="between point-add">
        {!rename && (
          <div className="row">
            <button
              className="plain orange"
              type="button"
              onClick={() => append(true)}
            >
              <Plus />
              添加大题
            </button>
            <button
              className="plain orange"
              type="button"
              onClick={() => append(false)}
            >
              <Plus />
              添加小题
            </button>
            {!!branches.size && (
              <button
                type="button"
                className="plain"
                onClick={() => chooseBranch(branches.keys().next().value)}
              >
                <PenLine />
                大题改名
              </button>
            )}
          </div>
        )}
        <span>
          已设置 {total} / {limit || 0} 分
        </span>
      </div>
      {scan && Number(limit) > total && items.every((item) => item.max) && (
        <small className="orange">
          小题合计低于试卷满分，请核对是否漏页或漏题。
        </small>
      )}
      {total > Number(limit) && (
        <small className="orange">
          小题分值合计超过试卷满分，请核对是否重复。
        </small>
      )}
      {error && (
        <span className="danger" role="alert">
          {error}
        </span>
      )}
      {!rename && (
        <footer>
          {scan && (
            <button type="button" onClick={back} disabled={busy}>
              {fromReview ? '返回复核' : '返回选图'}
            </button>
          )}
          <button disabled={busy} className="primary">
            {scan ? '确认并保存结构' : '保存分值'}
          </button>
        </footer>
      )}
    </form>
  )
}
