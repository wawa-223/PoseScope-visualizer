import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { cameraEuler, handEdges, handJoints, motionChannels, motionColors, motionPosition, type MotionChannel } from '../data/motion'

export type SceneLayers = Record<MotionChannel | 'models' | 'grid' | 'object', boolean>

function buildHand(color: string, side: 'left' | 'right', sphere: THREE.SphereGeometry, cylinder: THREE.CylinderGeometry) {
  const group = new THREE.Group()
  const material = new THREE.MeshStandardMaterial({ color, roughness: .47, metalness: .26 })
  const wire = new THREE.MeshBasicMaterial({ color: '#d1eaff', wireframe: true, transparent: true, opacity: .19 })
  const addSurface = (geometry: THREE.BufferGeometry) => {
    const mesh = new THREE.Mesh(geometry, material)
    mesh.add(new THREE.Mesh(geometry, wire))
    group.add(mesh)
    return mesh
  }
  const palm = addSurface(sphere)
  palm.position.set(.035, .32, 0)
  palm.scale.set(.34, .39, .105)
  const joints = handJoints(0).map((_, index) => {
    const joint = addSurface(sphere)
    joint.scale.setScalar(index === 0 ? .135 : .064)
    return joint
  })
  const bones = handEdges.map(() => addSurface(cylinder))
  const up = new THREE.Vector3(0, 1, 0)
  const direction = new THREE.Vector3()
  const handedness = side === 'left' ? -1 : 1
  group.scale.set(.72 * handedness, .72, .72)
  return {
    group,
    pose(progress: number, seed: number) {
      const phase = progress * Math.PI * 2 + seed * .36
      handJoints(.5 + .43 * Math.sin(phase * 2 + handedness)).forEach((joint, index) => joints[index].position.set(...joint))
      handEdges.forEach(([from, to], index) => {
        const a = joints[from].position
        const b = joints[to].position
        if (from === 0 && to !== 1) {
          bones[index].visible = false
          return
        }
        direction.subVectors(b, a)
        const length = direction.length()
        bones[index].position.copy(a).lerp(b, .5)
        bones[index].quaternion.setFromUnitVectors(up, direction.normalize())
        bones[index].scale.set(.066, length, .066)
      })
      group.position.set(...motionPosition(side, progress, seed))
      group.rotation.set(-.33 + .25 * Math.sin(phase), -.30 * handedness + .25 * Math.cos(phase), .24 * handedness)
    },
  }
}

export default function MotionScene({ progress, seed, layers, reset }: {
  progress: number; seed: number; layers: SceneLayers; reset: number
}) {
  const container = useRef<HTMLDivElement>(null)
  const state = useRef({ progress, layers, reset })
  const [error, setError] = useState(false)
  useEffect(() => { state.current = { progress, layers, reset } }, [progress, layers, reset])
  useEffect(() => {
    const element = container.current
    if (!element) return
    let renderer: THREE.WebGLRenderer
    try { renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true }) }
    catch { setError(true); return }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
    renderer.domElement.setAttribute('aria-hidden', 'true')
    element.appendChild(renderer.domElement)
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(39, 1, .1, 70)
    camera.position.set(3.6, 2.8, 5.1)
    const controls = new OrbitControls(camera, renderer.domElement)
    controls.target.set(0, .85, -.35)
    controls.enableDamping = true
    controls.minDistance = 2.5
    controls.maxDistance = 13
    controls.update()
    controls.saveState()
    scene.add(new THREE.HemisphereLight('#d9eeff', '#2f4077', 2.55))
    const light = new THREE.DirectionalLight('#d6e8ff', 2.45)
    light.position.set(3, 5, 5)
    scene.add(light)
    const grid = new THREE.GridHelper(12, 28, '#476082', '#233453')
    scene.add(grid)

    const sphere = new THREE.SphereGeometry(1, 12, 8)
    const cylinder = new THREE.CylinderGeometry(.77, 1, 1, 10, 2)
    const left = buildHand(motionColors.left, 'left', sphere, cylinder)
    const right = buildHand(motionColors.right, 'right', sphere, cylinder)
    scene.add(left.group, right.group)
    function buildPath(channel: MotionChannel) {
      const points = Array.from({ length: 181 }, (_, i) => new THREE.Vector3(...motionPosition(channel, i / 180, seed)))
      const line = new THREE.Line(new THREE.BufferGeometry().setFromPoints(points),
        new THREE.LineBasicMaterial({ color: motionColors[channel], transparent: true, opacity: .75 }))
      const marker = new THREE.Mesh(sphere, new THREE.MeshBasicMaterial({ color: motionColors[channel] }))
      marker.scale.setScalar(.055)
      const group = new THREE.Group()
      group.add(line, marker)
      scene.add(group)
      return { group, marker }
    }
    const paths = { camera: buildPath('camera'), left: buildPath('left'), right: buildPath('right') }
    const corners = [[-.18, -.12, -.34], [.18, -.12, -.34], [.18, .12, -.34], [-.18, .12, -.34]]
    const frustumVertices = corners.flatMap((point, index) => [0, 0, 0, ...point, ...point, ...corners[(index + 1) % 4]])
    const frustumGeometry = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(frustumVertices, 3))
    const frustum = new THREE.LineSegments(frustumGeometry, new THREE.LineBasicMaterial({ color: motionColors.camera }))
    paths.camera.group.add(frustum)

    const observer = new ResizeObserver(() => {
      const { clientWidth, clientHeight } = element
      if (!clientWidth || !clientHeight) return
      camera.aspect = clientWidth / clientHeight
      camera.updateProjectionMatrix()
      renderer.setSize(clientWidth, clientHeight)
    })
    observer.observe(element)
    let lastReset = state.current.reset
    renderer.setAnimationLoop(() => {
      const view = state.current
      if (view.reset !== lastReset) { controls.reset(); lastReset = view.reset }
      grid.visible = view.layers.grid
      left.group.visible = right.group.visible = view.layers.models
      left.pose(view.progress, seed)
      right.pose(view.progress, seed)
      for (const channel of motionChannels) {
        paths[channel].group.visible = view.layers[channel]
        paths[channel].marker.position.set(...motionPosition(channel, view.progress, seed))
      }
      frustum.position.copy(paths.camera.marker.position)
      frustum.rotation.set(...cameraEuler(view.progress, seed))
      controls.update()
      renderer.render(scene, camera)
    })
    return () => {
      observer.disconnect()
      renderer.setAnimationLoop(null)
      controls.dispose()
      const geometries = new Set<THREE.BufferGeometry>()
      const materials = new Set<THREE.Material>()
      scene.traverse(node => {
        if (node instanceof THREE.Mesh || node instanceof THREE.Line) {
          geometries.add(node.geometry)
          for (const material of Array.isArray(node.material) ? node.material : [node.material]) materials.add(material)
        }
      })
      geometries.forEach(geometry => geometry.dispose())
      materials.forEach(material => material.dispose())
      renderer.dispose()
      element.removeChild(renderer.domElement)
    }
  }, [seed])
  return <div className="motion-viewport" ref={container} role="img" aria-label="Interactive synthetic 3D scene with two hands and camera and hand paths">
    {error && <div className="scene-error">WebGL is unavailable. You can still explore the motion curves below.</div>}
    <span className="video-watermark">PROCEDURAL 3D</span>
    <span className="scene-instructions">Drag to orbit · Scroll to zoom · Right drag to pan</span>
  </div>
}
