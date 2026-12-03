import { lazy, Suspense, useEffect, useState } from 'react'
import { Box, Database, FileSearch, Film, FlaskConical, LayoutDashboard, Moon, Sun } from 'lucide-react'
import Dashboard from './pages/RealDashboard'
import { DemoBadge, PageHeading } from './components/UI'
import { dataset, sequences } from './data/dataset'
import { useAnalysisSession } from './context/AnalysisSession'
import MissingH2O from './pages/MissingH2O'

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
  return { page, sequenceId: sequenceId || sequences[0].id }
}

export default function App() {
  const [location, setLocation] = useState(readLocation)
  const session = useAnalysisSession()
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    (localStorage.getItem('posescope-theme') ?? localStorage.getItem('egosmith-theme')) === 'light' ? 'light' : 'dark')
  useEffect(() => {
    const update = () => setLocation(readLocation())
    window.addEventListener('hashchange', update)
    return () => window.removeEventListener('hashchange', update)
  }, [])
  useEffect(() => { window.scrollTo(0, 0) }, [location.page])
  useEffect(() => {
    if (sequences.some(item => item.id === location.sequenceId) && location.sequenceId !== session.baseSequenceId) {
      session.selectSequence(location.sequenceId)
    }
  }, [location.sequenceId, session.baseSequenceId])
  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('posescope-theme', theme)
  }, [theme])

  const { page } = location
  const current = navigation.find(item => item.id === page)!
  const dataLoading = session.localLibraryStatus === 'loading'
  const dataMissing = session.localLibraryStatus === 'unavailable' && !session.h2oBundle
  const sequenceRequired = session.localLibraryStatus === 'ready' && !session.h2oBundle && page !== 'dashboard'
  const makeLink = (target: Page) => target === 'dashboard' ? '#dashboard' : '#' + target + '/' + (session.sequence.source === 'dataset-bundle' ? session.sequence.id : session.baseSequenceId)
  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#dashboard" aria-label="PoseScope Dashboard">
        <span><strong>PoseScope</strong><small>Egocentric Motion Analytics</small></span>
      </a>
      <div className="nav-caption">WORKSPACE</div>
      <nav aria-label="Workspace">
        {navigation.map(item => <a key={item.id} href={makeLink(item.id)} aria-current={page === item.id ? 'page' : undefined}>
          <item.icon size={18} strokeWidth={1.8} /> <span>{item.label}</span>
        </a>)}
      </nav>
      <div className="sidebar-footer">
        <div className={'dataset-card' + (session.sequence.source === 'dataset-bundle' ? ' real-dataset-card' : '')}><span className="dataset-icon"><FlaskConical size={17} /></span>
          <span><strong>{dataMissing ? 'No dataset' : session.sequence.source === 'dataset-bundle' ? (session.h2oBundle?.manifest.source?.dataset ?? 'Dataset workspace') : 'Dataset library'}</strong><small>{dataMissing ? 'Install a dataset to continue' : session.sequence.source === 'dataset-bundle' ? 'Real converted annotations' : dataLoading ? 'Scanning local data' : 'Select a real sequence'}</small></span>
        </div>
        <span className="version">PoseScope <span>v{dataset.version}</span></span>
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
          {dataMissing ? <span className="demo-badge no-data-badge"><Database size={13} />NO DATA INSTALLED</span> : dataLoading ? <span className="demo-badge pending-data-badge"><Database size={13} />SCANNING DATASETS</span> : sequenceRequired || (page === 'dashboard' && !session.h2oBundle) ? <span className="demo-badge pending-data-badge"><Database size={13} />SELECT A SEQUENCE</span> : <DemoBadge local={session.sequence.source === 'local-video'} real={session.sequence.source === 'dataset-bundle'} />}
        </div>
      </header>
      <main className="main-content" id="main">
        <Suspense fallback={<div className="panel loading" role="status">Loading workspace…</div>}>
          {dataLoading && page !== 'dashboard' ? <div className="panel loading" role="status">Scanning local H2O library…</div> : dataMissing ? <MissingH2O onRefresh={() => void session.refreshLocalLibrary()} /> : sequenceRequired ? <>
            <PageHeading title="请选择分析序列" description="从本地数据集库中选择 H2O、OpenAoE 或未来接入的数据。" />
            <section className="panel sequence-required"><Database size={25} /><div><h2>尚未选择分析序列</h2><p>返回主页，从 Available sequences 列表中打开一个转换完成的序列。</p><a className="button primary-setup-link" href="#dashboard">返回数据主页</a></div></section>
          </> : <>
            {page === 'dashboard' && <Dashboard />}
            {page === 'video' && <VideoAnalysis />}
            {page === '3d' && <Analysis3D />}
            {page === 'inspector' && <DataInspector />}
          </>}
        </Suspense>
      </main>
    </div>
  </div>
}
