import './style.css'
import * as THREE from 'three'
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls'
import { EXRLoader } from 'three/examples/jsm/loaders/EXRLoader'
import { WebGLPathTracer } from 'three-gpu-pathtracer'
import { MeshBVHHelper } from 'three-mesh-bvh'
import GUI from 'lil-gui'

// Scene setup
const scene = new THREE.Scene()
scene.background = new THREE.Color(0x111111)

// Camera setup
const camera = new THREE.PerspectiveCamera(
  75,
  window.innerWidth / window.innerHeight,
  0.1,
  1000
)
camera.position.set(0, 2, 5)

// Renderer setup
const renderer = new THREE.WebGLRenderer({ antialias: false })
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.setPixelRatio(window.devicePixelRatio)
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.5
renderer.outputColorSpace = THREE.SRGBColorSpace
document.querySelector('#app').appendChild(renderer.domElement)

// Path tracer setup
const pathTracer = new WebGLPathTracer(renderer)
pathTracer.renderToCanvas = true // Render directly to canvas
pathTracer.tiles.set(2, 2) // Reduce tiles for better responsiveness
pathTracer.bounces = 5 // Number of light bounces
pathTracer.renderDelay = 50 // Reduce delay for more responsive updates
pathTracer.minSamples = 1 // Show samples immediately
pathTracer.fadeDuration = 250 // Quick fade-in
// Note: setScene() will be called after plane is created

// Path tracer settings
const ptSettings = {
  enabled: true,
  samples: 1, // Samples per frame
  bounces: 5,
  filterGlossyFactor: 0.5,
  pause: false,
  reset: () => {
    pathTracer.reset()
  }
}

// Orbit controls
const controls = new OrbitControls(camera, renderer.domElement)
controls.enableDamping = true
controls.dampingFactor = 0.05
controls.addEventListener('change', () => {
  if (ptSettings.enabled && !ptSettings.pause) {
    pathTracer.reset()
  }
})

// Plane settings
const planeSettings = {
  width: 5,
  height: 5,
  segmentsX: 100,
  segmentsY: 100
}

let planeGeometry = null
let plane = null
const planeMaterial = new THREE.MeshPhysicalMaterial({
  color: 0xffffff,
  metalness: 0.9,
  roughness: 0.1,
  envMapIntensity: 1.0,
  clearcoat: 0.5,
  clearcoatRoughness: 0.1,
  transmission: 0,
  ior: 1.33, // Index of refraction for water
  thickness: 0.5
})

let originalPositions = null
let needsBVHRebuild = false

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

  // Rebuild path tracer BVH when geometry changes
  pathTracer.setScene(scene, camera)
}

createPlane()

// HDRI settings
const hdriSettings = {
  showBackground: true,
  backgroundColor: '#111111',
  rotationY: 0,
  intensity: 1.0
}

let hdriTexture = null

// Function to update HDRI rotation
function updateHDRIRotation() {
  if (hdriTexture && scene.environment) {
    scene.environment.mapping = THREE.EquirectangularReflectionMapping
    // Note: HDRI rotation in path tracer requires scene rebuild
    pathTracer.reset()
  }
}

// Load HDRI environment
const exrLoader = new EXRLoader()
exrLoader.load(
  '/hdri.exr',
  (texture) => {
    console.log('HDRI loaded successfully')

    hdriTexture = texture
    hdriTexture.mapping = THREE.EquirectangularReflectionMapping

    // Set environment for path tracer
    scene.environment = hdriTexture
    scene.background = hdriSettings.showBackground ? hdriTexture : new THREE.Color(hdriSettings.backgroundColor)

    updateHDRIRotation()
    pathTracer.reset()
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
  seed: 1,
  paused: true // Start paused to allow path tracer to converge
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
    clearcoat: planeMaterial.clearcoat,
    clearcoatRoughness: planeMaterial.clearcoatRoughness
  },
  exposure: renderer.toneMappingExposure,
  ptSettings: { ...ptSettings }
}

// Smooth camera animation
function animateCameraToViewpoint(targetPos, targetLookAt, targetQuat, duration = 1000) {
  if (isAnimatingCamera) return

  isAnimatingCamera = true
  controls.enabled = false

  const startPos = camera.position.clone()
  const startLookAt = controls.target.clone()
  const startQuat = camera.quaternion.clone()

  const startTime = Date.now()

  function animate() {
    const elapsed = Date.now() - startTime
    const t = Math.min(elapsed / duration, 1)

    // Easing function (ease in-out)
    const eased = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t

    camera.position.lerpVectors(startPos, targetPos, eased)
    controls.target.lerpVectors(startLookAt, targetLookAt, eased)
    camera.quaternion.slerpQuaternions(startQuat, targetQuat, eased)

    pathTracer.reset()

    if (t < 1) {
      requestAnimationFrame(animate)
    } else {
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
  const saved = localStorage.getItem('three-waves-pathtracer-settings')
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
        if (settings.materialProps.clearcoat !== undefined) {
          planeMaterial.clearcoat = settings.materialProps.clearcoat
        }
        if (settings.materialProps.clearcoatRoughness !== undefined) {
          planeMaterial.clearcoatRoughness = settings.materialProps.clearcoatRoughness
        }
      }

      // Apply exposure
      if (settings.exposure !== undefined) {
        renderer.toneMappingExposure = settings.exposure
      }

      // Apply path tracer settings
      if (settings.ptSettings) {
        Object.assign(ptSettings, settings.ptSettings)
        pathTracer.bounces = ptSettings.bounces
        pathTracer.filterGlossyFactor = ptSettings.filterGlossyFactor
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
      clearcoat: planeMaterial.clearcoat,
      clearcoatRoughness: planeMaterial.clearcoatRoughness
    },
    exposure: renderer.toneMappingExposure,
    ptSettings: {
      bounces: ptSettings.bounces,
      filterGlossyFactor: ptSettings.filterGlossyFactor,
      enabled: ptSettings.enabled
    },
    viewpoints: viewpoints
  }
  localStorage.setItem('three-waves-pathtracer-settings', JSON.stringify(settings))
}

// Reset to defaults
function resetToDefaults() {
  // Reset wave params
  Object.assign(waveParams, defaults.waveParams)
  generateWaves(waveParams.seed)

  // Reset plane settings
  Object.assign(planeSettings, defaults.planeSettings)
  createPlane()

  // Reset HDRI settings
  Object.assign(hdriSettings, defaults.hdriSettings)
  updateHDRIRotation()

  // Reset material properties
  planeMaterial.metalness = defaults.materialProps.metalness
  planeMaterial.roughness = defaults.materialProps.roughness
  planeMaterial.clearcoat = defaults.materialProps.clearcoat
  planeMaterial.clearcoatRoughness = defaults.materialProps.clearcoatRoughness

  // Reset exposure
  renderer.toneMappingExposure = defaults.exposure

  // Reset path tracer settings
  Object.assign(ptSettings, defaults.ptSettings)
  pathTracer.bounces = ptSettings.bounces

  // Update GUI
  gui.controllersRecursive().forEach(c => c.updateDisplay())

  // Save reset state
  saveSettings()

  pathTracer.reset()
}

// Load settings on startup
loadSettings()

// GUI controls
const gui = new GUI()

// Path Tracer folder
const ptFolder = gui.addFolder('Path Tracer')
ptFolder.add(ptSettings, 'enabled').name('Enable Path Tracing').onChange((value) => {
  if (value) {
    pathTracer.reset()
  }
  saveSettings()
})
ptFolder.add(ptSettings, 'pause').name('Pause Accumulation').onChange((value) => {
  if (!value) {
    pathTracer.reset()
  }
})
ptFolder.add(ptSettings, 'bounces', 1, 20, 1).name('Light Bounces').onChange((value) => {
  pathTracer.bounces = value
  pathTracer.reset()
  saveSettings()
})
ptFolder.add(ptSettings, 'filterGlossyFactor', 0, 1, 0.05).name('Glossy Filter').onChange((value) => {
  pathTracer.filterGlossyFactor = value
  pathTracer.reset()
  saveSettings()
})
ptFolder.add(ptSettings, 'reset').name('🔄 Reset Samples')
ptFolder.open()

const waveFolder = gui.addFolder('Wave Properties')
waveFolder.add(waveParams, 'paused').name('⏸️ Pause Animation (for convergence)').onChange((value) => {
  if (!value) {
    // Animation resumed - reset path tracer as geometry will change
    pathTracer.reset()
  }
  saveSettings()
})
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
materialFolder.add(planeMaterial, 'metalness', 0, 1, 0.01).name('Metalness').onChange(() => {
  pathTracer.updateMaterials()
  saveSettings()
})
materialFolder.add(planeMaterial, 'roughness', 0, 1, 0.01).name('Roughness').onChange(() => {
  pathTracer.updateMaterials()
  saveSettings()
})
materialFolder.add(planeMaterial, 'clearcoat', 0, 1, 0.01).name('Clearcoat').onChange(() => {
  pathTracer.updateMaterials()
  saveSettings()
})
materialFolder.add(planeMaterial, 'clearcoatRoughness', 0, 1, 0.01).name('Clearcoat Roughness').onChange(() => {
  pathTracer.updateMaterials()
  saveSettings()
})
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

const environmentFolder = gui.addFolder('Environment')
environmentFolder.add(hdriSettings, 'showBackground').name('Show HDRI Background').onChange((value) => {
  scene.background = value ? hdriTexture : new THREE.Color(hdriSettings.backgroundColor)
  pathTracer.updateEnvironment()
  saveSettings()
})
environmentFolder.addColor(hdriSettings, 'backgroundColor').name('Background Color').onChange((value) => {
  if (!hdriSettings.showBackground) {
    scene.background = new THREE.Color(value)
  }
  pathTracer.updateEnvironment()
  saveSettings()
})
environmentFolder.add(renderer, 'toneMappingExposure', 0, 5, 0.1).name('Exposure').onChange(() => {
  saveSettings()
})
environmentFolder.add(hdriSettings, 'intensity', 0, 5, 0.1).name('HDRI Intensity').onChange(() => {
  pathTracer.updateEnvironment()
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
  const spreadOffset = directionOffset * (1 - globalAlignment)
  const angle = (globalDirection + spreadOffset) * Math.PI / 180
  const Dx = Math.cos(angle)
  const Dz = Math.sin(angle)

  // Calculate phase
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
  pathTracer.setSize(window.innerWidth, window.innerHeight)
  pathTracer.reset()
})

// Stats display
const statsDiv = document.createElement('div')
statsDiv.style.position = 'absolute'
statsDiv.style.top = '10px'
statsDiv.style.left = '10px'
statsDiv.style.color = 'white'
statsDiv.style.fontFamily = 'monospace'
statsDiv.style.fontSize = '12px'
statsDiv.style.backgroundColor = 'rgba(0, 0, 0, 0.7)'
statsDiv.style.padding = '10px'
statsDiv.style.borderRadius = '4px'
statsDiv.style.pointerEvents = 'none'
document.body.appendChild(statsDiv)

// Animation loop
let time = 0
let lastBVHUpdate = 0
const BVH_UPDATE_INTERVAL = 100 // Update BVH every 100ms when waves are animated

function animate() {
  requestAnimationFrame(animate)

  const now = performance.now()

  if (!waveParams.paused) {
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
        positionAttribute.setX(i, origX + totalX)
        positionAttribute.setY(i, origZ + totalZ)
        positionAttribute.setZ(i, totalY) // Height displacement
      }

      positionAttribute.needsUpdate = true
      planeGeometry.computeVertexNormals()

      needsBVHRebuild = true
    }
  }

  controls.update()

  // Rebuild BVH if needed (throttled for animated waves)
  if (needsBVHRebuild && (waveParams.paused || now - lastBVHUpdate > BVH_UPDATE_INTERVAL)) {
    pathTracer.setScene(scene, camera)
    needsBVHRebuild = false
    lastBVHUpdate = now
  }

  // Render with path tracer
  if (ptSettings.enabled && !ptSettings.pause) {
    pathTracer.renderSample()
  } else {
    // Fallback to standard rendering when path tracer is disabled
    renderer.setRenderTarget(null)
    renderer.render(scene, camera)
  }

  // Update stats
  if (ptSettings.enabled) {
    const status = waveParams.paused ? '(Static - Converging)' : '(Animating - Noisy)'
    const hint = waveParams.paused ? '✓ Animation paused - converging' : '💡 Pause animation for clean render'
    // Use fixed-width span to prevent jitter
    statsDiv.innerHTML = `
      Samples: <span style="display: inline-block; min-width: 50px; text-align: right;">${Math.floor(pathTracer.samples)}</span> ${status}<br>
      Bounces: ${pathTracer.bounces}<br>
      Tiles: ${pathTracer.tiles.x}x${pathTracer.tiles.y}<br>
      ${hint}
    `
  } else {
    statsDiv.innerHTML = 'Path Tracing Disabled'
  }
}

animate()
