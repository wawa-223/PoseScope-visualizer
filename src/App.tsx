import { lazy, Suspense, useEffect, useState } from 'react'
import { Aperture, Box, Database, FileSearch, Film, FlaskConical, LayoutDashboard, Moon, Sun } from 'lucide-react'
import Dashboard from './pages/RealDashboard'
import { DemoBadge } from './components/UI'
import { dataset, sequences } from './data/dataset'
import { useAnalysisSession } from './context/AnalysisSession'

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
  const [path, sequenceId] = window.location.hash.slice(1).split('/')
  const page = navigation.find(item => item.id === path)?.id ?? 'dashboard'
  return { page, sequenceId: sequences.some(item => item.id === sequenceId) ? sequenceId : sequences[0].id }
}

export default function App() {
  const [location, setLocation] = useState(readLocation)
  const session = useAnalysisSession()
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('egosmith-theme') === 'light' ? 'light' : 'dark')
  useEffect(() => {
    const update = () => setLocation(readLocation())
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  useEffect(() => { window.scrollTo(0, 0) }, [location.page])
  useEffect(() => {
    if (location.sequenceId !== session.baseSequenceId) {
      session.selectSequence(location.sequenceId)
    }
  }, [location.sequenceId, session.baseSequenceId])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('egosmith-theme', theme)
  }, [theme])

  const { page } = location
  const current = navigation.find(item => item.id === page)!
  const makeLink = (target: Page) => target === 'dashboard' ? '#dashboard' : '#' + target + '/' + session.baseSequenceId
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
        <div className={'dataset-card' + (session.sequence.source === 'h2o-bundle' ? ' real-dataset-card' : '')}><span className="dataset-icon"><FlaskConical size={17} /></span>
          <span><strong>{session.sequence.source === 'h2o-bundle' ? 'H2O workspace' : 'Demo workspace'}</strong><small>{session.sequence.source === 'h2o-bundle' ? 'Real converted annotations' : 'Synthetic data only'}</small></span>
        </div>
        <span className="version">EGO-Smith Visual Analytics <span>v{dataset.version}</span></span>
      </div>
    </aside>
    <div className="main-shell">
      <header className="topbar">
        <div className="breadcrumb"><Database size={16} /><span>Workspace</span><span className="slash">/</span><strong>{current.label}</strong></div>
        <div className="topbar-actions">
          <button className="icon-button theme-toggle" aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            title={theme === 'dark' ? 'Light theme' : 'Dark theme'} onClick={() => setTheme(currentTheme => currentTheme === 'dark' ? 'light' : 'dark')}>
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>
          <DemoBadge local={session.sequence.source === 'local-video'} real={session.sequence.source === 'h2o-bundle'} />
        </div>
      </header>
      <main className="main-content" id="main">
        <Suspense fallback={<div className="panel loading" role="status">Loading workspace…</div>}>
          {page === 'dashboard' && <Dashboard />}
          {page === 'video' && <VideoAnalysis />}
          {page === '3d' && <Analysis3D />}
          {page === 'inspector' && <DataInspector />}
        </Suspense>
      </main>
    </div>
  </div>
}
