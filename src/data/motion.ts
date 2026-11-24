import type { Point3 } from './dataset'

export type MotionChannel = 'camera' | 'left' | 'right'

export const motionColors = { camera: '#a98afb', left: '#2bdee2', right: '#5a91ff' }
export const motionLabels = { camera: 'Camera', left: 'Left hand', right: 'Right hand' }
export const motionChannels: MotionChannel[] = ['camera', 'left', 'right']

export const fingers: Point3[][] = [
  [[-.26, .15, .02], [-.44, .31, .03], [-.58, .45, .02], [-.69, .58, -.02]],
  [[-.25, .59, 0], [-.29, .89, 0], [-.32, 1.13, -.04], [-.33, 1.30, -.08]],
  [[-.05, .65, 0], [-.04, 1.00, 0], [-.03, 1.27, -.04], [-.02, 1.45, -.09]],
  [[.15, .61, 0], [.18, .92, 0], [.20, 1.15, -.04], [.21, 1.31, -.09]],
  [[.32, .53, 0], [.36, .77, 0], [.39, .96, -.04], [.40, 1.09, -.09]],
]
export const handEdges = fingers.flatMap((finger, index) =>
  finger.map((_, joint) => [joint ? index * 4 + joint : 0, index * 4 + joint + 1]))

export function handJoints(curl: number): Point3[] {
  return [[0, 0, 0], ...fingers.flatMap(finger => finger.map(([x, y, z], index): Point3 =>
    [x, y - curl * index * .035, z + curl * index ** 1.5 * .09]))]
}

export function motionPosition(channel: MotionChannel, progress: number, seed = 0): Point3 {
  const phase = progress * Math.PI * 2 + seed * .36
  if (channel === 'camera') return [1.65 * Math.cos(phase), 1.9 + .28 * Math.sin(phase * 2), -1.5 + .58 * Math.sin(phase)]
  const sign = channel === 'left' ? -1 : 1
  return [sign * (1.04 + .50 * Math.cos(phase + sign)), .49 + .25 * Math.sin(phase * 2 + sign), .46 + .60 * Math.sin(phase + sign)]
}

export function motionSpeed(channel: MotionChannel, progress: number, duration: number, seed: number) {
  const delta = .001
  const a = motionPosition(channel, progress - delta, seed)
  const b = motionPosition(channel, progress + delta, seed)
  return Math.hypot(...b.map((value, index) => (value - a[index]) / (2 * delta * duration)))
}

export function cameraEuler(progress: number, seed: number): Point3 {
  const phase = progress * Math.PI * 2 + seed * .36
  return [.22 + .17 * Math.sin(phase), .45 * Math.cos(phase), .12 * Math.sin(phase * 2)]
}
