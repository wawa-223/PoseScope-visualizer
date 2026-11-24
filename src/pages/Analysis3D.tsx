import { useEffect, useState } from 'react'
import { Grid3X3, Pause, Play, RotateCcw } from 'lucide-react'
import MotionChart from '../components/MotionChart'
import MotionScene, { type SceneLayers } from '../components/MotionScene'
import { PageHeading, PanelHeading, SequenceSelect, Toggle } from '../components/UI'
import { formatTime, frameAt, type Sequence } from '../data/dataset'
import { motionChannels, motionColors, motionLabels, motionPosition } from '../data/motion'

export default function Analysis3D({ sequence, onSequenceChange }: { sequence: Sequence; onSequenceChange: (id: string) => void }) {
  const [progress, setProgress] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [reset, setReset] = useState(0)
  const [layers, setLayers] = useState<SceneLayers>({ camera: true, left: true, right: true, models: true, grid: true })
  const seed = Number(sequence.id.slice(-3))
  const toggle = (name: keyof SceneLayers) => setLayers(previous => ({ ...previous, [name]: !previous[name] }))
  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    let id = 0
    const update = (time: number) => {
      const elapsed = (time - last) / 1000 / sequence.duration
      last = time
      setProgress(previous => (previous + elapsed) % 1)
      id = requestAnimationFrame(update)
    }
    id = requestAnimationFrame(update)
    return () => cancelAnimationFrame(id)
  }, [playing, sequence.duration])

  return <>
    <PageHeading title="3D Analysis" description="Inspect procedural hand geometry and simulated trajectories in an interactive scene."
      action={<SequenceSelect value={sequence.id} onChange={onSequenceChange} />} />
    <div className="analysis-layout">
      <section className="panel scene-panel">
        <PanelHeading title="Motion Viewport" detail={sequence.id + ' · ' + sequence.name}
          action={<button className="button" onClick={() => setReset(value => value + 1)}><RotateCcw size={15} /> Reset View</button>} />
        <MotionScene progress={progress} seed={seed} layers={layers} reset={reset} />
        <div className="scene-controls">
          <button className="icon-button primary-icon" aria-label={playing ? 'Pause motion' : 'Play motion'} onClick={() => setPlaying(!playing)}>{playing ? <Pause size={17} /> : <Play size={17} />}</button>
          <span className="mono">{formatTime(sequence.duration * progress)} / {formatTime(sequence.duration)}</span>
          <input type="range" className="slider" aria-label="Motion position" min="0" max="1" step={1 / sequence.frames} value={progress} onChange={event => setProgress(Number(event.target.value))} />
        </div>
      </section>
      <aside className="analysis-side">
        <section className="panel">
          <PanelHeading title="Scene Layers" detail="Choose what appears in the viewport." action={<Grid3X3 size={18} className="panel-icon" />} />
          <div className="layer-list">
            <Toggle label="Hand models" color="#83aaff" checked={layers.models} onChange={() => toggle('models')} />
            {motionChannels.map(channel => <Toggle key={channel} label={motionLabels[channel] + ' path'} color={motionColors[channel]} checked={layers[channel]} onChange={() => toggle(channel)} />)}
            <Toggle label="Reference grid" color="#8996ad" checked={layers.grid} onChange={() => toggle('grid')} />
          </div>
        </section>
        <section className="panel">
          <PanelHeading title="Motion Sample" detail={'Frame ' + frameAt(sequence, progress * sequence.duration) + ' · scene units'} />
          <dl className="detail-list coordinates">{motionChannels.map(channel => <div key={channel}><dt>{motionLabels[channel]}</dt><dd>{motionPosition(channel, progress, seed).map(value => value.toFixed(2)).join(', ')}</dd></div>)}</dl>
        </section>
      </aside>
    </div>
    <section className="panel motion-panel">
      <PanelHeading title="Motion Curves" detail="Speed in scene units per second. Drag on the chart to inspect a sample." />
      <MotionChart progress={progress} duration={sequence.duration} seed={seed} onSeek={setProgress} />
    </section>
  </>
}
