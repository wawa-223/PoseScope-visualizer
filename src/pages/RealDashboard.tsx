import { useMemo, useState } from 'react'
import { Activity, ArrowUpRight, Box, ChevronLeft, ChevronRight, Clock3, Database, Download, Film, Hand, Layers3, RefreshCw, Search } from 'lucide-react'
import { PageHeading, PanelHeading, Select } from '../components/UI'
import { formatCount, formatTime, sequences } from '../data/dataset'
import type { LocalH2OCatalogItem } from '../data/localH2OLibrary'
import { useAnalysisSession } from '../context/AnalysisSession'

const pageSize = 6

function downloadSummary(items: LocalH2OCatalogItem[]) {
  const body = { source: 'Local converted H2O dataset (not bundled with this repository)', generatedAt: new Date().toISOString(), totalSequences: items.length, totalFrames: items.reduce((sum, item) => sum + item.frames, 0), totalDurationSeconds: items.reduce((sum, item) => sum + item.duration, 0), sequences: items }
  const url = URL.createObjectURL(new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'egosmith-local-h2o-summary.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function FrameChart({ items }: { items: LocalH2OCatalogItem[] }) {
  const width = 720, floor = 142, max = Math.max(...items.map(item => item.frames), 1)
  const barWidth = Math.max(12, Math.min(34, (width - 70) / items.length - 8))
  return <section className="panel frames-panel"><PanelHeading title="Sequence frame counts" detail="Actual frames found in each converted H2O bundle" action={<span className="chart-key real-chart-key"><i /> Real H2O frames</span>} />
    <svg className="frame-chart h2o-frame-chart" viewBox={`0 0 ${width} 190`} role="img" aria-label={items.map(item => `${item.id}: ${item.frames} frames`).join(', ')}>
      {[0, .5, 1].map(ratio => { const y = floor - ratio * 118; return <g key={ratio}><text x="0" y={y + 4}>{formatCount(Math.round(max * ratio))}</text><line x1="48" x2={width - 18} y1={y} y2={y} /></g> })}
      {items.map((item, index) => { const slot = (width - 74) / items.length, x = 54 + index * slot + (slot - barWidth) / 2, height = item.frames / max * 118; return <g key={item.id} className="h2o-bar"><rect x={x} y={floor - height} width={barWidth} height={height} rx="3"><title>{item.id} · {formatCount(item.frames)} frames</title></rect><text x={x + barWidth / 2} y="165" textAnchor="middle">{item.group}{item.take}</text></g> })}
    </svg></section>
}

function ActionChart({ items }: { items: LocalH2OCatalogItem[] }) {
  const totals = new Map<string, number>()
  items.forEach(item => item.actions.forEach(action => totals.set(action.label, (totals.get(action.label) ?? 0) + action.frames)))
  const actions = [...totals].sort((a, b) => b[1] - a[1]).slice(0, 7), max = Math.max(...totals.values(), 1)
  return <section className="panel category-panel"><PanelHeading title="Action annotation coverage" detail="Top labels by annotated frame count" /><div className="action-bars">{actions.map(([label, frames]) => <div key={label}><span title={label}>{label}</span><div><i style={{ width: `${frames / max * 100}%` }} /></div><strong>{formatCount(frames)}</strong></div>)}</div></section>
}

function Coverage({ items }: { items: LocalH2OCatalogItem[] }) {
  const modalities = [{ key: 'hands', label: '3D hand joints', icon: Hand }, { key: 'camera', label: 'Camera poses', icon: Activity }, { key: 'objects', label: 'Object poses', icon: Box }, { key: 'frameLabels', label: 'Frame labels', icon: Layers3 }, { key: 'video', label: 'Playable video', icon: Film }] as const
  return <section className="panel coverage-panel"><PanelHeading title="Available modalities" detail="Files detected across the local converted library" /><div className="coverage-grid">{modalities.map(({ key, label, icon: Icon }) => { const count = items.filter(item => item.capabilities[key]).length; return <div key={key}><Icon size={18} /><span>{label}</span><strong>{count}/{items.length}</strong><small>{count === items.length ? 'Complete' : 'Partial'}</small></div> })}</div></section>
}

function Fallback() {
  const frames = sequences.reduce((sum, item) => sum + item.frames, 0), duration = sequences.reduce((sum, item) => sum + item.duration, 0)
  return <section className="panel local-library-empty"><Database size={25} /><div><h2>Local H2O library not detected</h2><p>Place converted bundles under <code>local-data/h2o</code> and restart the development server. The values below are an explicitly labelled synthetic UI fallback—not research results.</p><div className="fallback-metrics"><span><strong>{sequences.length}</strong> synthetic clips</span><span><strong>{formatCount(frames)}</strong> simulated frames</span><span><strong>{formatTime(duration)}</strong> simulated duration</span></div></div></section>
}

export default function RealDashboard() {
  const session = useAnalysisSession(), items = session.localH2OCatalog
  const [query, setQuery] = useState(''), [group, setGroup] = useState('all'), [page, setPage] = useState(1), [opening, setOpening] = useState<string | null>(null)
  const groups = useMemo(() => [...new Set(items.map(item => item.group))], [items])
  const actionCount = useMemo(() => new Set(items.flatMap(item => item.actions.map(action => action.label))).size, [items])
  const filtered = useMemo(() => { const term = query.trim().toLowerCase(); return items.filter(item => (group === 'all' || item.group === group) && [item.id, item.group, ...item.actions.map(action => action.label)].some(value => value.toLowerCase().includes(term))) }, [items, query, group])
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize)), visible = filtered.slice((page - 1) * pageSize, page * pageSize)
  const totalFrames = items.reduce((sum, item) => sum + item.frames, 0), totalDuration = items.reduce((sum, item) => sum + item.duration, 0)
  async function open(id: string) { setOpening(id); try { await session.openLocalH2O(id); window.location.hash = `video/${session.baseSequenceId}` } catch (error) { window.alert(error instanceof Error ? error.message : 'Unable to open this H2O bundle.') } finally { setOpening(null) } }

  if (session.localLibraryStatus === 'loading') return <><PageHeading title="H2O Dataset Overview" description="Scanning the local converted-data library…" /><section className="panel local-library-empty"><RefreshCw className="spin" size={24} /><div><h2>Reading local H2O bundles</h2><p>Collecting manifests, annotation coverage and sequence statistics.</p></div></section></>
  if (!items.length) return <><PageHeading title="Dataset Overview" description="No real local dataset is active; synthetic values are shown only as a UI fallback." action={<button className="button" onClick={() => void session.refreshLocalLibrary()}><RefreshCw size={16} /> Scan again</button>} /><Fallback /></>

  const metrics = [{ icon: Film, label: 'H2O sequences', value: String(items.length), detail: 'Converted local video bundles', color: 'blue' }, { icon: Layers3, label: 'Actual frames', value: formatCount(totalFrames), detail: 'Read from bundle manifests', color: 'cyan' }, { icon: Clock3, label: 'Total duration', value: formatTime(totalDuration), detail: 'Combined playable runtime', color: 'violet' }, { icon: Activity, label: 'Action classes', value: String(actionCount), detail: `${groups.length} capture groups · real labels`, color: 'green' }]
  return <><PageHeading title="Local H2O Dataset" description="Real statistics and annotations from converted H2O bundles on this computer. Data is not uploaded to GitHub." action={<button className="button export-button" onClick={() => downloadSummary(items)}><Download size={16} /> Export summary</button>} />
    {session.h2oBundle && <div className="active-session-card"><span>Active analysis</span><strong>{session.h2oBundle.manifest.sequenceId}</strong><small>{session.h2oBundle.manifest.frameCount} frames · {formatTime(session.h2oBundle.manifest.durationSeconds)}</small><a href={`#video/${session.baseSequenceId}`}>Continue analysis <ArrowUpRight size={15} /></a></div>}
    <div className="metrics-grid">{metrics.map(metric => <section className="panel metric-card" key={metric.label}><div className="metric-top"><span className={`metric-icon ${metric.color}`}><metric.icon size={18} strokeWidth={1.9} /></span><h2>{metric.label}</h2></div><strong className="metric-value">{metric.value}</strong><p>{metric.detail}</p></section>)}</div>
    <Coverage items={items} /><div className="dashboard-charts"><FrameChart items={items} /><ActionChart items={items} /></div>
    <section className="panel library h2o-library"><PanelHeading title="Local H2O sequences" detail="Open a converted bundle directly—no folder picker or command line required." action={<div className="filters"><label className="search-field"><Search size={17} /><input aria-label="Search H2O sequences" placeholder="Search ID or action…" value={query} onChange={event => { setQuery(event.target.value); setPage(1) }} /></label><Select label="Filter capture group" value={group} onChange={value => { setGroup(value); setPage(1) }}><option value="all">All groups</option>{groups.map(value => <option key={value}>{value}</option>)}</Select><button className="icon-button" aria-label="Refresh local library" title="Refresh local library" onClick={() => void session.refreshLocalLibrary()}><RefreshCw size={16} /></button></div>} />
      <div className="table-scroll"><table><thead><tr><th>Sequence</th><th>Capture</th><th>Duration</th><th>Frames</th><th>Annotations</th><th><span className="sr-only">Open</span></th></tr></thead><tbody>{visible.map(item => <tr key={item.id}><td><button className="sequence-cell sequence-button" onClick={() => void open(item.id)} disabled={opening !== null}><span className="thumbnail real-thumbnail"><Database size={18} /></span><span><strong>{item.id}</strong><small>Local converted H2O</small></span></button></td><td><span className="category-pill handling">{item.group} / take {item.take}</span></td><td className="numeric">{formatTime(item.duration)}</td><td className="numeric">{formatCount(item.frames)}</td><td className="action-cell">{item.actions.map(action => action.label).join(' · ') || 'No action labels'}</td><td><button className="icon-button row-link" aria-label={`Open ${item.id}`} disabled={opening !== null} onClick={() => void open(item.id)}>{opening === item.id ? <RefreshCw className="spin" size={16} /> : <ArrowUpRight size={16} />}</button></td></tr>)}</tbody></table>{!visible.length && <div className="empty-state">No local H2O sequences match these filters.</div>}</div>
      <div className="table-footer"><span>{filtered.length ? `Showing ${(page - 1) * pageSize + 1}–${(page - 1) * pageSize + visible.length} of ${filtered.length} real sequences` : '0 sequences'}</span><div><button className="icon-button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={17} /></button><span>{page} / {pageCount}</span><button className="icon-button" aria-label="Next page" disabled={page >= pageCount} onClick={() => setPage(page + 1)}><ChevronRight size={17} /></button></div></div>
    </section></>
}
