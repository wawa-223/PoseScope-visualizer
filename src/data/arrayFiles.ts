import { unzipSync, zipSync } from 'fflate'
import { actionSegments, type Sequence } from './dataset'
import { cameraEuler, handJoints, motionPosition } from './motion'

export const fileLimit = 24 * 1024 * 1024
const textDecoder = new TextDecoder()

export interface NumericArray {
  dtype: string
  shape: number[]
  order: 'C' | 'Fortran'
  length: number
  get: (index: number) => string
}

export function readNPY(bytes: Uint8Array): NumericArray {
  if (bytes.length < 10 || bytes[0] !== 0x93 || textDecoder.decode(bytes.subarray(1, 6)) !== 'NUMPY') {
    throw new Error('Invalid NPY signature.')
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const version = bytes[6]
  if (![1, 2, 3].includes(version)) throw new Error('This NPY version is unsupported.')
  const headerStart = version === 1 ? 10 : 12
  if (bytes.length < headerStart) throw new Error('Truncated NPY header.')
  const payload = headerStart + (version === 1 ? view.getUint16(8, true) : view.getUint32(8, true))
  if (payload > bytes.length || payload - headerStart > 65536) throw new Error('The NPY header is invalid or too large.')
  const header = textDecoder.decode(bytes.subarray(headerStart, payload))
  const dtype = /['"]descr['"]\s*:\s*['"]([<>=|])([?biuf])(\d+)['"]/.exec(header)
  const dimensions = /['"]shape['"]\s*:\s*\(([\d,\s]*)\)/.exec(header)
  const order = /['"]fortran_order['"]\s*:\s*(True|False)/.exec(header)
  if (!dtype || !dimensions || !order) throw new Error('Only numeric and boolean NPY arrays with standard headers are supported.')
  const [, endianness, kind, byteSize] = dtype
  const size = Number(byteSize)
  const shape = dimensions[1].split(',').map(value => value.trim()).filter(Boolean).map(Number)
  const length = shape.reduce((product, dimension) => product * dimension, 1)
  if (shape.length > 32 || !shape.every(Number.isSafeInteger) || !Number.isSafeInteger(length) || payload + length * size > bytes.length) {
    throw new Error('The NPY shape does not match the payload.')
  }
  const little = endianness !== '>'
  const halfFloat = (offset: number) => {
    const bits = view.getUint16(offset, little)
    const sign = bits & 0x8000 ? -1 : 1
    const exponent = (bits >> 10) & 31
    const fraction = (bits & 1023) / 1024
    if (exponent === 31) return fraction ? NaN : sign * Infinity
    return sign * (exponent ? 2 ** (exponent - 15) * (1 + fraction) : 2 ** -14 * fraction)
  }
  const readers: Record<string, (offset: number) => number | bigint | boolean> = {
    '?1': offset => view.getUint8(offset) !== 0, b1: offset => view.getUint8(offset) !== 0,
    i1: offset => view.getInt8(offset), u1: offset => view.getUint8(offset),
    i2: offset => view.getInt16(offset, little), u2: offset => view.getUint16(offset, little),
    i4: offset => view.getInt32(offset, little), u4: offset => view.getUint32(offset, little),
    i8: offset => view.getBigInt64(offset, little), u8: offset => view.getBigUint64(offset, little),
    f2: halfFloat, f4: offset => view.getFloat32(offset, little), f8: offset => view.getFloat64(offset, little),
  }
  const read = readers[kind + byteSize]
  if (!read) throw new Error('Unsupported NPY dtype: ' + dtype[0])
  const fortran = order[1] === 'True'
  const strides = shape.map((_, dimension) => shape.slice(0, dimension).reduce((product, value) => product * value, 1))
  return {
    dtype: endianness + kind + byteSize, shape, order: fortran ? 'Fortran' : 'C', length,
    get(index) {
      let storageIndex = index
      if (fortran) {
        storageIndex = 0
        for (let axis = shape.length - 1; axis >= 0; axis--) {
          storageIndex += index % shape[axis] * strides[axis]
          index = Math.floor(index / shape[axis])
        }
      }
      const value = read(payload + storageIndex * size)
      return typeof value === 'number' && !Number.isInteger(value) && Number.isFinite(value) ? String(Number(value.toPrecision(6))) : String(value)
    },
  }
}

function writeFloatArray(shape: number[], values: number[]) {
  const dimensions = shape.join(', ') + (shape.length === 1 ? ',' : '')
  const header = "{'descr': '<f4', 'fortran_order': False, 'shape': (" + dimensions + "), }"
  const padding = (64 - (10 + header.length + 1) % 64) % 64
  const encoded = new TextEncoder().encode(header + ' '.repeat(padding) + '\n')
  const data = new Uint8Array(10 + encoded.length + values.length * 4)
  data.set([0x93, 78, 85, 77, 80, 89, 1, 0])
  data.set(encoded, 10)
  const view = new DataView(data.buffer)
  view.setUint16(8, encoded.length, true)
  values.forEach((value, index) => view.setFloat32(10 + encoded.length + index * 4, value, true))
  return data
}

export interface InspectableFile {
  name: string
  source: 'demo' | 'local'
  description?: string
  shapeMeaning?: string
  units?: string
  load: () => Promise<Uint8Array>
}

export type Preview =
  | { kind: 'json'; value: unknown }
  | { kind: 'npy'; array: NumericArray }
  | { kind: 'npz'; files: Record<string, Uint8Array> }

export async function inspectFile(file: InspectableFile): Promise<Preview> {
  const bytes = await file.load()
  if (bytes.length > fileLimit) throw new Error('Files larger than 24 MiB are unsupported.')
  const extension = file.name.split('.').at(-1)?.toLowerCase()
  if (extension === 'json') return { kind: 'json', value: JSON.parse(textDecoder.decode(bytes).replace(/^\uFEFF/, '')) as unknown }
  if (extension === 'npy') return { kind: 'npy', array: readNPY(bytes) }
  if (extension !== 'npz') throw new Error('Choose a .npy, .npz, or .json file.')
  let total = 0
  let count = 0
  const files = unzipSync(bytes, { filter: entry => {
    if (!entry.name.toLowerCase().endsWith('.npy')) return false
    total += entry.originalSize
    count++
    if (count > 128 || total > fileLimit) throw new Error('This NPZ exceeds the preview limit of 128 members or 24 MiB uncompressed.')
    return true
  } })
  if (!Object.keys(files).length) throw new Error('No NPY arrays were found in this archive.')
  return { kind: 'npz', files }
}

export function demoFiles(sequence: Sequence): InspectableFile[] {
  const seed = sequence.seed
  const basedOnFrames = (get: (progress: number) => number[]) =>
    Array.from({ length: sequence.frames }, (_, frame) => get(frame / sequence.frames)).flat()
  const positions = (channel: 'left' | 'right') =>
    writeFloatArray([sequence.frames, 3], basedOnFrames(progress => motionPosition(channel, progress, seed)))
  const manifest = () => new TextEncoder().encode(JSON.stringify({
    source: sequence.source, sequence_id: sequence.id, name: sequence.name, category: sequence.category,
    fps: sequence.fps, frames: sequence.frames, duration_seconds: sequence.duration, resolution: [sequence.width, sequence.height],
    annotation: { units: 'scene units', pose_encoding: 'translation_xyz + euler_xyz radians', joint_count: 21,
      provenance: 'Procedurally generated demonstration data' },
    actions: actionSegments(sequence),
  }, null, 2))
  return [
    { name: 'metadata.json', source: 'demo', description: 'Video metadata, timing, resolution, actions and data provenance.',
      shapeMeaning: 'JSON object describing the active analysis sequence.', units: 'Mixed metadata fields', load: async () => manifest() },
    { name: 'hand_keypoints.npy', source: 'demo', description: 'Procedural 3D hand joints generated for interface demonstration.',
      shapeMeaning: `${formatShape(sequence.frames, 21, 3)} = frames × 21 joints × XYZ`, units: 'Procedural scene units', load: async () => writeFloatArray([sequence.frames, 21, 3],
      basedOnFrames(progress => handJoints(.5 + .43 * Math.sin(progress * Math.PI * 4 + seed * .36)).flat())) },
    { name: 'camera_pose.npy', source: 'demo', description: 'Procedural camera translation and Euler rotation for each frame.',
      shapeMeaning: `${formatShape(sequence.frames, 6)} = frames × (XYZ position + XYZ rotation)`, units: 'Scene units and radians', load: async () => writeFloatArray([sequence.frames, 6],
      basedOnFrames(progress => [...motionPosition('camera', progress, seed), ...cameraEuler(progress, seed)])) },
    { name: 'trajectories.npz', source: 'demo', description: 'Archive containing procedural left- and right-hand XYZ trajectories.',
      shapeMeaning: `Each member is ${formatShape(sequence.frames, 3)} = frames × XYZ`, units: 'Procedural scene units', load: async () => zipSync({
      'left_hand.npy': positions('left'), 'right_hand.npy': positions('right'),
    }) },
  ]
}

function formatShape(...shape: number[]) {
  return '[' + shape.map(value => value.toLocaleString('en-US')).join(', ') + ']'
}
