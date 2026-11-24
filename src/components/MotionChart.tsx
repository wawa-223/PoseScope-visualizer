import { type PointerEvent } from 'react'
import { motionChannels, motionColors, motionLabels, motionSpeed } from '../data/motion'
import { formatTime } from '../data/dataset'

export default function MotionChart({ progress, duration, seed, onSeek }: {
  progress: number; duration: number; seed: number; onSeek: (fraction: number) => void
}) {
  const samples = motionChannels.map(channel => Array.from({ length: 121 }, (_, index) => motionSpeed(channel, index / 120, duration, seed)))
  const max = Math.ceil(Math.max(...samples.flat()) * 10) / 10
  const x = (fraction: number) => 49 + fraction * 711
  const y = (value: number) => 139 - value / max * 122
  function scrub(event: PointerEvent<SVGSVGElement>) {
    const svg = event.currentTarget
    const transform = svg.getScreenCTM()
    if (!transform) return
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(transform.inverse())
    onSeek(Math.min(1, Math.max(0, (point.x - 49) / 711)))
  }
  return <>
    <div className="motion-legend">{motionChannels.map(channel => <span key={channel}><i style={{ background: motionColors[channel] }} />{motionLabels[channel]}</span>)}</div>
    <svg className="motion-chart" viewBox="0 0 780 168" role="img" aria-label="Synthetic camera, left and right hand speeds in scene units per second"
      onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); scrub(event) }}
      onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) scrub(event) }}>
      {[0, .25, .5, .75, 1].map(fraction => <g key={fraction}>
        <line x1={x(0)} x2={x(1)} y1={y(max * fraction)} y2={y(max * fraction)} />
        <text x="2" y={y(max * fraction) + 4}>{(max * fraction).toFixed(2)}</text>
        <text x={x(fraction)} y="163" textAnchor="middle">{formatTime(duration * fraction)}</text>
      </g>)}
      {samples.map((values, index) => <polyline key={motionChannels[index]} fill="none" vectorEffect="non-scaling-stroke" strokeWidth="2"
        stroke={motionColors[motionChannels[index]]} points={values.map((value, i) => x(i / 120) + ',' + y(value)).join(' ')} />)}
      <path d={`M ${x(progress)} 15 V 139`} stroke="#e4edff" strokeOpacity=".8" strokeDasharray="4 4" />
      {motionChannels.map(channel => <circle key={channel} cx={x(progress)} cy={y(motionSpeed(channel, progress, duration, seed))} r="4" fill={motionColors[channel]} />)}
    </svg>
  </>
}
