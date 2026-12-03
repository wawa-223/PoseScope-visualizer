import { useMemo, type PointerEvent } from 'react'
import { h2oCameraPosition, h2oWorldHandPoint, type H2OBundle, type Vector3Tuple } from '../data/h2oBundle'
import { motionColors } from '../data/motion'

function distance(a: Vector3Tuple, b: Vector3Tuple) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

export default function H2OMotionChart({ bundle, frame, onSeek }: {
  bundle: H2OBundle; frame: number; onSeek: (fraction: number) => void
}) {
  const series = useMemo(() => {
    const frames = bundle.sequence.frames
    const stride = Math.max(1, Math.ceil(frames / 320))
    const samples = Array.from({ length: Math.ceil(frames / stride) }, (_, index) => Math.min(frames - 1, index * stride))
    const positions = {
      camera: samples.map(sample => h2oCameraPosition(bundle, sample)),
      left: samples.map(sample => h2oWorldHandPoint(bundle, sample, 0, 0)),
      right: samples.map(sample => h2oWorldHandPoint(bundle, sample, 1, 0)),
    }
    const speeds = Object.fromEntries(Object.entries(positions).map(([key, values]) => [key, values.map((value, index) =>
      index ? distance(value, values[index - 1]) * bundle.sequence.fps / stride : 0)])) as Record<'camera' | 'left' | 'right', number[]>
    return { samples, speeds }
  }, [bundle])
  const maximum = Math.max(.001, ...Object.values(series.speeds).flat())
  const seek = (event: PointerEvent<SVGSVGElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect()
    onSeek(Math.max(0, Math.min(1, (event.clientX - bounds.left) / bounds.width)))
  }
  return <>
    <div className="motion-legend"><span><i style={{ background: motionColors.camera }} />Camera</span><span><i style={{ background: motionColors.left }} />Left hand root</span><span><i style={{ background: motionColors.right }} />Right hand root</span><span>Speed · metres/s</span></div>
    <svg className="motion-chart" viewBox="0 0 900 210" onPointerDown={event => { event.currentTarget.setPointerCapture(event.pointerId); seek(event) }}
      onPointerMove={event => { if (event.currentTarget.hasPointerCapture(event.pointerId)) seek(event) }}>
      {[0, 1, 2, 3, 4].map(index => <line key={index} x1="0" x2="900" y1={10 + index * 47} y2={10 + index * 47} stroke="#2b3a52" />)}
      {(Object.keys(series.speeds) as ('camera' | 'left' | 'right')[]).map(key => <polyline key={key} fill="none" stroke={motionColors[key]} strokeWidth="2"
        points={series.speeds[key].map((value, index) => `${index / Math.max(1, series.samples.length - 1) * 900},${198 - value / maximum * 184}`).join(' ')} />)}
      <line x1={frame / Math.max(1, bundle.sequence.frames - 1) * 900} x2={frame / Math.max(1, bundle.sequence.frames - 1) * 900} y1="0" y2="210" stroke="#eef5ff" />
    </svg>
  </>
}
