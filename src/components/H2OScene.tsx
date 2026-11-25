import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { handEdges, motionColors } from '../data/motion'
import { arrayNumber, h2oCameraPosition, h2oWorldHandPoint, type H2OBundle } from '../data/h2oBundle'
import type { SceneLayers } from './MotionScene'

function setMatrix(matrix: THREE.Matrix4, bundle: H2OBundle, frame: number, name: 'camera_to_world' | 'object_to_camera') {
  const array = name === 'camera_to_world' ? bundle.arrays.camera.camera_to_world : bundle.arrays.objects.object_to_camera
  if (!array) return matrix.identity()
  const offset = frame * 16
  matrix.set(...Array.from({ length: 16 }, (_, index) => arrayNumber(array, offset + index)) as [number, number, number, number, number, number, number, number, number, number, number, number, number, number, number, number])
  return matrix
}

function buildSkeleton(color: string, sphere: THREE.SphereGeometry, cylinder: THREE.CylinderGeometry) {
  const group = new THREE.Group()
  const jointMaterial = new THREE.MeshStandardMaterial({ color, roughness: .42, metalness: .12 })
  const boneMaterial = new THREE.MeshStandardMaterial({ color, roughness: .55, metalness: .08 })
  const joints = Array.from({ length: 21 }, () => {
    const mesh = new THREE.Mesh(sphere, jointMaterial)
    mesh.scale.setScalar(.007)
    group.add(mesh)
    return mesh
  })
  const bones = handEdges.map(() => {
    const mesh = new THREE.Mesh(cylinder, boneMaterial)
    group.add(mesh)
    return mesh
  })
  const up = new THREE.Vector3(0, 1, 0)
  const direction = new THREE.Vector3()
  return {
    group,
    update(points: THREE.Vector3[]) {
      points.forEach((point, index) => joints[index].position.copy(point))
      handEdges.forEach(([from, to], index) => {
        direction.subVectors(points[to], points[from])
        const length = direction.length()
        bones[index].position.copy(points[from]).lerp(points[to], .5)
        bones[index].quaternion.setFromUnitVectors(up, direction.normalize())
        bones[index].scale.set(.004, length, .004)
      })
    },
  }
}

export default function H2OScene({ bundle, frame, layers, reset }: {
  bundle: H2OBundle; frame: number; layers: SceneLayers; reset: number
}) {
  const container = useRef<HTMLDivElement>(null)
  const state = useRef({ frame, layers, reset })
  const [error, setError] = useState(false)
  useEffect(() => { state.current = { frame, layers, reset } }, [frame, layers, reset])
  useEffect(() => {
    const element = container.current
    if (!element) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }) }
    catch { setError(true); return }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    element.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(42, 1, .005, 100)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.enableDamping = true
    scene.add(new THREE.HemisphereLight('#d9eeff', '#253354', 2.4))
    const light = new THREE.DirectionalLight('#ffffff', 2.1)
    light.position.set(1, 2, 2)
    scene.add(light)

    const frames = bundle.sequence.frames
    const stride = Math.max(1, Math.floor(frames / 240))
    const samples = Array.from({ length: Math.ceil(frames / stride) }, (_, index) => Math.min(frames - 1, index * stride))
    const paths = {
      camera: samples.map(sample => new THREE.Vector3(...h2oCameraPosition(bundle, sample))),
      left: samples.map(sample => new THREE.Vector3(...h2oWorldHandPoint(bundle, sample, 0, 0))),
      right: samples.map(sample => new THREE.Vector3(...h2oWorldHandPoint(bundle, sample, 1, 0))),
    }
    const bounds = new THREE.Box3().setFromPoints([...paths.camera, ...paths.left, ...paths.right])
    const center = bounds.getCenter(new THREE.Vector3())
    const size = Math.max(.35, bounds.getSize(new THREE.Vector3()).length())
    camera.position.copy(center).add(new THREE.Vector3(size * 1.3, size * .9, size * 1.5))
    controls.target.copy(center)
    controls.update()
    controls.saveState()

    const grid = new THREE.GridHelper(size * 3, 24, '#44617f', '#263951')
    grid.position.set(center.x, bounds.min.y - .04, center.z)
    scene.add(grid)
    const axes = new THREE.AxesHelper(size * .22)
    axes.position.copy(center)
    scene.add(axes)

    const sphere = new THREE.SphereGeometry(1, 12, 8)
    const cylinder = new THREE.CylinderGeometry(1, 1, 1, 10)
    const left = buildSkeleton(motionColors.left, sphere, cylinder)
    const right = buildSkeleton(motionColors.right, sphere, cylinder)
    scene.add(left.group, right.group)

    const makePath = (points: THREE.Vector3[], color: string) => {
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points), new THREE.LineBasicMaterial({ color, transparent: true, opacity: .8 }))
      scene.add(line)
      return line
    }
    const pathLines = {
      camera: makePath(paths.camera, motionColors.camera),
      left: makePath(paths.left, motionColors.left),
      right: makePath(paths.right, motionColors.right),
    }

    const frustum = new THREE.CameraHelper(new THREE.PerspectiveCamera(55, 16 / 9, .025, .09))
    scene.add(frustum)
    const objectAxes = new THREE.AxesHelper(.09)
    scene.add(objectAxes)
    const objectMarker = new THREE.Mesh(new THREE.BoxGeometry(.075, .11, .045), new THREE.MeshStandardMaterial({ color: '#69d59b', wireframe: true }))
    scene.add(objectMarker)
    const cameraMatrix = new THREE.Matrix4()
    const objectMatrix = new THREE.Matrix4()
    const objectWorld = new THREE.Matrix4()
    const leftPoints = Array.from({ length: 21 }, () => new THREE.Vector3())
    const rightPoints = Array.from({ length: 21 }, () => new THREE.Vector3())

    const observer = new ResizeObserver(() => {
      if (!element.clientWidth || !element.clientHeight) return
      camera.aspect = element.clientWidth / element.clientHeight
      camera.updateProjectionMatrix()
      renderer.setSize(element.clientWidth, element.clientHeight)
    })
    observer.observe(element)
    let lastReset = state.current.reset
    renderer.setAnimationLoop(() => {
      const view = state.current
      if (view.reset !== lastReset) { controls.reset(); lastReset = view.reset }
      const current = Math.min(frames - 1, Math.max(0, view.frame))
      leftPoints.forEach((point, joint) => point.set(...h2oWorldHandPoint(bundle, current, 0, joint)))
      rightPoints.forEach((point, joint) => point.set(...h2oWorldHandPoint(bundle, current, 1, joint)))
      left.update(leftPoints)
      right.update(rightPoints)
      left.group.visible = view.layers.models
      right.group.visible = view.layers.models
      pathLines.left.visible = view.layers.left
      pathLines.right.visible = view.layers.right
      pathLines.camera.visible = view.layers.camera
      grid.visible = view.layers.grid
      axes.visible = view.layers.grid
      setMatrix(cameraMatrix, bundle, current, 'camera_to_world')
      frustum.matrixAutoUpdate = false
      frustum.matrix.copy(cameraMatrix)
      frustum.visible = view.layers.camera
      if (bundle.arrays.objects.object_to_camera) {
        setMatrix(objectMatrix, bundle, current, 'object_to_camera')
        objectWorld.multiplyMatrices(cameraMatrix, objectMatrix)
        objectAxes.matrixAutoUpdate = objectMarker.matrixAutoUpdate = false
        objectAxes.matrix.copy(objectWorld)
        objectMarker.matrix.copy(objectWorld)
      }
      objectAxes.visible = objectMarker.visible = view.layers.object
      controls.update()
      renderer.render(scene, camera)
    })
    return () => {
      observer.disconnect()
      renderer.setAnimationLoop(null)
      controls.dispose()
      scene.traverse(node => {
        if (node instanceof THREE.Mesh || node instanceof THREE.Line) {
          node.geometry.dispose()
          const materials = Array.isArray(node.material) ? node.material : [node.material]
          materials.forEach(material => material.dispose())
        }
      })
      renderer.dispose()
      element.removeChild(renderer.domElement)
    }
  }, [bundle])
  return <div className="motion-viewport" ref={container} role="img" aria-label="Interactive real H2O 3D hand, camera and object trajectories">
    {error && <div className="scene-error">WebGL is unavailable.</div>}
    <span className="video-watermark real-chip">REAL H2O 3D</span>
    <span className="scene-instructions">Drag to orbit · Scroll to zoom · Axes: XYZ</span>
  </div>
}
