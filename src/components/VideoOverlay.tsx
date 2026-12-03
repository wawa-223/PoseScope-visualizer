import { type Sequence } from '../data/dataset'
import { cameraEuler, handEdges, handJoints, motionColors } from '../data/motion'
import { arrayNumber, type H2OBundle } from '../data/h2oBundle'

export const overlayLayers = [
  { id: 'keypoints', label: 'Hand keypoints', detail: '21 joints per hand', color: '#2bdee2' },
  { id: 'mesh', label: 'MANO mesh proxy', detail: 'Procedural hand surface', color: '#5a91ff' },
  { id: 'camera', label: 'Camera pose', detail: 'Simulated orientation axes', color: '#a98afb' },
  { id: 'object', label: 'Object pose', detail: '3D object landmarks', color: '#69d59b' },
  { id: 'action', label: 'Action labels', detail: 'Scripted activity segments', color: '#f1b970' },
  { id: 'actionBox', label: 'Action region (segment)', detail: 'Coarse source annotation; not frame-by-frame tracking', color: '#ff8f70' },
] as const
export type OverlayId = (typeof overlayLayers)[number]['id']
export type OverlayState = Record<OverlayId, boolean>

export const layerCoverage = {
  keypoints: [[0, .47], [.49, 1]],
  mesh: [[0, .38], [.42, .81], [.84, .97]],
  camera: [[0, 1]],
  object: [[0, 1]],
  actionBox: [[0, 1]],
}

const placements = [
  [[136, 257, 44], [516, 270, -41]],
  [[118, 312, 40], [471, 338, -27]],
  [[151, 262, 33], [513, 277, -33]],
  [[127, 299, 42], [579, 124, -112]],
  [[127, 279, 43], [489, 283, -49]],
  [[134, 286, 36], [507, 280, -43]],
]

function RealH2OOverlay({ bundle, sequence, seconds, layers, actionBox }: {
  bundle: H2OBundle; sequence: Sequence; seconds: number; layers: OverlayState
  actionBox?: number[]
}) {
  const keypoints = bundle.arrays.hands.keypoints3d
  const valid = bundle.arrays.hands.valid
  const objectPoints = bundle.arrays.objects.keypoints3d
  const objectValid = bundle.arrays.objects.valid
  const cameraPose = bundle.arrays.camera.camera_to_world
  const intrinsics = bundle.manifest.intrinsics
  if (!intrinsics) return null
  const frame = Math.min(sequence.frames - 1, Math.max(0, Math.floor(seconds * sequence.fps)))
  const sourceWidth = bundle.manifest.videoEncoding?.sourceWidth ?? intrinsics.width
  const sourceHeight = bundle.manifest.videoEncoding?.sourceHeight ?? intrinsics.height
  const scaleX = sourceWidth / intrinsics.width
  const scaleY = sourceHeight / intrinsics.height
  const project = (x: number, y: number, z: number) => z > 0 && [x, y, z].every(Number.isFinite)
    ? [(intrinsics.fx * x / z + intrinsics.cx) * scaleX, (intrinsics.fy * y / z + intrinsics.cy) * scaleY] as const : null
  return <svg className="video-overlay" viewBox={`0 0 ${sequence.width} ${sequence.height}`} aria-hidden="true">
    {layers.actionBox && actionBox?.length === 4 && <g className="action-bbox">
      <rect x={actionBox[0]} y={actionBox[1]} width={actionBox[2] - actionBox[0]} height={actionBox[3] - actionBox[1]} rx="5" />
      <text x={actionBox[0] + 8} y={Math.max(18, actionBox[1] - 8)}>ACTION REGION</text>
    </g>}
    {(layers.keypoints || layers.mesh) && keypoints && (['left', 'right'] as const).map((side, hand) => {
      if (valid && !arrayNumber(valid, frame * 2 + hand)) return null
      const points = Array.from({ length: 21 }, (_, joint) => {
        const offset = ((frame * 2 + hand) * 21 + joint) * 3
        return project(arrayNumber(keypoints, offset), arrayNumber(keypoints, offset + 1), arrayNumber(keypoints, offset + 2))
      })
      const color = motionColors[side]
      const faces = [[0, 1, 5], [0, 5, 9], [0, 9, 13], [0, 13, 17], [1, 2, 5], [5, 6, 9], [9, 10, 13], [13, 14, 17]]
      return <g key={side} stroke={color} vectorEffect="non-scaling-stroke">
        {layers.mesh && faces.map((face, index) => face.every(joint => points[joint]) && <polygon key={index}
          points={face.map(joint => points[joint]!.join(',')).join(' ')} fill={color} fillOpacity=".18" strokeWidth="1" />)}
        {layers.keypoints && handEdges.map(([from, to]) => points[from] && points[to] && <line key={to}
          x1={points[from]![0]} y1={points[from]![1]} x2={points[to]![0]} y2={points[to]![1]} />)}
        {layers.keypoints && points.map((point, index) => point && <circle key={index} cx={point[0]} cy={point[1]} r="2.1" fill="#07111e" />)}
      </g>
    })}
    {layers.object && objectPoints && (!objectValid || arrayNumber(objectValid, frame) !== 0) && <g fill="#0b1d18" stroke="#69d59b" strokeWidth="1.4">
      {Array.from({ length: 21 }, (_, index) => {
        const offset = (frame * 21 + index) * 3
        const point = project(arrayNumber(objectPoints, offset), arrayNumber(objectPoints, offset + 1), arrayNumber(objectPoints, offset + 2))
        return point && <circle key={index} cx={point[0]} cy={point[1]} r={index === 0 ? 4 : 2.2} />
      })}
    </g>}
    {layers.camera && cameraPose && <g transform={`translate(${sequence.width - 62} 58)`}>
      <rect x="-43" y="-38" width="86" height="76" rx="7" fill="#081321" fillOpacity=".88" stroke="#a98afb" />
      {([
        ['#f58ca3', 0, 4], ['#7de3a5', 1, 5], ['#779fff', 2, 6],
      ] as const).map(([color, xIndex, yIndex]) => <line key={color} x1="0" y1="0"
        x2={arrayNumber(cameraPose, frame * 16 + xIndex) * 24}
        y2={-arrayNumber(cameraPose, frame * 16 + yIndex) * 24} stroke={color} strokeWidth="2.4" />)}
      <circle r="3" fill="#e9efff" /><text y="30" textAnchor="middle" fill="#b9c7e0" fontSize="10">CAMERA</text>
    </g>}
  </svg>
}

export default function VideoOverlay({ sequence, seconds, layers, action, h2oBundle }: {
  sequence: Sequence; seconds: number; layers: OverlayState; action: string; h2oBundle?: H2OBundle | null
}) {
  if (h2oBundle) return <>
    <RealH2OOverlay bundle={h2oBundle} sequence={sequence} seconds={seconds} layers={layers}
      actionBox={h2oBundle.actions.find(item => seconds >= item.startFrame / sequence.fps && seconds <= item.endFrame / sequence.fps)?.bbox} />
    {layers.action && <span className="video-action"><i />{action}</span>}
  </>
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
