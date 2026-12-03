import { useEffect, useMemo, useState } from 'react'
import { Braces, ChevronDown, ChevronLeft, ChevronRight, FileArchive, FileCode2, FileDigit, Folder, FolderOpen, Info, Upload } from 'lucide-react'
import { PageHeading, PanelHeading, Select, SequenceSelect } from '../components/UI'
import { demoFiles, fileLimit, inspectFile, readNPY, type InspectableFile, type NumericArray, type Preview } from '../data/arrayFiles'
import { formatCount, formatTime, frameAt } from '../data/dataset'
import { useAnalysisSession } from '../context/AnalysisSession'

const icons = { json: FileCode2, npy: FileDigit, npz: FileArchive }
const extensionOf = (name: string) => name.split('.').at(-1)?.toLowerCase()

function FileButton({ file, active, onClick }: { file: InspectableFile; active: boolean; onClick: () => void }) {
  const Icon = icons[extensionOf(file.name) as keyof typeof icons] ?? FileCode2
  return <button type="button" className={'tree-file' + (active ? ' selected' : '')} aria-pressed={active} onClick={onClick}><Icon size={16} /><span>{file.name}</span></button>
}

function JsonNode({ label, value, depth = 0 }: { label?: string; value: unknown; depth?: number }) {
  const [open, setOpen] = useState(depth < 2)
  const composite = value !== null && typeof value === 'object'
  if (!composite) return <div className="json-leaf">{label !== undefined && <span className="json-key">{label}: </span>}
    <span className={typeof value === 'string' ? 'json-string' : 'json-value'}>{JSON.stringify(value)}</span></div>
  const record = value as Record<string, unknown>
  const keys = Array.isArray(value) ? null : Object.keys(record)
  const count = keys?.length ?? (value as unknown[]).length
  return <details className="json-branch" open={open} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{label !== undefined && <span className="json-key">{label} </span>}
      <span>{keys ? 'Object' : 'Array'} <small>({formatCount(count)})</small></span></summary>
    {open && <div>{Array.from({ length: Math.min(count, 80) }, (_, index) => {
      const name = keys?.[index] ?? String(index)
      return <JsonNode key={name} label={name} value={record[name]} depth={depth + 1} />
    })}{count > 80 && <p className="tree-limit">First 80 entries shown here. Open the JSON view for text preview.</p>}</div>}
  </details>
}

function JsonPreview({ value }: { value: unknown }) {
  const [mode, setMode] = useState('structure')
  const raw = useMemo(() => mode === 'json' ? JSON.stringify(value, null, 2) : '', [mode, value])
  return <>
    <div className="preview-toolbar"><div className="segmented">
      <button aria-pressed={mode === 'structure'} onClick={() => setMode('structure')}>Structure</button>
      <button aria-pressed={mode === 'json'} onClick={() => setMode('json')}>JSON</button>
    </div></div>
    <div className="json-box mono">{mode === 'structure' ? <JsonNode value={value} /> : <pre>{raw.slice(0, 80000)}{raw.length > 80000 ? '\n… Preview truncated' : ''}</pre>}</div>
  </>
}

function summarizeArray(array: NumericArray) {
  const sampled = Math.min(array.length, 50000)
  let minimum = Infinity
  let maximum = -Infinity
  let sum = 0
  let valid = 0
  let missing = 0
  for (let index = 0; index < sampled; index++) {
    const value = Number(array.get(Math.floor(index * array.length / Math.max(1, sampled))))
    if (!Number.isFinite(value)) { missing++; continue }
    minimum = Math.min(minimum, value)
    maximum = Math.max(maximum, value)
    sum += value
    valid++
  }
  const format = (value: number) => Number.isFinite(value) ? Number(value.toPrecision(6)).toLocaleString('en-US') : '—'
  return {
    minimum: format(minimum), maximum: format(maximum), mean: format(valid ? sum / valid : NaN),
    missing: formatCount(missing), sampled, partial: sampled < array.length,
  }
}

function TrajectoryPreview({ array }: { array: NumericArray }) {
  if (array.shape.length !== 2 || array.shape[1] !== 3 || array.shape[0] < 2) return null
  const rows = array.shape[0]
  const sampleCount = Math.min(rows, 180)
  const values = Array.from({ length: 3 }, (_, column) => Array.from({ length: sampleCount }, (_, index) =>
    Number(array.get(Math.floor(index * (rows - 1) / Math.max(1, sampleCount - 1)) * 3 + column))))
  const finite = values.flat().filter(Number.isFinite)
  const minimum = Math.min(...finite)
  const maximum = Math.max(...finite)
  const range = maximum - minimum || 1
  const colors = ['#4c8dff', '#22c9d3', '#a482f5']
  return <div className="array-chart-wrap">
    <div className="array-label">Trajectory Preview <small>XYZ over {formatCount(rows)} frames</small></div>
    <svg className="array-chart" viewBox="0 0 720 150" role="img" aria-label="XYZ trajectory preview">
      {[0, 1, 2, 3].map(line => <line key={line} x1="0" x2="720" y1={12 + line * 40} y2={12 + line * 40} />)}
      {values.map((series, column) => <polyline key={column} fill="none" stroke={colors[column]} strokeWidth="2" vectorEffect="non-scaling-stroke"
        points={series.map((value, index) => `${index / Math.max(1, sampleCount - 1) * 720},${138 - (value - minimum) / range * 124}`).join(' ')} />)}
    </svg>
    <div className="array-chart-legend"><span><i style={{ background: colors[0] }} />X</span><span><i style={{ background: colors[1] }} />Y</span><span><i style={{ background: colors[2] }} />Z</span></div>
  </div>
}

function ArrayPreview({ array, info }: { array: NumericArray; info?: InspectableFile }) {
  const [page, setPage] = useState(0)
  const summary = useMemo(() => summarizeArray(array), [array])
  const shownColumns = Math.min(8, array.shape.at(-1) ?? 1)
  const columns = array.shape.at(-1) ?? 1
  const rowCount = columns ? array.length / columns : 0
  const pageSize = 10
  const pages = Math.max(1, Math.ceil(rowCount / pageSize))
  const start = page * pageSize
  const end = Math.min(start + pageSize, rowCount)
  return <>
    <dl className="array-metadata">
      <div><dt>Shape</dt><dd>[{array.shape.join(', ')}]</dd></div>
      <div><dt>dtype</dt><dd>{array.dtype}</dd></div>
      <div><dt>Memory order</dt><dd>{array.order}</dd></div>
      <div><dt>Elements</dt><dd>{formatCount(array.length)}</dd></div>
    </dl>
    {info?.shapeMeaning && <div className="shape-explanation"><Info size={16} /><span><strong>Dimension meaning</strong>{info.shapeMeaning}</span>
      {info.units && <span><strong>Units</strong>{info.units}</span>}</div>}
    <dl className="array-statistics">
      <div><dt>Minimum</dt><dd>{summary.minimum}</dd></div><div><dt>Maximum</dt><dd>{summary.maximum}</dd></div>
      <div><dt>Mean</dt><dd>{summary.mean}</dd></div><div><dt>Missing / invalid</dt><dd>{summary.missing}</dd></div>
    </dl>
    {summary.partial && <p className="stats-note">Statistics use an evenly spaced sample of {formatCount(summary.sampled)} values.</p>}
    <TrajectoryPreview array={array} />
    <div className="array-label">Array Values{columns > shownColumns && <small>First {shownColumns} columns shown</small>}</div>
    <div className="table-scroll array-table"><table>
      <thead><tr><th scope="col">Flat row</th>{Array.from({ length: shownColumns }, (_, i) => <th scope="col" key={i}>[{i}]</th>)}</tr></thead>
      <tbody>{Array.from({ length: end - start }, (_, i) => <tr key={start + i}><th scope="row">{formatCount(start + i)}</th>
        {Array.from({ length: shownColumns }, (_, j) => <td key={j}>{array.get((start + i) * columns + j)}</td>)}</tr>)}</tbody>
    </table>{!rowCount && <div className="empty-state">This array is empty.</div>}</div>
    <div className="table-footer array-footer"><span>{rowCount ? `Rows ${formatCount(start + 1)}–${formatCount(end)} of ${formatCount(rowCount)}` : '0 rows'}</span>
      <div><button className="icon-button" aria-label="Previous array page" disabled={page === 0} onClick={() => setPage(page - 1)}><ChevronLeft size={16} /></button>
        <span>{formatCount(page + 1)} / {formatCount(pages)}</span><button className="icon-button" aria-label="Next array page" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}><ChevronRight size={16} /></button></div>
    </div>
  </>
}

function ArchivePreview({ files, info }: { files: Record<string, Uint8Array>; info?: InspectableFile }) {
  const names = Object.keys(files)
  const [member, setMember] = useState(names[0])
  const data = useMemo(() => {
    try { return { array: readNPY(files[member]) } }
    catch (error) { return { error: error instanceof Error ? error.message : 'Unable to read archive member.' } }
  }, [files, member])
  return <>
    <div className="preview-toolbar"><span>{names.length} arrays</span>
      <Select label="Archive member" value={member} onChange={setMember}>{names.map(name => <option key={name}>{name}</option>)}</Select></div>
    {data.array ? <ArrayPreview key={member} array={data.array} info={info} /> : <p className="media-error" role="alert">{data.error}</p>}
  </>
}

function FilePreview({ file }: { file: InspectableFile }) {
  const [state, setState] = useState<{ data?: Preview; error?: string }>({})
  useEffect(() => {
    let active = true
    void inspectFile(file).then(data => { if (active) setState({ data }) }).catch(error => {
      if (active) setState({ error: error instanceof Error ? error.message : 'Unable to read file.' })
    })
    return () => { active = false }
  }, [file])
  const data = state.data
  return <section className="panel file-preview">
    <PanelHeading title={file.name} detail="File structure and value preview" action={<span className="quiet-chip">{file.source === 'demo' ? 'SYNTHETIC' : 'LOCAL FILE'}</span>} />
    {file.description && <div className="file-explainer"><Info size={17} /><div><strong>What this file contains</strong><p>{file.description}</p></div></div>}
    {state.error && <p className="media-error" role="alert">{state.error}</p>}
    {!data && !state.error && <p className="loading" role="status">Reading file…</p>}
    {data?.kind === 'json' && <JsonPreview value={data.value} />}
    {data?.kind === 'npy' && <ArrayPreview array={data.array} info={file} />}
    {data?.kind === 'npz' && <ArchivePreview files={data.files} info={file} />}
  </section>
}

export default function DataInspector() {
  const session = useAnalysisSession()
  const { sequence } = session
  const demo = useMemo(() => demoFiles(sequence), [sequence])
  const [locals, setLocals] = useState<InspectableFile[]>([])
  const [file, setFile] = useState(demo[0])
  const [demoOpen, setDemoOpen] = useState(true)
  const [localOpen, setLocalOpen] = useState(true)
  const [notice, setNotice] = useState('')
  const [uploadVersion, setUploadVersion] = useState(0)
  useEffect(() => {
    if (session.h2oBundle?.inspectorFiles.length) {
      setLocals(session.h2oBundle.inspectorFiles)
      setFile(session.h2oBundle.inspectorFiles[0])
      setLocalOpen(true)
    } else {
      setLocals([])
      setFile(demo[0])
    }
  }, [demo, session.h2oBundle])
  const selectSequence = (id: string) => {
    session.selectSequence(id)
    window.location.hash = 'inspector/' + id
  }
  function addFiles(selected: FileList | null) {
    const files = Array.from(selected ?? [])
    const added: InspectableFile[] = []
    for (const item of files) {
      if (item.size <= fileLimit && ['json', 'npy', 'npz'].includes(extensionOf(item.name) ?? '')) {
        added.push({ name: item.name, source: 'local', load: async () => new Uint8Array(await item.arrayBuffer()) })
      }
    }
    if (added.length) {
      setLocals(previous => [...previous.filter(item => !added.some(next => next.name === item.name)), ...added])
      setFile(added[0])
      setLocalOpen(true)
      setUploadVersion(version => version + 1)
    }
    setNotice(added.length < files.length ? 'Some files were skipped. Choose JSON, NPY or NPZ files up to 24 MiB each.' : '')
  }
  return <>
    <PageHeading title="Data Inspector" description={sequence.source === 'dataset-bundle' ? 'Inspect the real manifest, arrays and action intervals loaded from the selected dataset bundle.' : 'Explore synthetic annotations and preview NumPy or JSON files from your device.'}
      action={<SequenceSelect value={session.baseSequenceId} onChange={selectSequence} />} />
    <div className="session-status" role="status"><span className="status-label">Synchronized sample</span>
      <strong className="mono">Frame {formatCount(frameAt(sequence, session.seconds))}</strong>
      <span className="mono">{formatTime(session.seconds)} / {formatTime(sequence.duration)}</span>
      <span>{sequence.source === 'dataset-bundle' ? 'Real dataset timing and converted arrays' : sequence.source === 'local-video' ? 'Local video timing · no linked arrays' : 'Synthetic demo timing and arrays'}</span>
    </div>
    <div className="inspector-layout">
      <aside className="panel file-tree">
        <PanelHeading title="File Explorer" detail={sequence.id} />
        <div className="tree-folders">
          <button className="tree-folder" onClick={() => setDemoOpen(!demoOpen)} aria-expanded={demoOpen}><ChevronDown size={15} />{demoOpen ? <FolderOpen size={17} /> : <Folder size={17} />}<span>procedural_annotations</span></button>
          {demoOpen && <div className="tree-children">{demo.map(item => <FileButton key={item.name} file={item} active={item === file} onClick={() => setFile(item)} />)}</div>}
          {locals.length > 0 && <>
            <button className="tree-folder" onClick={() => setLocalOpen(!localOpen)} aria-expanded={localOpen}><ChevronDown size={15} />{localOpen ? <FolderOpen size={17} /> : <Folder size={17} />}<span>local_files</span></button>
            {localOpen && <div className="tree-children">{locals.map((item, index) => <FileButton key={item.name + index} file={item} active={item === file} onClick={() => setFile(item)} />)}</div>}
          </>}
        </div>
        <div className="file-tree-footer">
          <label className="button file-picker"><Upload size={16} /> Open Local Files<input aria-label="Open local files" type="file" accept=".json,.npy,.npz" multiple onChange={event => {
            addFiles(event.currentTarget.files)
            event.currentTarget.value = ''
          }} /></label>
          <p><Braces size={14} /> NPY, NPZ, JSON · max 24 MiB</p>
          {notice && <p role="alert">{notice}</p>}
        </div>
      </aside>
      <FilePreview key={file.source + '/' + file.name + '/' + locals.indexOf(file) + '/' + uploadVersion} file={file} />
    </div>
  </>
}
