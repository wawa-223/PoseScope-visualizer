import { useEffect, useRef, useState } from 'react'
import { Box, Layers3, Maximize, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { actionSegments, formatCount, formatTime, frameAt, type Sequence } from '../data/dataset'
import { PageHeading, PanelHeading, Select, SequenceSelect, Toggle } from '../components/UI'
import Timeline from '../components/Timeline'
import VideoOverlay, { overlayLayers, type OverlayState } from '../components/VideoOverlay'

export default function VideoAnalysis({ sequence, onSequenceChange }: { sequence: Sequence; onSequenceChange: (id: string) => void }) {
  const player = useRef<HTMLVideoElement>(null)
  const viewport = useRef<HTMLDivElement>(null)
  const pendingSeek = useRef<number | null>(null)
  const [seconds, setSeconds] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [rate, setRate] = useState('1')
  const [error, setError] = useState('')
  const [layers, setLayers] = useState<OverlayState>({ keypoints: true, mesh: false, camera: true, action: true })
  const segments = actionSegments(sequence)
  const action = segments.find(item => seconds >= item.start && seconds < item.end) ?? segments.at(-1)!

  function seek(next: number) {
    const time = Math.max(0, Math.min(next, sequence.duration))
    if (player.current?.readyState) player.current.currentTime = time
    else pendingSeek.current = time
    setSeconds(time)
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
      if (player.current) setSeconds(player.current.currentTime)
      request = requestAnimationFrame(sync)
    }
    request = requestAnimationFrame(sync)
    return () => cancelAnimationFrame(request)
  }, [playing])

  return <>
    <PageHeading title="Video Analysis" description="Review synthetic footage with synchronized demo overlays."
      action={<SequenceSelect value={sequence.id} onChange={onSequenceChange} />} />
    <div className="analysis-layout">
      <section className="panel player-panel">
        <PanelHeading title={sequence.name} detail={sequence.id + ' · Synthetic video'} action={<span className="quiet-chip mono">{sequence.fps} FPS</span>} />
        <div className="video-viewport" ref={viewport}>
          <div className="video-stage">
            <video ref={player} src={sequence.video} poster={sequence.preview} preload="metadata" playsInline muted aria-label={sequence.name + ' synthetic demo video'}
              onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)}
              onTimeUpdate={event => setSeconds(event.currentTarget.currentTime)}
              onLoadedMetadata={event => {
                if (pendingSeek.current !== null) {
                  event.currentTarget.currentTime = pendingSeek.current
                  pendingSeek.current = null
                }
              }} onError={() => setError('The local demo video could not be loaded.')} />
            <span className="video-watermark">SYNTHETIC FOOTAGE</span>
            <VideoOverlay sequence={sequence} seconds={seconds} layers={layers} action={action.label} />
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
          <PanelHeading title="Annotation Layers" detail="Toggle overlays on the demo video." action={<Layers3 size={18} className="panel-icon" />} />
          <div className="layer-list">{overlayLayers.map(layer => <Toggle key={layer.id} {...layer} checked={layers[layer.id]} onChange={() => setLayers(previous => ({ ...previous, [layer.id]: !previous[layer.id] }))} />)}</div>
        </section>
        <section className="panel">
          <PanelHeading title="Frame Details" />
          <dl className="detail-list"><div><dt>Frame index</dt><dd>{formatCount(frameAt(sequence, seconds))} / {formatCount(sequence.frames - 1)}</dd></div>
            <div><dt>Resolution</dt><dd>{sequence.width} × {sequence.height}</dd></div>
            <div><dt>Activity</dt><dd>{action.label}</dd></div></dl>
          <a className="button panel-link" href={`#3d/${sequence.id}`}><Box size={16} /> Open 3D Analysis</a>
        </section>
      </aside>
    </div>
    <Timeline sequence={sequence} seconds={seconds} layers={layers} onSeek={seek} />
  </>
}
