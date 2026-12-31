import React, { useState } from 'react'
import {
  ChevronRight,
  ChevronLeft,
  ChevronsUpDown,
  ChevronDown,
  Search,
  SlidersHorizontal,
  ArrowDown,
  ArrowUp,
  FileText,
  ChartNoAxesColumn,
  Users,
  Inbox,
} from 'lucide-react'
import { Metric, UploadArt } from './Art'
import { stats, round } from './data'
export function Metrics({ exam }) {
  const { n, avg, high, rate } = stats(exam)
  return (
    <section className="metrics">
      {['已阅试卷', '平均分', '最高分', '及格率'].map((label, i) => (
        <div key={label} className="panel metric">
          <div>
            <span>{label}</span>
            <strong>
              {[n, avg, high, rate][i]}
              <small>{['份', '分', '分', '%'][i]}</small>
            </strong>
          </div>
          <Metric i={i} />
        </div>
      ))}
    </section>
  )
}
export function Chart({ exam }) {
  const { bins, n } = stats(exam)
  const [hover, setHover] = useState(-1)
  const step = Math.max(1, Math.ceil(Math.max(...bins) / 4))
  const labels =
    exam.max === 100
      ? ['<60', '60-69', '70-79', '80-89', '90-100']
      : ['<60%', '60–70%', '70–80%', '80–90%', '90–100%']
  return (
    <section className="panel chart">
      <div className="between">
        <h3>
          <ChartNoAxesColumn size={20} />
          分数分布
        </h3>
        <span className="dim">单位：人</span>
      </div>
      <div className="plot">
        {[4, 3, 2, 1, 0].map((t) => (
          <div key={t} className="gridline" style={{ top: (4 - t) * 25 + '%' }}>
            <span>{t * step}</span>
          </div>
        ))}
        {bins.map((v, i) => (
          <div
            className="bin"
            key={i}
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(-1)}
          >
            <div
              className={'bar ' + (v === Math.max(...bins) ? 'peak' : '')}
              style={{ height: (v * 25) / step + '%' }}
            >
              <b>{v}</b>
            </div>
            <small>{labels[i]}</small>
            {hover === i && (
              <div className="tip">
                {v} 人 · {n ? round((v * 100) / n) : 0}%
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  )
}
export function Drop({ pick, compact = false }) {
  const [over, setOver] = useState(false)
  return (
    <button
      className={'drop ' + (over ? 'over' : '') + (compact ? ' compact' : '')}
      onClick={() => pick()}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        pick([...e.dataTransfer.files])
      }}
    >
      <UploadArt />
      <strong>
        拖拽考卷照片到此处，<em>点击上传</em>
      </strong>
      <small>支持 JPG、PNG、WebP，可批量上传</small>
    </button>
  )
}
export function Table({ exam, onOpen }) {
  const [search, query] = useState(''),
    [filter, choose] = useState(''),
    [sort, order] = useState(0),
    [page, go] = useState(0)
  const filtered = exam.rows.filter(
    (r) =>
      (!filter || r.status === filter) &&
      [r.name, r.num, r.file].join(' ').includes(search.trim()),
  )
  if (sort)
    filtered.sort((a, b) =>
      a.score == null
        ? b.score == null
          ? 0
          : 1
        : b.score == null
          ? -1
          : sort * (a.score - b.score),
    )
  const pages = Math.ceil(filtered.length / 8),
    p = Math.max(0, Math.min(page, pages - 1))
  const Sort = sort === 0 ? ChevronsUpDown : sort === 1 ? ArrowUp : ArrowDown
  const counts = exam.rows.filter((r) => r.status === '待复核').length
  return (
    <section className="panel table">
      <div className="between tools">
        <h3>
          <Users size={19} />
          学生成绩<span className="count">{exam.rows.length}</span>
        </h3>
        <div className="row">
          <label className="search">
            <Search size={17} />
            <input
              type="search"
              placeholder="搜索姓名或学号"
              value={search}
              onChange={(e) => {
                query(e.target.value)
                go(0)
              }}
            />
          </label>
          <label className="select">
            <SlidersHorizontal size={15} />
            {filter || '全部状态'}
            <ChevronDown size={14} />
            <select
              aria-label="筛选状态"
              value={filter}
              onChange={(e) => {
                choose(e.target.value)
                go(0)
              }}
            >
              {['', '已完成', '待复核', '待分析', '分析中', '分析失败'].map(
                (s) => (
                  <option key={s} value={s}>
                    {s || '全部状态'}
                    {s === '待复核' && counts ? ' (' + counts + ')' : ''}
                  </option>
                ),
              )}
            </select>
          </label>
        </div>
      </div>
      <div className="tr head">
        <span>学生姓名</span>
        <span>学号</span>
        <button
          className="plain"
          onClick={() => {
            order(sort === 0 ? -1 : sort === -1 ? 1 : 0)
            go(0)
          }}
        >
          得分
          <Sort size={14} />
        </button>
        <span>阅卷状态</span>
        <span>操作</span>
      </div>
      {filtered.slice(8 * p, 8 * p + 8).map((r) => (
        <button key={r.id} className="tr student" onClick={() => onOpen(r)}>
          <span>
            <i
              className={
                'avatar c' +
                (Math.abs(Number(r.num?.slice(-2)) || r.id.charCodeAt(0)) % 6)
              }
            >
              {r.name?.[0] || <FileText size={16} />}
            </i>
            <b>{r.name || r.file || '未命名'}</b>
          </span>
          <span className="number">{r.num || '—'}</span>
          <span className="grade">
            {r.score ?? '—'}
            {r.score != null && (
              <i>
                <u
                  style={{
                    width: (r.score * 100) / exam.max + '%',
                    background:
                      r.score >= exam.max * 0.9
                        ? '#35b88b'
                        : r.score >= exam.max * 0.8
                          ? '#679bf7'
                          : r.score >= exam.max * 0.6
                            ? '#ffaf4b'
                            : '#f17d70',
                  }}
                />
              </i>
            )}
          </span>
          <span>
            <small
              className={
                'badge ' +
                (r.status === '已完成'
                  ? 'ok'
                  : r.status === '分析失败'
                    ? 'bad'
                    : '')
              }
            >
              {r.status}
            </small>
          </span>
          <span className="action">
            {r.status === '已完成'
              ? '查看'
              : r.status === '待复核'
                ? '复核'
                : '详情'}
            <ChevronRight size={15} />
          </span>
        </button>
      ))}
      {!filtered.length && (
        <div className="empty">
          <Inbox />
          {exam.rows.length ? '没有匹配的学生' : '上传考卷后，在这里查看成绩'}
        </div>
      )}
      <div className="between pager">
        <span>共 {filtered.length} 条记录</span>
        <div className="row">
          <button disabled={!p} onClick={() => go(p - 1)} aria-label="上一页">
            <ChevronLeft size={16} />
          </button>
          {Array.from({ length: pages }, (_, i) => i)
            .filter((i) => Math.abs(i - p) < 3)
            .map((i) => (
              <button
                key={i}
                className={p === i ? 'active' : ''}
                onClick={() => go(i)}
              >
                {i + 1}
              </button>
            ))}
          <button
            disabled={p >= pages - 1}
            onClick={() => go(p + 1)}
            aria-label="下一页"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </section>
  )
}
export function Analysis({ exam, onOpen }) {
  const { n, low, pass } = stats(exam)
  const rows = exam.rows
    .filter((r) => r.status === '已完成')
    .sort((a, b) => b.score - a.score)
  const qs = [...new Set(rows.flatMap((r) => r.items.map((t) => t.q)))]
  return (
    <div className="layout">
      <div className="stack">
        <section className="panel pad">
          <h3>各题得分统计</h3>
          {qs.length ? (
            qs.map((q) => {
              const scores = rows.flatMap((r) =>
                r.items
                  .filter((i) => i.q === q && i.points != null)
                  .map((i) => i.points),
              )
              return (
                <div className="summary" key={q}>
                  <b>{q}</b>
                  <span>{scores.length} 份</span>
                  <span>
                    平均{' '}
                    {scores.length
                      ? round(scores.reduce((a, b) => a + b, 0) / scores.length)
                      : '—'}{' '}
                    分
                  </span>
                </div>
              )
            })
          ) : (
            <p>暂无已确认的分题数据</p>
          )}
        </section>
        <section className="panel pad">
          <h3>成绩排名</h3>
          {rows.map((r) => (
            <button
              key={r.id}
              className="plain summary"
              onClick={() => onOpen(r)}
            >
              <b>第 {rows.findIndex((t) => t.score === r.score) + 1} 名</b>
              <span>{r.name}</span>
              <strong>{r.score} 分</strong>
              <ChevronRight size={16} />
            </button>
          ))}
          {!n && <p>暂无确认成绩</p>}
        </section>
      </div>
      <div className="stack">
        <Chart exam={exam} />
        <section className="panel pad">
          <h3>班级概况</h3>
          <p>最低分　{low} 分</p>
          <p>及格人数　{pass} 人</p>
          <p>未及格人数　{n - pass} 人</p>
          <p>统计仅包含已完成的考卷，及格线为满分的 60%。</p>
        </section>
      </div>
    </div>
  )
}
