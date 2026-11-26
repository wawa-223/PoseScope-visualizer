import { useMemo, useState } from 'react'
import { ArrowUpRight, CalendarDays, ChevronLeft, ChevronRight, Clapperboard, Clock3, Download, Film, Layers3, ListFilter, Search } from 'lucide-react'
import { PageHeading, PanelHeading, Select } from '../components/UI'
import { categories, categoryColors, dataset, formatCount, formatDate, formatTime, sequences } from '../data/dataset'

const pageSize = 5
const totalFrames = sequences.reduce((sum, item) => sum + item.frames, 0)
const totalDuration = sequences.reduce((sum, item) => sum + item.duration, 0)
const dates = Array.from(new Set(sequences.map(item => item.date))).sort()
const captureData = dates.map(date => sequences.filter(item => item.date === date).reduce((sum, item) => sum + item.frames, 0))
const chartMax = Math.ceil(Math.max(...captureData) / 1000) * 1000

function exportDataset() {
  const blob = new Blob([JSON.stringify({ ...dataset, sequences }, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = 'posescope-demo-dataset.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function FrameChart() {
  const width = 660
  const height = 187
  const floor = 154
  const points = captureData.map((value, i) => [48 + i * ((width - 73) / (captureData.length - 1)), floor - value / chartMax * 138])
  const line = points.map(([x, y], index) => {
    if (!index) return 'M ' + x + ' ' + y
    const [prevX, prevY] = points[index - 1]
    const middle = (prevX + x) / 2
    return 'C ' + middle + ' ' + prevY + ', ' + middle + ' ' + y + ', ' + x + ' ' + y
  }).join(' ')
  return <section className="panel frames-panel">
    <PanelHeading title="Frame Distribution" detail="Frame counts by capture date" action={<span className="chart-key"><i /> Frames</span>} />
    <svg className="frame-chart" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={dates.map((date, i) => formatDate(date) + ': ' + captureData[i] + ' frames').join(', ')}>
      <defs><linearGradient id="frame-fill" x2="0" y2="1" gradientUnits="objectBoundingBox"><stop stopColor="#4383ff" stopOpacity=".37" /><stop offset="1" stopColor="#4383ff" stopOpacity=".025" /></linearGradient></defs>
      {Array.from({ length: chartMax / 1000 + 1 }, (_, i) => {
        const value = chartMax - i * 1000
        const y = floor - value / chartMax * 138
        return <g key={i}>
          <text x="0" y={y + 4}>{value ? value / 1000 + 'k' : '0'}</text>
          <line x1="48" x2={width - 25} y1={y} y2={y} />
        </g>
      })}
      <path d={line + ' L ' + points.at(-1)![0] + ' ' + floor + ' H 48 Z'} fill="url(#frame-fill)" />
      <path d={line} fill="none" stroke="#608fff" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      {points.map(([x, y], i) => <g key={dates[i]} className="chart-point">
        <circle cx={x} cy={y} r="4" fill="#86adff" stroke="#152138" strokeWidth="1.5" />
        <circle cx={x} cy={y} r="12" fill="transparent"><title>{formatDate(dates[i])} · {formatCount(captureData[i])} frames</title></circle>
        <text x={x} y="178" textAnchor="middle">{formatDate(dates[i])}</text>
      </g>)}
    </svg>
  </section>
}

function CategoryChart() {
  const counts = categories.map(category => ({ category, count: sequences.filter(sequence => sequence.category === category).length }))
  const circumference = 2 * Math.PI * 48
  return <section className="panel category-panel">
    <PanelHeading title="Sequence Categories" detail="Videos by activity type" />
    <div className="category-chart">
      <div className="donut">
        <svg viewBox="0 0 120 120" aria-hidden="true">
          <circle cx="60" cy="60" r="48" fill="none" stroke="#212c3f" strokeWidth="12" />
          {counts.map(({ category, count }, i) => {
            const span = count / sequences.length * circumference
            const start = counts.slice(0, i).reduce((sum, item) => sum + item.count, 0) / sequences.length * circumference
            return <circle key={category} cx="60" cy="60" r="48" fill="none" stroke={categoryColors[category]} strokeWidth="12"
              strokeDasharray={`${span - 5} ${circumference - span + 5}`} strokeDashoffset={-start} transform="rotate(-90 60 60)" />
          })}
        </svg>
        <div><strong>{sequences.length}</strong><small>Sequences</small></div>
      </div>
      <ul className="category-legend">{counts.map(({ category, count }) => <li key={category}>
        <i style={{ backgroundColor: categoryColors[category] }} /><span>{category}</span><strong>{count}</strong>
      </li>)}</ul>
    </div>
  </section>
}

export default function Dashboard() {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [page, setPage] = useState(1)
  const filtered = useMemo(() => {
    const term = query.trim().toLowerCase()
    return sequences.filter(item => (category === 'all' || item.category === category) &&
      [item.id, item.name, item.category].some(value => value.toLowerCase().includes(term)))
  }, [query, category])
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize))
  const visible = filtered.slice((page - 1) * pageSize, page * pageSize)
  const metrics = [
    { icon: Film, label: 'Total Videos', value: String(sequences.length), detail: 'Synthetic video sequences', color: 'blue' },
    { icon: Layers3, label: 'Total Frames', value: formatCount(totalFrames), detail: 'Across all sequences', color: 'cyan' },
    { icon: Clock3, label: 'Total Duration', value: formatTime(totalDuration), detail: 'Combined video runtime', color: 'violet' },
    { icon: CalendarDays, label: 'Capture Days', value: String(dates.length), detail: 'Apr 12–18, 2025 · simulated', color: 'green' },
  ]
  return <>
    <PageHeading title="Dataset Overview" description="Explore the synthetic video collection, frame statistics, and sequence metadata."
      action={<button className="button export-button" onClick={exportDataset}><Download size={16} /> Export Summary</button>} />
    <div className="metrics-grid">
      {metrics.map(metric => <section className="panel metric-card" key={metric.label}>
        <div className="metric-top"><span className={`metric-icon ${metric.color}`}><metric.icon size={18} strokeWidth={1.9} /></span><h2>{metric.label}</h2></div>
        <strong className="metric-value">{metric.value}</strong><p>{metric.detail}</p>
      </section>)}
    </div>
    <div className="dashboard-charts"><FrameChart /><CategoryChart /></div>
    <section className="panel library">
      <PanelHeading title="Video Sequences" detail="Browse and open synthetic sequences for analysis." action={
        <div className="filters">
          <label className="search-field"><Search size={17} /><input aria-label="Search sequences" placeholder="Search sequences…" value={query} onChange={event => { setQuery(event.target.value); setPage(1) }} /></label>
          <div className="category-filter"><ListFilter size={16} />
            <Select label="Filter category" value={category} onChange={value => { setCategory(value); setPage(1) }}>
              <option value="all">All categories</option>{categories.map(value => <option key={value}>{value}</option>)}
            </Select>
          </div>
        </div>
      } />
      <div className="table-scroll">
        <table>
          <thead><tr><th scope="col">Sequence</th><th scope="col">Category</th><th scope="col">Duration</th><th scope="col">Frames</th><th scope="col">Capture date</th><th scope="col"><span className="sr-only">Open</span></th></tr></thead>
          <tbody>{visible.map(item => <tr key={item.id}>
            <td><a className="sequence-cell" href={`#video/${item.id}`}>
              <span className="thumbnail"><Clapperboard size={17} /><img src={item.preview} alt="" /></span>
              <span><strong>{item.name}</strong><small>{item.id}</small></span>
            </a></td>
            <td><span className={'category-pill ' + item.category.toLowerCase()}>{item.category}</span></td>
            <td className="numeric">{formatTime(item.duration)}</td><td className="numeric">{formatCount(item.frames)}</td>
            <td className="capture-date">{formatDate(item.date)}, {item.date.slice(0, 4)}</td>
            <td><a className="icon-button row-link" href={`#video/${item.id}`} aria-label={`Open ${item.id} in Video Analysis`}><ArrowUpRight size={16} /></a></td>
          </tr>)}</tbody>
        </table>
        {!visible.length && <div className="empty-state">No sequences match your filters.</div>}
      </div>
      <div className="table-footer"><span>{filtered.length ? `Showing ${(page - 1) * pageSize + 1}–${(page - 1) * pageSize + visible.length} of ${filtered.length} sequences` : '0 sequences'}</span>
        <div><button className="icon-button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={17} /></button>
          <span>{page} / {pageCount}</span><button className="icon-button" aria-label="Next page" disabled={page >= pageCount} onClick={() => setPage(page + 1)}><ChevronRight size={17} /></button></div>
      </div>
    </section>
  </>
}
