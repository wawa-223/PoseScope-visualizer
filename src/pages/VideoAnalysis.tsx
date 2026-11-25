import { useEffect, useRef, useState } from 'react'
import { Box, FileVideo2, FolderOpen, Layers3, Maximize, Pause, Play, RotateCcw, SkipBack, SkipForward } from 'lucide-react'
import { actionSegments, formatCount, formatTime, frameAt } from '../data/dataset'
import { PageHeading, PanelHeading, Select, SequenceSelect, Toggle } from '../components/UI'
import Timeline from '../components/Timeline'
import VideoOverlay, { overlayLayers, type OverlayState } from '../components/VideoOverlay'
import { useAnalysisSession } from '../context/AnalysisSession'

export default function VideoAnalysis() {
  const session = useAnalysisSession()
  const { sequence, seconds, playing } = session
  const player = useRef<HTMLVideoElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const pendingSeek = useRef<number | null>(null)
  const [rate, setRate] = useState('1')
  const [error, setError] = useState('')
  const [loadingFile, setLoadingFile] = useState(false)
  const [layers, setLayers] = useState<OverlayState>({ keypoints: true, mesh: false, camera: true, object: false, action: true })
  const segments = actionSegments(sequence)
  const action = segments.find(item => seconds >= item.start && seconds < item.end) ?? segments.at(-1) ?? { label: 'Background', start: 0, end: sequence.duration }

  function seek(next: number) {
    const time = Math.max(0, Math.min(next, sequence.duration))
    if (player.current?.readyState) player.current.currentTime = time
    else pendingSeek.current = time
    session.setSeconds(time)
  }
  async function togglePlayback() {
    const video = player.current
    if (!video) return
    if (!video.paused) { video.pause(); return }
    try { await video.play(); setError('') }
    catch (failure) {
      if (!(failure instanceof DOMException && failure.name === 'AbortError')) setError('Playback could not start. Reopen the sequence or try again.')
    }
  }
  function step(delta: number) {
    player.current?.pause()
    seek(Math.max(0, Math.min(sequence.frames - 1, frameAt(sequence, seconds) + delta)) / sequence.fps)
  }
  useEffect(() => {
    if (!playing) return
    let request = 0
    const sync = () => {
      if (player.current) session.setSeconds(player.current.currentTime)
      request = requestAnimationFrame(sync)
    }
    request = requestAnimationFrame(sync)
    return () => cancelAnimationFrame(request)
  }, [playing, sequence.duration])

  useEffect(() => () => session.setPlaying(false), [])

  const selectSequence = (id: string) => {
    session.selectSequence(id)
    window.location.hash = 'video/' + id
  }

  const openVideo = async (file: File | undefined) => {
    if (!file) return
    setLoadingFile(true)
    setError('')
    try { await session.openLocalVideo(file) }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法打开这个视频。') }
    finally { setLoadingFile(false) }
  }

  const openBundle = async (files: FileList | null) => {
    if (!files?.length) return
    setLoadingFile(true)
    setError('')
    try { await session.openH2OBundle(files) }
    catch (failure) { setError(failure instanceof Error ? failure.message : '无法打开 H2O 数据包。') }
    finally { setLoadingFile(false) }
  }

  useEffect(() => {
    if (sequence.source === 'h2o-bundle') setLayers({ keypoints: true, mesh: true, camera: true, object: true, action: true })
    if (sequence.source === 'local-video') setLayers({ keypoints: false, mesh: false, camera: false, object: false, action: false })
  }, [sequence.source])

  return <>
    <PageHeading title="Video Analysis" description={sequence.source === 'h2o-bundle' ? 'Review synchronized video and real H2O annotations.' : 'Review a local or synthetic clip; demo overlays are never presented as real results.'}
      action={<div className="heading-actions">
        <label className="button video-picker"><FolderOpen size={16} /> {loadingFile ? 'Reading bundle…' : 'Open H2O Bundle'}
          <input type="file" multiple disabled={loadingFile} aria-label="Open H2O bundle folder"
            ref={input => { if (input) input.setAttribute('webkitdirectory', '') }}
            onChange={event => { void openBundle(event.currentTarget.files); event.currentTarget.value = '' }} />
        </label>
        <label className="button video-picker"><FileVideo2 size={16} /> {loadingFile ? 'Reading video…' : 'Open Local Video'}
          <input type="file" accept="video/mp4,video/webm,video/*" disabled={loadingFile} aria-label="Open local video"
            onChange={event => { void openVideo(event.currentTarget.files?.[0]); event.currentTarget.value = '' }} />
        </label>
        <SequenceSelect value={session.baseSequenceId} onChange={selectSequence} />
      </div>} />
    <div className="analysis-layout">
      <section className="panel player-panel">
        <PanelHeading title={sequence.name} detail={sequence.source === 'h2o-bundle' ? sequence.id + ' · real H2O annotations' : sequence.source === 'local-video' ? 'Local video · no linked annotations' : sequence.id + ' · synthetic demo video'}
          action={<span className="quiet-chip mono">{sequence.fps} FPS</span>} />
        <div className="video-viewport" ref={viewport}>
          <div className="video-stage">
            <video key={sequence.video} ref={player} src={sequence.video} poster={sequence.preview || undefined} preload="metadata" playsInline muted aria-label={sequence.name + ' analysis video'}
              onPlay={() => session.setPlaying(true)} onPause={() => session.setPlaying(false)} onEnded={() => session.setPlaying(false)}
              onTimeUpdate={event => session.setSeconds(event.currentTarget.currentTime)}
              onLoadedMetadata={event => {
                const desired = pendingSeek.current ?? seconds
                if (desired > 0) {
                  event.currentTarget.currentTime = Math.min(desired, event.currentTarget.duration || desired)
                  pendingSeek.current = null
                }
              }} onError={() => setError('视频无法加载。请重新选择文件或尝试 H.264 编码的 MP4。')} />
            <span className="video-watermark">{sequence.source === 'h2o-bundle' ? 'REAL H2O DATA' : sequence.source === 'local-video' ? 'LOCAL VIDEO · NO ANNOTATIONS' : 'SYNTHETIC FOOTAGE'}</span>
            <VideoOverlay sequence={sequence} seconds={seconds} layers={layers} action={action.label} h2oBundle={session.h2oBundle} />
            {!playing && <button className="big-play" aria-label="Play demo video" onClick={() => void togglePlayback()}><Play size={24} fill="currentColor" /></button>}
          </div>
        </div>
        {error && <p className="media-error" role="alert">{error}</p>}
        <div className="player-controls">
          <input className="slider" type="range" aria-label="Video position" min="0" max={sequence.duration} step={1 / sequence.fps} value={seconds} onChange={event => seek(Number(event.target.value))} />
          <div className="controls-row">
            <button className="icon-button" onClick={() => step(-1)} aria-label="Previous frame"><SkipBack size={17} /></button>
            <button className="icon-button primary-icon" onClick={() => void togglePlayback()} aria-label={playing ? 'Pause' : 'Play'}>{playing ? <Pause size={17} /> : <Play size={17} />}</button>
            <button className="icon-button" onClick={() => step(1)} aria-label="Next frame"><SkipForward size={17} /></button>
            <span className="mono player-time">{formatTime(seconds)} / {formatTime(sequence.duration)}</span>
            <span className="controls-spacer" />
            <Select label="Playback speed" value={rate} onChange={value => { setRate(value); if (player.current) player.current.playbackRate = Number(value) }}>
              {['0.25', '0.5', '1', '1.5', '2'].map(value => <option key={value} value={value}>{value}×</option>)}
            </Select>
            <button className="icon-button" aria-label="Toggle fullscreen" onClick={() => {
              const result = document.fullscreenElement ? document.exitFullscreen() : viewport.current?.requestFullscreen()
              void result?.catch(() => setError('Fullscreen is unavailable in this browser.'))
            }}><Maximize size={17} /></button>
          </div>
        </div>
      </section>
      <aside className="analysis-side">
        <section className="panel">
          <PanelHeading title="Annotation Layers" detail={sequence.source === 'h2o-bundle' ? 'Toggle synchronized H2O overlays.' : 'Toggle available overlays.'} action={<Layers3 size={18} className="panel-icon" />} />
          <div className="layer-list">{overlayLayers.map(layer => {
            const capability = { keypoints: 'handKeypoints3D', mesh: 'mano', camera: 'cameraPose', object: 'objectPose', action: 'actionLabels' }[layer.id]
            const disabled = sequence.source === 'local-video' || sequence.source === 'h2o-bundle' && !session.h2oBundle?.manifest.capabilities[capability] || sequence.source === 'synthetic-demo' && layer.id === 'object'
            const realDetails = { keypoints: 'Real 3D joints projected with camera intrinsics', mesh: 'Real joints surface proxy; not full MANO topology', camera: 'Real camera-to-world orientation', object: 'Real H2O object landmarks', action: 'Real per-frame action labels' }[layer.id]
            const detail = sequence.source === 'h2o-bundle' ? realDetails : layer.detail
            return <Toggle key={layer.id} {...layer} detail={detail} disabled={disabled} checked={layers[layer.id]} onChange={() => setLayers(previous => ({ ...previous, [layer.id]: !previous[layer.id] }))} />
          })}</div>
        </section>
        <section className="panel">
          <PanelHeading title="Frame Details" />
          <dl className="detail-list"><div><dt>Frame index</dt><dd>{formatCount(frameAt(sequence, seconds))} / {formatCount(sequence.frames - 1)}</dd></div>
            <div><dt>Resolution</dt><dd>{sequence.width} × {sequence.height}</dd></div>
            <div><dt>Activity</dt><dd>{action.label}</dd></div>
            <div><dt>Data source</dt><dd>{sequence.source === 'h2o-bundle' ? 'Real H2O bundle' : sequence.source === 'local-video' ? 'Local video only' : 'Synthetic demo'}</dd></div></dl>
          {sequence.source === 'local-video' && <div className="fps-editor">
            <label htmlFor="video-fps">Timeline FPS</label>
            <input id="video-fps" type="number" min="1" max="240" step="1" value={sequence.fps}
              onChange={event => session.setFps(Number(event.target.value))} />
            <button className="button" onClick={session.clearLocalVideo}><RotateCcw size={15} /> Return to demo</button>
          </div>}
          {sequence.source === 'h2o-bundle' && <div className="fps-editor"><span>Schema {session.h2oBundle?.manifest.schemaVersion}</span>
            <button className="button" onClick={session.clearLocalVideo}><RotateCcw size={15} /> Return to demo</button></div>}
          <a className="button panel-link" href={`#3d/${session.baseSequenceId}`}><Box size={16} /> Open 3D Analysis</a>
        </section>
      </aside>
    </div>
    <Timeline sequence={sequence} seconds={seconds} layers={layers} onSeek={seek} />
  </>
}
