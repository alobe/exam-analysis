import { effortLabels } from './model.js'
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
} from 'lucide-react'
import { get } from './storage.js'
import { isPages, modelApi, uid, round } from './data'
import { Drop } from './Dashboard'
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
export function Settings({ config, save }) {
  const [c, set] = useState(config),
    [show, toggle] = useState(false),
    [msg, say] = useState(''),
    [busy, wait] = useState(false)
  function bind(k) {
    return {
      value: c[k] || '',
      onChange: (e) => {
        set({ ...c, [k]: e.target.value, ...(k === 'base' ? { key: '' } : {}) })
        say('')
      },
    }
  }
  async function test() {
    if (!c.base.trim() || !c.model.trim()) {
      say('请填写接口地址和模型名称')
      return
    }
    wait(true)
    try {
      await modelApi({ ...c, test: true })
      say('连接成功，文字请求已通过。请使用支持图片的模型。')
    } catch (e) {
      say(e.message)
    } finally {
      wait(false)
    }
  }
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault()
        save({ ...c, base: c.base.trim(), model: c.model.trim() })
      }}
    >
      <p>接入支持图片的 OpenAI 兼容模型（Chat Completions）。</p>
      {c.needsKey && !c.key && (
        <small className="orange">请重新输入密钥后保存。</small>
      )}
      <label>
        接口地址
        <input
          required
          pattern={isPages ? 'https://.+' : 'https://.+|local'}
          {...bind('base')}
          placeholder="https://api.openai.com/v1"
        />
      </label>
      <label>
        模型名称
        <input required {...bind('model')} placeholder="例如 gpt-4o-mini" />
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
      <label>
        API Key
        <div className="secret">
          <input
            type={show ? 'text' : 'password'}
            autoComplete="off"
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
      </label>
      <small>
        密钥仅保留在当前页面，刷新后需重新输入。更换地址前请核实服务方。
        {isPages
          ? '本站由 GitHub Pages 托管，浏览器直连模型。请使用允许跨域访问（CORS）的 HTTPS 服务和限额密钥。'
          : '自托管可配置 LOCAL_MODEL_URL，地址填 local。'}
      </small>
      {msg && <p role="status">{msg}</p>}
      <footer>
        <button type="button" onClick={test} disabled={busy}>
          {busy ? '测试中…' : '测试连接'}
        </button>
        <button
          disabled={
            !c.model.trim() ||
            busy ||
            (!c.key && c.base.includes('api.openai.com'))
          }
          className="primary"
        >
          保存设置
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
export function Upload({ files, setFiles, exam, start, busy, create, config }) {
  const ref = useRef()
  const [group, merge] = useState(false),
    [mode, setMode] = useState('read'),
    [rule, setRule] = useState(exam.rule || '')
  useEffect(() => setRule(exam.rule || ''), [exam.id])
  function add(list) {
    if (list) setFiles([...files, ...list])
    else ref.current.click()
  }
  return (
    <fieldset disabled={busy} className="body">
      <div className="between">
        <b>{exam.title}</b>
        {exam.demo && (
          <button className="plain orange" onClick={create}>
            新建正式考试
          </button>
        )}
      </div>
      {exam.demo && (
        <small>当前是示例考试，直接添加会与示例成绩合并统计。</small>
      )}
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
                <button
                  disabled={busy}
                  className="plain"
                  onClick={() => setFiles(files.filter((_, j) => i !== j))}
                >
                  <X size={16} />
                </button>
              </div>
            ))}
          </div>
          <label className="radio">
            <input
              type="checkbox"
              checked={group}
              onChange={(e) => merge(e.target.checked)}
            />
            合并为同一位学生的多页考卷（按上方顺序，最多 10 页）
          </label>
        </>
      )}
      <label>
        阅卷方式
        <select value={mode} onChange={(e) => setMode(e.target.value)}>
          <option value="read">识别老师已批阅的分数</option>
          <option value="grade">根据参考答案自动评分</option>
        </select>
      </label>
      {mode === 'grade' && (
        <textarea
          rows="4"
          value={rule}
          onChange={(e) => setRule(e.target.value)}
          placeholder="输入各题答案和分值，保存到本次考试"
        />
      )}
      {config.ready && (
        <small>
          分析模型　{config.model} · {config.base}
          <br />
          推理强度　{effortLabels[config.reasoning_effort || '']}
        </small>
      )}
      <small>
        每张图片限 20
        MB。开始分析会将考卷发送至所配置的模型，请确认已获授权。也可以仅保存到本浏览器，手动录分。
      </small>
      <footer>
        <button
          disabled={busy || !files.length}
          onClick={() => start(group, null, rule)}
        >
          仅导入
        </button>
        <button
          className="primary"
          disabled={busy || !files.length || (mode === 'grade' && !rule.trim())}
          onClick={() => start(group, mode, rule)}
        >
          {busy ? <LoaderCircle className="spin" /> : '开始分析'}{' '}
          {files.length > 0 ? '（' + (group ? 1 : files.length) + ' 份）' : ''}
        </button>
      </footer>
    </fieldset>
  )
}
export function Review({ row, exam, save, remove, analyze }) {
  const [r, set] = useState(row),
    [images, load] = useState([]),
    [zoom, scale] = useState(1),
    [page, go] = useState(0),
    [rot, rotate] = useState(0),
    [mode, choose] = useState(row.mode || 'read')
  useEffect(() => {
    get(row.id).then((list) => load(list || []))
  }, [])
  const patch = (key, value) => set({ ...r, [key]: value })
  const edit = (i, key, value) =>
    patch(
      'items',
      r.items.map((t, j) => (i === j ? { ...t, [key]: value } : t)),
    )
  const sum = round(r.items.reduce((a, b) => a + Number(b.points), 0))
  const duplicate =
    r.num?.trim() &&
    exam.rows.some((t) => t.id !== r.id && t.num === r.num.trim())
  const repeated =
    new Set(r.items.map((t) => t.q.trim())).size !== r.items.length
  const missing = r.items.some((t) => t.points === '' || t.points == null)
  const mismatch = !!r.items.length && (missing || sum !== +r.score)
  return (
    <div className={row.file ? 'review' : ''}>
      {row.file && (
        <section className="photo">
          <div className="row">
            <button disabled={!page} onClick={() => go(page - 1)}>
              <ChevronLeft />
            </button>
            {page + 1} / {images.length}
            <button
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
              <img
                alt="考卷原图"
                src={images[page]}
                style={{
                  width: zoom * 100 + '%',
                  transform: 'rotate(' + rot + 'deg)',
                }}
              />
            )}
          </div>
        </section>
      )}
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (repeated || r.items.some((t) => !t.q.trim()))
            return alert('请检查题号，题号不能为空或重复')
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
              items: r.items.map((t) => ({
                ...t,
                q: t.q.trim(),
                points: t.points === '' || t.points == null ? null : +t.points,
              })),
            },
            e.nativeEvent.submitter?.value === 'next',
          )
        }}
      >
        {row.error && <p className="danger">{row.error}</p>}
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
          总分（满分 {exam.max}）
          <input
            required
            type="number"
            min="0"
            max={exam.max}
            step=".01"
            value={r.score ?? ''}
            onChange={(e) => patch('score', e.target.value)}
          />
        </label>
        <div className="between">
          <b>分题得分</b>
          <button
            className="plain orange"
            type="button"
            onClick={() =>
              patch('items', [
                ...r.items,
                { q: '第 ' + (r.items.length + 1) + ' 题', points: '' },
              ])
            }
          >
            <Plus size={15} />
            添加题目
          </button>
        </div>
        {r.items.map((t, i) => (
          <div key={i}>
            <div className="row">
              <input
                aria-label="题号"
                required
                value={t.q}
                onChange={(e) => edit(i, 'q', e.target.value)}
              />
              <input
                aria-label="得分"
                type="number"
                step=".01"
                min="0"
                max={exam.max}
                value={t.points ?? ''}
                onChange={(e) => edit(i, 'points', e.target.value)}
              />
              <button
                type="button"
                className="plain"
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
            {t.note && <small>{t.note}</small>}
          </div>
        ))}
        {!!r.items.length && (
          <button
            type="button"
            className="plain orange"
            disabled={missing}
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
