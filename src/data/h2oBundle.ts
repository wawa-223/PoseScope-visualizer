import { unzipSync } from 'fflate'
import { readNPY, type InspectableFile, type NumericArray } from './arrayFiles'
import type { ActionSegment, Sequence } from './dataset'

interface H2OManifest {
  schemaVersion: string
  sequenceId: string
  isSyntheticDemo: boolean
  fps: number
  frameCount: number
  durationSeconds: number
  intrinsics?: { fx: number; fy: number; cx: number; cy: number; width: number; height: number }
  videoEncoding?: { encodedWidth?: number; encodedHeight?: number; sourceWidth?: number; sourceHeight?: number }
  capabilities: Record<string, boolean>
  files: Record<string, string | null>
}

interface H2OAction {
  startFrame: number
  endFrame: number
  actionId: number
  label: string
  verb?: string
  object?: string | null
}

export interface H2OBundle {
  manifest: H2OManifest
  sequence: Sequence
  actions: H2OAction[]
  arrays: {
    hands: Record<string, NumericArray>
    camera: Record<string, NumericArray>
    objects: Record<string, NumericArray>
    frameLabels: Record<string, NumericArray>
  }
  inspectorFiles: InspectableFile[]
  videoUrl: string
}

const decoder = new TextDecoder()

function basename(path: string) {
  return path.replace(/\\/g, '/').split('/').at(-1)?.toLowerCase() ?? ''
}

function archiveArrays(bytes: Uint8Array) {
  const members = unzipSync(bytes)
  const arrays: Record<string, NumericArray> = {}
  for (const [name, data] of Object.entries(members)) {
    if (name.toLowerCase().endsWith('.npy')) arrays[basename(name).replace(/\.npy$/, '')] = readNPY(data)
  }
  return arrays
}

async function fileBytes(file: File) {
  return new Uint8Array(await file.arrayBuffer())
}

function requireFile(files: Map<string, File>, name: string) {
  const file = files.get(name.toLowerCase())
  if (!file) throw new Error(`数据包缺少 ${name}。请选择包含 manifest.json 和 video.mp4 的转换结果文件夹。`)
  return file
}

function buildBundle(manifest: H2OManifest, actions: H2OAction[], arrays: H2OBundle['arrays'], inspectorFiles: InspectableFile[], videoUrl: string): H2OBundle {
  const { hands } = arrays
  if (manifest.capabilities.handKeypoints3D && !hands.keypoints3d) {
    throw new Error('manifest 声明包含手部关键点，但 hands.npz 中没有 keypoints3d。')
  }
  const timelineActions: ActionSegment[] = actions.map(action => ({
    label: action.label,
    start: action.startFrame / manifest.fps,
    end: Math.min(manifest.durationSeconds, (action.endFrame + 1) / manifest.fps),
  }))
  const width = manifest.videoEncoding?.encodedWidth ?? manifest.intrinsics?.width ?? 455
  const height = manifest.videoEncoding?.encodedHeight ?? manifest.intrinsics?.height ?? 256
  const sequence: Sequence = {
    id: manifest.sequenceId, name: manifest.sequenceId, category: 'Handling', date: '',
    duration: manifest.durationSeconds, fps: manifest.fps, frames: manifest.frameCount,
    width, height, scene: 0, seed: 0, preview: '', video: videoUrl,
    actions: [...new Set(actions.filter(action => action.actionId !== 0).map(action => action.label))],
    timelineActions, source: 'h2o-bundle',
  }
  return { manifest, sequence, actions, arrays, inspectorFiles, videoUrl }
}

export async function loadH2OBundle(list: FileList): Promise<H2OBundle> {
  const selected = Array.from(list)
  const files = new Map(selected.map(file => [basename(file.webkitRelativePath || file.name), file]))
  const manifestFile = requireFile(files, 'manifest.json')
  const manifest = JSON.parse(decoder.decode(await fileBytes(manifestFile))) as H2OManifest
  if (!manifest.sequenceId || !manifest.frameCount || !manifest.fps || manifest.isSyntheticDemo) {
    throw new Error('manifest.json 不是有效的真实 H2O 转换数据包。')
  }
  const videoFile = requireFile(files, manifest.files.video || 'video.mp4')
  const actionsFile = requireFile(files, manifest.files.actions || 'actions.json')
  const actions = JSON.parse(decoder.decode(await fileBytes(actionsFile))) as H2OAction[]
  const readArchive = async (key: string) => {
    const name = manifest.files[key]
    if (!name) return {}
    const file = files.get(name.toLowerCase())
    return file ? archiveArrays(await fileBytes(file)) : {}
  }
  const [hands, camera, objects, frameLabels] = await Promise.all([
    readArchive('hands'), readArchive('camera'), readArchive('objects'), readArchive('frameLabels'),
  ])
  const videoUrl = URL.createObjectURL(videoFile)
  const inspectorFiles: InspectableFile[] = selected
    .filter(file => /\.(json|npy|npz)$/i.test(file.name))
    .map(file => ({
      name: file.name,
      source: 'local' as const,
      description: `Real H2O bundle file from ${manifest.sequenceId}.`,
      load: () => fileBytes(file),
    }))
  return buildBundle(manifest, actions, { hands, camera, objects, frameLabels }, inspectorFiles, videoUrl)
}

async function fetchBytes(url: string) {
  const response = await fetch(url)
  if (!response.ok) throw new Error(`无法读取 ${url}（${response.status}）。`)
  return new Uint8Array(await response.arrayBuffer())
}

export async function loadH2OBundleFromUrl(baseUrl: string): Promise<H2OBundle> {
  const root = baseUrl.replace(/\/$/, '')
  const manifest = JSON.parse(decoder.decode(await fetchBytes(`${root}/manifest.json`))) as H2OManifest
  if (!manifest.sequenceId || !manifest.frameCount || !manifest.fps || manifest.isSyntheticDemo) {
    throw new Error('本地数据目录中的 manifest.json 无效。')
  }
  const actionsName = manifest.files.actions || 'actions.json'
  const actions = JSON.parse(decoder.decode(await fetchBytes(`${root}/${actionsName}`))) as H2OAction[]
  const readArchive = async (key: string) => {
    const name = manifest.files[key]
    return name ? archiveArrays(await fetchBytes(`${root}/${name}`)) : {}
  }
  const [hands, camera, objects, frameLabels] = await Promise.all([
    readArchive('hands'), readArchive('camera'), readArchive('objects'), readArchive('frameLabels'),
  ])
  const names = Object.values(manifest.files).filter((name): name is string => typeof name === 'string' && /\.(json|npy|npz)$/i.test(name))
  const inspectorFiles: InspectableFile[] = names.map(name => ({
    name, source: 'local', description: `Real H2O library file from ${manifest.sequenceId}.`, load: () => fetchBytes(`${root}/${name}`),
  }))
  const videoName = manifest.files.video || 'video.mp4'
  return buildBundle(manifest, actions, { hands, camera, objects, frameLabels }, inspectorFiles, `${root}/${videoName}`)
}

export function arrayNumber(array: NumericArray, index: number) {
  return Number(array.get(index))
}

export type Vector3Tuple = [number, number, number]

export function h2oCameraPosition(bundle: H2OBundle, frame: number): Vector3Tuple {
  const matrix = bundle.arrays.camera.camera_to_world
  if (!matrix) return [0, 0, 0]
  const offset = frame * 16
  return [arrayNumber(matrix, offset + 3), arrayNumber(matrix, offset + 7), arrayNumber(matrix, offset + 11)]
}

export function h2oWorldHandPoint(bundle: H2OBundle, frame: number, hand: number, joint: number): Vector3Tuple {
  const points = bundle.arrays.hands.keypoints3d
  const matrix = bundle.arrays.camera.camera_to_world
  if (!points || !matrix) return [0, 0, 0]
  const pointOffset = ((frame * 2 + hand) * 21 + joint) * 3
  const x = arrayNumber(points, pointOffset)
  const y = arrayNumber(points, pointOffset + 1)
  const z = arrayNumber(points, pointOffset + 2)
  const offset = frame * 16
  return [
    arrayNumber(matrix, offset) * x + arrayNumber(matrix, offset + 1) * y + arrayNumber(matrix, offset + 2) * z + arrayNumber(matrix, offset + 3),
    arrayNumber(matrix, offset + 4) * x + arrayNumber(matrix, offset + 5) * y + arrayNumber(matrix, offset + 6) * z + arrayNumber(matrix, offset + 7),
    arrayNumber(matrix, offset + 8) * x + arrayNumber(matrix, offset + 9) * y + arrayNumber(matrix, offset + 10) * z + arrayNumber(matrix, offset + 11),
  ]
}
