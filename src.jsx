import React, { useState, useRef } from 'react'
import { createRoot } from 'react-dom/client'
import {
  get,
  set,
  delMany,
  readPreferences,
  stageRule,
  pendingRule,
  clearRule,
  writePreferences,
} from './storage.js'
import { loadSettings, saveSettings, forgetKey } from './model-settings.js'
import {
  LayoutDashboard,
  ChartPie,
  FolderOpen,
  Settings2,
  UploadCloud,
  Download,
  ChevronDown,
  Users,
  CalendarDays,
  FileText,
  Plus,
  Check,
  PenLine,
  LoaderCircle,
  Database,
  ScanLine,
} from 'lucide-react'
import { Brand, Face } from './Art'
import {
  isPages,
  stats,
  seed,
  uid,
  modelApi,
  result,
  exportCSV,
  photo,
} from './data'
import { Metrics, Table, Analysis, Chart, Drop } from './Dashboard'
import { Modal, Settings, Review, Upload, ExamForm, PaperViewer } from './Forms'
import { PointSettings } from './QuestionPanel'
import { confirmRow, questionGuide, applyQuestions } from './questions'
import { upgradeDemo } from './demo'
import { scanPaper } from './paper'
import './style.css'
import './questions.css'
import './scan.css'

function App({ initial, initialSettings }) {
  const [db, render] = useState(initial),
    state = useRef(initial),
    [focusId, focusQuestion] = useState(),
    [modal, show] = useState(''),
    [menu, toggle] = useState(false),
    [files, setFiles] = useState([]),
    [outline, setOutline] = useState(false),
    [scan, setScan] = useState(null),
    [scanError, scanMessage] = useState(''),
    scanning = useRef(null),
    [busy, wait] = useState(false),
    [msg, say] = useState(''),
    timer = useRef(),
    [settings, setSettings] = useState(initialSettings),
    [row, open] = useState(),
    [progress, report] = useState('')
  const stop = useRef(false)
  const exam = db.exams.find((e) => e.id === db.current)
  const { config } = settings
  const tab = db.tab ?? 0
  const select = (tab) => update({ tab })
  const preferences = exam?.preferences || {}
  function onPreference(patch) {
    const latest = state.current.exams.find((e) => e.id === exam.id)
    const preferences = { ...latest.preferences, ...patch }
    const stored = writePreferences(exam.id, preferences)
    return change(exam.id, (e) => ({ ...e, preferences }), !stored)
  }
  function editPoints(id) {
    setScan(null)
    focusQuestion(id)
    show('points')
  }
  function toast(s) {
    say(s)
    clearTimeout(timer.current)
    timer.current = setTimeout(() => say(''), 4500)
  }
  async function update(patch, save = true) {
    const prev = state.current
    const next = { ...prev, ...patch }
    state.current = next
    // Compose queued writes from the latest snapshot, but show saved data only
    // after its IndexedDB transaction commits. Never repaint an older snapshot.
    if (save) {
      try {
        await set('db', next)
      } catch {
        if (state.current === next) {
          state.current = prev
          render(prev)
        }
        alert('本地保存失败，请检查浏览器存储空间并导出成绩')
        return false
      }
    }
    if (state.current === next) render(next)
    return true
  }
  function change(id, fn, save = true) {
    return update(
      { exams: state.current.exams.map((e) => (e.id === id ? fn(e) : e)) },
      save,
    )
  }
  function changeRow(eid, id, patch, save = true) {
    return change(
      eid,
      (e) => ({
        ...e,
        rows: e.rows.map((r) => (r.id === id ? { ...r, ...patch } : r)),
      }),
      save,
    )
  }
  function switchTo(id) {
    update({ current: id, tab: tab === 1 ? 1 : 0 })
    toggle(false)
    show('')
  }
  function pick(list = [], onlyStructure = false) {
    if (progress) return toast('请等待当前分析结束')
    setFiles(list)
    setOutline(onlyStructure)
    setScan(null)
    scanMessage('')
    show('upload')
  }
  function close() {
    if (scanning.current) {
      scanning.current.abort()
      return
    }
    if (!busy) {
      if (['setup', 'fromUpload'].includes(modal)) {
        show('upload')
        return
      }
      show('')
      setScan(null)
      setFiles([])
    }
  }
  async function run(rows, c = config) {
    const eid = exam.id
    stop.current = false
    for (const [i, r] of rows.entries()) {
      if (stop.current) break
      report('正在分析 ' + (i + 1) + ' / ' + rows.length + ' 份考卷')
      const currentExam = state.current.exams.find((e) => e.id === eid)
      changeRow(eid, r.id, { status: '分析中' }, false)
      try {
        const images = await get(r.id)
        const data = await modelApi({
          ...c,
          images,
          max: currentExam.max,
          questions: questionGuide(currentExam),
          rule: r.mode === 'grade' ? currentExam.rule : '',
          mode: r.mode,
        })
        const graded = result(data, currentExam.max)
        await changeRow(eid, r.id, { ...graded, error: '', mode: r.mode })
      } catch (e) {
        await changeRow(eid, r.id, {
          status: r.status === '已完成' ? '已完成' : '分析失败',
          error: e.message,
          mode: r.mode,
        })
      }
    }
    report('')
    toast(
      stop.current
        ? '已停止，剩余考卷可稍后继续分析'
        : '分析结束，请查看每份考卷的状态并复核成绩',
    )
  }
  function configured() {
    return (
      config.ready &&
      (config.key ||
        (!config.needsKey && !config.base.includes('api.openai.com')))
    )
  }
  function previewPaper(raw, images, fromReview = null) {
    const paper = scanPaper(raw)
    const newExam = exam.demo
      ? {
          id: uid(),
          title: paper.title || '新考试',
          cls: '',
          date: new Date().toLocaleDateString('sv-SE'),
          max: paper.paperMax || 100,
          rows: [],
        }
      : null
    setScan({ paper, images, newExam, fromReview })
    focusQuestion(undefined)
    show('points')
  }
  async function recognize() {
    if (busy || scanning.current || !files.length) return
    if (!configured()) return show('setup')
    if (files.length > 10) return scanMessage('一份试卷最多上传 10 页。')
    const controller = new AbortController()
    scanning.current = controller
    const { signal } = controller
    wait(true)
    scanMessage('')
    const deadline = setTimeout(
      () => controller.abort(new DOMException('模型请求超时', 'TimeoutError')),
      120000,
    )
    try {
      const images = []
      for (const file of files) {
        signal.throwIfAborted()
        images.push(await photo(file))
      }
      signal.throwIfAborted()
      const raw = await modelApi(
        { ...config, mode: 'structure', images },
        signal,
      )
      signal.throwIfAborted()
      previewPaper(raw, images)
    } catch (error) {
      if (signal.aborted)
        scanMessage(
          signal.reason?.name === 'TimeoutError'
            ? '模型请求超时，请稍后重试。'
            : '已取消识别，照片仍可重新选择。',
        )
      else scanMessage(error.message || '识别失败，请重试。')
    } finally {
      clearTimeout(deadline)
      scanning.current = null
      wait(false)
    }
  }
  async function savePoints(questions, { sections, max, title, cls }) {
    wait(true)
    try {
      const target =
        scan?.newExam || state.current.exams.find((e) => e.id === exam.id)
      const revised = applyQuestions(
        { ...target, max, title, cls },
        questions,
        sections,
      )
      const exams = scan?.newExam
        ? [revised, ...state.current.exams]
        : state.current.exams.map((e) => (e.id === target.id ? revised : e))
      if (await update({ exams, current: target.id, tab: 1 })) {
        setScan(null)
        setFiles([])
        show('')
        toast(
          scan?.fromReview
            ? '结构已保存，原考卷保留为待复核'
            : scan
              ? '已保存试卷结构，可继续上传学生考卷'
              : '题目结构与分值已保存，统计已更新',
        )
      }
    } finally {
      wait(false)
    }
  }
  async function start(group, mode, rule, analyze = true) {
    if (group && files.length > 10) return alert('同一份考卷最多合并 10 页')
    if (analyze && !configured()) {
      show('setup')
      return
    }
    wait(true)
    const rows = []
    try {
      for (const list of group ? [files] : files.map((f) => [f])) {
        const id = uid(),
          images = []
        for (const f of list) images.push(await photo(f))
        await set(id, images)
        rows.push({
          id,
          file: list[0].name,
          status: '待分析',
          mode,
          name: '',
          num: '',
          score: null,
          items: [],
        })
      }
      if (
        !(await change(exam.id, (e) => ({
          ...e,
          rule,
          preferences: { ...e.preferences, mode, group, status: '' },
          rows: [...rows, ...e.rows],
        })))
      ) {
        await delMany(rows.map((r) => r.id))
        return
      }
      writePreferences(
        exam.id,
        state.current.exams.find((e) => e.id === exam.id).preferences,
      )
      show('')
      setFiles([])
      select(0)
      if (analyze) run(rows)
      else toast('已导入，可点击详情手动录分')
    } catch (e) {
      await delMany(rows.map((r) => r.id))
      alert('导入失败：' + e.message)
    } finally {
      wait(false)
    }
  }
  function review(r) {
    if (
      r.status === '分析中' ||
      (progress && ['待分析', '分析失败'].includes(r.status))
    )
      return toast('正在处理，请稍后查看')
    open(r)
    show('review')
  }
  const pending =
    exam?.rows.filter((r) => ['待分析', '分析失败'].includes(r.status)) || []
  function retry(rows) {
    if (progress) return alert('请等待当前分析完成')
    if (!configured()) {
      show('settings')
      return
    }
    if (rows.some((r) => r.mode === 'grade') && !exam.rule?.trim())
      return alert('请先在考试管理中编辑本场考试，填写参考答案与评分标准')
    if (
      confirm(
        '将 ' +
          rows.length +
          ' 份考卷发送至 ' +
          config.base +
          ' 进行分析？现有评分结果会被替换。',
      )
    ) {
      close()
      run(rows)
    }
  }
  async function edit(e) {
    if (progress) return toast('分析期间暂不能修改考试')
    if (await update({ current: e.id })) show('edit')
  }
  return (
    <div onClick={() => toggle(false)}>
      <header>
        <div className="wrap header">
          <button className="plain logo" onClick={() => select(0)}>
            <Brand />
            阅卷台
          </button>
          <nav>
            {['阅卷工作台', '成绩分析', '考试管理'].map((t, i) => {
              const Icon = [LayoutDashboard, ChartPie, FolderOpen][i]
              return (
                <button
                  key={t}
                  className={'plain ' + (i === tab ? 'chosen' : '')}
                  onClick={() => select(i)}
                >
                  <Icon size={18} />
                  {t}
                </button>
              )
            })}
          </nav>
          <div className="row right">
            <button className="plain" onClick={() => show('settings')}>
              <Settings2 size={19} />
              模型设置
            </button>
            <button
              aria-label="本地数据"
              className="plain face"
              onClick={() => show('info')}
            >
              <Face />
            </button>
          </div>
        </div>
      </header>
      <main className="wrap">
        {tab === 2 || !exam ? (
          <>
            <div className="between intro">
              <h1>考试管理</h1>
              <button className="primary" onClick={() => show('new')}>
                <Plus />
                新建考试
              </button>
            </div>
            <section className="panel pad">
              {!db.exams.length && <p>新建考试后，上传第一份考卷。</p>}
              {db.exams.map((e) => (
                <div className="between examRow" key={e.id}>
                  <button className="plain" onClick={() => switchTo(e.id)}>
                    <FileText />
                    <div>
                      <b>
                        {e.title} {e.demo ? '（示例）' : ''}
                      </b>
                      <p>
                        {e.cls} · {e.date} · {stats(e).n}/{e.rows.length}{' '}
                        份已完成
                      </p>
                    </div>
                  </button>
                  <button onClick={() => edit(e)}>
                    <PenLine size={16} />
                    编辑
                  </button>
                </div>
              ))}
            </section>
          </>
        ) : (
          <>
            <section className="between intro">
              <div className="relative">
                <div className="row">
                  <button
                    className="plain title"
                    onClick={(e) => {
                      e.stopPropagation()
                      toggle(!menu)
                    }}
                  >
                    <h1>{exam.title}</h1>
                    <ChevronDown size={22} />
                  </button>
                  {exam.demo && <span className="demo">示例数据</span>}
                </div>
                <div className="meta">
                  <span>
                    <Users />
                    {exam.cls}
                  </span>
                  <span>
                    <CalendarDays />
                    {exam.date}
                  </span>
                  <span>
                    <FileText />
                    满分 {exam.max} 分
                  </span>
                </div>
                {menu && (
                  <div className="panel menu">
                    {db.exams.map((e) => (
                      <button key={e.id} onClick={() => switchTo(e.id)}>
                        {e.title} · {e.cls}
                        {exam === e && <Check size={16} />}
                      </button>
                    ))}
                    <button className="orange" onClick={() => show('new')}>
                      <Plus size={17} />
                      新建考试
                    </button>
                  </div>
                )}
              </div>
              <div className="row actions">
                <button
                  disabled={!exam.rows.length}
                  onClick={() => exportCSV(exam)}
                >
                  <Download />
                  导出成绩
                </button>
                <button className="primary" onClick={() => pick()}>
                  <UploadCloud />
                  上传考卷
                </button>
              </div>
            </section>
            <Metrics exam={exam} />
            {progress ? (
              <div className="notice">
                <LoaderCircle className="spin" size={18} />
                {progress}，请勿刷新页面
                <button
                  className="plain orange"
                  onClick={() => {
                    stop.current = true
                    report('本份分析结束后停止')
                  }}
                >
                  停止批量分析
                </button>
              </div>
            ) : (
              pending.length > 0 && (
                <div className="notice">
                  有 {pending.length} 份考卷尚未分析成功
                  <button
                    className="plain orange"
                    onClick={() => retry(pending)}
                  >
                    批量分析
                  </button>
                </div>
              )
            )}
            {tab === 0 ? (
              <div className="layout">
                <Table
                  key={exam.id + ':' + exam.rows.length}
                  exam={exam}
                  onOpen={review}
                  preferences={preferences}
                  onPreference={onPreference}
                />
                <aside className="stack">
                  <Chart exam={exam} />
                  <section className="panel upload">
                    <h3>
                      <UploadCloud size={20} />
                      快速上传
                    </h3>
                    <Drop pick={pick} />
                    <button
                      className="plain scan-link"
                      onClick={() => pick([], true)}
                    >
                      <ScanLine />
                      从试卷识别结构与分值
                    </button>
                  </section>
                </aside>
              </div>
            ) : (
              <Analysis
                key={exam.id}
                exam={exam}
                edit={editPoints}
                scan={() => pick([], true)}
                preferences={preferences}
                onPreference={onPreference}
              />
            )}
          </>
        )}
      </main>
      {msg && (
        <div className="toast" role="status">
          {msg}
        </div>
      )}
      {modal && (
        <Modal
          title={
            {
              settings: '模型设置',
              setup: '分析前请设置模型',
              new: '新建考试',
              fromUpload: '新建考试',
              edit: '编辑考试',
              review: '考卷详情与复核',
              upload: '上传考卷',
              info: '本地数据',
              points: scan ? '核对识别结果' : '题目结构与分值',
            }[modal]
          }
          close={close}
          wide={
            (modal === 'review' && row.file) || (modal === 'points' && !!scan)
          }
        >
          {modal === 'points' && (
            <div className={scan ? 'scan-review' : ''}>
              {scan && <PaperViewer images={scan.images} collapsible />}
              <PointSettings
                exam={scan?.newExam || exam}
                focusId={focusId}
                scan={scan?.paper}
                creating={!!scan?.newExam}
                fromReview={!!scan?.fromReview}
                back={() => {
                  setScan(null)
                  if (scan.fromReview) review(scan.fromReview)
                  else show('upload')
                }}
                busy={busy}
                save={savePoints}
              />
            </div>
          )}
          {['setup', 'settings'].includes(modal) && (
            <Settings
              settings={settings}
              save={async (next, remember) => {
                wait(true)
                try {
                  const saved = await saveSettings(next, remember)
                  setSettings(saved)
                  show(modal === 'setup' ? 'upload' : '')
                  if (modal !== 'setup')
                    toast(
                      saved.remembered
                        ? '模型设置已保存，密钥已在本机加密'
                        : '模型设置已保存',
                    )
                } finally {
                  wait(false)
                }
              }}
              clear={async () => {
                wait(true)
                try {
                  await forgetKey()
                  stop.current = true
                  setSettings({
                    config: { ...config, key: '' },
                    remembered: false,
                  })
                } finally {
                  wait(false)
                }
              }}
            />
          )}
          {['new', 'edit', 'fromUpload'].includes(modal) && (
            <ExamForm
              exam={modal === 'edit' ? exam : null}
              save={async (obj) => {
                const ok =
                  modal === 'edit'
                    ? await change(obj.id, (prev) => ({
                        ...obj,
                        rows: prev.rows,
                      }))
                    : await update({
                        exams: [obj, ...db.exams],
                        current: obj.id,
                        tab: 0,
                      })
                if (ok) show(modal === 'fromUpload' ? 'upload' : '')
              }}
              remove={async () => {
                if (progress) return alert('请等待分析结束')
                if (!confirm('删除本次考试及全部成绩和照片？此操作无法撤销。'))
                  return
                const exams = db.exams.filter((e) => e !== exam)
                if (!(await update({ exams, current: exams[0]?.id }))) return
                writePreferences(exam.id, null)
                clearRule(exam.id)
                close()
                await delMany(exam.rows.map((r) => r.id))
              }}
            />
          )}
          {['upload', 'setup', 'fromUpload'].includes(modal) && (
            <div hidden={modal !== 'upload'}>
              <Upload
                key={exam.id}
                stageRule={(rule) => stageRule(exam.id, rule)}
                saveRule={async (rule) => {
                  if (await change(exam.id, (e) => ({ ...e, rule })))
                    clearRule(exam.id, rule)
                }}
                preferences={preferences}
                onPreference={onPreference}
                config={config}
                files={files}
                outline={outline}
                setOutline={(v) => {
                  setOutline(v)
                  scanMessage('')
                }}
                recognize={recognize}
                stopScan={() => scanning.current?.abort()}
                scanError={scanError}
                setFiles={(list) => {
                  setFiles(list)
                  scanMessage('')
                }}
                exam={exam}
                create={() => show('fromUpload')}
                busy={busy || !!progress}
                start={start}
              />
            </div>
          )}
          {modal === 'review' && (
            <Review
              key={row.id}
              row={row}
              exam={exam}
              analyze={(mode) => retry([{ ...row, mode }])}
              previewStructure={(draft, images) => {
                try {
                  previewPaper(draft, images, draft)
                } catch (error) {
                  alert(error.message)
                }
              }}
              save={async (r, next, max) => {
                if (
                  !(await change(exam.id, (e) => confirmRow({ ...e, max }, r)))
                )
                  return
                if (next) {
                  review(
                    exam.rows.find(
                      (t) => t.id !== r.id && t.status === '待复核',
                    ),
                  )
                  return
                }
                close()
                toast('成绩已确认，统计已更新')
              }}
              remove={async () => {
                if (confirm('确定删除该考卷及其成绩？')) {
                  if (
                    !(await change(exam.id, (e) => ({
                      ...e,
                      rows: e.rows.filter((r) => r.id !== row.id),
                    })))
                  )
                    return
                  close()
                  await delMany([row.id])
                }
              }}
            />
          )}
          {modal === 'info' && (
            <div className="body">
              <h3>
                <Database size={18} />
                {db.exams.length} 场考试
              </h3>
              <p>
                考试、照片、成绩、评分标准、题目层级、题型、分值和阅卷偏好都保存在当前浏览器中。清除网站数据会移除这些记录，请及时导出。
              </p>
              <p>
                模型地址、名称和推理强度会在保存后恢复。
                {settings.remembered
                  ? 'API Key 已在本机加密保存。'
                  : settings.restoreFailed
                    ? '本地密钥无法解密，请在模型设置中重新填写。'
                    : '当前未记住 API Key。'}
              </p>
              <p>
                {isPages
                  ? '分析时，浏览器将考卷与评分说明直接发送至你选择的模型服务。'
                  : '分析时，服务器会将考卷与评分说明转发至你选择的模型服务。'}
                请使用可信服务并遵守学校的数据保护要求。
              </p>
              <button
                onClick={() => {
                  select(2)
                  close()
                }}
              >
                管理考试与数据
              </button>
            </div>
          )}
        </Modal>
      )}
    </div>
  )
}
async function init() {
  const saved = await get('db')
  const db = saved || seed()
  if (!saved) await set('db', db)
  const settings = await loadSettings(db.config)
  const recovered = []
  for (const e of db.exams) {
    upgradeDemo(e)
    e.preferences = readPreferences(e)
    const pending = pendingRule(e.id)
    if (pending !== null) {
      e.rule = pending
      recovered.push(e)
    }
    for (const r of e.rows) if (r.status === '分析中') r.status = '待分析'
  }
  if (recovered.length) {
    try {
      await set('db', db)
      for (const e of recovered) clearRule(e.id, e.rule)
    } catch {
      // The staged rubric will be retried on the next load.
    }
  }
  createRoot(document.getElementById('root')).render(
    <App initial={db} initialSettings={settings} />,
  )
}
init().catch(
  () =>
    (document.getElementById('root').textContent =
      '无法打开本地数据库，请允许浏览器存储后重试。'),
)
