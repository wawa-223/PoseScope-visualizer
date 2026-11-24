import { type Sequence } from '../data/dataset'
import { cameraEuler, handEdges, handJoints, motionColors } from '../data/motion'

export const overlayLayers = [
  { id: 'keypoints', label: 'Hand keypoints', detail: '21 joints per hand', color: '#2bdee2' },
  { id: 'mesh', label: 'MANO mesh proxy', detail: 'Procedural hand surface', color: '#5a91ff' },
  { id: 'camera', label: 'Camera pose', detail: 'Simulated orientation axes', color: '#a98afb' },
  { id: 'action', label: 'Action labels', detail: 'Scripted activity segments', color: '#f1b970' },
] as const
export type OverlayId = (typeof overlayLayers)[number]['id']
export type OverlayState = Record<OverlayId, boolean>

export const layerCoverage = {
  keypoints: [[0, .47], [.49, 1]],
  mesh: [[0, .38], [.42, .81], [.84, .97]],
  camera: [[0, 1]],
}

const placements = [
  [[136, 257, 44], [516, 270, -41]],
  [[118, 312, 40], [471, 338, -27]],
  [[151, 262, 33], [513, 277, -33]],
  [[127, 299, 42], [579, 124, -112]],
  [[127, 279, 43], [489, 283, -49]],
  [[134, 286, 36], [507, 280, -43]],
]

export default function VideoOverlay({ sequence, seconds, layers, action }: {
  sequence: Sequence; seconds: number; layers: OverlayState; action: string
}) {
  const seed = sequence.seed
  const progress = sequence.duration ? seconds / sequence.duration : 0
  const phase = progress * Math.PI * 2
  const euler = cameraEuler(progress, seed)
  const visible = (layer: keyof typeof layerCoverage) => layers[layer] &&
    layerCoverage[layer].some(([start, end]) => progress >= start && progress <= end)
  return <>
    <svg className="video-overlay" viewBox="0 0 640 360" aria-hidden="true">
      {(['left', 'right'] as const).map((side, index) => {
        const sign = index ? -1 : 1
        const [originX, originY, angle] = placements[sequence.scene][index]
        const x = originX + Math.sin(phase + index) * 9
        const y = originY + Math.cos(phase + index) * 5
        const joints = handJoints(.45 + .32 * Math.sin(phase * 2 + index))
        const color = motionColors[side]
        const projected = joints.map(([jx, jy, jz]) => [jx * sign * 61, -jy * 55 + jz * 25])
        const point = (id: number) => projected[id].join(',')
        return <g key={side} transform={`translate(${x} ${y}) rotate(${angle})`}>
          {visible('mesh') && <g stroke={color} strokeWidth=".9">
            {[[0, 2, 5], [0, 5, 9], [0, 9, 13], [0, 13, 17], [2, 3, 5], [3, 6, 5], [5, 6, 9], [6, 10, 9], [9, 10, 13], [10, 14, 13], [13, 14, 17], [14, 18, 17]]
              .map((face, i) => <polygon key={i} points={face.map(point).join(' ')} fill={color} fillOpacity=".22" />)}
            {handEdges.filter(([from]) => from > 0).map(([from, to]) => <line key={to} x1={projected[from][0]} y1={projected[from][1]}
              x2={projected[to][0]} y2={projected[to][1]} strokeWidth="7" strokeOpacity=".36" strokeLinecap="round" />)}
          </g>}
          {visible('keypoints') && <g stroke={color} strokeWidth="1.6">
            {handEdges.map(([from, to]) => <line key={to} x1={projected[from][0]} y1={projected[from][1]} x2={projected[to][0]} y2={projected[to][1]} />)}
            {projected.map(([jx, jy], i) => <circle key={i} cx={jx} cy={jy} r="2.7" fill="#111c32" />)}
          </g>}
        </g>
      })}
      {visible('camera') && <g transform="translate(565 76)">
        <rect x="-35" y="-32" width="69" height="64" rx="7" fill="#0b1424" fillOpacity=".84" stroke="#8f74e3" />
        <g transform={`rotate(${euler[2] * 110})`} strokeWidth="2">
          <path d={`M 0 0 L 20 ${euler[1] * 14}`} stroke="#f58ca3" /><path d="M 0 0 L -5 -20" stroke="#7de3a5" />
          <path d={`M 0 0 L -16 ${13 + euler[0] * 12}`} stroke="#779fff" /><circle r="2.5" fill="#f0eaff" />
        </g>
      </g>}
    </svg>
    {layers.action && <span className="video-action"><i />{action}</span>}
  </>
}
