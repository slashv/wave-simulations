import './style.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls'
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader'
import GUI from 'lil-gui'

// Scene setup
const scene = new THREE.Scene()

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
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.5
renderer.outputColorSpace = THREE.SRGBColorSpace
document.querySelector('#app').appendChild(renderer.domElement)

// Orbit controls
const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
controls.dampingFactor = 0.05

// Plane settings
const planeSettings = {
  width: 5,
  height: 5,
  segmentsX: 100,
  segmentsY: 100,
  wireframe: false
}

let planeGeometry = null
let plane = null
const planeMaterial = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  metalness: 0.9,
  roughness: 0.1,
  envMapIntensity: 1.0
})

let originalPositions = null

function createPlane() {
  // Remove existing plane
  if (plane) {
    scene.remove(plane)
  }
  if (planeGeometry) {
    planeGeometry.dispose()
  }

  // Create new plane with current settings
  planeGeometry = new THREE.PlaneGeometry(
    planeSettings.width,
    planeSettings.height,
    planeSettings.segmentsX,
    planeSettings.segmentsY
  )

  // Store original vertex positions
  const positionAttribute = planeGeometry.attributes.position
  originalPositions = new Float32Array(positionAttribute.array)

  plane = new THREE.Mesh(planeGeometry, planeMaterial)
  plane.rotation.x = -Math.PI / 2 // Rotate to lay flat
  scene.add(plane)
}

createPlane()

// HDRI settings
const hdriSettings = {
  showBackground: false,
  backgroundColor: '#ffffff',
  rotationX: 0,
  rotationY: 0,
  rotationZ: 0
}

let hdriTexture = null
let hdriSphere = null
let envSphere = null
let envScene = null
let cubeCamera = null
let pmremGenerator = null

// Function to update HDRI rotation
function updateHDRIRotation() {
  if (!hdriSphere) return

  hdriSphere.rotation.x = hdriSettings.rotationX * Math.PI / 180
  hdriSphere.rotation.y = hdriSettings.rotationY * Math.PI / 180
  hdriSphere.rotation.z = hdriSettings.rotationZ * Math.PI / 180

  // Also rotate the environment sphere
  if (envSphere) {
    envSphere.rotation.x = hdriSettings.rotationX * Math.PI / 180
    envSphere.rotation.y = hdriSettings.rotationY * Math.PI / 180
    envSphere.rotation.z = hdriSettings.rotationZ * Math.PI / 180

    // Render environment to cube camera
    if (cubeCamera && pmremGenerator) {
      cubeCamera.update(renderer, envScene)
      const renderTarget = pmremGenerator.fromCubemap(cubeCamera.renderTarget.texture)
      scene.environment = renderTarget.texture
    }
  }
}

// Setup PMREM Generator for environment
pmremGenerator = new THREE.PMREMGenerator(renderer)
pmremGenerator.compileEquirectangularShader()

// Load HDRI environment
const exrLoader = new EXRLoader()
exrLoader.load(
  '/hdri.exr',
  (texture) => {
    console.log('HDRI loaded successfully', texture)

    hdriTexture = texture

    // Create background sphere for visual HDRI display
    const sphereGeometry = new THREE.SphereGeometry(500, 60, 40)
    sphereGeometry.scale(-1, 1, 1) // Flip inside out

    // Clone texture for background display
    const bgTexture = texture.clone()
    bgTexture.mapping = THREE.UVMapping
    bgTexture.needsUpdate = true

    const sphereMaterial = new THREE.MeshBasicMaterial({
      map: bgTexture,
      side: THREE.FrontSide,
      toneMapped: false
    })

    hdriSphere = new THREE.Mesh(sphereGeometry, sphereMaterial)
    hdriSphere.visible = hdriSettings.showBackground
    scene.add(hdriSphere)

    // Create separate environment scene with sphere for reflections
    envScene = new THREE.Scene()

    const envSphereGeometry = new THREE.SphereGeometry(100, 60, 40)
    envSphereGeometry.scale(-1, 1, 1)

    const envTexture = texture.clone()
    envTexture.mapping = THREE.UVMapping
    envTexture.needsUpdate = true

    const envSphereMaterial = new THREE.MeshBasicMaterial({
      map: envTexture,
      side: THREE.FrontSide
    })

    envSphere = new THREE.Mesh(envSphereGeometry, envSphereMaterial)
    envScene.add(envSphere)

    // Create cube camera for environment
    cubeCamera = new THREE.CubeCamera(0.1, 1000, new THREE.WebGLCubeRenderTarget(512))
    cubeCamera.update(renderer, envScene)

    // Generate environment map from cube camera
    const renderTarget = pmremGenerator.fromCubemap(cubeCamera.renderTarget.texture)
    scene.environment = renderTarget.texture

    // Set initial background
    if (!hdriSettings.showBackground) {
      scene.background = new THREE.Color(hdriSettings.backgroundColor)
    }

    updateHDRIRotation()
  },
  (progress) => {
    // console.log('Loading HDRI:', (progress.loaded / progress.total * 100).toFixed(2) + '%')
  },
  (error) => {
    console.error('Error loading HDRI:', error)
  }
)

// Gerstner wave parameters
const waveParams = {
  scale: 0.15,
  steepness: 0.5,
  speed: 0.2,
  alignment: 0.5,
  direction: 0,
  waveCount: 8,
  seed: 1
}

// Seeded random number generator (using Mulberry32)
function seededRandom(seed) {
  return function() {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Generate waves based on seed
let waves = []

function generateWaves(seed) {
  const random = seededRandom(seed)
  const newWaves = []

  // Base wavelengths for different wave scales
  const baseWavelengths = [2.0, 1.5, 1.2, 1.0, 0.8, 0.6, 0.5, 0.4]
  const baseAmplitudes = [0.3, 0.25, 0.2, 0.15, 0.12, 0.1, 0.08, 0.06]

  for (let i = 0; i < 8; i++) {
    // Randomize direction: spread around cardinal directions with variation
    const baseDirection = i * 45  // Start with evenly distributed
    const directionSpread = 30    // ±30 degrees variation
    const directionOffset = baseDirection + (random() * 2 - 1) * directionSpread

    // Randomize wavelength: ±30% variation
    const wavelengthVariation = 0.3
    const wavelength = baseWavelengths[i] * (1 + (random() * 2 - 1) * wavelengthVariation)

    // Randomize amplitude: ±20% variation
    const amplitudeVariation = 0.2
    const amplitude = baseAmplitudes[i] * (1 + (random() * 2 - 1) * amplitudeVariation)

    // Random phase offset (0 to 2π) - MOST IMPORTANT for breaking uniformity
    const phaseOffset = random() * Math.PI * 2

    newWaves.push({
      amplitude,
      wavelength,
      directionOffset,
      phaseOffset
    })
  }

  waves = newWaves
}

// Initialize waves with default seed
generateWaves(waveParams.seed)

// Camera viewpoints
let viewpoints = []
let isAnimatingCamera = false

// Default settings for reset
const defaults = {
  waveParams: { ...waveParams },
  planeSettings: { ...planeSettings },
  hdriSettings: { ...hdriSettings },
  materialProps: {
    metalness: planeMaterial.metalness,
    roughness: planeMaterial.roughness,
    envMapIntensity: planeMaterial.envMapIntensity
  },
  exposure: renderer.toneMappingExposure
}

// Smooth camera animation
function animateCameraToViewpoint(targetPos, targetLookAt, targetQuat, duration = 1000) {
  if (isAnimatingCamera) return

  isAnimatingCamera = true

  // Disable controls during animation to prevent interference
  controls.enabled = false

  // Store starting state - IMPORTANT: Clone/copy, don't reference!
  const startPos = camera.position.clone()
  const startLookAt = controls.target.clone()
  const startQuat = camera.quaternion.clone()

  const startTime = Date.now()

  function animate() {
    const elapsed = Date.now() - startTime
    const t = Math.min(elapsed / duration, 1)

    // Easing function (ease in-out)
    const eased = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t

    // Interpolate position
    camera.position.lerpVectors(startPos, targetPos, eased)

    // Interpolate target
    controls.target.lerpVectors(startLookAt, targetLookAt, eased)

    // Interpolate rotation using quaternion slerp
    // This is the key - slerp handles rotation smoothly including roll
    camera.quaternion.slerpQuaternions(startQuat, targetQuat, eased)

    if (t < 1) {
      requestAnimationFrame(animate)
    } else {
      // Re-enable controls and update to sync internal state
      controls.enabled = true
      controls.update()
      isAnimatingCamera = false
    }
  }

  animate()
}

// Save viewpoint
function saveViewpoint() {
  const name = `View (${camera.position.x.toFixed(1)}, ${camera.position.y.toFixed(1)}, ${camera.position.z.toFixed(1)})`

  const viewpoint = {
    id: Date.now(),
    name,
    position: {
      x: camera.position.x,
      y: camera.position.y,
      z: camera.position.z
    },
    target: {
      x: controls.target.x,
      y: controls.target.y,
      z: controls.target.z
    },
    quaternion: {
      x: camera.quaternion.x,
      y: camera.quaternion.y,
      z: camera.quaternion.z,
      w: camera.quaternion.w
    }
  }

  viewpoints.push(viewpoint)
  saveSettings()
  updateViewpointsUI()
}

// Delete viewpoint
function deleteViewpoint(id) {
  viewpoints = viewpoints.filter(v => v.id !== id)
  saveSettings()
  updateViewpointsUI()
}

// Go to viewpoint
function goToViewpoint(id) {
  const viewpoint = viewpoints.find(v => v.id === id)
  if (!viewpoint) return

  const targetPos = new THREE.Vector3(
    viewpoint.position.x,
    viewpoint.position.y,
    viewpoint.position.z
  )
  const targetLookAt = new THREE.Vector3(
    viewpoint.target.x,
    viewpoint.target.y,
    viewpoint.target.z
  )
  const targetQuat = new THREE.Quaternion(
    viewpoint.quaternion.x,
    viewpoint.quaternion.y,
    viewpoint.quaternion.z,
    viewpoint.quaternion.w
  )

  animateCameraToViewpoint(targetPos, targetLookAt, targetQuat)
}

// Rename viewpoint
function renameViewpoint(id) {
  const viewpoint = viewpoints.find(v => v.id === id)
  if (!viewpoint) return

  const newName = prompt('Enter new name:', viewpoint.name)
  if (newName && newName.trim()) {
    viewpoint.name = newName.trim()
    saveSettings()
    updateViewpointsUI()
  }
}

// Load settings from localStorage
function loadSettings() {
  const saved = localStorage.getItem('three-waves-settings')
  if (saved) {
    try {
      const settings = JSON.parse(saved)

      // Apply wave params
      if (settings.waveParams) {
        Object.assign(waveParams, settings.waveParams)
        generateWaves(waveParams.seed)
      }

      // Apply plane settings
      if (settings.planeSettings) {
        Object.assign(planeSettings, settings.planeSettings)
        createPlane()
        if (planeSettings.wireframe) {
          planeMaterial.wireframe = true
          planeMaterial.color.setHex(0x000000)
        }
      }

      // Apply HDRI settings
      if (settings.hdriSettings) {
        Object.assign(hdriSettings, settings.hdriSettings)
      }

      // Apply material properties
      if (settings.materialProps) {
        if (settings.materialProps.metalness !== undefined) {
          planeMaterial.metalness = settings.materialProps.metalness
        }
        if (settings.materialProps.roughness !== undefined) {
          planeMaterial.roughness = settings.materialProps.roughness
        }
        if (settings.materialProps.envMapIntensity !== undefined) {
          planeMaterial.envMapIntensity = settings.materialProps.envMapIntensity
        }
      }

      // Apply exposure
      if (settings.exposure !== undefined) {
        renderer.toneMappingExposure = settings.exposure
      }

      // Load viewpoints
      if (settings.viewpoints) {
        viewpoints = settings.viewpoints
      }
    } catch (e) {
      console.error('Failed to load settings:', e)
    }
  }
}

// Save settings to localStorage
function saveSettings() {
  const settings = {
    waveParams: { ...waveParams },
    planeSettings: { ...planeSettings },
    hdriSettings: { ...hdriSettings },
    materialProps: {
      metalness: planeMaterial.metalness,
      roughness: planeMaterial.roughness,
      envMapIntensity: planeMaterial.envMapIntensity
    },
    exposure: renderer.toneMappingExposure,
    viewpoints: viewpoints
  }
  localStorage.setItem('three-waves-settings', JSON.stringify(settings))
}

// Reset to defaults
function resetToDefaults() {
  // Reset wave params
  Object.assign(waveParams, defaults.waveParams)
  generateWaves(waveParams.seed)

  // Reset plane settings
  Object.assign(planeSettings, defaults.planeSettings)
  createPlane()
  planeMaterial.wireframe = defaults.planeSettings.wireframe
  planeMaterial.color.setHex(0xffffff)

  // Reset HDRI settings
  Object.assign(hdriSettings, defaults.hdriSettings)
  updateHDRIRotation()
  if (hdriSphere) {
    hdriSphere.visible = hdriSettings.showBackground
    scene.background = hdriSettings.showBackground ? null : new THREE.Color(hdriSettings.backgroundColor)
  }

  // Reset material properties
  planeMaterial.metalness = defaults.materialProps.metalness
  planeMaterial.roughness = defaults.materialProps.roughness
  planeMaterial.envMapIntensity = defaults.materialProps.envMapIntensity

  // Reset exposure
  renderer.toneMappingExposure = defaults.exposure

  // Update GUI
  gui.controllersRecursive().forEach(c => c.updateDisplay())

  // Save reset state
  saveSettings()
}

// Load settings on startup
loadSettings()

// GUI controls
const gui = new GUI()

const waveFolder = gui.addFolder('Wave Properties')
waveFolder.add(waveParams, 'scale', 0, 1, 0.01).name('Wave Scale').onChange(saveSettings)
waveFolder.add(waveParams, 'steepness', 0, 1, 0.01).name('Choppiness').onChange(saveSettings)
waveFolder.add(waveParams, 'speed', 0, 3, 0.1).name('Speed').onChange(saveSettings)
waveFolder.add(waveParams, 'alignment', 0, 1, 0.01).name('Alignment').onChange(saveSettings)
waveFolder.add(waveParams, 'direction', 0, 360, 1).name('Direction (°)').onChange(saveSettings)
waveFolder.add(waveParams, 'waveCount', 1, 8, 1).name('Wave Count').onChange(saveSettings)
waveFolder.add(waveParams, 'seed', 1, 10000, 1).name('Seed').onChange((value) => {
  generateWaves(value)
  saveSettings()
})
waveFolder.open()

const materialFolder = gui.addFolder('Material Properties')
materialFolder.add(planeMaterial, 'metalness', 0, 1, 0.01).name('Metalness').onChange(saveSettings)
materialFolder.add(planeMaterial, 'roughness', 0, 1, 0.01).name('Roughness').onChange(saveSettings)
materialFolder.add(planeMaterial, 'envMapIntensity', 0, 3, 0.1).name('Env Map Intensity').onChange(saveSettings)
materialFolder.open()

const planeFolder = gui.addFolder('Plane Settings')
planeFolder.add(planeSettings, 'width', 1, 50, 1).name('Width').onChange(() => {
  createPlane()
  saveSettings()
})
planeFolder.add(planeSettings, 'height', 1, 50, 1).name('Height').onChange(() => {
  createPlane()
  saveSettings()
})
planeFolder.add(planeSettings, 'segmentsX', 10, 200, 10).name('Segments X').onChange(() => {
  createPlane()
  saveSettings()
})
planeFolder.add(planeSettings, 'segmentsY', 10, 200, 10).name('Segments Y').onChange(() => {
  createPlane()
  saveSettings()
})
planeFolder.add(planeSettings, 'wireframe').name('Wireframe').onChange((value) => {
  planeMaterial.wireframe = value
  // Set color to black in wireframe mode for better visibility
  if (value) {
    planeMaterial.color.setHex(0x000000)
  } else {
    planeMaterial.color.setHex(0xffffff)
  }
  saveSettings()
})
planeFolder.open()

const environmentFolder = gui.addFolder('Environment')
environmentFolder.add(hdriSettings, 'showBackground').name('Show HDRI Background').onChange((value) => {
  if (hdriSphere) {
    hdriSphere.visible = value
    scene.background = value ? null : new THREE.Color(hdriSettings.backgroundColor)
  }
  saveSettings()
})
environmentFolder.addColor(hdriSettings, 'backgroundColor').name('Background Color').onChange((value) => {
  if (!hdriSettings.showBackground) {
    scene.background = new THREE.Color(value)
  }
  saveSettings()
})
environmentFolder.add(renderer, 'toneMappingExposure', 0, 5, 0.1).name('Exposure').onChange(saveSettings)
environmentFolder.add(hdriSettings, 'rotationX', -180, 180, 1).name('Rotation X (Pitch)').onChange(() => {
  updateHDRIRotation()
  saveSettings()
})
environmentFolder.add(hdriSettings, 'rotationY', -180, 180, 1).name('Rotation Y (Yaw)').onChange(() => {
  updateHDRIRotation()
  saveSettings()
})
environmentFolder.add(hdriSettings, 'rotationZ', -180, 180, 1).name('Rotation Z (Roll)').onChange(() => {
  updateHDRIRotation()
  saveSettings()
})
environmentFolder.open()

// Add reset button
gui.add({ reset: resetToDefaults }, 'reset').name('Reset to Defaults')

// Camera viewpoints folder
const viewpointsFolder = gui.addFolder('Camera Viewpoints')
viewpointsFolder.add({ save: saveViewpoint }, 'save').name('💾 Save Current View')

let viewpointControllers = []

function updateViewpointsUI() {
  // Remove existing viewpoint controllers
  viewpointControllers.forEach(controller => {
    controller.destroy()
  })
  viewpointControllers = []

  // Add controller for each viewpoint
  viewpoints.forEach(viewpoint => {
    const viewpointObj = {
      go: () => goToViewpoint(viewpoint.id),
      rename: () => renameViewpoint(viewpoint.id),
      delete: () => deleteViewpoint(viewpoint.id)
    }

    // Add go to viewpoint button
    const goController = viewpointsFolder.add(viewpointObj, 'go').name(`📍 ${viewpoint.name}`)
    viewpointControllers.push(goController)

    // Add rename button
    const renameController = viewpointsFolder.add(viewpointObj, 'rename').name(`  ✏️ Rename`)
    viewpointControllers.push(renameController)

    // Add delete button
    const deleteController = viewpointsFolder.add(viewpointObj, 'delete').name(`  🗑️ Delete`)
    viewpointControllers.push(deleteController)
  })
}

// Initialize viewpoints UI
updateViewpointsUI()
viewpointsFolder.open()

// Gerstner wave function
function gerstnerWave(x, z, waveData, time, globalDirection, globalAlignment, globalScale, globalSteepness, activeWaveCount) {
  const g = 9.8 // gravity
  const { amplitude, wavelength, directionOffset, phaseOffset } = waveData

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

  // Calculate phase (φ = k(D·[x,z] - ct) + phaseOffset)
  // The phaseOffset breaks uniformity by making each wave start at a different point
  const phase = k * (Dx * x + Dz * z - c * time) + phaseOffset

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
  if (planeGeometry && originalPositions) {
    const positionAttribute = planeGeometry.attributes.position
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
    planeGeometry.computeVertexNormals() // Recalculate normals for proper lighting/reflections
  }

  controls.update()
  renderer.render(scene, camera)
}

animate()
