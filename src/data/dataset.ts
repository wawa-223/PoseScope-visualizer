export type Category = 'Assembly' | 'Kitchen' | 'Handling'
export type Point3 = [number, number, number]
export type SequenceSource = 'synthetic-demo' | 'local-video' | 'h2o-bundle'

export interface ActionSegment {
  label: string
  start: number
  end: number
}

export interface Sequence {
  id: string
  name: string
  category: Category
  date: string
  duration: number
  fps: number
  frames: number
  width: number
  height: number
  scene: number
  seed: number
  preview: string
  video: string
  actions: string[]
  timelineActions?: ActionSegment[]
  source: SequenceSource
}

const scenes: { name: string; category: Category; actions: string[] }[] = [
  { name: 'Workbench assembly', category: 'Assembly', actions: ['Reach for tool', 'Align parts', 'Tighten fastener'] },
  { name: 'Kitchen preparation', category: 'Kitchen', actions: ['Set ingredients', 'Slice tomato', 'Gather pieces'] },
  { name: 'Parcel handling', category: 'Handling', actions: ['Pick up parcel', 'Align packages', 'Place parcel'] },
  { name: 'Coffee preparation', category: 'Kitchen', actions: ['Position cup', 'Pour coffee', 'Set down kettle'] },
  { name: 'Electronics wiring', category: 'Assembly', actions: ['Pick up connector', 'Route wires', 'Seat connector'] },
  { name: 'Fastener manipulation', category: 'Assembly', actions: ['Pick up fastener', 'Align bracket', 'Thread fastener'] },
]

export const categories: Category[] = ['Assembly', 'Kitchen', 'Handling']
export const categoryColors: Record<Category, string> = { Assembly: '#578bff', Kitchen: '#30d4df', Handling: '#a387fa' }
export const dataset = { name: 'EGO-Smith Visual Analytics', version: '0.3.0', source: 'hybrid' as const }
const durations = [28, 32, 19, 25, 39, 23, 35, 21, 45, 29, 34, 26]
const sceneIDs = [0, 1, 2, 3, 4, 5, 1, 0, 4, 2, 5, 3]
const captureDays = [18, 18, 17, 17, 17, 16, 16, 15, 14, 14, 13, 12]
const base = import.meta.env.BASE_URL

export const sequences: Sequence[] = durations.map((duration, index) => {
  const scene = sceneIDs[index]
  const isRepeat = index >= scenes.length
  const id = 'DEMO-' + String(index + 1).padStart(3, '0')
  const fps = 30
  const take = isRepeat ? '02' : '01'
  return {
    ...scenes[scene], id, duration, fps, frames: duration * fps, width: 640, height: 360, scene, seed: index + 1,
    name: scenes[scene].name + ' ' + take,
    date: '2025-04-' + captureDays[index],
    preview: base + 'demo/scene-' + (scene + 1) + '.jpg',
    video: base + 'demo/' + id + '.mp4',
    source: 'synthetic-demo',
  }
})

export const formatCount = (value: number) => value.toLocaleString('en-US')
export const formatTime = (seconds: number) => {
  const whole = Math.max(0, Math.floor(seconds))
  return [Math.floor(whole / 60), whole % 60].map(value => String(value).padStart(2, '0')).join(':')
}
export const formatDate = (date: string) =>
  new Intl.DateTimeFormat('en-US', { month: 'short', day: '2-digit', timeZone: 'UTC' }).format(new Date(date))
export const frameAt = (sequence: Sequence, seconds: number) =>
  Math.min(sequence.frames - 1, Math.max(0, Math.floor(seconds * sequence.fps + 0.0001)))

export function actionSegments(sequence: Sequence) {
  if (sequence.timelineActions) return sequence.timelineActions
  const boundaries = [0, 0.25, 0.72, 1]
  return sequence.actions.map((label, index) => ({
    label,
    start: sequence.duration * boundaries[index],
    end: sequence.duration * boundaries[index + 1],
  }))
}
