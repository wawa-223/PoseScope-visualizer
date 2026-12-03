import { useMemo, useState } from 'react'
import { Activity, ArrowUpRight, Box, ChevronLeft, ChevronRight, Clock3, Database, Download, Film, Hand, Layers3, RefreshCw, Search } from 'lucide-react'
import { PageHeading, PanelHeading, Select } from '../components/UI'
import { formatCount, formatTime } from '../data/dataset'
import type { LocalH2OCatalogItem } from '../data/localH2OLibrary'
import { useAnalysisSession } from '../context/AnalysisSession'
import MissingH2O from './MissingH2O'

const pageSize = 6

function downloadSummary(items: LocalH2OCatalogItem[]) {
  const body = { source: 'Local converted egocentric datasets (not bundled with this repository)', generatedAt: new Date().toISOString(), totalSequences: items.length, totalFrames: items.reduce((sum, item) => sum + item.frames, 0), totalDurationSeconds: items.reduce((sum, item) => sum + item.duration, 0), sequences: items }
  const url = URL.createObjectURL(new Blob([JSON.stringify(body, null, 2)], { type: 'application/json' }))
  const link = document.createElement('a')
  link.href = url
  link.download = 'posescope-local-datasets-summary.json'
  link.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function FrameChart({ items }: { items: LocalH2OCatalogItem[] }) {
  const width = 720, floor = 142, max = Math.max(...items.map(item => item.frames), 1)
  const barWidth = Math.max(12, Math.min(34, (width - 70) / items.length - 8))
  const datasets = [...new Set(items.map(item => item.dataset))]
  const datasetCode = new Map(datasets.map((dataset, index) => [dataset, String.fromCharCode(65 + index)]))
  const datasetIndex = new Map<string, number>()
  const labels = items.map(item => {
    const next = (datasetIndex.get(item.dataset) ?? 0) + 1
    datasetIndex.set(item.dataset, next)
    return `${datasetCode.get(item.dataset)}${String(next).padStart(2, '0')}`
  })
  const tickStep = Math.max(1, Math.ceil(items.length / 12))
  return <section className="panel frames-panel"><PanelHeading title="Sequence frame counts" detail="Actual frames found in each converted dataset bundle" action={<span className="chart-key real-chart-key"><i /> Real frames</span>} />
    <svg className="frame-chart h2o-frame-chart" viewBox={`0 0 ${width} 190`} role="img" aria-label={items.map(item => `${item.id}: ${item.frames} frames`).join(', ')}>
      {[0, .5, 1].map(ratio => { const y = floor - ratio * 118; return <g key={ratio}><text x="0" y={y + 4}>{formatCount(Math.round(max * ratio))}</text><line x1="48" x2={width - 18} y1={y} y2={y} /></g> })}
      {items.map((item, index) => { const slot = (width - 74) / items.length, x = 54 + index * slot + (slot - barWidth) / 2, height = item.frames / max * 118, showTick = index % tickStep === 0 || index === items.length - 1; return <g key={`${item.datasetKey}/${item.id}`} className="h2o-bar"><rect x={x} y={floor - height} width={barWidth} height={height} rx="3"><title>{labels[index]} · {item.id} · {formatCount(item.frames)} frames</title></rect>{showTick && <text x={x + barWidth / 2} y="165" textAnchor="middle"><title>{item.id}</title>{labels[index]}</text>}</g> })}
    </svg><div className="frame-chart-legend">{datasets.map(dataset => <span key={dataset}><b>{datasetCode.get(dataset)}</b> {dataset}</span>)}</div></section>
}

function ActionChart({ items }: { items: LocalH2OCatalogItem[] }) {
  const totals = new Map<string, number>()
  items.forEach(item => item.actions.forEach(action => totals.set(action.label, (totals.get(action.label) ?? 0) + action.frames)))
  const actions = [...totals].sort((a, b) => b[1] - a[1]).slice(0, 7), max = Math.max(...totals.values(), 1)
  return <section className="panel category-panel"><PanelHeading title="Action annotation coverage" detail="Top labels by annotated frame count" /><div className="action-bars">{actions.map(([label, frames]) => <div key={label}><span title={label}>{label}</span><div><i style={{ width: `${frames / max * 100}%` }} /></div><strong>{formatCount(frames)}</strong></div>)}</div></section>
}

function Coverage({ items }: { items: LocalH2OCatalogItem[] }) {
  const modalities = [{ key: 'handKeypoints3D', label: '3D hand joints', icon: Hand }, { key: 'bodyPose', label: 'Upper-body pose', icon: Activity }, { key: 'manoParameters', label: 'MANO parameters', icon: Hand }, { key: 'cameraPose', label: 'Camera poses', icon: Activity }, { key: 'objectPose', label: 'Object poses', icon: Box }, { key: 'actionBoundingBoxes', label: 'Action regions', icon: Layers3 }, { key: 'video', label: 'Playable video', icon: Film }] as const
  return <section className="panel coverage-panel"><PanelHeading title="Available modalities" detail="Capabilities reported by every converted dataset bundle" /><div className="coverage-grid">{modalities.map(({ key, label, icon: Icon }) => { const count = items.filter(item => key === 'manoParameters' ? item.capabilities.manoParameters || item.capabilities.mano : item.capabilities[key]).length; return <div key={key}><Icon size={18} /><span>{label}</span><strong>{count}/{items.length}</strong><small>{count === items.length ? 'Complete' : count ? 'Partial' : 'Unavailable'}</small></div> })}</div></section>
}

export default function RealDashboard() {
  const session = useAnalysisSession(), items = session.localH2OCatalog
  const [query, setQuery] = useState(''), [group, setGroup] = useState('all'), [datasetFilter, setDatasetFilter] = useState('all'), [page, setPage] = useState(1), [opening, setOpening] = useState<string | null>(null)
  const groups = useMemo(() => [...new Set(items.map(item => item.group))], [items])
  const datasets = useMemo(() => [...new Set(items.map(item => item.dataset))], [items])
  const actionCount = useMemo(() => new Set(items.flatMap(item => item.actions.map(action => action.label))).size, [items])
  const filtered = useMemo(() => { const term = query.trim().toLowerCase(); return items.filter(item => (datasetFilter === 'all' || item.dataset === datasetFilter) && (group === 'all' || item.group === group) && [item.id, item.dataset, item.group, ...item.actions.map(action => action.label)].some(value => value.toLowerCase().includes(term))) }, [items, query, group, datasetFilter])
  const pageCount = Math.max(1, Math.ceil(filtered.length / pageSize)), visible = filtered.slice((page - 1) * pageSize, page * pageSize)
  const totalFrames = items.reduce((sum, item) => sum + item.frames, 0), totalDuration = items.reduce((sum, item) => sum + item.duration, 0)
  async function open(item: LocalH2OCatalogItem) { setOpening(item.id); try { await session.openLocalDataset(item.id, item.datasetKey); window.location.hash = `video/${item.id}` } catch (error) { window.alert(error instanceof Error ? error.message : 'Unable to open this dataset bundle.') } finally { setOpening(null) } }

  if (session.localLibraryStatus === 'loading') return <><PageHeading title="Dataset Overview" description="Scanning the local converted-data library…" /><section className="panel local-library-empty"><RefreshCw className="spin" size={24} /><div><h2>Reading local dataset bundles</h2><p>Collecting manifests, annotation coverage and sequence statistics.</p></div></section></>
  if (!items.length) return <MissingH2O onRefresh={() => void session.refreshLocalLibrary()} />

  const metrics = [{ icon: Film, label: 'Sequences', value: String(items.length), detail: `${datasets.length} connected datasets`, color: 'blue' }, { icon: Layers3, label: 'Actual frames', value: formatCount(totalFrames), detail: 'Read from bundle manifests', color: 'cyan' }, { icon: Clock3, label: 'Total duration', value: formatTime(totalDuration), detail: 'Combined playable runtime', color: 'violet' }, { icon: Activity, label: 'Action classes', value: String(actionCount), detail: `${groups.length} capture groups · real labels`, color: 'green' }]
  return <><PageHeading title="Local Dataset Library" description="Choose from H2O, OpenAoE, EgoDex and future converted datasets. Unsupported capabilities remain visible but disabled in analysis views." action={<button className="button export-button" onClick={() => downloadSummary(items)}><Download size={16} /> Export summary</button>} />
    {session.h2oBundle && <div className="active-session-card"><span>Active analysis · {session.h2oBundle.manifest.source?.dataset ?? 'Dataset'}</span><strong>{session.h2oBundle.manifest.sequenceId}</strong><small>{session.h2oBundle.manifest.frameCount} frames · {formatTime(session.h2oBundle.manifest.durationSeconds)}</small><a href={`#video/${session.sequence.id}`}>Continue analysis <ArrowUpRight size={15} /></a></div>}
    <div className="metrics-grid">{metrics.map(metric => <section className="panel metric-card" key={metric.label}><div className="metric-top"><span className={`metric-icon ${metric.color}`}><metric.icon size={18} strokeWidth={1.9} /></span><h2>{metric.label}</h2></div><strong className="metric-value">{metric.value}</strong><p>{metric.detail}</p></section>)}</div>
    <Coverage items={items} /><div className="dashboard-charts"><FrameChart items={items} /><ActionChart items={items} /></div>
    <section className="panel library h2o-library"><PanelHeading title="Available sequences" detail="Select a dataset and sequence; this list expands automatically when new adapters are added." action={<div className="filters"><label className="search-field"><Search size={17} /><input aria-label="Search sequences" placeholder="Search dataset, ID or action…" value={query} onChange={event => { setQuery(event.target.value); setPage(1) }} /></label><Select label="Filter dataset" value={datasetFilter} onChange={value => { setDatasetFilter(value); setPage(1) }}><option value="all">All datasets</option>{datasets.map(value => <option key={value}>{value}</option>)}</Select><Select label="Filter capture group" value={group} onChange={value => { setGroup(value); setPage(1) }}><option value="all">All groups</option>{groups.map(value => <option key={value}>{value}</option>)}</Select><button className="icon-button" aria-label="Refresh local library" title="Refresh local library" onClick={() => void session.refreshLocalLibrary()}><RefreshCw size={16} /></button></div>} />
      <div className="table-scroll"><table><thead><tr><th>Sequence</th><th>Dataset</th><th>Duration</th><th>Frames</th><th>Annotations</th><th><span className="sr-only">Open</span></th></tr></thead><tbody>{visible.map(item => <tr key={`${item.datasetKey}/${item.id}`}><td><button className="sequence-cell sequence-button" onClick={() => void open(item)} disabled={opening !== null}><span className="thumbnail real-thumbnail"><Database size={18} /></span><span><strong>{item.id}</strong><small>Local converted bundle</small></span></button></td><td><span className="category-pill handling">{item.dataset}</span></td><td className="numeric">{formatTime(item.duration)}</td><td className="numeric">{formatCount(item.frames)}</td><td className="action-cell">{item.actions.map(action => action.label).join(' · ') || 'No action labels'}</td><td><button className="icon-button row-link" aria-label={`Open ${item.id}`} disabled={opening !== null} onClick={() => void open(item)}>{opening === item.id ? <RefreshCw className="spin" size={16} /> : <ArrowUpRight size={16} />}</button></td></tr>)}</tbody></table>{!visible.length && <div className="empty-state">No local sequences match these filters.</div>}</div>
      <div className="table-footer"><span>{filtered.length ? `Showing ${(page - 1) * pageSize + 1}–${(page - 1) * pageSize + visible.length} of ${filtered.length} real sequences` : '0 sequences'}</span><div><button className="icon-button" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft size={17} /></button><span>{page} / {pageCount}</span><button className="icon-button" aria-label="Next page" disabled={page >= pageCount} onClick={() => setPage(page + 1)}><ChevronRight size={17} /></button></div></div>
    </section></>
}
