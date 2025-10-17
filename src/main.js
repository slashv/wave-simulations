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

// Seeded random number generator
function seededRandom(seed) {
  return function() {
    seed = (seed + 0x6D2B79F5) | 0
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Generate waves
let waves = []
function generateWaves(seed) {
  const random = seededRandom(seed)
  const newWaves = []
  const baseWavelengths = [2.0, 1.5, 1.2, 1.0, 0.8, 0.6, 0.5, 0.4]
  const baseAmplitudes = [0.3, 0.25, 0.2, 0.15, 0.12, 0.1, 0.08, 0.06]

  for (let i = 0; i < 8; i++) {
    const baseDirection = i * 45
    const directionSpread = 30
    const directionOffset = baseDirection + (random() * 2 - 1) * directionSpread
    const wavelength = baseWavelengths[i] * (1 + (random() * 2 - 1) * 0.3)
    const amplitude = baseAmplitudes[i] * (1 + (random() * 2 - 1) * 0.2)
    const phaseOffset = random() * Math.PI * 2

    newWaves.push({ amplitude, wavelength, directionOffset, phaseOffset })
  }
  waves = newWaves
}
generateWaves(waveParams.seed)

// Custom shader material for ray-traced reflections
let hdriTexture = null
let planeMaterial = null
let planeGeometry = null
let plane = null
let originalPositions = null

// Planar reflection setup
let reflectionCamera = null
let reflectionRenderTarget = null

// Vertex shader - handles Gerstner wave displacement
const vertexShader = `
  uniform mat4 textureMatrix;

  varying vec3 vPosition;
  varying vec3 vNormal;
  varying vec3 vWorldPosition;
  varying vec4 vReflectionCoords;

  void main() {
    vPosition = position;
    vNormal = normalize(normalMatrix * normal);

    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;

    // Calculate reflection coordinates
    vReflectionCoords = textureMatrix * worldPosition;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`

// Fragment shader - planar reflections + HDRI
const fragmentShader = `
  uniform sampler2D reflectionMap;
  uniform sampler2D hdriMap;
  uniform vec3 viewPosition;
  uniform float metalness;
  uniform float roughness;
  uniform mat3 hdriRotationMatrix;
  uniform mat4 textureMatrix;

  varying vec3 vPosition;
  varying vec3 vNormal;
  varying vec3 vWorldPosition;
  varying vec4 vReflectionCoords;

  #define PI 3.14159265359

  // Convert 3D direction to equirectangular UV coordinates
  vec2 directionToEquirectangular(vec3 dir) {
    vec3 n = normalize(dir);
    vec2 uv;
    uv.x = atan(n.z, n.x) / (2.0 * PI) + 0.5;
    uv.y = 1.0 - (asin(clamp(n.y, -1.0, 1.0)) / PI + 0.5);
    return uv;
  }

  void main() {
    vec3 viewDir = normalize(viewPosition - vWorldPosition);
    vec3 normal = normalize(vNormal);

    // Calculate reflection direction based on wave normal
    vec3 reflectDir = reflect(-viewDir, normal);

    // Get base reflection UV from planar mapping
    vec2 baseReflectionUV = vReflectionCoords.xy / vReflectionCoords.w;

    // Perturb the UV based on the surface normal to simulate wave distortion
    vec3 viewSpaceNormal = normalize((vec4(normal, 0.0)).xyz);
    vec2 normalDistortion = viewSpaceNormal.xz * 0.1;
    vec2 reflectionUV = baseReflectionUV + normalDistortion;

    // Clamp UV to valid range
    reflectionUV = clamp(reflectionUV, 0.0, 1.0);

    // Apply roughness-based blur by sampling multiple times
    vec4 sceneReflection = vec4(0.0);
    float blurSize = roughness * 0.01; // Blur kernel size based on roughness

    if (roughness < 0.01) {
      // No blur for smooth surfaces
      sceneReflection = texture2D(reflectionMap, reflectionUV);
    } else {
      // Box blur with 25 samples (5x5 kernel)
      float samples = 0.0;
      for (float x = -2.0; x <= 2.0; x += 1.0) {
        for (float y = -2.0; y <= 2.0; y += 1.0) {
          vec2 offset = vec2(x, y) * blurSize;
          vec2 sampleUV = clamp(reflectionUV + offset, 0.0, 1.0);
          sceneReflection += texture2D(reflectionMap, sampleUV);
          samples += 1.0;
        }
      }
      sceneReflection /= samples;
    }

    // Sample HDRI for fallback
    vec3 rotatedReflectDir = hdriRotationMatrix * reflectDir;
    vec2 hdriUV = directionToEquirectangular(rotatedReflectDir);
    vec4 envColor = texture2D(hdriMap, hdriUV);
    vec3 hdrColor = envColor.rgb * 1.5;
    vec3 hdriReflection = ACESFilmicToneMapping(hdrColor);

    // Blend scene reflection with HDRI
    // Use scene reflection where available, fall back to HDRI
    float reflectionStrength = step(0.01, sceneReflection.a);
    vec3 reflection = mix(hdriReflection, sceneReflection.rgb, reflectionStrength);

    // Mix with base color based on metalness
    vec3 baseColor = vec3(1.0);
    vec3 finalColor = mix(baseColor * reflection * 0.5, reflection, metalness);

    // Fresnel effect
    float fresnel = pow(1.0 - max(dot(viewDir, normal), 0.0), 3.0);
    finalColor = mix(finalColor, reflection, fresnel * 0.3);

    gl_FragColor = vec4(finalColor, 1.0);
  }
`

function createPlaneMaterial() {
  if (!hdriTexture || !reflectionRenderTarget) return null

  // Create texture matrix for planar reflections
  const textureMatrix = new THREE.Matrix4()

  return new THREE.ShaderMaterial({
    uniforms: {
      reflectionMap: { value: reflectionRenderTarget.texture },
      hdriMap: { value: hdriTexture },
      viewPosition: { value: camera.position.clone() },
      metalness: { value: 0.9 },
      roughness: { value: 0.1 },
      hdriRotationMatrix: { value: new THREE.Matrix3() },
      textureMatrix: { value: textureMatrix }
    },
    vertexShader,
    fragmentShader,
    side: THREE.DoubleSide
  })
}

function createPlane() {
  if (plane) {
    scene.remove(plane)
  }
  if (planeGeometry) {
    planeGeometry.dispose()
  }

  planeGeometry = new THREE.PlaneGeometry(
    planeSettings.width,
    planeSettings.height,
    planeSettings.segmentsX,
    planeSettings.segmentsY
  )

  const positionAttribute = planeGeometry.attributes.position
  originalPositions = new Float32Array(positionAttribute.array)

  if (planeMaterial) {
    plane = new THREE.Mesh(planeGeometry, planeMaterial)
    plane.rotation.x = -Math.PI / 2
    scene.add(plane)
  }
}

// HDRI settings
const hdriSettings = {
  showBackground: true,
  backgroundColor: '#ffffff',
  rotationX: 0,
  rotationY: 0,
  rotationZ: 0
}

// HDRI background sphere
let hdriSphere = null

// Camera viewpoints
let viewpoints = []
let isAnimatingCamera = false

// Default settings for reset
const defaults = {
  waveParams: { ...waveParams },
  planeSettings: { ...planeSettings },
  hdriSettings: { ...hdriSettings },
  materialProps: {
    metalness: 0.9,
    roughness: 0.1
  },
  exposure: renderer.toneMappingExposure
}

// Function to update HDRI rotation
function updateHDRIRotation() {
  if (!hdriSphere) return

  hdriSphere.rotation.x = hdriSettings.rotationX * Math.PI / 180
  hdriSphere.rotation.y = hdriSettings.rotationY * Math.PI / 180
  hdriSphere.rotation.z = hdriSettings.rotationZ * Math.PI / 180

  // Update the rotation matrix for the shader
  if (planeMaterial) {
    // Get the rotation matrix from the sphere's world matrix
    hdriSphere.updateMatrixWorld()
    const rotationMatrix = new THREE.Matrix3().setFromMatrix4(hdriSphere.matrixWorld)
    planeMaterial.uniforms.hdriRotationMatrix.value = rotationMatrix
  }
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
    const eased = t < 0.5 ? 2 * t * t : -1 + (4 - 2 * t) * t

    camera.position.lerpVectors(startPos, targetPos, eased)
    controls.target.lerpVectors(startLookAt, targetLookAt, eased)
    camera.quaternion.slerpQuaternions(startQuat, targetQuat, eased)

    if (t < 1) {
      requestAnimationFrame(animate)
    } else {
      // Final update before re-enabling controls to prevent snap
      controls.update()
      controls.enabled = true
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

      if (settings.waveParams) {
        Object.assign(waveParams, settings.waveParams)
        generateWaves(waveParams.seed)
      }

      if (settings.planeSettings) {
        Object.assign(planeSettings, settings.planeSettings)
      }

      if (settings.hdriSettings) {
        Object.assign(hdriSettings, settings.hdriSettings)
      }

      if (settings.materialProps && planeMaterial) {
        planeMaterial.uniforms.metalness.value = settings.materialProps.metalness
        planeMaterial.uniforms.roughness.value = settings.materialProps.roughness
      }

      if (settings.exposure !== undefined) {
        renderer.toneMappingExposure = settings.exposure
      }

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
      metalness: planeMaterial ? planeMaterial.uniforms.metalness.value : 0.9,
      roughness: planeMaterial ? planeMaterial.uniforms.roughness.value : 0.1
    },
    exposure: renderer.toneMappingExposure,
    viewpoints: viewpoints
  }
  localStorage.setItem('three-waves-settings', JSON.stringify(settings))
}

// Reset to defaults
function resetToDefaults() {
  Object.assign(waveParams, defaults.waveParams)
  generateWaves(waveParams.seed)

  Object.assign(planeSettings, defaults.planeSettings)
  createPlane()

  Object.assign(hdriSettings, defaults.hdriSettings)
  updateHDRIRotation()
  if (hdriSphere) {
    hdriSphere.layers.set(hdriSettings.showBackground ? 0 : 1)
    scene.background = hdriSettings.showBackground ? null : new THREE.Color(hdriSettings.backgroundColor)
  }

  if (planeMaterial) {
    planeMaterial.uniforms.metalness.value = defaults.materialProps.metalness
    planeMaterial.uniforms.roughness.value = defaults.materialProps.roughness
  }

  renderer.toneMappingExposure = defaults.exposure

  gui.controllersRecursive().forEach(c => c.updateDisplay())
  saveSettings()
}

// Load HDRI
const exrLoader = new EXRLoader()
exrLoader.load(
  '/hdri.exr',
  (texture) => {
    console.log('HDRI loaded successfully', texture)

    // Use the texture directly for both background and reflections
    hdriTexture = texture
    hdriTexture.mapping = THREE.EquirectangularReflectionMapping
    hdriTexture.needsUpdate = true

    // Create reflection render target
    reflectionRenderTarget = new THREE.WebGLRenderTarget(
      window.innerWidth,
      window.innerHeight,
      {
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
        format: THREE.RGBAFormat
      }
    )

    // Create reflection camera
    reflectionCamera = camera.clone()
    // Reflection camera sees both layer 0 (normal objects) and layer 1 (HDRI when hidden)
    reflectionCamera.layers.enableAll()

    // Create single background sphere
    const sphereGeometry = new THREE.SphereGeometry(500, 60, 40)
    sphereGeometry.scale(-1, 1, 1)

    const sphereMaterial = new THREE.MeshBasicMaterial({
      map: hdriTexture,
      side: THREE.FrontSide,
      toneMapped: false
    })

    hdriSphere = new THREE.Mesh(sphereGeometry, sphereMaterial)
    // Use layers to control visibility per camera
    // Layer 0 = main camera, Layer 1 = reflection camera only
    hdriSphere.layers.set(hdriSettings.showBackground ? 0 : 1)
    scene.add(hdriSphere)

    // Set initial background
    if (!hdriSettings.showBackground) {
      scene.background = new THREE.Color(hdriSettings.backgroundColor)
    }

    // Create plane with ray-traced material
    planeMaterial = createPlaneMaterial()
    createPlane()

    // Add a red sphere above the plane for testing reflections
    const testSphereGeometry = new THREE.SphereGeometry(0.5, 32, 32)
    const testSphereMaterial = new THREE.MeshBasicMaterial({
      color: 0xff0000
    })
    const testSphere = new THREE.Mesh(testSphereGeometry, testSphereMaterial)
    testSphere.position.set(0, 1, 0)
    scene.add(testSphere)

    // Add a light so the sphere is visible
    const light = new THREE.DirectionalLight(0xffffff, 1)
    light.position.set(5, 10, 5)
    scene.add(light)

    const ambientLight = new THREE.AmbientLight(0xffffff, 0.5)
    scene.add(ambientLight)

    // Apply saved settings if they exist
    loadSettings()

    updateHDRIRotation()

    console.log('Plane created:', plane)
  },
  (progress) => {
    console.log('Loading HDRI:', (progress.loaded / progress.total * 100).toFixed(2) + '%')
  },
  (error) => {
    console.error('Error loading HDRI:', error)
  }
)

// Gerstner wave function
function gerstnerWave(x, z, waveData, time, globalDirection, globalAlignment, globalScale, globalSteepness, activeWaveCount) {
  const g = 9.8
  const { amplitude, wavelength, directionOffset, phaseOffset } = waveData
  const A = amplitude * globalScale
  const k = (2 * Math.PI) / wavelength
  const c = Math.sqrt(g / k)
  const spreadOffset = directionOffset * (1 - globalAlignment)
  const angle = (globalDirection + spreadOffset) * Math.PI / 180
  const Dx = Math.cos(angle)
  const Dz = Math.sin(angle)
  const phase = k * (Dx * x + Dz * z - c * time) + phaseOffset
  const Q = globalSteepness / (k * A * activeWaveCount)

  return {
    x: Q * A * Dx * Math.cos(phase),
    y: A * Math.sin(phase),
    z: Q * A * Dz * Math.cos(phase)
  }
}

// GUI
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
materialFolder.add({ metalness: 0.9 }, 'metalness', 0, 1, 0.01).name('Metalness').onChange((value) => {
  if (planeMaterial) {
    planeMaterial.uniforms.metalness.value = value
    saveSettings()
  }
})
materialFolder.add({ roughness: 0.1 }, 'roughness', 0, 1, 0.01).name('Roughness').onChange((value) => {
  if (planeMaterial) {
    planeMaterial.uniforms.roughness.value = value
    saveSettings()
  }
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
planeFolder.add(planeSettings, 'wireframe').name('Wireframe').onChange((value) => {
  if (planeMaterial) {
    // For shader material, we need to recreate it with wireframe property
    planeMaterial.wireframe = value
    saveSettings()
  }
})
planeFolder.open()

const environmentFolder = gui.addFolder('Environment')
environmentFolder.add(hdriSettings, 'showBackground').name('Show HDRI Background').onChange((value) => {
  if (hdriSphere) {
    // Layer 0 = visible to main camera, Layer 1 = only visible to reflection camera
    hdriSphere.layers.set(value ? 0 : 1)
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

    const goController = viewpointsFolder.add(viewpointObj, 'go').name(`📍 ${viewpoint.name}`)
    viewpointControllers.push(goController)

    const renameController = viewpointsFolder.add(viewpointObj, 'rename').name(`  ✏️ Rename`)
    viewpointControllers.push(renameController)

    const deleteController = viewpointsFolder.add(viewpointObj, 'delete').name(`  🗑️ Delete`)
    viewpointControllers.push(deleteController)
  })
}

// Initialize viewpoints UI
updateViewpointsUI()
viewpointsFolder.open()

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

  // Update wave vertices
  if (planeGeometry && originalPositions) {
    const positionAttribute = planeGeometry.attributes.position
    const activeWaveCount = Math.floor(waveParams.waveCount)

    for (let i = 0; i < positionAttribute.count; i++) {
      const origX = originalPositions[i * 3]
      const origZ = originalPositions[i * 3 + 1]

      let totalX = 0, totalY = 0, totalZ = 0

      for (let w = 0; w < activeWaveCount; w++) {
        const displacement = gerstnerWave(
          origX, origZ, waves[w], time,
          waveParams.direction, waveParams.alignment,
          waveParams.scale, waveParams.steepness,
          activeWaveCount
        )
        totalX += displacement.x
        totalY += displacement.y
        totalZ += displacement.z
      }

      positionAttribute.setX(i, origX + totalX)
      positionAttribute.setY(i, origZ + totalZ)
      positionAttribute.setZ(i, totalY)
    }

    positionAttribute.needsUpdate = true
    planeGeometry.computeVertexNormals()
  }

  // Render planar reflections
  if (reflectionCamera && reflectionRenderTarget && plane && planeMaterial) {
    // Hide the plane from reflection to avoid recursion
    plane.visible = false

    // Position reflection camera (mirror across Y=0 plane)
    reflectionCamera.position.copy(camera.position)
    reflectionCamera.position.y = -camera.position.y
    reflectionCamera.rotation.copy(camera.rotation)
    reflectionCamera.rotation.x = -camera.rotation.x
    reflectionCamera.updateMatrixWorld()
    reflectionCamera.updateProjectionMatrix()

    // Update texture matrix for correct UV mapping
    const textureMatrix = new THREE.Matrix4()
    textureMatrix.set(
      0.5, 0.0, 0.0, 0.5,
      0.0, 0.5, 0.0, 0.5,
      0.0, 0.0, 0.5, 0.5,
      0.0, 0.0, 0.0, 1.0
    )
    textureMatrix.multiply(reflectionCamera.projectionMatrix)
    textureMatrix.multiply(reflectionCamera.matrixWorldInverse)
    planeMaterial.uniforms.textureMatrix.value = textureMatrix

    // Render reflection
    renderer.setRenderTarget(reflectionRenderTarget)
    renderer.render(scene, reflectionCamera)
    renderer.setRenderTarget(null)

    // Show the plane again
    plane.visible = true
  }

  // Update camera position uniform
  if (planeMaterial) {
    planeMaterial.uniforms.viewPosition.value.copy(camera.position)
  }

  controls.update()
  renderer.render(scene, camera)
}

animate()
