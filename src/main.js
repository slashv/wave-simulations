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

// Wave parameters
const waveParams = {
  amplitude: 0.5,
  frequency: 1.0
}

// GUI controls
const gui = new GUI()
gui.add(waveParams, 'amplitude', 0, 2, 0.01).name('Wave Height')
gui.add(waveParams, 'frequency', 0.1, 5, 0.1).name('Wave Frequency')

// Store original vertex positions
const positionAttribute = planeGeometry.attributes.position
const originalPositions = new Float32Array(positionAttribute.array)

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

  time += 0.01

  // Update wave vertices
  for (let i = 0; i < positionAttribute.count; i++) {
    const x = originalPositions[i * 3]
    const y = originalPositions[i * 3 + 1]

    // Apply sine wave based on position and time
    const wave = Math.sin(x * waveParams.frequency + time) *
                 Math.sin(y * waveParams.frequency + time) *
                 waveParams.amplitude

    positionAttribute.setZ(i, wave)
  }

  positionAttribute.needsUpdate = true

  controls.update()
  renderer.render(scene, camera)
}

animate()
