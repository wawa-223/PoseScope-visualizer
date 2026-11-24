import { lazy, Suspense, useEffect, useState } from 'react'
import { Aperture, Box, Database, FileSearch, Film, FlaskConical, LayoutDashboard } from 'lucide-react'
import Dashboard from './pages/Dashboard'
import { DemoBadge } from './components/UI'
import { dataset, sequences } from './data/dataset'

const VideoAnalysis = lazy(() => import('./pages/VideoAnalysis'))
const Analysis3D = lazy(() => import('./pages/Analysis3D'))
const DataInspector = lazy(() => import('./pages/DataInspector'))
const navigation = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'video', label: 'Video Analysis', icon: Film },
  { id: '3d', label: '3D Analysis', icon: Box },
  { id: 'inspector', label: 'Data Inspector', icon: FileSearch },
] as const
type Page = (typeof navigation)[number]['id']

function readLocation() {
  const [path, sequence] = window.location.hash.slice(1).split('/')
  const page = navigation.find(item => item.id === path)?.id ?? 'dashboard'
  return { page, sequence: sequences.find(item => item.id === sequence) ?? sequences[0] }
}

export default function App() {
  const [location, setLocation] = useState(readLocation)
  useEffect(() => {
    const update = () => setLocation(readLocation())
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  useEffect(() => { window.scrollTo(0, 0) }, [location.page])

  const { page, sequence } = location
  const current = navigation.find(item => item.id === page)!
  const selectSequence = (id: string) => { window.location.hash = page + '/' + id }
  const makeLink = (target: Page) => target === 'dashboard' ? '#dashboard' : '#' + target + '/' + sequence.id
  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#dashboard" aria-label="EGO-Smith Dashboard">
        <span className="brand-mark"><Aperture size={25} strokeWidth={1.85} /></span>
        <span><strong>EGO-Smith</strong><small>Visual Analytics</small></span>
      </a>
      <div className="nav-caption">WORKSPACE</div>
      <nav aria-label="Workspace">
        {navigation.map(item => <a key={item.id} href={makeLink(item.id)} aria-current={page === item.id ? 'page' : undefined}>
          <item.icon size={18} strokeWidth={1.8} /> <span>{item.label}</span>
        </a>)}
      </nav>
      <div className="sidebar-footer">
        <div className="dataset-card"><span className="dataset-icon"><FlaskConical size={17} /></span>
          <span><strong>Demo workspace</strong><small>Synthetic data only</small></span>
        </div>
        <span className="version">EGO-Smith Visual Analytics <span>v{dataset.version}</span></span>
      </div>
    </aside>
    <div className="main-shell">
      <header className="topbar">
        <div className="breadcrumb"><Database size={16} /><span>Workspace</span><span className="slash">/</span><strong>{current.label}</strong></div>
        <DemoBadge />
      </header>
      <main className="main-content" id="main">
        <Suspense fallback={<div className="panel loading" role="status">Loading workspace…</div>}>
          {page === 'dashboard' && <Dashboard />}
          {page === 'video' && <VideoAnalysis key={sequence.id} sequence={sequence} onSequenceChange={selectSequence} />}
          {page === '3d' && <Analysis3D key={sequence.id} sequence={sequence} onSequenceChange={selectSequence} />}
          {page === 'inspector' && <DataInspector key={sequence.id} sequence={sequence} onSequenceChange={selectSequence} />}
        </Suspense>
      </main>
    </div>
  </div>
}
