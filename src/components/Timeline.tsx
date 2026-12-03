import { type CSSProperties, type PointerEvent } from 'react'
import { actionSegments, formatTime, type Sequence } from '../data/dataset'
import { layerCoverage, overlayLayers, type OverlayState } from './VideoOverlay'
import { PanelHeading } from './UI'

export default function Timeline({ sequence, seconds, layers, onSeek }: {
  sequence: Sequence; seconds: number; layers: OverlayState; onSeek: (seconds: number) => void
}) {
  const real = sequence.source === 'dataset-bundle'
  function scrub(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect()
    onSeek(Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)) * sequence.duration)
  }
  return <section className="panel timeline-panel">
    <PanelHeading title="Annotation Timeline" detail={real ? 'Real dataset annotations converted into synchronized intervals.' : 'Select a time or an action segment to seek the clip.'} action={<span className="mono timeline-time">{formatTime(seconds)} / {formatTime(sequence.duration)}</span>} />
    <div className="timeline-scroll">
      <div className="timeline">
        <div className="timeline-caption">TRACK</div>
        <div className="timeline-ruler">{[0, .25, .5, .75, 1].map(fraction => <span key={fraction}>{formatTime(sequence.duration * fraction)}</span>)}</div>
        {overlayLayers.map(layer => <div className={'timeline-row' + (layers[layer.id] ? '' : ' track-muted')} key={layer.id} style={{ '--track-color': layer.color } as CSSProperties}>
          <span className="track-label"><i />{layer.label}</span>
          <div className="track" onPointerDown={event => {
            if ((event.target as HTMLElement).closest('button')) return
            event.currentTarget.setPointerCapture(event.pointerId)
            scrub(event)
          }} onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) scrub(event) }}>
            {layer.id === 'action'
              ? actionSegments(sequence).map(segment => <button type="button" className="track-segment" title={segment.label} key={segment.label}
                style={{ left: `${segment.start / sequence.duration * 100}%`, width: `${(segment.end - segment.start) / sequence.duration * 100}%` }}
                onClick={() => onSeek(segment.start)}>{segment.label}</button>)
              : (real ? [[0, 1]] : layerCoverage[layer.id]).map(([start, end]) => <span className="track-segment" key={start} style={{ left: start * 100 + '%', width: (end - start) * 100 + '%' }} />)}
          </div>
        </div>)}
        <div className="playhead-area"><span style={{ left: seconds / sequence.duration * 100 + '%' }} /></div>
      </div>
    </div>
  </section>
}
