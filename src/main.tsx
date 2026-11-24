import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import App from './App'
import { AnalysisSessionProvider } from './context/AnalysisSession'
import './styles.css'

createRoot(document.getElementById('root')!).render(
  <StrictMode><AnalysisSessionProvider><App /></AnalysisSessionProvider></StrictMode>,
)
