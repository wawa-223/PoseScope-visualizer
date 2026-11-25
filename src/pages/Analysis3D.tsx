import { useEffect, useRef, useState } from 'react'
import { Grid3X3, Pause, Play, RotateCcw } from 'lucide-react'
import MotionChart from '../components/MotionChart'
import MotionScene, { type SceneLayers } from '../components/MotionScene'
import H2OScene from '../components/H2OScene'
import H2OMotionChart from '../components/H2OMotionChart'
import { PageHeading, PanelHeading, SequenceSelect, Toggle } from '../components/UI'
import { formatTime, frameAt } from '../data/dataset'
import { motionChannels, motionColors, motionLabels, motionPosition } from '../data/motion'
import { useAnalysisSession } from '../context/AnalysisSession'
import { arrayNumber } from '../data/h2oBundle'

export default function Analysis3D() {
  const session = useAnalysisSession()
  const { sequence, seconds, playing } = session
  const secondsRef = useRef(seconds)
  const progress = sequence.duration ? seconds / sequence.duration : 0
  const [reset, setReset] = useState(0)
  const [layers, setLayers] = useState<SceneLayers>({ camera: true, left: true, right: true, models: true, object: true, grid: true })
  const seed = sequence.seed
  const toggle = (name: keyof SceneLayers) => setLayers(previous => ({ ...previous, [name]: !previous[name] }))
  useEffect(() => { secondsRef.current = seconds }, [seconds])
  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    let id = 0
    const update = (time: number) => {
      const elapsed = (time - last) / 1000
      last = time
      secondsRef.current = (secondsRef.current + elapsed) % sequence.duration
      session.setSeconds(secondsRef.current)
      id = requestAnimationFrame(update)
    }
    id = requestAnimationFrame(update)
    return () => cancelAnimationFrame(id)
  }, [playing, sequence.duration])
  useEffect(() => () => session.setPlaying(false), [])

  const selectSequence = (id: string) => {
    session.selectSequence(id)
    window.location.hash = '3d/' + id
  }

  if (sequence.source === 'h2o-bundle') {
    const frame = frameAt(sequence, seconds)
    const keypoints = session.h2oBundle?.arrays.hands.keypoints3d
    const camera = session.h2oBundle?.arrays.camera.camera_to_world
    const point = (hand: number) => keypoints
      ? Array.from({ length: 3 }, (_, axis) => arrayNumber(keypoints, ((frame * 2 + hand) * 21) * 3 + axis).toFixed(4)).join(', ')
      : 'Unavailable'
    const cameraPosition = camera
      ? [3, 7, 11].map(index => arrayNumber(camera, frame * 16 + index).toFixed(4)).join(', ')
      : 'Unavailable'
    return <>
      <PageHeading title="3D Analysis" description="Explore real H2O hand skeletons, camera motion, object pose and synchronized trajectories."
        action={<SequenceSelect value={session.baseSequenceId} onChange={selectSequence} />} />
      <div className="analysis-layout">
        <section className="panel scene-panel">
          <PanelHeading title="Real Motion Viewport" detail={`${sequence.id} · frame ${frame}`}
            action={<div className="heading-actions"><span className="quiet-chip real-chip">REAL H2O DATA</span>
              <button className="button" onClick={() => setReset(value => value + 1)}><RotateCcw size={15} /> Reset View</button></div>} />
          <H2OScene bundle={session.h2oBundle!} frame={frame} layers={layers} reset={reset} />
          <div className="scene-controls">
            <button className="icon-button primary-icon" aria-label={playing ? 'Pause motion' : 'Play motion'} onClick={() => session.setPlaying(!playing)}>{playing ? <Pause size={17} /> : <Play size={17} />}</button>
            <span className="mono">{formatTime(seconds)} / {formatTime(sequence.duration)}</span>
            <input type="range" className="slider" aria-label="Real H2O frame" min="0" max={sequence.duration} step={1 / sequence.fps} value={seconds}
              onChange={event => session.setSeconds(Number(event.target.value))} />
          </div>
        </section>
        <aside className="analysis-side">
          <section className="panel">
            <PanelHeading title="Real Scene Layers" detail="All geometry is derived from the loaded H2O arrays." action={<Grid3X3 size={18} className="panel-icon" />} />
            <div className="layer-list">
              <Toggle label="Hand skeletons" detail="42 real 3D joints" color="#83aaff" checked={layers.models} onChange={() => toggle('models')} />
              <Toggle label="Left wrist path" color={motionColors.left} checked={layers.left} onChange={() => toggle('left')} />
              <Toggle label="Right wrist path" color={motionColors.right} checked={layers.right} onChange={() => toggle('right')} />
              <Toggle label="Camera path + frustum" color={motionColors.camera} checked={layers.camera} onChange={() => toggle('camera')} />
              <Toggle label="Object pose proxy" detail="Real transform on a generic box" color="#69d59b" checked={layers.object} onChange={() => toggle('object')} />
              <Toggle label="Reference grid" color="#8996ad" checked={layers.grid} onChange={() => toggle('grid')} />
            </div>
          </section>
          <section className="panel">
            <PanelHeading title="Real Motion Sample" detail={`Frame ${frame} · H2O source coordinates`} />
            <dl className="detail-list coordinates">
              <div><dt>Left wrist XYZ</dt><dd>{point(0)}</dd></div>
              <div><dt>Right wrist XYZ</dt><dd>{point(1)}</dd></div>
              <div><dt>Camera translation XYZ</dt><dd>{cameraPosition}</dd></div>
            </dl>
            <a className="button panel-link" href={`#video/${session.baseSequenceId}`}>Return to synchronized video</a>
          </section>
        </aside>
      </div>
      <section className="panel motion-panel">
        <PanelHeading title="Real Motion Curves" detail="Camera and world-space wrist speed computed from consecutive H2O frames." />
        <H2OMotionChart bundle={session.h2oBundle!} frame={frame} onSeek={fraction => session.setSeconds(fraction * sequence.duration)} />
      </section>
    </>
  }

  return <>
    <PageHeading title="3D Analysis" description="Inspect procedural hand geometry and simulated trajectories in an interactive scene."
      action={<SequenceSelect value={session.baseSequenceId} onChange={selectSequence} />} />
    <div className="analysis-layout">
      <section className="panel scene-panel">
        <PanelHeading title="Motion Viewport" detail={sequence.id + ' · ' + sequence.name}
          action={<div className="heading-actions"><span className="quiet-chip">{sequence.source === 'local-video' ? 'LOCAL VIDEO TIME' : 'SYNTHETIC'}</span>
            <button className="button" onClick={() => setReset(value => value + 1)}><RotateCcw size={15} /> Reset View</button></div>} />
        <MotionScene progress={progress} seed={seed} layers={layers} reset={reset} />
        <div className="scene-controls">
          <button className="icon-button primary-icon" aria-label={playing ? 'Pause motion' : 'Play motion'} onClick={() => session.setPlaying(!playing)}>{playing ? <Pause size={17} /> : <Play size={17} />}</button>
          <span className="mono">{formatTime(seconds)} / {formatTime(sequence.duration)}</span>
          <input type="range" className="slider" aria-label="Motion position" min="0" max={sequence.duration} step={1 / sequence.fps} value={seconds} onChange={event => session.setSeconds(Number(event.target.value))} />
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
      <MotionChart progress={progress} duration={sequence.duration} seed={seed} onSeek={fraction => session.setSeconds(fraction * sequence.duration)} />
    </section>
  </>
}
