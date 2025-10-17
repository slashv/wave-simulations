# Three Waves

A Three.js-based water simulation using Gerstner waves with realistic reflections and HDRI lighting.

## Project Overview

This project simulates realistic ocean waves using the Gerstner wave algorithm, with three different rendering approaches across separate branches. Each approach offers different visual quality, performance characteristics, and implementation complexity.

## Rendering Approaches

### Main Branch: Rasterization with Pre-computed Environment Maps

**Technique:** Image-Based Lighting (IBL) with PMREM (Pre-filtered Mipmapped Radiance Environment Map)

**How it works:**
- Uses Three.js's standard `MeshStandardMaterial` with physically-based rendering (PBR)
- HDRI environment is loaded and converted to a cube map using `CubeCamera`
- `PMREMGenerator` pre-computes filtered mip levels for different roughness values
- Environment map is stored as a cube texture and applied via `scene.environment`
- GPU samples the pre-filtered environment map based on surface roughness and view angle
- Reflections are approximated using the pre-baked environment map

**Performance:**
- **Best** - Highly optimized, runs at 60+ FPS on most hardware
- Pre-computation happens once at load time
- Real-time rendering cost is minimal (single texture lookups)
- Scales well with scene complexity

**Pros:**
- Fastest rendering approach
- Built-in Three.js functionality (well-tested and stable)
- Physically-based roughness and metalness controls
- Proper HDR tone mapping and exposure controls
- Works on all devices including mobile
- Low GPU memory usage

**Cons:**
- Static environment reflections (doesn't reflect the wave surface onto itself)
- Cannot reflect dynamic objects in the scene
- Environment must be pre-processed
- Approximation of true reflections (uses pre-filtered radiance)
- HDRI rotation requires re-rendering the cube map

**Best for:** Production use, mobile devices, complex scenes with many objects

---

### Raytracing-Test Branch: Software Ray Tracing in Fragment Shader

**Technique:** Per-pixel ray tracing with equirectangular HDRI sampling

**How it works:**
- Custom `ShaderMaterial` with hand-written GLSL shaders
- For each pixel, calculates view direction and surface normal
- Computes reflection vector using `reflect()` function
- Converts 3D reflection direction to 2D equirectangular UV coordinates
- Directly samples HDRI texture using the computed UV coordinates
- Implements roughness by perturbing the reflection direction with pseudo-random noise
- Applies tone mapping and color grading in the fragment shader

**Performance:**
- **Medium** - Runs at 30-60 FPS depending on hardware
- Every pixel performs trigonometric calculations (atan, asin)
- Roughness adds noise sampling overhead
- No pre-computation required
- GPU-bound (fragment shader intensive)

**Pros:**
- More accurate reflections than pre-filtered environment maps
- True per-pixel ray tracing (within the shader)
- HDRI rotation is just a matrix multiplication
- No extra render passes needed
- Can implement custom BRDF models
- Educational value (demonstrates ray tracing fundamentals)

**Cons:**
- Still cannot reflect the scene onto itself (only samples HDRI)
- Performance depends on fragment shader complexity
- Roughness implementation is simplified (not physically accurate)
- Custom tone mapping may not match Three.js exactly
- More complex code to maintain
- Potential precision issues with equirectangular mapping

**Best for:** Learning/experimentation, scenarios where HDRI needs frequent rotation, custom material effects

---

### Mirror Branch: Planar Reflection with Scene Rendering

**Technique:** Real-time planar reflections via render-to-texture

**How it works:**
- Creates a virtual `reflectionCamera` positioned as a mirror image of the main camera
- Renders the entire scene (excluding the water plane) to a `WebGLRenderTarget`
- The water plane samples this reflection texture in its fragment shader
- UV coordinates are calculated using a texture matrix (world space to reflection space)
- Surface normals distort the reflection UV to simulate wave perturbations
- Implements roughness via multi-sample box blur (5x5 kernel)
- Falls back to HDRI sampling where planar reflection is invalid
- Blends scene reflections with HDRI based on availability

**Performance:**
- **Slowest** - Runs at 20-45 FPS depending on scene complexity
- Requires rendering the entire scene twice per frame (main + reflection)
- Box blur for roughness requires up to 25 texture samples per pixel
- Additional render target memory overhead
- Performance scales poorly with scene complexity (2x rendering cost)

**Pros:**
- **Most realistic** - reflects actual scene geometry including the background
- Water surface reflects onto itself (self-reflections)
- Can reflect any objects in the scene
- Accurate perspective-correct reflections
- Physically accurate for planar surfaces
- Visually stunning results

**Cons:**
- Significant performance cost (double rendering)
- Only accurate for flat/planar water (breaks with large waves)
- Box blur is expensive for high roughness values
- Extra GPU memory for render target
- Requires careful camera and texture matrix setup
- UV distortion artifacts possible with extreme waves
- Cannot reflect objects below the water plane properly

**Best for:** Hero shots, desktop applications, scenes with important scene-to-water reflections, demos prioritizing visual quality

---

## Rendering Technique Comparison Table

| Feature | Main (IBL) | Raytracing-Test | Mirror (Planar) |
|---------|-----------|-----------------|-----------------|
| **Rendering Method** | Rasterization + Pre-filtered Env | Ray Tracing (HDRI only) | Rasterization + RTT |
| **FPS (typical)** | 60+ | 30-60 | 20-45 |
| **Visual Quality** | Good | Better | Best |
| **Scene Reflections** | No | No | Yes |
| **Self Reflections** | No | No | Yes |
| **HDRI Reflections** | Yes | Yes | Yes (fallback) |
| **Memory Usage** | Low | Low | Medium-High |
| **Mobile Support** | Excellent | Good | Poor |
| **Implementation** | Simple | Medium | Complex |
| **Maintenance** | Easy | Medium | Difficult |

---

## Technical Terms Explained

**Rasterization:** Traditional GPU rendering that converts 3D triangles to 2D pixels using vertex and fragment shaders.

**Ray Tracing:** Technique that simulates light rays bouncing around a scene. The raytracing-test branch uses a simplified form that only traces reflection rays to the HDRI environment.

**Image-Based Lighting (IBL):** Lighting technique using HDR environment images instead of traditional light sources.

**PMREM (Pre-filtered Mipmapped Radiance Environment Map):** Pre-processes an environment map into multiple resolution levels, each filtered for different surface roughness values. This allows efficient approximation of glossy and rough reflections.

**Equirectangular Mapping:** A way to unwrap a spherical image (like an HDRI) into a rectangular 2D texture. Think of it like a world map projection.

**Planar Reflection:** Reflection technique that works by rendering the scene from a mirrored camera position. Only accurate for flat surfaces.

**Render-to-Texture (RTT):** Technique where you render a scene to a texture instead of the screen, then use that texture as input for subsequent rendering.

**Fragment Shader:** GPU program that runs once per pixel to determine the final color.

**HDRI (High Dynamic Range Image):** Image format that stores luminance values beyond the 0-1 range, allowing realistic lighting of 3D scenes.

**Physically-Based Rendering (PBR):** Rendering approach that simulates how light actually behaves in the real world using measured material properties.

---

## Branch Recommendations

- **Use `main`** for production, mobile deployment, or when performance is critical
- **Use `raytracing-test`** for learning, experimentation, or when you need accurate HDRI sampling
- **Use `mirror`** for desktop demos, screenshots, or when visual realism is the top priority

---

## Installation

```bash
pnpm install
pnpm dev
```

## Controls

The application includes a GUI panel with controls for:
- **Wave Properties:** Scale, choppiness, speed, alignment, direction, wave count, seed
- **Material Properties:** Metalness, roughness, environment map intensity (main branch only)
- **Plane Settings:** Width, height, segment density, wireframe mode
- **Environment:** Background visibility, color, exposure, HDRI rotation
- **Camera Viewpoints:** Save, recall, and manage camera positions

## Features

- **Gerstner Wave Simulation:** Physically-based ocean wave animation
- **Seeded Randomization:** Reproducible wave patterns using seed values
- **Persistent Settings:** Automatically saves all settings to localStorage
- **Camera Viewpoints:** Save and animate between camera positions
- **HDRI Environment:** Realistic lighting and reflections using HDR environment maps
- **Real-time Controls:** Adjust all parameters in real-time via GUI

## Technologies

- Three.js (3D rendering)
- Vite (build tool)
- lil-gui (UI controls)
- GLSL (custom shaders in raytracing-test and mirror branches)
