import './style.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls'
import GUI from 'lil-gui'

// Scene setup
const scene = new THREE.Scene()
scene.background = new THREE.Color(0xffffff)

// Camera setup
const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
)
camera.position.set(0, 2, 5)

// Renderer setup
const renderer = new THREE.WebGLRenderer({ antialias: true })
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setPixelRatio(window.devicePixelRatio)
document.querySelector('#app').appendChild(renderer.domElement)

// Orbit controls
const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
controls.dampingFactor = 0.05

// Create subdivided plane with wireframe
const planeGeometry = new THREE.PlaneGeometry(5, 5, 20, 20)
const planeMaterial = new THREE.MeshBasicMaterial({
  color: 0x000000,
  wireframe: true
})
const plane = new THREE.Mesh(planeGeometry, planeMaterial)
plane.rotation.x = -Math.PI / 2 // Rotate to lay flat
scene.add(plane)

// Gerstner wave parameters
const waveParams = {
  scale: 0.15,
  steepness: 0.5,
  speed: 0.2,
  alignment: 0.5,
  direction: 0,
  waveCount: 4
}

// Define multiple wave components with varying properties
// These define the maximum spread when alignment = 0
const waves = [
  { amplitude: 0.3, wavelength: 2.0, directionOffset: 0 },
  { amplitude: 0.25, wavelength: 1.5, directionOffset: 90 },
  { amplitude: 0.2, wavelength: 1.2, directionOffset: 180 },
  { amplitude: 0.15, wavelength: 1.0, directionOffset: 270 },
  { amplitude: 0.12, wavelength: 0.8, directionOffset: 45 },
  { amplitude: 0.1, wavelength: 0.6, directionOffset: 135 },
  { amplitude: 0.08, wavelength: 0.5, directionOffset: 225 },
  { amplitude: 0.06, wavelength: 0.4, directionOffset: 315 }
]

// GUI controls
const gui = new GUI()
gui.add(waveParams, 'scale', 0, 1, 0.01).name('Wave Scale')
gui.add(waveParams, 'steepness', 0, 1, 0.01).name('Choppiness')
gui.add(waveParams, 'speed', 0, 3, 0.1).name('Speed')
gui.add(waveParams, 'alignment', 0, 1, 0.01).name('Alignment')
gui.add(waveParams, 'direction', 0, 360, 1).name('Direction (°)')
gui.add(waveParams, 'waveCount', 1, 8, 1).name('Wave Count')

// Store original vertex positions
const positionAttribute = planeGeometry.attributes.position
const originalPositions = new Float32Array(positionAttribute.array)

// Gerstner wave function
function gerstnerWave(x, z, waveData, time, globalDirection, globalAlignment, globalScale, globalSteepness, activeWaveCount) {
  const g = 9.8 // gravity
  const { amplitude, wavelength, directionOffset } = waveData

  // Scale amplitude by global scale
  const A = amplitude * globalScale

  // Calculate wave number (k = 2π/λ)
  const k = (2 * Math.PI) / wavelength

  // Calculate phase speed (c = √(g/k))
  const c = Math.sqrt(g / k)

  // Calculate direction vector with alignment control
  // alignment = 1: all waves same direction (offset scaled to 0)
  // alignment = 0: waves maximally spread (full offset)
  const spreadOffset = directionOffset * (1 - globalAlignment)
  const angle = (globalDirection + spreadOffset) * Math.PI / 180
  const Dx = Math.cos(angle)
  const Dz = Math.sin(angle)

  // Calculate phase (φ = k(D·[x,z] - ct))
  const phase = k * (Dx * x + Dz * z - c * time)

  // Calculate steepness (Q) - constrained to prevent loops
  const Q = globalSteepness / (k * A * activeWaveCount)

  // Gerstner wave displacement
  return {
    x: Q * A * Dx * Math.cos(phase),
    y: A * Math.sin(phase),
    z: Q * A * Dz * Math.cos(phase)
  }
}

// Handle window resize
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})

// Animation loop
let time = 0
function animate() {
  requestAnimationFrame(animate)

  time += 0.016 * waveParams.speed

  // Update wave vertices using Gerstner waves
  const activeWaveCount = Math.floor(waveParams.waveCount)

  for (let i = 0; i < positionAttribute.count; i++) {
    const origX = originalPositions[i * 3]
    const origZ = originalPositions[i * 3 + 1]

    // Accumulate displacement from all wave components
    let totalX = 0
    let totalY = 0
    let totalZ = 0

    // Only use the specified number of waves
    for (let w = 0; w < activeWaveCount; w++) {
      const displacement = gerstnerWave(
        origX,
        origZ,
        waves[w],
        time,
        waveParams.direction,
        waveParams.alignment,
        waveParams.scale,
        waveParams.steepness,
        activeWaveCount
      )

      totalX += displacement.x
      totalY += displacement.y
      totalZ += displacement.z
    }

    // Apply the accumulated displacement
    // Note: plane is rotated, so we need to map Gerstner Y to Three.js Z (up)
    positionAttribute.setX(i, origX + totalX)
    positionAttribute.setY(i, origZ + totalZ)
    positionAttribute.setZ(i, totalY) // Height displacement
  }

  positionAttribute.needsUpdate = true

  controls.update()
  renderer.render(scene, camera)
}

animate()
