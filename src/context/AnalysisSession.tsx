import { createContext, type ReactNode, useContext, useEffect, useRef, useState } from 'react'
import { sequences, type Sequence } from '../data/dataset'
import { loadH2OBundle, loadH2OBundleFromUrl, type H2OBundle } from '../data/h2oBundle'
import { fetchLocalH2OCatalog, type LocalH2OCatalogItem } from '../data/localH2OLibrary'

interface LocalVideoMetadata {
  duration: number
  width: number
  height: number
}

interface AnalysisSessionValue {
  sequence: Sequence
  baseSequenceId: string
  seconds: number
  playing: boolean
  h2oBundle: H2OBundle | null
  localH2OCatalog: LocalH2OCatalogItem[]
  localLibraryStatus: 'loading' | 'ready' | 'unavailable'
  selectSequence: (id: string) => void
  setSeconds: (seconds: number) => void
  setPlaying: (playing: boolean) => void
  openLocalVideo: (file: File) => Promise<void>
  openH2OBundle: (files: FileList) => Promise<void>
  openLocalH2O: (id: string) => Promise<void>
  openLocalDataset: (id: string, datasetKey?: string) => Promise<void>
  refreshLocalLibrary: () => Promise<void>
  clearLocalVideo: () => void
  setFps: (fps: number) => void
}

const AnalysisSessionContext = createContext<AnalysisSessionValue | null>(null)

function readVideoMetadata(url: string) {
  return new Promise<LocalVideoMetadata>((resolve, reject) => {
    const video = document.createElement('video')
    const cleanup = () => {
      video.onloadedmetadata = null
      video.onerror = null
      video.removeAttribute('src')
      video.load()
    }
    video.preload = 'metadata'
    video.onloadedmetadata = () => {
      const metadata = { duration: video.duration, width: video.videoWidth, height: video.videoHeight }
      cleanup()
      if (!Number.isFinite(metadata.duration) || metadata.duration <= 0 || !metadata.width || !metadata.height) {
        reject(new Error('无法读取有效的视频时长或分辨率。'))
        return
      }
      resolve(metadata)
    }
    video.onerror = () => {
      cleanup()
      reject(new Error('浏览器无法解码这个视频。请尝试 H.264 编码的 MP4 或 WebM。'))
    }
    video.src = url
  })
}

export function AnalysisSessionProvider({ children }: { children: ReactNode }) {
  const [sequence, setSequence] = useState(sequences[0])
  const [baseSequenceId, setBaseSequenceId] = useState(sequences[0].id)
  const [seconds, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [h2oBundle, setH2OBundle] = useState<H2OBundle | null>(null)
  const [localH2OCatalog, setLocalH2OCatalog] = useState<LocalH2OCatalogItem[]>([])
  const [localLibraryStatus, setLocalLibraryStatus] = useState<'loading' | 'ready' | 'unavailable'>('loading')
  const localUrl = useRef<string | null>(null)

  const revokeLocalUrl = () => {
    if (!localUrl.current) return
    URL.revokeObjectURL(localUrl.current)
    localUrl.current = null
  }

  useEffect(() => () => revokeLocalUrl(), [])

  const refreshLocalLibrary = async () => {
    try {
      const catalog = await fetchLocalH2OCatalog()
      setLocalH2OCatalog(catalog)
      setLocalLibraryStatus(catalog.length ? 'ready' : 'unavailable')
    } catch {
      setLocalH2OCatalog([])
      setLocalLibraryStatus('unavailable')
    }
  }

  useEffect(() => { void refreshLocalLibrary() }, [])

  const selectSequence = (id: string) => {
    const next = sequences.find(item => item.id === id)
    if (!next) return
    revokeLocalUrl()
    setH2OBundle(null)
    setSequence(next)
    setBaseSequenceId(next.id)
    setTime(0)
    setPlaying(false)
  }

  const setSeconds = (next: number) => setTime(Math.max(0, Math.min(next, sequence.duration)))

  const openLocalVideo = async (file: File) => {
    if (!file.type.startsWith('video/') && !/\.(mp4|webm|mov|m4v)$/i.test(file.name)) {
      throw new Error('请选择 MP4、WebM、MOV 或 M4V 视频文件。')
    }
    const url = URL.createObjectURL(file)
    try {
      const metadata = await readVideoMetadata(url)
      revokeLocalUrl()
      localUrl.current = url
      setH2OBundle(null)
      const base = sequences.find(item => item.id === baseSequenceId) ?? sequences[0]
      const fps = 30
      setSequence({
        ...base,
        id: 'LOCAL-VIDEO',
        name: file.name.replace(/\.[^.]+$/, ''),
        duration: metadata.duration,
        fps,
        frames: Math.max(1, Math.round(metadata.duration * fps)),
        width: metadata.width,
        height: metadata.height,
        preview: '',
        video: url,
        source: 'local-video',
      })
      setTime(0)
      setPlaying(false)
    } catch (error) {
      URL.revokeObjectURL(url)
      throw error
    }
  }

  const clearLocalVideo = () => selectSequence(baseSequenceId)

  const openH2OBundle = async (files: FileList) => {
    const bundle = await loadH2OBundle(files)
    revokeLocalUrl()
    localUrl.current = bundle.videoUrl
    setH2OBundle(bundle)
    setSequence(bundle.sequence)
    setTime(0)
    setPlaying(false)
  }

  const openLocalDataset = async (id: string, datasetKey?: string) => {
    const item = localH2OCatalog.find(candidate => candidate.id === id && (!datasetKey || candidate.datasetKey === datasetKey))
    if (!item) throw new Error(`本地数据集中不存在 ${id}。`)
    const bundle = await loadH2OBundleFromUrl(item.baseUrl)
    revokeLocalUrl()
    setH2OBundle(bundle)
    setSequence(bundle.sequence)
    setTime(0)
    setPlaying(false)
  }

  const openLocalH2O = async (id: string) => openLocalDataset(id, 'h2o')

  const setFps = (fps: number) => {
    if (!Number.isFinite(fps) || fps < 1 || fps > 240) return
    setSequence(current => ({ ...current, fps, frames: Math.max(1, Math.round(current.duration * fps)) }))
  }

  return <AnalysisSessionContext.Provider value={{
    sequence, baseSequenceId, seconds, playing, h2oBundle, localH2OCatalog, localLibraryStatus,
    selectSequence, setSeconds, setPlaying, openLocalVideo, openH2OBundle, openLocalH2O, openLocalDataset,
    refreshLocalLibrary, clearLocalVideo, setFps,
  }}>{children}</AnalysisSessionContext.Provider>
}

export function useAnalysisSession() {
  const context = useContext(AnalysisSessionContext)
  if (!context) throw new Error('useAnalysisSession must be used inside AnalysisSessionProvider')
  return context
}
