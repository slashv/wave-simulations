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

### GPU-Pathtracer Branch: Monte Carlo Path Tracing (Future/Experimental)

**Technique:** Progressive GPU path tracing with BVH acceleration (similar to Blender Cycles)

**How it works:**
- Uses `three-gpu-pathtracer` library for physically-accurate path tracing
- Traces light rays from camera, bouncing through scene using Monte Carlo integration
- Builds BVH (Bounding Volume Hierarchy) acceleration structure for fast ray-scene intersection
- Accumulates samples progressively - starts noisy, converges to photorealistic result
- Implements GGX microfacet BRDF model for physically-based materials
- Supports global illumination, caustics, volumetric effects, and depth of field
- Requires WebGL 2

**Performance:**
- **Progressive** - Interactive preview at 30-60 FPS, converges over seconds to minutes
- Performance depends on scene complexity and sample count
- BVH rebuild required when geometry changes (expensive)
- Best with static geometry, dynamic camera only
- GPU memory intensive for complex scenes

**Pros:**
- **Most physically accurate** - true global illumination like Blender Cycles
- Photorealistic results with proper light transport
- Water reflects everything with correct caustics
- Supports transmission, subsurface scattering, volumetrics
- Accurate soft shadows and indirect lighting
- No approximations - pure physics simulation
- Can achieve offline-renderer quality in browser

**Cons:**
- Requires time to converge (progressive rendering)
- Not suitable for real-time object animation (BVH rebuild cost)
- High GPU memory usage
- WebGL 2 requirement (no mobile Safari)
- Complex integration and setup
- Noisy during camera movement
- Scene changes require full restart

**Best for:** Offline-quality renders, architectural visualization, product showcases, stills/turntables where convergence time is acceptable

---

### Alternative Approaches Not Yet Implemented

#### Screen-Space Reflections (SSR)

**Technique:** Ray marching in 2D screen space using depth buffer

**How it works:**
- Traces rays in screen-space (2D) instead of world-space (3D)
- Uses rendered frame's depth buffer to find reflection hits
- Available via `SSRPass` in Three.js examples
- Very fast approximation technique

**Performance:**
- **Excellent** - 5-10ms overhead, runs at 60 FPS easily
- Scales with screen resolution, not scene complexity
- Negligible memory overhead

**Pros:**
- Fast and efficient
- Reflects actual scene content in real-time
- Works with any geometry (including animated waves)
- Easy Three.js postprocessing integration
- Good for real-time games and applications

**Cons:**
- Only reflects visible objects (no off-screen content)
- Edge artifacts when reflections leave screen bounds
- Not physically accurate
- Limited by screen-space information
- Struggles with grazing angles

**Best for:** Real-time games, interactive applications needing performance with decent reflections

---

#### Custom Path Tracer (THREE.js-PathTracing-Renderer)

**Technique:** Hand-optimized GLSL path tracer with custom BVH

**How it works:**
- Custom ray tracing engine written entirely in GLSL
- Uses "Shapes BVH" optimized for primitives (spheres, planes, etc.)
- Progressive rendering when still, 30-60 FPS interactive when moving
- Dedicated water rendering with realistic caustics
- Highly optimized for mobile devices

**Performance:**
- 30-60 FPS interactive (noisy preview)
- Switches to progressive convergence when camera stops
- Runs on smartphones and tablets
- Handles thousands of shapes efficiently

**Pros:**
- Works on ALL devices including mobile
- Optimized specifically for water/wave rendering
- Photo-realistic water caustics
- Fast convergence compared to standard path tracers
- Custom API allows fine-tuned control

**Cons:**
- Custom material system (not standard Three.js)
- Steeper learning curve
- Still progressive (not instant)
- Requires porting existing Three.js scenes

**Best for:** Mobile path tracing, water-specific rendering, maximum device compatibility with path-traced quality

---

## Rendering Technique Comparison Table

| Feature | Main (IBL) | Raytracing-Test | Mirror (Planar) | GPU Path Tracer | SSR | Custom Path Tracer |
|---------|-----------|-----------------|-----------------|-----------------|-----|-------------------|
| **Rendering Method** | Rasterization + Pre-filtered Env | Ray Tracing (HDRI only) | Rasterization + RTT | Monte Carlo Path Tracing | Screen-Space Ray March | Custom GLSL Path Tracer |
| **FPS (typical)** | 60+ | 30-60 | 20-45 | 30-60 (noisy) → convergence | 60 | 30-60 (interactive) |
| **Visual Quality** | Good | Better | Best (planar) | Photorealistic | Good | Photorealistic |
| **Physical Accuracy** | Approximation | Approximation | Accurate (planar) | Physically Correct | Approximation | Physically Correct |
| **Scene Reflections** | No | No | Yes | Yes | Yes | Yes |
| **Self Reflections** | No | No | Yes | Yes | Limited | Yes |
| **Global Illumination** | No | No | No | Yes | No | Yes |
| **Caustics** | No | No | No | Yes | No | Yes |
| **HDRI Reflections** | Yes | Yes | Yes (fallback) | Yes | No | Yes |
| **Progressive** | No | No | No | Yes | No | Yes |
| **Memory Usage** | Low | Low | Medium-High | High | Low | Medium |
| **Mobile Support** | Excellent | Good | Poor | None (WebGL2) | Good | Excellent |
| **Implementation** | Simple | Medium | Complex | Complex | Medium | Complex |
| **Best Use Case** | Production | Learning | Hero shots | Photorealism | Real-time games | Mobile photorealism |

---

## Rendering Quality Spectrum

From fastest to most accurate:

```
Performance ←―――――――――――――――――――――――――――――――――――――――→ Photorealism

Main (IBL)  →  SSR  →  Raytracing-Test  →  Mirror  →  GPU Path Tracer
   60+ FPS      60 FPS      30-60 FPS      20-45 FPS    Progressive

         ↓ Approximations               ↓ Physically Accurate
```

**Key Decision Points:**
- **Need 60 FPS?** → Use Main (IBL) or SSR
- **Need mobile support?** → Use Main (IBL) or Custom Path Tracer
- **Need scene reflections?** → Use Mirror, SSR, or Path Tracers
- **Need photorealism?** → Use GPU Path Tracer or Custom Path Tracer
- **Need real-time animation?** → Avoid Path Tracers (BVH rebuild cost)
- **Need global illumination?** → Use Path Tracers only

---

## Technical Terms Explained

**Rasterization:** Traditional GPU rendering that converts 3D triangles to 2D pixels using vertex and fragment shaders.

**Ray Tracing:** Technique that simulates light rays bouncing around a scene. The raytracing-test branch uses a simplified form that only traces reflection rays to the HDRI environment.

**Path Tracing:** Advanced ray tracing technique that traces multiple bounces of light rays using Monte Carlo integration. Similar to Blender's Cycles renderer. Produces photorealistic results but requires progressive accumulation.

**Monte Carlo Integration:** Statistical technique that uses random sampling to solve complex mathematical problems, like light transport in rendering.

**BVH (Bounding Volume Hierarchy):** Acceleration structure that organizes scene geometry in a tree of bounding boxes, allowing fast ray-object intersection tests.

**Progressive Rendering:** Rendering technique that starts with a noisy/low-quality image and progressively refines it over time as more samples are accumulated.

**Global Illumination:** Lighting technique that simulates indirect light bounces - light reflecting off surfaces to illuminate other surfaces. Creates realistic ambient lighting.

**Caustics:** Light patterns created when light is focused by reflective or refractive surfaces (like light patterns at the bottom of a swimming pool).

**Image-Based Lighting (IBL):** Lighting technique using HDR environment images instead of traditional light sources.

**PMREM (Pre-filtered Mipmapped Radiance Environment Map):** Pre-processes an environment map into multiple resolution levels, each filtered for different surface roughness values. This allows efficient approximation of glossy and rough reflections.

**Equirectangular Mapping:** A way to unwrap a spherical image (like an HDRI) into a rectangular 2D texture. Think of it like a world map projection.

**Planar Reflection:** Reflection technique that works by rendering the scene from a mirrored camera position. Only accurate for flat surfaces.

**Screen-Space Reflections (SSR):** Fast approximation technique that traces rays in 2D screen-space using the rendered frame and depth buffer, rather than in 3D world-space.

**Render-to-Texture (RTT):** Technique where you render a scene to a texture instead of the screen, then use that texture as input for subsequent rendering.

**Fragment Shader:** GPU program that runs once per pixel to determine the final color.

**HDRI (High Dynamic Range Image):** Image format that stores luminance values beyond the 0-1 range, allowing realistic lighting of 3D scenes.

**Physically-Based Rendering (PBR):** Rendering approach that simulates how light actually behaves in the real world using measured material properties.

**GGX:** Industry-standard microfacet BRDF model used in physically-based rendering. Used by Unreal Engine, Unity, Blender, and other modern renderers.

**BRDF (Bidirectional Reflectance Distribution Function):** Mathematical function that describes how light reflects off a surface. Defines material appearance.

---

## Branch Recommendations

### Implemented Branches
- **Use `main`** for production, mobile deployment, or when performance is critical
- **Use `raytracing-test`** for learning, experimentation, or when you need accurate HDRI sampling
- **Use `mirror`** for desktop demos, screenshots, or when visual realism is the top priority

### Experimental/Future Branches
- **Use `gpu-pathtracer`** (in development) for offline-quality photorealistic renders, when you need global illumination and caustics
- **Future: SSR branch** - would be ideal for real-time games needing good reflections at 60 FPS
- **Future: Custom path tracer** - for mobile devices needing path-traced quality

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
