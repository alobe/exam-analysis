import { QuestionSuggestions } from './QuestionPanel'
import {
  questionId,
  questionGuide,
  reviewItems,
  isSection,
  parsePath,
  pathText,
  structureError,
  fullLabel,
} from './questions'
import { canRemember } from './model-settings.js'
import { effortLabels, modelEndpoint } from './model.js'
import React, { useEffect, useRef, useState } from 'react'
import {
  X,
  Trash2,
  Plus,
  ZoomIn,
  ZoomOut,
  RotateCw,
  ChevronLeft,
  ChevronRight,
  Eye,
  EyeOff,
  Check,
  LoaderCircle,
  ScanLine,
  Files,
  ArrowUp,
  ArrowDown,
} from 'lucide-react'
import { get } from './storage.js'
import { isPages, modelApi, uid, round } from './data'
import { Drop } from './Dashboard'
import { PaperSummary, SectionMarks } from './PaperSummary'
export function Modal({ title, close, children, wide }) {
  const ref = useRef()
  useEffect(() => {
    const modal = ref.current
    modal.showModal()
    return () => modal.close()
  }, [])
  return (
    <dialog
      ref={ref}
      className={wide ? 'wide' : ''}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      aria-label={title}
    >
      <div className="between modalHead">
        <h2>{title}</h2>
        <button className="plain" aria-label="关闭" onClick={close}>
          <X size={20} />
        </button>
      </div>
      {children}
    </dialog>
  )
}
export function Settings({ settings, save, clear }) {
  const { config, remembered, restoreFailed } = settings
  const [c, set] = useState(config),
    [remember, rememberKey] = useState(remembered),
    [show, toggle] = useState(false),
    [msg, say] = useState(''),
    [action, setAction] = useState('')
  const busy = !!action
  function bind(k) {
    return {
      value: c[k] || '',
      onChange: (e) => {
        if (k === 'base') {
          rememberKey(false)
          toggle(false)
        }
        set({
          ...c,
          [k]: e.target.value,
          ...(k === 'base' ? { key: '', needsKey: false } : {}),
        })
        say('')
      },
    }
  }
  const next = {
    ...c,
    base: c.base.trim(),
    model: c.model.trim(),
    key: c.key?.trim() || '',
  }
  async function submit(action) {
    if (busy) return
    if (action !== 'clear' && (!next.base || !next.model)) {
      say('请填写接口地址和模型名称')
      return
    }
    if (action !== 'clear' && (isPages || next.base !== 'local')) {
      try {
        modelEndpoint(next.base)
      } catch (e) {
        say(e.message + '，密钥请填入 API Key 栏。')
        return
      }
    }
    if (
      action === 'clear' &&
      !confirm(
        '清除本浏览器保存的 API Key 和当前页面的密钥？考试数据和其他设置将保留。',
      )
    )
      return
    setAction(action)
    say('')
    try {
      if (action === 'test') {
        await modelApi({ ...next, test: true })
        say('连接成功，文字请求已通过。请使用支持图片的模型。')
      } else if (action === 'clear') {
        await clear()
        set({ ...c, key: '', needsKey: false })
        rememberKey(false)
        toggle(false)
        say('密钥已清除。')
      } else {
        await save(next, remember)
      }
    } catch (e) {
      if (action === 'test') say(e.message)
      else if (action === 'clear') say('清除失败，请检查浏览器存储后重试。')
      else
        say(
          remember
            ? '无法加密保存，请检查浏览器存储，或取消勾选后仅在本页使用。'
            : '保存失败，请检查浏览器存储后重试。',
        )
    } finally {
      setAction('')
    }
  }
  return (
    <form
      className="modelForm"
      onSubmit={(e) => {
        e.preventDefault()
        submit('save')
      }}
    >
      <p>接入支持图片的 OpenAI 兼容模型（Chat Completions）。</p>
      <label>
        接口地址
        <input
          required
          disabled={busy}
          pattern={isPages ? 'https://.+' : 'https://.+|local'}
          {...bind('base')}
          placeholder="https://api.openai.com/v1"
        />
      </label>
      <label>
        模型名称
        <input
          required
          disabled={busy}
          {...bind('model')}
          placeholder="例如 gpt-4o-mini"
        />
      </label>
      <label>
        推理强度
        <select
          aria-label="推理强度"
          disabled={busy}
          {...bind('reasoning_effort')}
        >
          {Object.entries(effortLabels).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
        <small>
          {c.reasoning_effort
            ? '请确认模型支持这个档位。较高强度可能增加耗时和费用。'
            : '默认不发送 reasoning_effort，适用于不支持此参数的模型。'}
        </small>
      </label>
      <div className="credential">
        <label htmlFor="model-api-key">API Key</label>
        <div className="secret">
          <input
            id="model-api-key"
            type={show ? 'text' : 'password'}
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
            {...bind('key')}
            placeholder={
              c.base.includes('api.openai.com')
                ? '请输入 API Key'
                : '无需密钥的服务可留空'
            }
          />
          <button
            type="button"
            className="plain"
            aria-label="显示或隐藏密钥"
            onClick={() => toggle(!show)}
          >
            {show ? <EyeOff size={18} /> : <Eye size={18} />}
          </button>
        </div>
        <div className="between">
          <label className="radio">
            <input
              type="checkbox"
              disabled={busy || !canRemember}
              checked={remember}
              onChange={(e) => rememberKey(e.target.checked)}
            />
            记住 API Key
          </label>
          {(config.key || restoreFailed) && (
            <button
              type="button"
              className="plain danger"
              disabled={busy}
              onClick={() => submit('clear')}
            >
              <Trash2 size={14} />
              清除密钥
            </button>
          )}
        </div>
        {restoreFailed ? (
          <small className="orange" role="alert">
            本地密钥无法解密，请重新输入并保存或清除密钥。
          </small>
        ) : (
          c.needsKey &&
          !c.key && <small className="orange">请重新输入密钥后保存。</small>
        )}
        <small>
          {!canRemember
            ? '当前浏览器环境不支持加密保存，请使用 HTTPS 或 localhost。'
            : remember
              ? '本机加密保存，重新打开时自动解密。仅在个人设备上使用。'
              : remembered
                ? '保存后将删除本地密钥，当前页面仍可使用。'
                : '未勾选时，密钥仅在本页有效，刷新后需重新输入。'}
        </small>
      </div>
      <small>
        {isPages
          ? '浏览器直连模型，请使用可信且允许跨域访问（CORS）的 HTTPS 服务和限额密钥。'
          : '自托管可配置 LOCAL_MODEL_URL，地址填 local。'}
      </small>
      {msg && <p role="status">{msg}</p>}
      <footer>
        <button type="button" onClick={() => submit('test')} disabled={busy}>
          {action === 'test' ? '测试中…' : '测试连接'}
        </button>
        <button
          disabled={
            !next.model ||
            busy ||
            (!next.key && (remember || next.base.includes('api.openai.com')))
          }
          className="primary"
        >
          {action === 'save' ? '保存中…' : '保存设置'}
        </button>
      </footer>
    </form>
  )
}
export function ExamForm({ exam, save, remove }) {
  const [obj, set] = useState(
    exam || {
      id: uid(),
      title: '',
      cls: '',
      date: new Date().toLocaleDateString('sv-SE'),
      max: 100,
      rows: [],
    },
  )
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save({
          ...obj,
          title: obj.title.trim(),
          cls: obj.cls.trim(),
          max: +obj.max,
        })
      }}
    >
      {['title', 'cls', 'date', 'max'].map((k, i) => (
        <label key={k}>
          {['考试名称', '班级', '考试日期', '试卷满分'][i]}
          <input
            required
            type={['text', 'text', 'date', 'number'][i]}
            value={obj[k]}
            maxLength={48}
            min={i === 3 ? 1 : undefined}
            max={i === 3 ? 10000 : undefined}
            step={i === 3 ? 0.01 : undefined}
            disabled={i === 3 && !!obj.rows.length}
            onChange={(e) => set({ ...obj, [k]: e.target.value })}
          />
        </label>
      ))}
      <label>
        参考答案与评分标准（按答案评分时必填）
        <textarea
          rows="4"
          value={obj.rule || ''}
          onChange={(e) => set({ ...obj, rule: e.target.value })}
          placeholder="例如：第 1 题选 A，5 分；第 2 题…"
        />
      </label>
      <footer>
        {exam && (
          <button type="button" className="danger" onClick={remove}>
            <Trash2 size={16} />
            删除考试
          </button>
        )}
        <button
          className="primary"
          disabled={!obj.title.trim() || !obj.cls.trim()}
        >
          {exam ? '保存修改' : '创建考试'}
        </button>
      </footer>
    </form>
  )
}
export function Upload({
  files,
  setFiles,
  exam,
  start,
  busy,
  create,
  config,
  preferences,
  onPreference,
  saveRule,
  stageRule,
  outline,
  setOutline,
  recognize,
  scanError,
  stopScan,
}) {
  const ref = useRef()
  const [group, setGroup] = useState(preferences.group ?? false)
  const [mode, setMode] = useState(preferences.mode || 'read')
  const [rule, setRule] = useState(exam.rule || '')
  const unsaved = useRef(null)
  function flushRule() {
    if (unsaved.current == null) return
    saveRule(unsaved.current)
    unsaved.current = null
  }
  useEffect(() => flushRule, [])
  function add(list) {
    if (list) setFiles([...files, ...list])
    else ref.current.click()
  }
  function move(index, step) {
    const sorted = [...files]
    const [file] = sorted.splice(index, 1)
    sorted.splice(index + step, 0, file)
    setFiles(sorted)
  }
  return (
    <>
      <fieldset disabled={busy} className="body upload-body">
        <div className="upload-kind" role="group" aria-label="上传用途">
          <button
            type="button"
            aria-pressed={!outline}
            onClick={() => setOutline(false)}
          >
            <Files />
            学生考卷
          </button>
          <button
            type="button"
            aria-pressed={outline}
            onClick={() => setOutline(true)}
          >
            <ScanLine />
            仅识别结构
          </button>
        </div>
        <div className="between">
          <b>{outline && exam.demo ? '从试卷新建考试' : exam.title}</b>
          {((!outline && exam.demo) || (outline && !exam.demo)) && (
            <button className="plain orange" onClick={create}>
              {exam.demo ? '新建正式考试' : '新建考试'}
            </button>
          )}
        </div>
        <small className="upload-purpose">
          {outline
            ? '上传一份空白卷或已批阅试卷，自动识别大题、小题、题型和满分。多张图片按同一份试卷处理，不录入学生成绩。'
            : '每份考卷都会在分析时自动识别大小题结构、题型和分值，和成绩一起复核。'}
          {!outline &&
            exam.demo &&
            ' 当前是示例考试，直接添加会与示例成绩合并统计。'}
        </small>
        <input
          hidden
          type="file"
          multiple
          accept="image/jpeg,image/png,image/webp"
          ref={ref}
          onChange={(e) => {
            add([...e.target.files])
            e.target.value = ''
          }}
        />
        <Drop compact pick={add} />
        {!!files.length && (
          <>
            <div className="files">
              {files.map((f, i) => (
                <div className="between" key={i}>
                  <span>
                    {i + 1}. {f.name}
                  </span>
                  <div className="row">
                    {(outline || group) && files.length > 1 && (
                      <>
                        <button
                          className="plain"
                          aria-label={'上移第 ' + (i + 1) + ' 页'}
                          disabled={i === 0}
                          onClick={() => move(i, -1)}
                        >
                          <ArrowUp size={15} />
                        </button>
                        <button
                          className="plain"
                          aria-label={'下移第 ' + (i + 1) + ' 页'}
                          disabled={i === files.length - 1}
                          onClick={() => move(i, 1)}
                        >
                          <ArrowDown size={15} />
                        </button>
                      </>
                    )}
                    <button
                      className="plain"
                      aria-label={'移除图片 ' + (i + 1)}
                      onClick={() => setFiles(files.filter((_, j) => i !== j))}
                    >
                      <X size={16} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
            {outline ? (
              <small className={files.length > 10 ? 'danger' : ''}>
                共 {files.length} 页，请核对顺序。每份试卷最多 10 页。
              </small>
            ) : (
              <label className="radio">
                <input
                  type="checkbox"
                  checked={group}
                  onChange={(e) => {
                    setGroup(e.target.checked)
                    onPreference({ group: e.target.checked })
                  }}
                />
                合并为同一位学生的多页考卷（按上方顺序，最多 10 页）
              </label>
            )}
            {!outline && group && files.length > 1 && (
              <small className="orange">
                将把 {files.length} 页合为 1 份，请确认属于同一名学生。
              </small>
            )}
          </>
        )}
        {!outline && (
          <>
            <label>
              阅卷方式
              <select
                aria-label="阅卷方式"
                value={mode}
                onChange={(e) => {
                  setMode(e.target.value)
                  onPreference({ mode: e.target.value })
                }}
              >
                <option value="read">识别老师已批阅的分数</option>
                <option value="grade">根据参考答案自动评分</option>
              </select>
            </label>
            {mode === 'grade' && (
              <label>
                参考答案与评分标准
                <textarea
                  rows="4"
                  value={rule}
                  onChange={(e) => {
                    setRule(e.target.value)
                    unsaved.current = e.target.value
                    stageRule(e.target.value)
                  }}
                  onBlur={flushRule}
                  placeholder="输入各题答案和分值，自动保存在本机"
                />
              </label>
            )}
          </>
        )}
        {config.ready && (
          <small>
            分析模型　{config.model} · {config.base}
            <br />
            推理强度　{effortLabels[config.reasoning_effort || '']}
          </small>
        )}
        <small>
          每张图片限 20 MB。
          {outline
            ? '点击识别后将照片发送至所配置的模型。原图仅供本次核对，不保存到考卷列表。'
            : '开始分析会将考卷发送至所配置的模型，请确认已获授权。也可以仅保存到本浏览器，手动录分。'}
        </small>
        {outline ? (
          <>
            {scanError && (
              <small className="danger" role="alert">
                {scanError}
              </small>
            )}
            <footer>
              <button
                className="primary"
                disabled={busy || !files.length || files.length > 10}
                onClick={recognize}
              >
                {busy ? (
                  <>
                    <LoaderCircle className="spin" />
                    正在识别…
                  </>
                ) : (
                  <>
                    <ScanLine />
                    开始识别
                  </>
                )}
              </button>
            </footer>
          </>
        ) : (
          <footer>
            <button
              disabled={busy || !files.length}
              onClick={() => start(group, mode, rule, false)}
            >
              仅导入
            </button>
            <button
              className="primary"
              disabled={
                busy || !files.length || (mode === 'grade' && !rule.trim())
              }
              onClick={() => start(group, mode, rule)}
            >
              {busy ? <LoaderCircle className="spin" /> : '开始分析'}{' '}
              {files.length > 0
                ? '（' + (group ? 1 : files.length) + ' 份）'
                : ''}
            </button>
          </footer>
        )}
      </fieldset>
      {outline && busy && (
        <div className="scan-stop">
          <button type="button" className="plain" onClick={stopScan}>
            取消识别
          </button>
        </div>
      )}
    </>
  )
}
export function PaperViewer({ images, collapsible = false }) {
  const [expanded, setExpanded] = useState(false)
  const [zoom, scale] = useState(1),
    [page, go] = useState(0),
    [rot, rotate] = useState(0)
  return (
    <>
      {collapsible && (
        <button
          type="button"
          className="plain toggle-scan-image"
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded}
        >
          <Files size={16} />
          {expanded ? '收起原卷' : '查看原卷'}（{images.length} 页）
        </button>
      )}
      <section
        className={'photo' + (collapsible && !expanded ? ' minimized' : '')}
      >
        <div className="row">
          <button
            aria-label="上一页"
            disabled={!page}
            onClick={() => go(page - 1)}
          >
            <ChevronLeft />
          </button>
          {page + 1} / {images.length}
          <button
            aria-label="下一页"
            disabled={page >= images.length - 1}
            onClick={() => go(page + 1)}
          >
            <ChevronRight />
          </button>
          <button
            aria-label="缩小"
            disabled={zoom <= 0.5}
            onClick={() => scale(zoom - 0.25)}
          >
            <ZoomOut />
          </button>
          <button
            aria-label="放大"
            disabled={zoom >= 4}
            onClick={() => scale(zoom + 0.25)}
          >
            <ZoomIn />
          </button>
          <button aria-label="旋转" onClick={() => rotate((rot + 90) % 360)}>
            <RotateCw />
          </button>
        </div>
        <div className="viewer">
          {images.length > 0 && (
            <PhotoView src={images[page]} zoom={zoom} rot={rot} />
          )}
        </div>
      </section>
    </>
  )
}

export function Review({ row, exam, save, remove, analyze, previewStructure }) {
  const [limit, setLimit] = useState(exam.max)
  const canAdopt =
    !!row.paperMax &&
    row.paperMax !== exam.max &&
    !exam.rows.some((r) => r.status === '已完成')
  const [guide] = useState(() => questionGuide(exam))
  const [r, set] = useState(() => ({ ...row, items: reviewItems(row, guide) })),
    [images, load] = useState([]),
    [mode, choose] = useState(row.mode || exam.preferences?.mode || 'read')
  useEffect(() => {
    get(row.id).then((list) => load(list || []))
  }, [])
  const patch = (key, value) => set({ ...r, [key]: value })
  const edit = (i, key, value) =>
    patch(
      'items',
      r.items.map((t, j) => {
        if (i !== j) return t
        const next = { ...t, [key]: value }
        if (key === 'q' || key === 'path') {
          const def = guide.find((x) => questionId(x) === questionId(next))
          delete next.summary
          delete next.detectedMax
          delete next.detectedType
          delete next.ambiguous
          if (def) return { ...next, type: def.type, max: def.max ?? t.max }
        }
        return next
      }),
    )
  const present = new Set(r.items.map(questionId))
  const remaining = guide.filter((t) => !present.has(questionId(t)))
  function addItem() {
    const last = r.items.at(-1)
    const path = last?.path || []
    let index = 1
    while (present.has(questionId({ path, q: String(index) }))) index++
    patch('items', [
      ...r.items,
      {
        ...(remaining[0] || {
          path,
          q: '第 ' + index + ' 题',
          type: last?.type || '',
        }),
        points: '',
      },
    ])
  }
  const sum = round(r.items.reduce((a, b) => a + Number(b.points), 0))
  const duplicate =
    r.num?.trim() &&
    exam.rows.some((t) => t.id !== r.id && t.num === r.num.trim())
  const structureProblem = structureError(r.items)
  const missing = r.items.some((t) => t.points === '' || t.points == null)
  const mismatch = !!r.items.length && (missing || sum !== +r.score)
  return (
    <div className={row.file ? 'review' : ''}>
      {row.file && <PaperViewer images={images} />}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (structureProblem) return alert(structureProblem)
          if (r.items.some((t) => t.ambiguous))
            return alert('有重号的小题，请先核对所属大题。')
          const otherScores = new Map()
          for (const other of exam.rows) {
            if (other.id === row.id || other.status !== '已完成') continue
            for (const t of other.items) {
              const id = questionId(t)
              otherScores.set(
                id,
                Math.max(otherScores.get(id) || 0, t.points || 0),
              )
            }
          }
          for (const t of r.items) {
            const id = questionId(t)
            if (t.max && Number(t.max) < otherScores.get(id))
              return alert(
                fullLabel(t) + ' 满分不能低于其他已确认考卷的该题得分。',
              )
          }
          if (
            mismatch &&
            !confirm('分题得分缺失或合计与总分不符，仍按填写的总分统计吗？')
          )
            return
          save(
            {
              ...r,
              name: r.name.trim(),
              num: r.num.trim(),
              score: +r.score,
              status: '已完成',
              error: '',
              mode,
              items: r.items.map((t) => ({
                path: parsePath(t.path),
                q: t.q.trim(),
                ...(t.summary ? { summary: true } : {}),
                type: t.type?.trim() || '',
                note: t.note || '',
                max: t.max ? +t.max : null,
                points: t.points === '' || t.points == null ? null : +t.points,
              })),
            },
            e.nativeEvent.submitter?.value === 'next',
            limit,
          )
        }}
      >
        {row.error && <p className="danger">{row.error}</p>}
        {row.status === '待复核' && (row.items.length > 0 || row.paperMax) && (
          <>
            <PaperSummary paper={row} exam={{ ...exam, max: limit }} />
            <SectionMarks
              sections={row.sections || []}
              items={r.items}
              limit={limit}
            />
            {(canAdopt || (row.items.length > 0 && row.score == null)) && (
              <div className="structure-actions">
                {canAdopt && (
                  <button
                    type="button"
                    className="plain orange"
                    onClick={() =>
                      setLimit(limit === exam.max ? row.paperMax : exam.max)
                    }
                  >
                    {limit === exam.max
                      ? '使用卷面满分 ' + row.paperMax + ' 分'
                      : '恢复本场满分 ' + exam.max + ' 分'}
                  </button>
                )}
                {row.items.length > 0 && row.score == null && (
                  <button
                    type="button"
                    className="plain orange"
                    disabled={!images.length}
                    onClick={() => previewStructure(r, images)}
                  >
                    <ScanLine size={15} />
                    仅提取试卷结构
                  </button>
                )}
              </div>
            )}
          </>
        )}
        {row.file && (
          <div className="row">
            <select value={mode} onChange={(e) => choose(e.target.value)}>
              <option value="read">读取批分</option>
              <option value="grade">按答案评分</option>
            </select>
            <button
              type="button"
              disabled={!images.length}
              onClick={() => analyze(mode)}
            >
              模型分析
            </button>
          </div>
        )}
        <div className="row">
          <label>
            姓名
            <input
              required
              value={r.name}
              onChange={(e) => patch('name', e.target.value)}
            />
          </label>
          <label>
            学号
            <input
              value={r.num}
              onChange={(e) => patch('num', e.target.value)}
            />
          </label>
        </div>
        {duplicate && (
          <small className="danger">本场考试已有该学号，请核对。</small>
        )}
        <label>
          总分（满分 {limit}）
          <input
            required
            type="number"
            min="0"
            max={limit}
            step=".01"
            value={r.score ?? ''}
            onChange={(e) => patch('score', e.target.value)}
          />
        </label>
        <div className="between">
          <b>分题得分</b>
          <div className="row">
            {remaining.length > 1 && (
              <button
                className="plain orange"
                type="button"
                onClick={() =>
                  patch('items', [
                    ...r.items,
                    ...remaining.map((t) => ({ ...t, points: '' })),
                  ])
                }
              >
                补齐题号
              </button>
            )}
            <button className="plain orange" type="button" onClick={addItem}>
              <Plus size={15} />
              添加题目
            </button>
          </div>
        </div>
        {r.items.length > 0 && (
          <div className="review-items">
            <small>
              按最小计分项录入。大题可留空，多级用「/」分隔。同一场考试共用题型与满分。
            </small>
            <QuestionSuggestions items={[...guide, ...r.items]} />
            {r.items.map((t, i) => (
              <div key={i} className="review-item">
                <div className="answer-meta">
                  <label>
                    所属大题 / 题组
                    <input
                      aria-label={'所属大题 ' + (i + 1)}
                      value={
                        Array.isArray(t.path) ? pathText(t.path) : t.path || ''
                      }
                      maxLength={600}
                      list="question-paths"
                      placeholder="选填，如一、阅读 / 材料甲"
                      onChange={(e) => edit(i, 'path', e.target.value)}
                    />
                  </label>
                  <label>
                    题型
                    <input
                      aria-label={'题型 ' + (i + 1)}
                      value={t.type || ''}
                      maxLength={40}
                      list="question-types"
                      placeholder="自定义"
                      onChange={(e) => edit(i, 'type', e.target.value)}
                    />
                  </label>
                </div>
                <div className="answer-fields field-head">
                  <span>小题号</span>
                  <span>得分</span>
                  <span>满分</span>
                </div>
                <div className="answer-fields">
                  <input
                    aria-label="题号"
                    required
                    value={t.q}
                    onChange={(e) => edit(i, 'q', e.target.value)}
                  />
                  <input
                    aria-label="得分"
                    type="number"
                    inputMode="decimal"
                    step=".01"
                    min="0"
                    max={t.max || limit}
                    value={t.points ?? ''}
                    onChange={(e) => edit(i, 'points', e.target.value)}
                  />
                  <input
                    aria-label="小题满分"
                    type="number"
                    inputMode="decimal"
                    min=".01"
                    max={limit}
                    step=".01"
                    value={t.max ?? ''}
                    onChange={(e) => edit(i, 'max', e.target.value)}
                    placeholder="待设"
                  />
                  <button
                    type="button"
                    className="plain"
                    aria-label={'删除 ' + t.q}
                    onClick={() =>
                      patch(
                        'items',
                        r.items.filter((_, j) => i !== j),
                      )
                    }
                  >
                    <X size={16} />
                  </button>
                </div>
                {t.ambiguous && (
                  <small className="orange" role="alert">
                    多个大题使用了相同题号，请填写所属大题。
                  </small>
                )}
                {isSection(t) && (
                  <small className="orange">
                    大题汇总不计入小题得分率，请按小题录入。
                  </small>
                )}
                {t.detectedType && (
                  <small className="orange">
                    模型识别题型为「{t.detectedType}」，与本场设置不同，请核对。
                  </small>
                )}
                {t.detectedMax && (
                  <small className="orange">
                    模型识别满分为 {t.detectedMax}，已优先使用本场设置，请核对。
                  </small>
                )}
                {t.note && <small>{t.note}</small>}
              </div>
            ))}
            {structureProblem && (
              <small className="danger" role="alert">
                {structureProblem}
              </small>
            )}
          </div>
        )}
        {!!r.items.length && (
          <button
            type="button"
            className="plain orange"
            disabled={missing || !!structureProblem}
            onClick={() => patch('score', sum)}
          >
            {missing ? '分题成绩不全' : '使用分题合计 ' + sum + ' 分'}
          </button>
        )}
        <label>
          评语与备注
          <textarea
            rows="3"
            value={r.note || ''}
            onChange={(e) => patch('note', e.target.value)}
          />
        </label>
        <footer>
          <button type="button" className="plain danger" onClick={remove}>
            <Trash2 size={16} />
            删除
          </button>
          <button className="primary" disabled={!r.name.trim() || duplicate}>
            <Check size={17} />
            确认成绩
          </button>
          {exam.rows.some((t) => t.id !== r.id && t.status === '待复核') && (
            <button value="next" disabled={!r.name.trim() || duplicate}>
              确认并复核下一份
            </button>
          )}
        </footer>
      </form>
    </div>
  )
}

function PhotoView({ src, zoom, rot }) {
  const [ratio, set] = useState(1)
  const aspect = rot % 180 ? 1 / ratio : ratio
  return (
    <div
      style={{
        width: zoom * 100 + '%',
        aspectRatio: aspect,
        position: 'relative',
        margin: 'auto',
      }}
    >
      <img
        alt="考卷原图"
        src={src}
        onLoad={(e) => set(e.target.naturalWidth / e.target.naturalHeight)}
        style={{
          position: 'absolute',
          top: '50%',
          left: '50%',
          width: rot % 180 ? 100 * ratio + '%' : '100%',
          transform: 'translate(-50%, -50%) rotate(' + rot + 'deg)',
        }}
      />
    </div>
  )
}
