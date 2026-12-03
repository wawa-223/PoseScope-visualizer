import type { ReactNode } from 'react'
import { ChevronDown, FlaskConical } from 'lucide-react'
import { sequences } from '../data/dataset'
import type { LocalH2OCatalogItem } from '../data/localH2OLibrary'

export function DemoBadge({ local = false, real = false }: { local?: boolean; real?: boolean }) {
  return <span className={'demo-badge' + (real ? ' real-data-badge' : '')}><FlaskConical size={13} /> {real ? 'REAL DATASET' : local ? 'LOCAL VIDEO · NO REAL LABELS' : 'DEMO DATA'}</span>
}

export function PageHeading({ title, description, action }: { title: string; description: string; action?: ReactNode }) {
  return <div className="page-heading">
    <div><h1>{title}</h1><p>{description}</p></div>
    {action}
  </div>
}

export function PanelHeading({ title, detail, action }: { title: string; detail?: string; action?: ReactNode }) {
  return <div className="panel-heading">
    <div><h2>{title}</h2>{detail && <p>{detail}</p>}</div>
    {action}
  </div>
}

export function Select({ label, value, onChange, children }: {
  label: string; value: string; onChange: (next: string) => void; children: ReactNode
}) {
  return <span className="select-wrap">
    <select aria-label={label} value={value} onChange={event => onChange(event.target.value)}>{children}</select>
    <ChevronDown size={15} aria-hidden="true" />
  </span>
}

export function SequenceSelect({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  return <Select label="Select demo sequence" value={value} onChange={onChange}>
    {sequences.map(sequence => <option key={sequence.id} value={sequence.id}>{sequence.id} · {sequence.name}</option>)}
  </Select>
}

export function DatasetSelect({ items, value, onChange }: { items: LocalH2OCatalogItem[]; value?: string; onChange: (item: LocalH2OCatalogItem) => void }) {
  const groups = [...new Set(items.map(item => item.dataset))]
  const selected = items.find(item => item.id === value)
  const selectedValue = selected ? `${selected.datasetKey}::${selected.id}` : ''
  return <Select label="Select dataset sequence" value={selectedValue} onChange={next => {
    const [datasetKey, id] = next.split('::')
    const item = items.find(candidate => candidate.datasetKey === datasetKey && candidate.id === id)
    if (item) onChange(item)
  }}>
    {!selected && <option value="">Choose a sequence…</option>}
    {groups.map(dataset => <optgroup key={dataset} label={dataset}>{items.filter(item => item.dataset === dataset).map(item =>
      <option key={`${item.datasetKey}/${item.id}`} value={`${item.datasetKey}::${item.id}`}>{item.id}</option>)}</optgroup>)}
  </Select>
}

export function Toggle({ label, detail, color, checked, disabled = false, onChange }: {
  label: string; detail?: string; color: string; checked: boolean; disabled?: boolean; onChange: () => void
}) {
  return <label className={'toggle-row' + (disabled ? ' toggle-disabled' : '')}>
    <span className="layer-dot" style={{ backgroundColor: color }} />
    <span className="toggle-text"><strong>{label}</strong>{detail && <small>{detail}</small>}</span>
    <input type="checkbox" role="switch" checked={checked} disabled={disabled} onChange={onChange} />
    <span className="switch" aria-hidden="true" />
  </label>
}
