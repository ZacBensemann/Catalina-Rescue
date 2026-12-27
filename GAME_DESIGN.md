# Game Design Prompt Checklist — MAYDAY: PACIFIC (`Catalina-Rescue`)

**[Current design goal](ROADMAP.md) · Existing modes only.** Apply AAA art and rendering techniques to aircraft and environments. Prioritise realism, variety, engaging decisions and smooth flight. Defer checklist items that introduce new modes.

> ## MANDATORY MULTI-AGENT DESIGN PROMPT REFERENCE (ALL PROVIDERS)
>
> Every agent across **Neon**, **Astra**, **Claude**, **Codex**, **Gemini**, and
> human contributors MUST read this file alongside [`AGENTS.md`](./AGENTS.md)
> and [`CHANGELOG.md`](./CHANGELOG.md) before designing or upgrading rendering,
> materials, lighting, audio, animation, VFX/physics, game feel, world-building,
> or performance systems.
>
> **How to track prompts (NEVER delete items):**
> - **Open / Candidate:** `- [ ] Item`
> - **Implemented:** `- [x] ~~Item~~ *(Implemented YYYY-MM-DD by <Agent/Provider> — `<short-commit>`: brief note)*`
> - **Deferred / Inapplicable:** `- [ ] Item *(N/A — brief reason)*`

---

## Existing flights · December 2026

- [x] ~~A jumper who can look and steer independently~~ *(Implemented 2026-12-27 by Codex — `70a4ff3`: articulated Blender rig, nine ram-air cells, control lines at the gloves, first-person and chase views, live binding hints, swipe and independent stick look.)*
- [x] ~~Felt speed in freefall and under canopy~~ *(Implemented 2026-12-27 by Codex — `70a4ff3`: air pressure and stereo wind follow descent. Cool peripheral blur recedes as the chute fills. Sustained bank develops into a spiral. Drive and hard steering can produce a roll above 75 m at 21 m/s. Brake trades speed for lift, then a stall. The game assists a slow final flare below 12 m.)*
- [x] ~~Recognisable people and richer land cover~~ *(Implemented 2026-12-27 by Codex — `70a4ff3`: civilian and period pilots, bomber and gun crews, deck officers, evacuees and hikers. Keep distant people inexpensive and cockpit views clear. Use batched vegetation, mipmapped foliage and local tree groups.)*

- [x] ~~Blender fittings for local aircraft and cockpit~~ *(Implemented 2026-12-27 by Codex — `ad20597`: F4U and Catalina radial engines, exhausts and inspection hardware, plus a stitched coaming, bezels and switches around the live Corsair instruments. Animated parts and flight contacts stay on the base aircraft.)*
- [x] ~~Carrier and wreckage detail~~ *(Implemented 2026-12-27 by Codex — `ad20597`: ship rigging, signal flags, watch cabin and boats, aligned preview wires, and exposed wreck interiors with separate distance cutoffs.)*
- [x] ~~Blender coastal assets and arch crests~~ *(Implemented 2026-12-27 by Codex — `ad20597`: instanced palms and basalt, summit crags and trees. Keep the surveyed passage and surf contacts independent of the decorative geometry.)*

- [x] ~~Mixed Canyon Run courses~~ *(Implemented 2026-12-27 by Codex — `1b632c0`: six rock passages, two climb and dive pairs and four bank gates per course. Each map and direction has its own sequence. A matching 30–90° bank earns 100 solo points. Race standings use time and penalties.)*
- [x] ~~Cliff and vegetation variety~~ *(Implemented 2026-12-27 by Codex — `ba085c4`: sculpted cave surfaces, clustered coastal canopies, mist and terrain lighting in Milford Sound.)*
- [x] ~~Working fighter controls~~ *(Implemented 2026-12-27 by Codex — `ba085c4`: moving painted surfaces follow the local pilot’s inputs.)*

## Target Platform & Rendering Profile

| Field | Value |
| :--- | :--- |
| **Target Engine / Renderer** | Browser Three.js WebGL2 (WebGPU upgrade planned) |
| **Target Frame Rate** | 60–120 FPS desktop browser |
| **Art Direction** | WWII Pacific Maritime & Tasman Bay Stylized-Realistic PBR |
| **Last Reviewed By / Date** | Neon (2026-12-17) |

---

## Lighting

- [ ] Global Illumination (GI)
- [ ] Real-time GI
- [ ] Baked GI
- [ ] Lightmaps
- [ ] Light Probes
- [ ] Irradiance Volumes
- [ ] DDGI (Dynamic Diffuse Global Illumination)
- [ ] Radiance Cache
- [ ] Surfel GI
- [ ] Voxel GI (VXGI)
- [ ] Screen-Space GI (SSGI)
- [ ] Lumen-style Hybrid GI
- [ ] Multi-Bounce Indirect Light
- [ ] Color Bleeding
- [ ] Sky Light
- [ ] Skylight Occlusion
- [ ] Bent Normals
- [ ] Spherical Harmonics (SH) Lighting
- [x] ~~Image-Based Lighting (IBL)~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: PMREM environment map in GameEngine.ts)*
- [x] ~~HDRI Environment Lighting~~ *(Implemented 2026-12-26 by Codex — `8390fa6`: Optional 4K Radiance coastal source, worker conversion, 2K sky and stock-size PMREM reflections with dynamic cloud, twilight and ash blending.)*
- [ ] Physical Sun & Sky
- [x] ~~Directional Light~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: Pacific sun light in PacificWorld.ts)*
- [ ] Point / Spot / Rect / Area Lights
- [ ] LTC Area Lights
- [ ] IES Light Profiles
- [ ] Light Functions / Gobos / Cookies
- [ ] Emissive Lighting
- [ ] Practical Lights
- [ ] Motivated Lighting
- [ ] Three-Point Lighting
- [ ] Rim Light
- [ ] Bounce Card / Fill Light
- [ ] Light Portals
- [ ] Clustered Forward / Deferred Lighting
- [ ] Tiled Lighting
- [ ] Many-Light Sampling
- [ ] ReSTIR
- [ ] MegaLights-style Stochastic Lighting
- [ ] Light Leaking Prevention
- [ ] Physically Based Light Units (Lux, Lumens, Candela)
- [ ] Kelvin Color Temperature
- [x] ~~Time-of-Day Lighting~~ *(Implemented 2026-12-16 by Human / Astra — `0102942`: live hour-of-day sun/sky lighting in WeatherSystem.ts / PacificWorld.ts)*

## Shadows & Occlusion

- [x] ~~Shadow Maps~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: Three.js shadow maps enabled in GameEngine.ts)*
- [ ] Cascaded Shadow Maps (CSM)
- [ ] Cascade Blending
- [ ] Virtual Shadow Maps
- [x] ~~PCF Soft Shadows~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: THREE.PCFSoftShadowMap in GameEngine.ts)*
- [ ] PCSS (Percentage-Closer Soft Shadows)
- [ ] Contact Shadows
- [ ] Screen-Space Shadows
- [ ] Distance Field Shadows
- [ ] Capsule Shadows
- [ ] Ray-Traced Shadows
- [ ] Cloud Shadows
- [ ] Shadow Bias / Slope Bias
- [x] ~~Ambient Occlusion (AO)~~ *(Implemented 2026-12-26 by Codex — `9252d1e`: Optional half-resolution N8AO uses one beauty render and skips extra transparency passes.)*
- [ ] SSAO
- [ ] HBAO+
- [ ] GTAO
- [ ] Ray-Traced AO (RTAO)
- [ ] Distance Field AO
- [ ] Baked AO
- [ ] Specular Occlusion
- [ ] Micro-Shadowing
- [ ] Horizon-Based Occlusion

## Reflections

- [ ] Screen-Space Reflections (SSR)
- [ ] Hi-Z SSR
- [ ] Reflection Probes
- [ ] Reflection Captures
- [ ] Box-Projected / Parallax-Corrected Cubemaps
- [ ] Planar Reflections
- [ ] Ray-Traced Reflections
- [ ] Hybrid Reflections (SSR + RT Fallback)
- [ ] Stochastic SSR
- [ ] Glossy Reflections
- [ ] Fresnel
- [ ] Specular Highlights
- [ ] Specular Anti-Aliasing

## Ray Tracing & Path Tracing

- [ ] Hardware Ray Tracing
- [ ] Ray Queries / Inline Ray Tracing
- [ ] BVH (Bounding Volume Hierarchy)
- [ ] TLAS / BLAS
- [ ] RT Global Illumination (RTGI)
- [ ] RT Reflections
- [ ] RT Shadows
- [ ] RT Translucency
- [ ] RT Caustics
- [ ] Path Tracing
- [ ] Denoising
- [ ] SVGF / Temporal Denoiser
- [ ] NRD-style Denoising
- [ ] Importance Sampling
- [ ] Blue Noise Sampling

## Materials & Surfaces

- [x] ~~PBR (Physically Based Rendering)~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: 2048px weathered PBR Catalina & aircraft materials)*
- [x] ~~Metallic / Roughness Workflow~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: PBR metalness/roughness textures in CatalinaTextures.ts)*
- [ ] Albedo / Base Color
- [ ] Normal Maps
- [ ] Detail Normal Maps
- [ ] Roughness Maps
- [ ] Height Maps
- [ ] Parallax Occlusion Mapping (POM)
- [ ] Displacement
- [ ] Tessellation
- [ ] Micro-Displacement
- [ ] Triplanar Mapping
- [ ] Layered Materials
- [ ] Material Blending
- [ ] Vertex Color Blending
- [ ] Height-Based Blending
- [ ] Clear Coat
- [ ] Anisotropy
- [ ] Sheen
- [ ] Thin-Film Iridescence
- [ ] Subsurface Scattering (SSS)
- [ ] Screen-Space Subsurface Scattering
- [ ] Translucency
- [x] ~~Two-Sided Foliage Shading~~ *(Implemented 2026-12-17 by Codex — `6dfda84`: double-sided grass blades)*
- [ ] Transmission
- [ ] Multi-Scatter Energy Compensation
- [ ] GGX / Microfacet BRDF
- [x] ~~Detail Textures~~ *(Implemented 2026-12-20 by Codex — `dc75524`: Mineral albedo and close-up turf grain)*
- [ ] Texture Atlases
- [ ] Trim Sheets
- [x] ~~Tileable Textures~~ *(Implemented 2026-12-20 by Codex — `dc75524`: Wrapped gravel and fracture seams on Pacific slopes)*
- [ ] Texture Bombing / Anti-Tiling
- [ ] Stochastic Texturing
- [x] ~~Decals~~ *(Implemented 2026-12-20 by Codex — `6c61519`: Batched surface damage on the wing and tail sections.)*
- [ ] Deferred Decals
- [ ] Mesh Decals
- [ ] Wear & Tear / Edge Wear
- [x] ~~Weathering~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: weathered riveted hull/panel textures in CatalinaTextures.ts)*
- [ ] Grime / Dirt Masks
- [ ] Curvature Maps
- [ ] Wetness / Rain Puddles
- [ ] Snow Accumulation
- [ ] Moss / Age Layers
- [x] ~~Procedural Materials~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: procedural PBR canvas & ocean/sky shaders)*

## Geometry & Detail

- [x] ~~Show a live 3D scene for the selected map and sortie.~~ *(Implemented 2026-12-22 by Codex — `500c4da` — The menu uses a dedicated camera, animated water, aircraft, island profiles, runway and carrier staging. Tasman uses approximate mountain ranges to avoid the terrain download.)*

- [x] ~~Bring the six other aircraft closer to the Catalina in close views.~~ *(Implemented 2026-12-21 by Codex — `30e78c3` — Added model-specific cockpit hardware, surface markings and mechanical parts. Distant aircraft keep the cheaper geometry.)*

- [x] ~~Level of Detail (LOD)~~ *(Implemented 2026-12-26 by Codex — `f31eec9`: Batch nearby shore assets at 150 m and revert beyond 180 m. Distant instances retain lightweight geometry.)*
- [ ] HLOD (Hierarchical LOD)
- [ ] Virtual Geometry (Nanite-style)
- [ ] Meshlets / Cluster Culling
- [ ] GPU-Driven Rendering
- [ ] Indirect Draw
- [x] ~~Instancing~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: instanced foliage/world props in PacificWorld.ts)*
- [ ] Hierarchical Instanced Meshes
- [ ] Impostors
- [ ] Octahedral Impostors
- [ ] Billboards
- [ ] Mesh Simplification
- [ ] Bevel / Chamfer Edges
- [ ] Weighted Normals
- [ ] Smoothing Groups
- [ ] Silhouette Detail
- [ ] Kitbashing
- [ ] Modular Assets
- [ ] Frustum Culling
- [ ] Occlusion Culling
- [ ] Hi-Z Occlusion
- [ ] Distance Culling
- [ ] Streaming
- [ ] Virtual Texturing
- [ ] Runtime Virtual Texturing
- [ ] Mipmapping
- [ ] Texture Streaming

## Atmosphere & Sky

- [x] ~~Fly through weather fronts and the eye of a hurricane~~ *(Implemented 2026-12-26 by Codex — `d152b9b`: Sample moving cloud cells for fog, turbulence, gusts, precipitation and recoverable icing. The render uses batched, shaded cloud sprites, branching lightning and delayed stereo thunder. Reduced motion suppresses the lightning flash. New Forces flights and ordinary Pacific Free Flight use the layer.)*

- [x] ~~Shared formation weather~~ *(Implemented 2026-12-17 by Codex — `44a7135`: wingmen follow measured lead weather, mission lighting and ocean timing while retaining position-dependent wind effects)*

- [ ] Physical Sky Atmosphere
- [ ] Rayleigh Scattering
- [ ] Mie Scattering
- [ ] Aerial Perspective
- [ ] Height Fog
- [ ] Exponential Height Fog
- [ ] Volumetric Fog
- [ ] Froxel Fog
- [x] ~~God Rays / Light Shafts~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: golden-hour volumetric sky & god-rays in PacificWorld.ts)*
- [ ] Crepuscular Rays
- [ ] Volumetric Clouds
- [ ] Cloud Shadows
- [x] ~~Sky Dome~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: procedural sky dome in PacificWorld.ts)*
- [ ] Star Field / Night Sky
- [ ] Moonlight
- [x] ~~Weather System~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: dynamic Pacific weather + 0102942 live weather controls in WeatherSystem.ts)*
- [x] ~~Rain / Snow Particles~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: tropical squall rain particles in PacificWorld.ts)*
- [x] ~~Wind System~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: directional wind & gusts in WeatherSystem.ts)*
- [ ] Dust / Haze
- [ ] Heat Shimmer

## Water

- [ ] FFT Ocean
- [x] ~~Gerstner Waves~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: 6-wave directional ocean swells in PacificWorld.ts)*
- [ ] Water Caustics
- [ ] Underwater Fog
- [ ] Refraction
- [x] ~~Foam~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: shoreline surf & ocean wave foam in PacificWorld.ts)*
- [x] ~~Shoreline Waves~~ *(Implemented 2026-12-27 by Codex — `1b632c0`: foam and backwash follow the waterline, with spray at submerged arch feet and exposed headlands.)*
- [x] ~~Variable swell across ocean flights~~ *(Implemented 2026-12-27 by Codex — `1b632c0`: two overlapping wave sets modulate the weather-driven sea. Surface lighting, floating craft and wakes respond to passing crests.)*
- [ ] Flow Maps
- [x] ~~Depth-Based Water Color~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: shallow turquoise island lagoons vs deep Pacific in PacificWorld.ts)*
- [ ] Water Reflections
- [ ] Wet Surfaces
- [ ] Ripples

## Foliage & Nature

- [x] ~~Foliage Wind Animation~~ *(Implemented 2026-12-17 by Codex — `6dfda84`: Pacific and Tasman vegetation responds to wind)*
- [x] ~~Vertex Wind~~ *(Implemented 2026-12-17 by Codex — `6dfda84`: per-vertex flex and world-space gusts)*
- [ ] Pivot Painter
- [x] ~~Grass Instancing~~ *(Implemented 2026-12-17 by Codex — `6dfda84`: NZMK runway verges)*
- [ ] Grass Interaction
- [ ] Tree Impostors
- [ ] Foliage Translucency
- [ ] Leaf Backlighting
- [ ] Alpha-to-Coverage
- [ ] Dithered LOD Transition
- [x] ~~Procedural Scattering~~ *(Implemented 2026-12-17 by Codex — `6dfda84`: terrain-aware trees and shelterbelts)*
- [x] ~~Biome Rules~~ *(Implemented 2026-12-26 by Codex — `f31eec9`: Alpine conifers, tropical crowns, cycads, stepped mesas and glacial peaks. Elevation, slope and moisture influence appearance.)*
- [x] ~~Scale up extreme-weather missions and build distinct cavern approaches.~~ *(Implemented 2026-12-26 by Codex — `f31eec9`: Mission ridges share collision and chart heights. Fourteen cave shells, spiral storm bands, sixteen waterfalls and banking flocks.)*
- [x] ~~Ground Cover~~ *(Implemented 2026-12-17 by Codex — `6dfda84`: tufts along grass strips and apron)*
- [ ] Rocks & Debris Scattering
- [ ] Terrain Blending
- [ ] Landscape Layers

## Post-Processing & Camera

- [x] ~~Portrait flight framing~~ *(Implemented 2026-12-17 by Codex — `95dd916`: extend external camera boom and widen cockpit field of view on narrow screens)*

- [ ] HDR Rendering
- [x] ~~Tone Mapping~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: renderer tone mapping in GameEngine.ts)*
- [x] ~~ACES~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: THREE.ACESFilmicToneMapping in GameEngine.ts)*
- [ ] Filmic Tone Curve
- [ ] AgX
- [ ] Color Grading
- [ ] LUTs
- [ ] Auto-Exposure / Eye Adaptation
- [ ] EV100 Exposure
- [ ] Local Exposure
- [ ] Bloom
- [ ] Lens Flare
- [ ] Anamorphic Flare
- [ ] Depth of Field (DoF)
- [ ] Bokeh
- [ ] Motion Blur
- [ ] Per-Object Motion Blur
- [ ] Chromatic Aberration
- [ ] Vignette
- [ ] Film Grain
- [ ] Lens Distortion
- [ ] Sharpening
- [ ] Physical Camera (Aperture, Shutter, ISO)
- [ ] Cine Camera
- [ ] Focal Length / Sensor Size
- [x] ~~Camera Shake~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: trauma/recoil/touchdown/stall buffet camera shake in CameraRig.ts)*
- [ ] White Balance

## Anti-Aliasing & Upscaling

- [ ] TAA (Temporal Anti-Aliasing)
- [ ] TSR (Temporal Super Resolution)
- [ ] DLSS
- [ ] FSR
- [ ] XeSS
- [ ] MSAA
- [ ] FXAA
- [x] ~~SMAA~~ *(Implemented 2026-12-26 by Codex — `9252d1e`: Optional medium SMAA replaces grade smoothing before lens effects. Both optional passes suspend under frame pressure.)*
- [ ] Temporal Reprojection
- [ ] Jitter
- [ ] Motion Vectors
- [x] ~~Dynamic Resolution~~ *(Implemented 2026-12-17 by Codex — `6dfda84`: adaptive 3D pixel ratio with full quality override)*
- [ ] Frame Generation

## Animation & Characters

- [x] ~~Formation aircraft animation~~ *(Implemented 2026-12-17 by Codex — `12bf9c2`: animated twin props on a shared three-draw aircraft model)*

- [ ] Skeletal Animation
- [ ] Control Rig
- [ ] IK (Inverse Kinematics)
- [ ] Full-Body IK
- [ ] Foot IK / Foot Placement
- [ ] Motion Matching
- [ ] Animation Blending
- [ ] Blend Spaces
- [ ] State Machines
- [ ] Root Motion
- [ ] Motion Warping
- [ ] Procedural Animation
- [ ] Additive Animation
- [ ] Ragdoll
- [ ] Physical Animation
- [ ] Cloth Simulation
- [ ] Hair / Groom
- [ ] Strand Hair
- [ ] Facial Animation
- [ ] Blend Shapes / Morph Targets
- [ ] Eye Shading
- [ ] Skin Shading
- [ ] Secondary Motion
- [ ] Retargeting

## VFX & Physics

- [x] ~~Particle Systems~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: flare smoke, spray, flak & explosion particles in MissionEntities.ts)*
- [ ] GPU Particles
- [ ] Niagara-style VFX
- [ ] Flipbook Textures
- [ ] Soft Particles
- [ ] Fluid Simulation
- [x] ~~Smoke / Fire Simulation~~ *(Implemented 2026-12-27 by Codex — `ba085c4`: aerial firefighting smoke and steam follow the active burn and repeated water drops.)*
- [ ] Destruction
- [ ] Fracture
- [ ] Rigid Body Physics
- [x] ~~Vehicle Physics~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: 6-DOF quaternion flight dynamics & flying-boat hydrodynamics in FlightDynamics.ts)*
- [ ] Soft Body
- [ ] Debris
- [ ] Impact Effects
- [ ] Screen-Space Effects

## Game Feel

- [x] ~~Offer manual propeller and cooling controls with audible RPM changes, cockpit feedback and thermal tradeoffs.~~ *(Implemented 2026-12-26 by Codex — `bfc5f8a`: Automatic by default. Fine pitch gives takeoff thrust, coarse pitch reduces cruise heat and open cooling adds drag. Circuits retain automatic control.)*
- [x] ~~Fly a wounded Catalina on one radial in co-op and duel combat.~~ *(Implemented 2026-12-26 by Codex — `3a52c67`: Lead loses left power, wing loses right below 65% hull. Cutout at 30%. Opposite rudder advice, visible smoke and windmilling props. Only co-op can repair in these matches.)*
- [x] ~~Give the Skyhawk and Spitfire distinctive cabins and exterior fittings without extra material passes.~~ *(Implemented 2026-12-26 by Codex — `6ca066b`: Wheel fairings, cuffed struts and visor clips on the trainer. Wing-root fillets, engine fairings and sight controls on the fighter. Keep remote geometry unchanged.)*
- [x] ~~Make flying skill and terrain cover decisive in a chase through the fiord.~~ *(Implemented 2026-12-27 by Codex — `d96281c`: Fly below 300 m past an orange smoke signal, then navigate the bends with two Mustangs in pursuit. A hard break forces an overshoot, a ridge cuts line of sight and mist shortens tracking range. Sound to Sea gives four seconds to evade, Homeward Run gives three and Stirling Switchback gives 2.5. Members of a co-op flight share points and can alternate passes. Either hunter holding a continuous lock ends the run.)*
- [x] ~~Fly together through Milford Sound with a navigator on the crew chart.~~ *(Implemented 2026-12-27 by Codex — `787f0d6`: The pilot and navigator share relief and nine landmarks. A chart tap sets the assigned pilot’s destination. The inbound guide faces the water. The lobby fetches the selected raster once, with data saver respected. A small crew has about 647 m of runway ahead of the lead. A full room gets 427 m, so the briefing suggests calm air or wind from 320°. Pilots without a clear station enter above terrain.)*
- [x] ~~Make a low flight up Milford Sound feel different from an alpine crossing.~~ *(Implemented 2026-12-27 by Codex — `6c6decb`: Dark water picks up reflected relief. Banks of mist drift past forested walls, Stirling Falls pours into the sound, and three moving tour boats give the valley scale. Aircraft can approach from the water or depart the short NZMF strip. Menu scenery is a compressed interpretation of each start.)*
- [x] ~~Fly a precision jump above the Clutha valley at Wānaka.~~ *(Implemented 2026-12-27 by Codex — `0c1847a`: A striped canopy passes over the field in the menu. Choose the full Cessna climb or five seconds to the ideal exit. Circle a chevron target beside NZWF, judge opening height and flare inside 12 m. Ground clearance follows the terrain, glide guidance uses the landing elevation and a water landing earns no points.)*
- [x] ~~Make Glendhu Bay a mountain dogfight and nonviolent pursuit venue.~~ *(Implemented 2026-12-27 by Codex — `00fce79`: Opposite approaches over the islands, rising ground that masks incoming shots, and a separate two-kilometre radius Air Tag course across both shores. Hāwea has its own waterline for bailouts, hull damage and pickup.)*
- [x] ~~Fly in formation over Wānaka and navigate either alpine region from the Ops seat.~~ *(Implemented 2026-12-27 by Codex — `dd3207b`: Pilots line up at NZWF, join over the correct lake level, and keep independent destinations. Ops can send a new route from a phone and read distance, bearing and heading on a locally drawn terrain chart. Camera controls remain available.)*
- [x] ~~Connect two alpine lakes at different elevations with an autumn flying route from Wānaka.~~ *(Implemented 2026-12-27 by Codex — `b6bbc25`: Match water contact and shoreline geometry on both lakes, give NZWF its own windsocks, hangars and approach guidance, and let pilots start among poplars, snowy ridges or open water.)*
- [x] ~~Trace a mountain rescue signal from a ridge camp to a lake evacuation.~~ *(Implemented 2026-12-27 by Codex — `5412916`: Hikers, tent, animated flag, flare, smoke and floating raft. Crews search, descend and hold alongside for four seconds. Shared progress preserves individual pilot holds. Approach cues and optional assistance support water landings.)*
- [x] ~~Fly New Zealand in formation with other pilots on the same terrain.~~ *(Implemented 2026-12-27 by Codex — `ae01034`: Queenstown pilots line up 46 m apart or join behind the lead after terrain checks. Formation chart shows callsign, distance, bearing and relative height. Navigation tasks can be shared with Ops. Both regions have mobile NAV and takeoff cues based on aircraft speed.)*
- [x] ~~Open the Frankton valley to aerial pursuits and team combat.~~ *(Implemented 2026-12-27 by Codex — `3a55799`: Air Tag runs down the lake with ridge cover. Combat pilots share a terrain chart and airport datum. Bots scan for climbing ground and turn toward lower passes.)*
- [x] ~~Fly Queenstown across real elevation, with a readable alpine skyline, both runway approaches and shore settlements.~~ *(Implemented 2026-12-27 by Codex — `43273ae`: Solo NZQN uses an 80 m elevation grid with local embankment, forest belts, procedural alpine materials and terrain detail levels. Separate lake and sea coast textures protect Motueka. Settlements and connecting streets are illustrative.)*
- [x] ~~Keep the offline comparison above the fold with dozens of scenes.~~ *(Implemented 2026-12-27 by Codex — `0b7446e`: Single-row navigation and a grouped view picker keep the controls and gameplay together at 390 px.)*
- [x] ~~Show illustrated medals, flight goals and progress from debrief through pilot transfer.~~ *(Implemented 2026-12-27 by Codex — `a6d06a1`: Ten earned and locked designs. A new award appears on its first debrief and stays with that pilot. Low flight uses horizontal distance below 30 m of local terrain or sea clearance. Water landings require slowing to taxi speed.)*
- [x] ~~Let pilots choose between radar suppression and cutting off fighter launches, with lasting visible damage.~~ *(Implemented 2026-12-27 by Codex — `3441428`: Operation Blackout branches into a two-vessel strike or reconnaissance run. Fires and ruptured tanks persist. Projected impact cues show lateral error and release timing.)*
- [x] ~~Race other pilots through a shared canyon course with readable standings and safe re-entry.~~ *(Implemented 2026-12-26 by Codex — `5b29349`: Matching Catalinas start together. Rival gaps show gates or metres. A crash costs five seconds and restarts the current leg. The first finish opens a final 30-second window within the course deadline.)*
- [x] ~~Read upcoming turns on the flight chart and review time lost on a cavern approach.~~ *(Implemented 2026-12-26 by Codex — `56ac2c0`: Preview the selected approach in the lobby, time the actual swept gate crossing and jump to the biggest single-leg loss against a matching best flight.)*
- [x] ~~Review the best racing line alongside the just-finished lap on every Pacific circuit.~~ *(Implemented 2026-12-26 by Codex — `d9a082b`: Numbered gates, time scrub, gate steps and 1× to 8× playback. Preserve exact gate samples during trace thinning.)*
- [x] ~~Keep pilot paint visible to co-op partners and identify arena teammates across fighter detail levels.~~ *(Implemented 2026-12-26 by Codex — `30fade3`: Red and blue bands use the existing wing panels and distant geometry. Blue has a split stripe up close. Duels retain stock paint.)*
- [x] ~~Match chart coastlines and summit heights to the actual islands.~~ *(Implemented 2026-12-26 by Codex — `7c9eab0`: The map uses shaded relief, shelves and contour bands. Expanded Pacific charts include a metric grid. Non-arena flights can see actual peak elevations where space allows.)*
- [x] ~~Fly from a tracked seat with physical instruments and a cockpit flight card.~~ *(Implemented 2026-12-26 by Codex — `524538e`: A metre of head motion moves the viewpoint one world metre. Recenter restores forward yaw without levelling the aircraft. No flat HUD, post-processing or artificial camera shake in the headset.)*
- [x] ~~Give rescue crews a common visual reference for calls and spotted contacts.~~ *(Implemented 2026-12-26 by Codex — `1a2b17c`: Show the sender, position and changing range of each sighting. Keep captions clear of one another and open remote stations straight into camera view.)*
- [x] ~~Show the changing rescue objective in flight and recognise individual crew contributions on return.~~ *(Implemented 2026-12-26 by Codex — `eb3d234`: Custom missions announce reinforcement waves during pickup and return. Peaceful runs stay peaceful. The shared grade expands into citations and role results.)*
- [x] ~~Follow the wreck through touchdown with surface-specific secondary impacts.~~ *(Implemented 2026-12-26 by Codex — `56d81f0`: After the initial flash the camera tracks the fuselage. Ground fragments skid with sparks and dust, water fragments throw spray and sink. A two-line fate banner distinguishes crew uncertainty from a confirmed loss.)*
- [x] ~~Show clear recovery choices when a multiplayer flight is interrupted.~~ *(Implemented 2026-12-26 by Codex — `7d58810`: Connection loss stops a live hosted mission without a defeat. Keep Reconnect for a surviving arena, clear expired codes for a closed crew room and focus the available action after settings close.)*
- [x] ~~Give the bombing crew an identifiable shore target with fire they can suppress.~~ *(Implemented 2026-12-26 by Codex — `896d785`: Coastal Strike pairs twin tracking barrels with a rotating radar, ranging fire, terrain cover, a burnt gun pit, chart symbol and shared two-target debrief.)*
- [x] ~~Make the return from a successful strike a choice between engagement and evasion.~~ *(Implemented 2026-12-26 by Codex — `c0bf18e`: An early sinking triggers fighter pairs at 0, 7 and 14 seconds. Radar loss stops later launches. Ridges block firing lanes. The HUD separates the threat count from the next order and the crew can finish without shooting down the patrol.)*
- [x] ~~Fly against other pilots above the Motueka strip and use high ground for cover.~~ *(Implemented 2026-12-26 by Codex — `34135d8`: Referee checks ridge obstruction, bots allow for rising terrain and combat starts on the 2 km chart. Air Tag draws its boundary around the airfield on the landscape and the chart. Landscape phones separate the score from the flight readout.)*

- [x] ~~Give the Tasman approach distinctive visual references from jump altitude to the runway.~~ *(Implemented 2026-12-26 by Codex — `3cd08fb`: District roads, gardens and roof variants follow the 1,743 simulated homes. NZMK hangars have individual markings. Mown verges and orchard rows lead to the field. Terrain tiles share edge normals and the bay has tidal margins derived from the existing height samples.)*

- [x] ~~Fly a jump run, step out in first person and steer home to Motueka.~~ *(Implemented 2026-12-26 by Codex — `65b78fc`: The Cessna carries on as the camera falls away. Gloves, wrist altimeter, strap tension, wind noise and fabric movement convey the opening. The 50 m grass target rewards accurate landings and a low flare.)*

- [x] ~~Guide the Tasman pilot from final approach through water pickup.~~ *(Implemented 2026-12-26 by Codex — `fed9e2d`: Glide cues, distress flare and closing speed support manual approaches. Optional Water assist flies the approach with stick override. Separate taxi and cover starts give the crew distinct jobs. The debrief names the pilot who made contact.)*

- [x] ~~Guide a wingman to a crew after parachuting into Tasman Bay.~~ *(Implemented 2026-12-26 by Codex — `739e77e`: Steer beneath the canopy, signal from the actual touchdown location and fire a flare at 100 m. The rescue pilot uses bearing, distance and water speed to hold alongside for three seconds.)*

- [x] ~~Keep the crew involved after the Catalina sinks in Tasman Bay.~~ *(Implemented 2026-12-26 by Codex — `b1d1992`: A drifting camera follows the raft, visible smoke marks the call, and the second flare guides the launch alongside. A cut to the aft deck shows the survivors aboard.)*

- [x] ~~Handle a disruptive pilot without interrupting the flight.~~ *(Implemented 2026-12-26 by Codex — `46279db`: Squadron and Crew offer per-player actions. Confirm removal by callsign with Cancel focused first. Locking also unlists the room. A removed player returns to Host or join.)*

- [x] ~~Find an open flight directly in the room panel.~~ *(Implemented 2026-12-26 by Codex — `f7bc381`: Browse and refresh on demand. Review the mode, map and occupancy before joining, then pick a seat. The host controls listing separately from locking.)*

- [x] ~~Signal after sinking and float clear of a downed Catalina.~~ *(Implemented 2026-12-26 by Codex — `79eb3b3`: A seated survivor raises a flare from a shared raft mesh that follows local swell. The water detail moves with the survivor, and the rescuer gets taxi speed guidance.)*

- [x] ~~Give the Catalina crew a chance to save a breached hull.~~ *(Implemented 2026-12-26 by Codex — `e1fa4f9`: Hold level at idle below 15 kt. The pilot or Ops starts the eight-second pump. Watch twin jets through the hull camera or see an unattended aircraft roll and sink.)*

- [x] ~~Recover on CV-47 and launch again.~~ *(Implemented 2026-12-26 by Codex — `90d65cf`: Glide guidance, arrest, service and launch on a moving deck. Distant island reflections fade on final.)*
- [x] ~~Fly a low naval strike with a shared bombardier sight.~~ *(Implemented 2026-12-26 by Codex — `a5f7f3e`: A circle and diamond compare course and intercept. Allow 60 m to arm. Reload takes six seconds. Switch to bombs for the radar.)*

- [x] ~~Steer a parachute, light a distress flare and wait for a human rescue~~ *(Implemented 2026-12-26 by Codex — `4822a5f`: Authoritative ocean and terrain checks, a yellow raft, directional guidance and a three-second pickup. Kill attribution and the rescue medal are independent.)*
- [x] ~~Let distance and aircraft paint identify pilots in an arena~~ *(Implemented 2026-12-26 by Codex — `4822a5f`: Nearby transmission cuts out past one kilometre. Shared paint retains team markings across detail levels.)*

- [x] ~~Let relief outcomes direct the next assignment~~ *(Implemented 2026-12-26 by Codex — `2fb063e`: Three routes with distinct consequences. Abandoning a flight preserves the assignment. Cargo mass and sea state shape each approach.)*
- [x] ~~Teach precision through a visible lead aircraft and personal bests~~ *(Implemented 2026-12-26 by Codex — `2fb063e`: Twelve gates follow smoke trails. Circuit pilots compare splits with an optional ghost.)*
- [x] ~~Give airfields tactical value and clear capture cues~~ *(Implemented 2026-12-26 by Codex — `2fb063e`: Six uncontested seconds unlock forward spawns. Hostile incursions suspend them.)*
- [x] ~~Bring the shoreline and apron to life~~ *(Implemented 2026-12-26 by Codex — `2fb063e`: Batched flocks scatter near aircraft. Tasman vehicles and crew respond to approaches without new collision volumes.)*

- [x] ~~Make flying, searching and rescue the objective in Forces of Nature~~ *(Implemented 2026-12-26 by Codex — `d152b9b`: Solo pilots protect 18 villages across six maps, traverse a hurricane, follow signals to a drifting raft, land on one engine, or race through 14 physical arches. A full 2,000 L tank adds 2,000 kg. Shared firefighting tracks individual water loads. Shared volcanic evacuation credits each group to one plane and requires its own tender pass.)*
- [x] ~~Add Air Tag and editable touch controls~~ *(Implemented 2026-12-26 by Codex — `d152b9b`: Three-minute unarmed chase, two-second tags within 150 m, terrain cover, solo bots and online score continuity. The touch editor shares live button geometry, size and opacity, with separate portrait and landscape saves.)*

- [x] ~~Fly a changing volcanic rescue with real water approaches~~ *(Implemented 2026-12-22 by Codex — `a7ab310`: Choose Standard, Heavy lift, Aftershocks, Ashfall or a random incident. Three timed water pickups lead back to the tender. Passengers add 75 kg each. The first touchdown on each final approach earns a landing grade. Ash dims the horizon and gusts disturb the Catalina near the plume. The map marks the surge radius. Retry preserves the route, while New route changes the sites.)*

- [x] ~~Show aircraft and readiness in the centre of the lobby while editing settings~~ *(Implemented 2026-12-22 by Codex — `2a67bc1` — Centre column or narrow-screen strip)*
- [x] ~~Hold R3 for push-to-talk and tap for landing gear~~ *(Implemented 2026-12-22 by Codex — `2a67bc1` — 320 ms hold after joining voice, custom mappings take priority)*
- [x] ~~Let the host return everyone to the room and keep individual departure separate~~ *(Implemented 2026-12-22 by Codex — `2a67bc1` — 12 seconds for final scores, Quick Play keeps its vote)*

- [x] ~~Give all pilots the same match setup view~~ *(Implemented 2026-12-22 by Codex — `6fc0ab4` — Guests follow host changes in the right panel and use Crew for personal choices.)*

- [x] ~~Align multiplayer and solo flight setup~~ *(Implemented 2026-12-22 by Codex — `8e9e164` — Keep the selected mode on the left and show settings on the right, stacking on narrow screens.)*

- [x] ~~Preserve round credit during host changes and reuse bot targeting buffers~~ *(Implemented 2026-12-22 by Codex — `25cbb8f` — Settle timed free-for-all before removing a departing winner. Reconnects recover the winning identity and personal capture totals, without restoring flag possession. Bot target selection reuses array storage.)*

- [x] ~~Clear mission exits and compact touch menus~~ *(Implemented 2026-12-22 by Codex — `25cbb8f` — Menu opens flight controls. Exit mission records an unfinished solo flight as Departed. Direct Leave room is available from connected duel and crew results. Manual respawn displays directional controller hints.)*

- [x] ~~Reliable aircraft selection and direct returns to Crew lobby~~ *(Implemented 2026-12-22 by Codex — `25cbb8f` — Guests can retry unconfirmed kits. The latest draft survives delayed replies. Host edits stay private until confirmed with the controller. A completed hosted arena now leads directly to room controls. Quick Play shows its ballot from pause and waits for open dialogs to close before revealing the result.)*

- [x] ~~Regression checks for hosted pilot choices, direct exits and Fly packaging~~ *(Implemented 2026-12-22 by Codex — `2dd2186` — Coverage for rapid edits, mobile Quick Play departure, host duel departure, aircraft chosen before creating a carrier room and the static imports required at runtime. No shipped game code changed.)*

- [x] ~~Leave multiplayer from pause and results, and retain aircraft selection across room updates~~ *(Implemented 2026-12-22 by Codex — `d31f96f` — Leave match works from an active online flight or hosted results. Roster updates respect rapid selection changes and normal completed rounds accept next-flight kits. Duels explain their Catalina restriction. Added missing server modules to the Fly build.)*

- [x] ~~Aerial Capture the Flag (Flag Run) in Solo Play and Multiplayer~~ *(Implemented 2026-12-22 by Codex — `a386ccd` — First to three captures or most at five minutes. Paired launch lanes, AI runners and escorts, first-person compass guidance, map markers, personal medals and portable capture records. Lost signals suspend stale calls and respawn. Controller navigation stays in the selected menu column.)*

- [x] ~~Show fighter breakups to nearby pilots and recover from a paused duel disconnect~~ *(Implemented 2026-12-22 by Codex — `206c7b4` — All four fighter shapes shed the damaged section and trail smoke toward impact. The wreck predictor checks higher ridges. HUD markers follow screen position without rewriting unchanged health bars. A paused duel shows its result on disconnect.)*

- [x] ~~Reduce busy-room traffic and smooth clustered position updates~~ *(Implemented 2026-12-22 by Codex — `acbab5b` — Rooms with eight or more aircraft can send complete compact snapshots, with separate queues for older clients. Rapid pose bursts keep the most recent valid position until the next eligible update.)*

- [x] ~~Select individual aircraft and weapons before a hosted battle~~ *(Implemented 2026-12-22 by Codex — `b159f31` — The relay validates launch kits for each pilot. Returning players retain their equipment and later Quick Play rounds respect the voted aircraft. A rejected position send retries with a fresh pose.)*

- [x] ~~Show personal round reports and improve dogfight tracking~~ *(Implemented 2026-12-22 by Codex — `4ae4995` — The results panel shows personal kills, assists and losses. Tied markers favour the closer aircraft. AI holds fire beyond range and ignores protected attack targets. Ended voice tracks offer reconnection.)*

- [x] ~~Show available flights before the first click.~~ *(Implemented 2026-12-22 by Codex — `bc0e531` — Start on Rescue with Solo Play expanded. Host and invite links bypass the solo list.)*

- [x] ~~Keep the top edges of both menu columns level across mode changes.~~ *(Implemented 2026-12-22 by Codex — `55761eb` — The logo sits above the buttons. Narrow phones stack settings below the modes.)*

- [x] ~~Keep Solo Play modes visible while pilots configure their flight.~~ *(Implemented 2026-12-22 by Codex — `f227d24` — One live preview between the mode list and flight setup. Narrow screens stack the panels and Custom mission opens the full editor.)*

- [x] ~~Browse modes and manage the room in the same Multiplayer view.~~ *(Implemented 2026-12-22 by Codex — `b2af9d4` — Reframe the aircraft between mode and room controls. Stack the form and modes on narrow screens.)*

- [x] ~~Show the current flight behind a dedicated pause menu.~~ *(Implemented 2026-12-22 by Codex — `251275d` — Resume is primary. Online play has a separate warning. Setup requires an explicit action.)*

- [x] ~~Guide pilots through battle setup in order.~~ *(Implemented 2026-12-22 by Codex — `3a66e11` — Solo Play and Multiplayer both offer free flight. Battle rules appear ahead of the map, aircraft and bot setup. Quick Play displays its fixed timer and vote once.)*

- [x] ~~Keep the aircraft in sight while browsing flights and checking squad readiness.~~ *(Implemented 2026-12-22 by Codex — `c54e748` — Three inline category menus replace the full-screen chooser. A collapsible roster displays role and readiness.)*

- [x] ~~Make each flight type discoverable from home.~~ *(Implemented 2026-12-22 by Codex — `7b91344` — All modes groups 18 shortcuts by intent. Tasman sits alongside Pacific under Free flight.)*
- [x] ~~Keep launch within reach on small phones.~~ *(Implemented 2026-12-22 by Codex — `dd098ce` — Scale the preview gap for short portrait screens.)*

- [x] ~~Run a Quick Play playlist with votes between rounds.~~ *(Implemented 2026-12-22 by Codex — `500c4da` — Solo and hosted dogfights share one referee. Choose between three cards for 15 seconds, then rotate into the selected round.)*
- [x] ~~Enable sustained climbs through 3,000 metres and model aircraft service ceilings.~~ *(Implemented 2026-12-22 by Codex — `500c4da` — Altitude reduces available power rather than clipping position. The Pacific boundary turn preserves airspeed.)*

- [x] ~~Keep throttle and rudder independent on the four-axis TCA stick.~~ *(Implemented 2026-12-21 by Neon — `c3fbcaf` — Verified on Fly v63 with a simulated controller.)*

- [x] ~~Choose either a kill race or a timed match.~~ *(Implemented 2026-12-21 by Codex — `1151d26` — 10, 15, 20 or 30 kills or 5, 7, 10 or 15 minutes. Ties go to overtime.)*

- [x] ~~Wait for the pilot to confirm the next aircraft and guns.~~ *(Implemented 2026-12-21 by Codex — `f5174d7` — A three-second minimum protects the replay. Respawn requires a fresh confirmation, with the round still running.)*
- [x] ~~Offer round limits for free-for-all and team matches.~~ *(Implemented 2026-12-21 by Codex — `f5174d7` — Initial score and clock controls were superseded by kill races or timed rounds in `1151d26`.)*
- [x] ~~Keep a selected enemy marked through crossing turns.~~ *(Implemented 2026-12-21 by Codex — `f5174d7` — Red brackets and a clock bearing persist to 3 km. Comma toggles lock and period checks behind while held.)*
- [x] ~~Double the flight ceiling and give dogfights room for vertical turns.~~ *(Implemented 2026-12-21 by Codex — `f5174d7` — 40 km dogfight cap, 20 km elsewhere. Gentler air thinning above 5 km in combat only. Bots pursue to 10 km outside control missions.)*

- [x] ~~Show where moving gunboats will be on bomb impact.~~ *(Implemented 2026-12-21 by Codex — `30e78c3` — Pilot and B-25 crew sights share patrol and fall-time predictions. A saved display toggle leaves the original cross in place.)*
- [x] ~~Show live movement and buttons while binding a joystick.~~ *(Implemented 2026-12-21 by Codex — `30e78c3` — Test inputs suspends menu navigation. Device selection isolates axis and button capture.)*

- [x] ~~Direct AI squadron mates during team battles.~~ *(Implemented 2026-12-21 by Codex — `1f2d512`: Cover, Attack, Regroup, Defend and Free hunt share a team cooldown. The server validates leaders and targets.)*
- [x] ~~Optionally launch from Pacific carriers.~~ *(Implemented 2026-12-21 by Codex — `1f2d512`: Map-specific launches from CV-47 in Free Flight and opposing decks in Team battle. One lane per team, airborne overflow and launch protection.)*
- [x] ~~Smooth remote aircraft and reduce crowded match costs.~~ *(Implemented 2026-12-21 by Codex — `1f2d512`: Bounded pose prediction, queue pressure checks and distant fighter models.)*
- [x] ~~Play recorded orchestral instruments and generated English radio calls.~~ *(Implemented 2026-12-21 by Codex — `1f2d512`: Two original orchestral loops, 47 short pilot clips including command replies and crew chat priority.)*
- [x] ~~Adjust live controls in Settings and during pause.~~ *(Implemented 2026-12-21 by Codex — `1f2d512`: Remaps update input and HUD prompts without restarting.)*
- [x] ~~Limit excessive forward and back stick pressure with optional pitch assist.~~ *(Implemented 2026-12-21 by Codex — `1f2d512`: Defaults on for new settings. Manual pilots retain both positive and negative stalls with directional cues.)*
- [x] ~~Remove the shared beta uptime cutoff on Fly.~~ *(Implemented 2026-12-21 by Codex — `1f2d512`: Timed team rounds keep the selected duration and overtime. The server still stops when idle.)*
- [x] ~~Add master audio controls to Flight settings.~~ *(Implemented 2026-12-21 by Codex — `2c6d08b`: Preview volume and mute, save across flights and sync the HUD and mute key. Crew chat stays independent.)*

- [x] ~~Fade an original lobby theme into the sound of radial engines starting.~~ *(Implemented 2026-12-20 by Codex — `da3f176`: First Light carries into a 1.8-second ignition cue. Solo flights cut in after 1.38 seconds. Online controls remain live.)*
- [x] ~~Carry the lobby horn motif into battle.~~ *(Implemented 2026-12-20 by Codex — `da3f176`: Soundings adds rhythmic cello and snare with independent music switches.)*
- [x] ~~Add situational dogfight radio calls.~~ *(Implemented 2026-12-20 by Codex — `da3f176`: Local English voices respond to damage, kills, threats and allied losses. Live crew voices take priority.)*
- [x] ~~Fly Fjord Run and Rift Valley.~~ *(Implemented 2026-12-20 by Codex — `b03f220`: Two mountain maps with water corridors, shared collision heights, bot clearance and 14 gates each.)*
- [x] ~~Choose individual allied and enemy bot aircraft.~~ *(Implemented 2026-12-20 by Codex — `b03f220`: Mix or select each slot and retain choices across respawns.)*
- [x] ~~Follow the attacker after death.~~ *(Implemented 2026-12-20 by Codex — `b03f220`: The existing camera briefly follows a surviving shooter during respawn.)*
- [x] ~~Add an original instrumental battle score.~~ *(Implemented 2026-12-20 by Codex — `b03f220`: Soundings plays during dogfights with a separate music switch.)*
- [x] ~~Reduce full-room simulation and remote aircraft work.~~ *(Implemented 2026-12-20 by Codex — `ef0c056`: Preserve 20 Hz and shot authority. Use a simpler hull for distant bots.)*
- [x] ~~Double dogfight height limits and give defensive turns more room to work.~~ *(Implemented 2026-12-20 by Codex — `86b9676`: Human hard cap 20 km, open pursuit 5 km. Reduce crowding and delay reacquisition after a break.)*
- [x] ~~Stop the multiplayer lobby jumping to the top on each camera refresh.~~ *(Implemented 2026-12-20 by Codex — `fba99b3`: Reset scrolling only on a real expanded-view transition. Reserve the latency line before the first reading.)*
- [x] ~~Recover blocked or paused crew audio and show outgoing microphone activity.~~ *(Implemented 2026-12-20 by Codex — `fba99b3`: Retry playback on user interaction, report signal when browsers expose it and reconnect muted without leaving the room.)*
- [x] ~~Compare matched cockpit and chase captures with per-frame rendering counts.~~ *(Implemented 2026-12-20 by Codex — `8b53a28`: The local gallery validates PNG dimensions, sample lengths and scene names before generating an interactive split view.)*
- [x] ~~Show a model-specific replay to spectators when a remote fighter takes the final fatal hit.~~ *(Implemented 2026-12-20 by Codex — `c8a4f73`: Use the matching aircraft and final pose. Leave bailouts and late joiners out of the destruction sequence.)*
- [x] ~~Keep a rear bearing beside zone guidance with the map off and widen remote Catalina team markings.~~ *(Implemented 2026-12-20 by Codex — `c8a4f73`: Protect climb and descent orders. Reuse existing wing and fin surfaces. Add a bright white spray jet and blue foam at water impacts.)*
- [x] ~~Warn pilots about enemies lining up behind them and mark the contact on the map.~~ *(Implemented 2026-12-20 by Codex — `1268557`: Clock bearing, height and distance follow the rendered opponent. Flight warnings and objectives take priority.)*
- [x] ~~Show Catalina team markings, section hit sparks and more convincing water contact.~~ *(Implemented 2026-12-20 by Codex — `1268557`: Remote Catalina bands, aligned smoke, gun splash, float spray, roundels, tender wash and clean final replay effects.)*
- [x] ~~Refine Motueka Airport and the Tasman approaches.~~ *(Implemented 2026-12-20 by Codex — `3c68fcf`: Detailed hangars, grass, road and orchard maps, 1,743 distinct homes and wheel contact. A conservative terrain filter corrects six isolated spikes before chart, collision and rendering.)*
- [x] ~~Export a clean aircraft photo from paused solo flight.~~ *(Implemented 2026-12-20 by Codex — `db8ecfa`: Separate camera and drag, pinch, roll, zoom or right-stick controls. Save PNG temporarily increases resolution up to a 1080p pixel budget and restores the flight buffer immediately.)*
- [x] ~~Aim the Catalina waist guns from their real swivel on desktop and touch.~~ *(Implemented 2026-12-20 by Codex — `d0e68fb`: Project lead and shots from the same axis, exclude the hull and reduce close-range flash. Drag to aim, hold Fire and double-tap to recenter. Remote gunner sights are clearer.)*
- [x] ~~Add wind-relative rain and layered storm skies while protecting instrument readability.~~ *(Implemented 2026-12-20 by Codex — `d0e68fb`: Rain animates from a static buffer, with one draw and a cockpit mask on the existing lens effect.)*
- [x] ~~Prepare cockpit vertex bindings before first use and recheck storm timing.~~ *(Implemented 2026-12-20 by Codex — `d0e68fb`: One scissored draw initializes a new seat. Measured a new Corsair and a replacement Mustang in a local arena.)*
- [x] ~~Preview paint on the selected aircraft in addition to the Catalina.~~ *(Implemented 2026-12-20 by Codex — `e27ff99`: The hangar previews locked finishes on all seven models. Apply saves unlocked paint to this pilot for solo play.)*
- [x] ~~Rebuild the Catalina flying-boat keel, greenhouse and pilot side panels.~~ *(Implemented 2026-12-20 by Codex — `e27ff99`: The stepped hull flows into the bow, both crew are behind glass and the cockpit has recessed controls.)*
- [x] ~~Batch Catalina cockpit hardware and measure camera entry for new arena fighters.~~ *(Implemented 2026-12-20 by Codex — `e27ff99`: Reduced forward interior submissions from 50 to 31 and delayed radar work until a visible panel update. First view latency remains variable.)*
- [x] ~~Show section damage and refine the aircraft skin.~~ *(Implemented 2026-12-20 by Codex — `6c61519`: Duel and arena hits mark the affected wing or tail in one batched layer. Single-engine and Mitchell panels gained weathering.)*
- [x] ~~Reduce unnecessary quality changes after stable flight and recheck storm frame times.~~ *(Implemented 2026-12-20 by Codex — `6c61519`: Automatic resolution confirms brief dips before changing quality. Sustained slow frames still trigger adjustment.)*
- [x] ~~Inspect all seven aircraft from outside and inside before launch.~~ *(Implemented 2026-12-20 by Codex — `5abde7c`: Hangar renders on demand. Touch, keyboard, mouse and controller browsing preserves the selected flight.)*
- [x] ~~Give fighters distinct windscreens, detailed blades and a working Catalina compass.~~ *(Implemented 2026-12-20 by Codex — `5abde7c`: The Mitchell and Cessna gain cabin details, solo arena retains paint through respawn and ocean fog depth matches land.)*
- [x] ~~Keep enemy ranges and the lead guide clear of cockpit instruments.~~ *(Implemented 2026-12-20 by Codex — `36b1d80`: An aircraft-specific projection accounts for camera turns. Six desktop and six emulated Galaxy cockpit captures had no estimated dial overlaps.)*
- [x] ~~Measure camera tap response on emulated Galaxy landscape.~~ *(Implemented 2026-12-20 by Codex — `36b1d80`: Under 39 ms worst frame gap over two cycles each. First tap to GPU-fence observations 85–86 ms include scheduling.)*
- [x] ~~Refresh reflected sky and ocean highlights, improve Catalina gauges and make the touch map usable with 15 bots.~~ *(Implemented 2026-12-20 by Codex — `62c0242`: One prefiltered marine reflection capture. Fixed duplicate contacts and the expanded map covering Fire and Flaps.)*
- [x] ~~Check whether dynamic resolution reallocations still interrupt view changes on integrated graphics.~~ *(Implemented 2026-12-20 by Codex — `62c0242`: An automatic 1080p storm run showed four resizes and up to 66.7 ms near them. Fixed resolution still had isolated 116.7 ms gaps.)*
- [x] ~~Resolve first winch camera stall due to late shader compilation.~~ *(Implemented 2026-12-20 by Codex — `3ad7dc0`: All viewing directions now prepare materials during loading. In the last instrumented Catalina run, no slow shader query occurred on either winch transition. Adaptive resize hitches remain possible.)*
- [x] ~~Light Motueka runway ends, windows and local aircraft at night.~~ *(Implemented 2026-12-20 by Codex — `3ad7dc0`: Warm distant buildings, direction-sensitive green and red threshold rows, local navigation lights and separate sun and moon directions share the current renderer.)*
- [x] ~~Reduce sustained fire rendering work in a 16-plane dogfight.~~ *(Implemented 2026-12-20 by Codex — `5156c95`: Two instanced tracer layers and three bounded effects batches bring the mean from 335 draws to 98 without changing shot simulation.)*
- [x] ~~Improve surface flight, directional aircraft shadows and rescue guidance.~~ *(Implemented 2026-12-20 by Codex — `dc75524`: Shadows follow seven silhouettes through banks. Spray batches replace per-puff draws. Rescue rings follow the waves and the tender and raft use fewer meshes.)*
- [x] ~~Refine island and Tasman surfaces, cockpit visibility, navigation and impact effects.~~ *(Implemented 2026-12-20 by Codex — `dc75524`: Lower-cost palm geometry, layered reefs, dawn skies, darker mist, runway and field detail, 4 km Storm Reach navigation, bearing cues, torn metal, spray and land scars.)*
- [x] ~~Measure first cockpit frame on integrated graphics after cold startup.~~ *(Implemented 2026-12-20 by Codex — `dc75524`: First input to GPU completion estimate in fresh 1080p Edge sessions measured 45.2 ms Catalina and 34.5 ms Corsair. A separate winch stall needs investigation.)*
- [x] ~~Compare fighter skin weathering baked into existing texture canvases against the same 15-bot benchmark.~~ *(Implemented 2026-12-20 by Codex — `1b66b1c`: Detailed wing seams, hinges, chips and exhaust, with matching remote aircraft, instrument and bomber detail. Corsair and Catalina each averaged 59.91 FPS in Edge.)*
- [x] ~~Filter Pacific reefs and ocean highlights, scale waves with altitude and improve Tasman fields.~~ *(Implemented 2026-12-20 by Codex — `1b66b1c`: Full resolution near the surface. Batched Catalina hardware, adaptive resolution and smaller bloom buffers kept the new artwork within the desktop frame budget.)*
- [x] ~~Correct active arena clock drift and show the remaining beta window before launch.~~ *(Implemented 2026-12-20 by Codex — `b99e9f8`: Monotonic scheduling targets 20 Hz without catch-up bursts. Block expired arena starts and preserve co-op access.)*
- [x] ~~Keep touch controls clear and prevent held triggers and departed wingmen from resuming unexpectedly.~~ *(Implemented 2026-12-20 by Codex — `b99e9f8`: Bail and Fire remain separate on short phones. Release held fire after menu transitions or respawn.)*
- [x] ~~Give solo dogfights more altitude and create openings against close tail pursuit.~~ *(Implemented 2026-12-20 by Codex — `ca822b7`: 800 m solo and local kill battle entries, 82% minimum air-start fighter throttle in these dogfights, skill-dependent reaction windows and open-mode bot pursuit up to 2500 m.)*
- [x] ~~Show vertical speed and low-power climb guidance and retain fast fighter dive velocity.~~ *(Implemented 2026-12-20 by Codex — `ca822b7`: Chase ALT shows signed m/s. Approach hold is identified. 282 m/s tracking cap with the same 12 m prediction bound.)*
- [x] ~~Smooth aircraft through delayed updates and clear stale targets and gun cues.~~ *(Implemented 2026-12-20 by Codex — `bfc9a05`: Online 400 ms and 800 ms warnings. Guest formation buffer trims up to 20 ms after sustained stable traffic. Late shots use up to 150 ms of measured round-trip time for sight prediction only.)*
- [x] ~~Use single-engine wreckage for fallen fighters and gold labels for the tracked target.~~ *(Implemented 2026-12-20 by Codex — `bfc9a05`: Shared fighter debris silhouette, preserved Catalina fractures. Large offline rosters open collapsed on shorter screens.)*
- [x] ~~Include per-pilot starting equipment in portable saves with backward-compatible restore.~~ *(Implemented 2026-12-20 by Codex — `bfc9a05`: Optional validated kit in v1 files and local account saves. Older files restore stock equipment.)*
- [x] ~~Protect final standings when a host leaves at the beta deadline.~~ *(Implemented 2026-12-20 by Codex — `bfc9a05`: Settle before roster changes. Drop redundant updates and cosmetic tracers under pressure, preserve the first final result.)*
- [x] ~~Choose aircraft and weapon between arena lives and retain preferred solo equipment.~~ *(Implemented 2026-12-20 by Codex — `d6da429`: Five aircraft and three guns, keyboard, pad and touch. The 30 XP upgrade applies only to local arenas.)*
- [x] ~~Smooth nearby aircraft, align lead indicators and confirm effective gun range.~~ *(Implemented 2026-12-20 by Codex — `d6da429`: Coast at most 75 ms or 12 m. Weapon cadence follows simulation time.)*
- [x] ~~Offer solo free-for-all, team and territory battles with respawns.~~ *(Implemented 2026-12-20 by Codex — `1fbe15a`: The browser runs the shared referee and up to 15 bots. Pause suspends the match clock. Hosted arenas use the trial server deadline.)*
- [x] ~~Provide a visible intercept point against arena opponents.~~ *(Implemented 2026-12-20 by Codex — `1fbe15a`: An outlined gold diamond tracks moving enemy aircraft in gun range. Dead and allied aircraft are excluded.)*
- [x] ~~Navigate menus, forms and callsigns with a gamepad or flight stick.~~ *(Implemented 2026-12-20 by Codex — `2cc8465`: Direction, confirmation, cancel, neutral arming and a gamepad keyboard work with host and solo settings.)*
- [x] ~~Launch Solo vs bots from Dogfight.~~ *(Implemented 2026-12-20 by Codex — `2cc8465`: Aircraft, ally and enemy numbers and separate AI difficulty choices work without a room.)*
- [x] ~~Add Island Hop and aircraft hit confirmation.~~ *(Implemented 2026-12-20 by Codex — `71caa64`: Three sectors rotate at 30-second intervals. Confirmed gun hits flash separately from firing, including the remote gunner.)*
- [x] ~~Add a switchable pull limiter, pre-stall buffet sound and cockpit warnings.~~ *(Implemented 2026-12-20 by Codex — `b227645`: Desktop and touch Mustang pulls showed caution then stall, or limiting without a stall. Manual flight remains the default.)*
- [x] ~~Animate flight controls, correct artificial horizons and add a panel glance.~~ *(Implemented 2026-12-20 by Codex — `6545a35`: Hold End or Panel in FPV. Instruments follow attitude, wheels and pedals follow deflections.)*
- [x] ~~Try account saves on a local test server.~~ *(Implemented 2026-12-20 by Codex — `6545a35`: Explicit save, conflict detection and import as a new pilot. Public builds omit the test interface.)*
- [x] ~~Fix stale cockpit aim, touch view changes and camera resets.~~ *(Implemented 2026-12-20 by Codex — `97241f2`: Cockpit and gunner entry read current input. Settings preserve special views, targets reuse markers and the hidden radar no longer draws.)*
- [x] ~~Save independent pilot careers and transfer backups between devices.~~ *(Implemented 2026-12-20 by Codex — `4adbc2c`: Each pilot retains XP, paint, flight history and map records. Multiplayer callsigns and reconnect scores stay separate.)*
- [x] ~~Simulate Catalina hull leaks and sinking in the arena.~~ *(Implemented 2026-12-20 by Codex — `6f96322`: Floodwater adds weight. Pumps and idle repairs can save the hull. The final loss camera plays before standings.)*
- [x] ~~Redesign the landing screen with squadron artwork and a clear launch action.~~ *(Implemented 2026-12-20 by Codex — `b8a7eac`: Five illustrated mode buttons support arrows and Home/End. Six viewport sizes passed with no horizontal overflow.)*
- [x] ~~Show an aircraft silhouette, map contours and plotted circuit routes in the menu.~~ *(Implemented 2026-12-20 by Codex — `b8a7eac`: Seven airframes have individual profiles. Chart markers and gate paths use level coordinates.)*
- [x] ~~Preview locked and available solo paint without changing equipped colours.~~ *(Implemented 2026-12-20 by Codex — `b8a7eac`: A Catalina illustration updates on keyboard focus, hover and touch navigation.)*
- [x] ~~Keep landing hints and flight instructions in sync with remapped keys.~~ *(Implemented 2026-12-20 by Codex — `0e6399e`: Show fallback keys and left or right modifiers, omit keyboard prompts on touch and retain the voice control margin.)*
- [x] ~~Distinguish a glancing wingtip scrape from a destructive collision.~~ *(Implemented 2026-12-20 by Codex — `26d80c8`: sparks, metal scrape, partial roll loss and recovery.)*

- [x] ~~Keep career totals and badges beyond 100 flights and add eight pilot ranks.~~ *(Implemented 2026-12-20 by Codex — `1438bcb`: Existing records count immediately, and older records contribute to lifetime totals as they leave recent history.)*
- [x] ~~Allow pilots to finish a solo free flight without crashing.~~ *(Implemented 2026-12-20 by Codex — `1438bcb`: Finish flight & log records one completed flight, while pausing and resuming leave history intact.)*
- [x] ~~Offer cosmetic paint rewards across the seven solo aircraft.~~ *(Implemented 2026-12-20 by Codex — `1438bcb`: Stock and Rescue start unlocked. Lagoon and Night require 30 and 120 XP. Multiplayer retains standard markings.)*
- [x] ~~Improve instrument contrast in daylight and at night.~~ *(Implemented 2026-12-20 by Codex — `1438bcb`: Larger readings and fixed labels stay clear of moving needles.)*
- [x] ~~Make the final minute and overtime rules visible without opening the scoreboard.~~ *(Implemented 2026-12-20 by Codex — `5c4d1c6`: shared countdown, amber overtime badge, next-kill guidance and precise control totals.)*

- [x] ~~Warn pilots of converging flight paths and show the damaged section breaking away on enemy contact.~~ *(Implemented 2026-12-20 by Codex — `76e4866`: server checks swept body sections, both pilots lose the aircraft and neither earns a kill.)*

- [x] ~~Keep damaged Catalina hulls in the battle after an impact.~~ *(Implemented 2026-12-20 by Codex — `d9dcfe9`: three fracture variants with exposed spars, scorched paint, hillside alignment, floating debris, fading smoke and chart crosses.)*

- [x] ~~Give a pilot time to put out an engine fire before it damages the wing.~~ *(Implemented 2026-12-20 by Codex — `99f8754`: exhaust flames, trailing smoke, crackling audio and a three-second idle countdown.)*

- [x] ~~Let pilots recover from independent engine failures in multiplayer arena battles.~~ *(Implemented 2026-12-20 by Codex — `81e4896`: asymmetric thrust, separate radial voices, exhaust smoke, windmilling blades and rudder guidance.)*

- [x] ~~Mark contested airspace in the world, on the minimap and on both pilots’ HUDs.~~ *(Implemented 2026-12-19 by Codex — `9049c4b`: one-draw perimeter with team colors, altitude cues, bearings and separate team clocks.)*

- [x] ~~Leave a listing, smoking hull and slick in the waves after a gunboat sinks.~~ *(Implemented 2026-12-19 by Codex — `bee8329`: shared sinking motion, settling and pooled effects.)*

- [x] ~~Fit the land planes and B-25 with live instruments and individual cockpit fittings.~~ *(Implemented 2026-12-19 by Codex — `b876375`: Five instruments, plus Mitchell gear, with remote aircraft skipping cockpit detail.)*
- [x] ~~Reduce first cockpit switch lag and remove the pause on external camera changes.~~ *(Implemented 2026-12-19 by Codex — `b876375`: Prepare materials before flight, avoid changing the world light count and follow the active aircraft immediately.)*
- [x] ~~Give fast aircraft more room to turn at cruise before stalling.~~ *(Implemented 2026-12-19 by Codex — `b876375`: Ease pulls near the critical angle while preserving low-speed stalls and recovery.)*
- [x] ~~Align gunsights with the guns, show lead, firing and blocked cues and stop stale camera shots.~~ *(Implemented 2026-12-19 by Codex — `b876375`: Fixed fighters fire forward, flexible mounts use camera rays and the Mitchell dorsal gun observes its lower limit.)*
- [x] ~~Add a browser pilot logbook and four rolling badges.~~ *(Implemented 2026-12-19 by Codex — `b876375`: Keep 100 flights and merge reconnects without recounting the same kills.)*
- [x] ~~Tune Cadet combat pacing on Storm Reach.~~ *(Implemented 2026-12-19 by Codex — `b876375`: The longest gap between kills in the five-minute fixture fell from 105 to 47 seconds.)*
- [x] ~~Reduce wreck fragment preparation work.~~ *(Implemented 2026-12-19 by Codex — `b876375`: Size triangle buffers once and omit cabin geometry from new aircraft wrecks.)*
- [x] ~~Show destructive aircraft impacts before debrief across flight modes.~~ *(Implemented 2026-12-19 by Codex — `d9b4c55`: aircraft mesh sections tumble independently, sparks and fire give way to dust or spray, and the final team kill gets a shared replay.)*
- [x] ~~Give AI pilots airspeed management and cooperative tactics.~~ *(Implemented 2026-12-19 by Codex — `d94c2fc`: bank and dive recovery, teammate cover, less crowding and a check for allies crossing the gun line.)*

- [x] ~~Link an offshore radar installation to gunboat defence.~~ *(Implemented 2026-12-19 by Codex — `78fd21c`: rotating antenna, beacon, fort, collapsed mast and smoke. Bombs and gunfire can disable the radar for all pilots.)*

- [x] ~~Branch naval orders into strike or reconnaissance and guide pilots back to the tender.~~ *(Implemented 2026-12-19 by Codex — `899e518`: moving target release cue, gold radar and chart rings, course, range, shared scans and route-specific debrief.)*

- [x] ~~Fly the B-25 with independent pilot guns, a remote dorsal gunner and an Operations bombsight.~~ *(Implemented 2026-12-19 by Codex — `f0a2e31`: twin radial engines on one throttle, paired fins, tricycle gear, cockpit gauges, projected sea-level impact and a marked dorsal firing limit.)*

- [x] ~~Give the Mustang a distinct high-speed escort role and animate remote landing gear.~~ *(Implemented 2026-12-19 by Codex — `a99ab7b`: P-51D with bubble canopy, four blades, six wing guns and radiator scoop contacts. Formation pilots see interpolated wheel travel. The Mustang, Zero and Corsair retract their tail wheels progressively.)*

- [x] ~~Give the A6M Zero responsive low-speed roll, heavier controls in dives and an identifiable silhouette.~~ *(Implemented 2026-12-19 by Codex — `59633e3`: tapered wings, radial cowl, framed canopy, four firing ports and inward folding wheels.)*

- [x] ~~Give the Corsair a recognisable inverted gull wing, radial nose, cockpit and six wing gun ports.~~ *(Implemented 2026-12-19 by Codex — `817e81b`: heavier handling, manual folding gear, swept contacts and shared fire cadence.)*

- [x] ~~Give pilots a choice of team or room radio during Team Deathmatch.~~ *(Implemented 2026-12-19 by Codex — `2e2b027`: independent outgoing audio tracks, teammate counts and silent fallback when team information expires.)*
- [x] ~~Make crew assignments and aircraft equipment visible before launch.~~ *(Implemented 2026-12-19 by Codex — `94e85f1`: roster loadouts, three selectable wing presets with hull and engine tradeoffs, and identical equipment in competitive rounds.)*

- [x] ~~Use map imagery to help the crew choose a destination together.~~ *(Implemented 2026-12-19 by Codex — `9019f15`: four illustrated choices, live counts, a checkmark on your vote, clear ties and a host action to update the shared briefing.)*

- [x] ~~Follow the escaping pilot as the canopy inflates and slows the fall.~~ *(Implemented 2026-12-19 by Codex — `bdfc8cf`: vented orange and ivory canopy, suspension lines, three-draw pilot rig, opening drag, drift and a clean camera during arena respawns.)*

- [x] ~~Offer a water landing as a way to survive battle damage.~~ *(Implemented 2026-12-19 by Codex — `4710a66`: idle in sheltered water for eight seconds to restore hull and control surfaces. HUD countdown and completion chime. Firing or being hit resets the timer.)*

- [x] ~~Keep arena battles moving as a downed aircraft separates, spirals and hits the surface.~~ *(Implemented 2026-12-19 by Codex — `a454bbc`: time-compressed wreck motion, independent debris, a live respawn countdown and automatic survivor chase view.)*

- [x] ~~Show battle damage on arena aircraft and make wounded aircraft harder to control.~~ *(Implemented 2026-12-19 by Codex — `9b32eaa`: wing roll bias, reduced tail response, staggered smoke trails from damaged parts, bot maneuver penalties and cockpit warnings.)*

- [x] ~~Reward teamwork and provide a clear end to team battles~~ *(Implemented 2026-12-19 by Codex — `76f228a`: Ten-second assist window, optional kill limit, frozen victory screen and a same-room rematch.)*
- [x] ~~Give bots room to recover from steep dives on Storm Reach~~ *(Implemented 2026-12-19 by Codex — `76f228a`: Begin pulling up earlier and leave a larger clearance margin above measured terrain.)*

- [x] ~~Give a detached wing or tail its own spray or dust impact through the duel camera hold.~~ *(Implemented 2026-12-19 by Codex — `34f00b5`: sample the wave and terrain under the fragment once per simulation step until contact.)*

- [x] ~~Let a host choose bot counts and Cadet, Veteran or Ace skill for each side~~ *(Implemented 2026-12-19 by Codex — `d0ae921`: Relay pilots bank, anticipate moving targets, break out of prolonged turns and rejoin after losses. Skill badges appear alongside callsigns.)*
- [x] ~~Tune co-op escorts and fighter opposition independently~~ *(Implemented 2026-12-19 by Codex — `d0ae921`: Skill affects pursuit and aim. Duel fighters evaluate both pilots with matching hit tolerances.)*
- [x] ~~Reduce full battle network traffic~~ *(Implemented 2026-12-19 by Codex — `d0ae921`: Round replicated poses while retaining exact server collision and aiming inputs.)*

- [x] ~~Keep team totals visible in flight and distinguish allies from enemies by shape and label on the chart.~~ *(Implemented 2026-12-19 by Codex — `0d8dd81`: cyan ally squares, red enemy dots and expanded callsign labels.)*

- [x] ~~Make a multi-pilot battle readable~~ *(Implemented 2026-12-19 by Codex — `3eb988c`: Personal standings, 1,000 points per kill, chart callsigns and five-second individual respawns.)*
- [x] ~~Connect duel damage to control response~~ *(Implemented 2026-12-19 by Codex — `3eb988c`: Wing hits bias roll and tail hits reduce pitch and yaw authority. Smoke, warnings and breakup reflect the damaged section.)*
- [x] ~~Provide room voice during flight and dispatch~~ *(Implemented 2026-12-19 by Codex — `3eb988c`: Opt-in WebRTC with push-to-talk, open mic and individual mute.)*
- [x] ~~Keep mobile crew information accessible~~ *(Implemented 2026-12-19 by Codex — `3eb988c`: Roster scrolling, ready state and automatic reveal of results.)*
- [x] ~~Adapt graphics passes under sustained frame pressure~~ *(Implemented 2026-12-19 by Codex — `3eb988c`: Adjust resolution and defer bloom, shadows and effects independently of flight simulation.)*

- [x] ~~Follow a stricken duel aircraft from structural failure through impact~~ *(Implemented 2026-12-18 by Codex — `d6a81f4`: Separate wing panels and tail surfaces tumble independently. Both pilots see a rolling descent, fire, smoke and a water or terrain impact before the result.)*

- [x] ~~Keep competitive pilots in the same match across multiple lives~~ *(Implemented 2026-12-18 by Codex — `bc58db1`: First to 3 uses five-second round breaks, mirrored scores, separate gun kills and automatic fresh aircraft for both crews.)*

- [x] ~~Change callsign and edit settings while waiting for launch~~ *(Implemented 2026-12-18 by Codex — `1fce673`: Keep crew seats and readiness intact. Allow custom throttle buttons and two-button combinations.)*
- [x] ~~Preview each region with in-game scenery and open the Pacific airspace~~ *(Implemented 2026-12-18 by Codex — `1fce673`: Five dispatch backgrounds, Storm Reach and Storm Chase, 10 km ceiling and a wider 12 km turnback radius for flying boats.)*
- [x] ~~Fly an armed Pacific Spitfire and practice naval bombing~~ *(Implemented 2026-12-18 by Codex — `1fce673`: Fixed forward guns, manual wheels and aircraft-specific contacts. Pacific Free Flight supports ballistic bombs, a sea impact marker and shared naval targets.)*

- [x] ~~Preview the upcoming match before takeoff~~ *(Implemented 2026-12-18 by Codex — `aab169b`: Show the host who is waiting and give guests live flight choices in the roster. Keep selections through controller or loadout changes.)*

- [x] ~~Let crew reduce video bandwidth while retaining responsive aiming~~ *(Implemented 2026-12-18 by Codex — `a4c85f2`: Data saver requests 320×180 with up to two outstanding frames. The roster reports camera round trip and frame rate.)*

- [x] ~~Keep co-op pilot credit through a same-tab reconnect~~ *(Implemented 2026-12-18 by Codex — `29a9c41`: Pause a disconnected wingman and offer Reconnect. Restore the original standings row when the pilot returns.)*

- [x] ~~Make duel hits visible and resolve mutual fire fairly~~ *(Implemented 2026-12-18 by Codex — `9b53e99`: Sweep tracers relative to moving aircraft, show pilot-confirmed hits and apply both sides' projectile damage together at the end of each simulation step.)*

- [x] ~~Give each Pacific map a distinct race route and live navigation~~ *(Implemented 2026-12-18 by Codex — `d4b643f`: Needle Pass loops around the eastern cliffs through 12 gates. Reef Run follows the western reef through 14. Preview the course at dispatch and follow the remaining gates on the moving chart.)*

- [x] ~~Let the host pick a Pacific combat or rescue region~~ *(Implemented 2026-12-18 by Codex — `149035c`: Twin Spires has steep volcanic shoulders and a central channel. Coral Crown has a shallow reef shelf, breakers and low palm islands. Each region shares one island layout across terrain, ocean, collision, AI and navigation.)*

- [x] ~~Fly and fire with opposite thumbs in Pacific Free Flight and Dogfight~~ *(Implemented 2026-12-18 by Codex — `813d977`: Project a forward sight at 250 m, keep the gunner in control when crewed, and leave observation cameras available on unarmed rescues.)*

- [x] ~~Return a downed co-op wingman and crew to the fight together~~ *(Implemented 2026-12-18 by Codex — `5b013ae`: Count six seconds on the lead's flight clock. Spawn behind the moving lead with terrain and traffic clearance. The team result overrides the timer.)*

- [x] ~~Bring dogfight results to the gunner and operations stations~~ *(Implemented 2026-12-18 by Codex — `4985b03`: Highlight the crew's aircraft on the same standings as pilots. Pause the feed and clear held actions while results are shown. Restore the selected camera or controls-only setting for the rematch.)*

- [x] ~~Show co-op combat contributions without obscuring the flight view~~ *(Implemented 2026-12-18 by Codex — `5b9ddee`: Live aircraft kills and assists in the flight guide. At round end, highlight your aircraft in a shared standings table, with AI escort results listed separately.)*

- [x] ~~Give duel pilots consistent collision and departure results~~ *(Implemented 2026-12-18 by Codex — `a635d95`: Both aircraft take 20 damage together on contact. A double loss draws. The wingman forfeits on departure, while losing the host cancels the round.)*

- [x] ~~Adapt crew camera delivery to slow viewers~~ *(Implemented 2026-12-18 by Codex — `f3c4a9d`: Limit outstanding images, reduce resolution and cadence after delayed display feedback and restore detail after sustained recovery. Skip congested captures before rendering.)*

- [x] ~~Manual Spitfire undercarriage with independent wing hinges and a fixed tailwheel.~~ *(Implemented 2026-12-18 by Codex — `90d40af`: Two seconds of reversible travel, proportional drag, a ground interlock and an approach warning. Touchdown requires both legs locked down.)*

- [x] ~~Fullscreen crew stations and unobstructed gunner sight~~ *(Implemented 2026-12-18 by Codex — `dbe7172`: Aim on hover, hold left click to fire and change seats in flight. Hide the own-aircraft model for station renders only. Share one encode for matching cameras and discard slow encodes.)*

- [x] ~~Competitive two-aircraft duel~~ *(Implemented 2026-12-17 by Codex — `7ec3969`: Opposing starts, matching Catalina loadouts and 100 hull per aircraft. The host resolves swept hits and both pilots see opposing results and a fresh rematch.)*

- [x] ~~Share gunfire across formation aircraft~~ *(Implemented 2026-12-17 by Codex — `fb492de`: The lead simulates incoming wingman rounds, then relays shots to other pilots. Local muzzle flashes remain immediate. Visual replicas cannot deal damage twice.)*

- [x] ~~Share the browser game online and open local play in one step~~ *(Implemented 2026-12-17 by Codex — `4b0846d`: One Fly Machine runs the game and relay. Windows launcher reuses a running LAN server.)*
- [x] ~~Gamepad station camera controls~~ *(Implemented 2026-12-17 by Codex — `2683147`: Xbox bumpers cycle live cameras. Left stick click centres aim.)*
- [x] ~~Start flights together from a named lobby~~ *(Implemented 2026-12-17 by Codex — `f9f7f9b`: Players choose roles or confirm a suggested seat. The host selects one to six enemy fighters. Ready wingmen load the lead's Pacific sortie automatically.)*
- [x] ~~Preserve the crew camera across reconnects~~ *(Implemented 2026-12-17 by Codex — `6edfc76`: Hold controls until the previous seat is confirmed. Offer another seat if unavailable.)*
- [x] ~~Give crews independent views on each aircraft~~ *(Implemented 2026-12-17 by Codex — `e78888b`: Same-tab room setup, three live station views, camera-relative aiming and per-pilot AI assignments. Controls only skips frame delivery.)*

- [x] ~~Enemy fighters pursue human wingmen~~ *(Implemented 2026-12-17 by Codex — `be0bd1a`: One fighter in each pair can chase a nearby human or AI ally. The lead resolves hits. Wingmen receive hull damage, a flash, camera shake and an audible warning.)*

- [x] ~~Lock a crew without interrupting current players~~ *(Implemented 2026-12-17 by Codex — `0ccb2a4`: The pilot can hide invitations and block new arrivals. Disconnected crew can retry after the pilot unlocks.)*

- [x] ~~Hosted crew invitations and compressed game delivery~~ *(Implemented 2026-12-17 by Codex — `29bc77d`: The phone uses the pilot's site for both the game and crew link. The hosted listener precompresses scripts and terrain and caches hashed assets.)*
- [x] ~~Friendly aircraft contacts~~ *(Implemented 2026-12-17 by Codex — `4ebb7f0`: A strike shakes the camera and warns the pilot. Human pilots lose 25% of maximum hull down to a floor of one point to prevent friendly kills. AI escorts lose 35 points per contact.)*

- [x] ~~AI escort damage feedback~~ *(Implemented 2026-12-17 by Codex — `372a765`: smoke and amber markers at half health, critical disengagement and shared escort loss state)*

- [x] ~~Late formation entry and synchronized retries~~ *(Implemented 2026-12-17 by Codex — `3ad4339`: join level behind the lead's current track with terrain clearance and separate allied slots. Clear old flight interpolation on restart.)*

- [x] ~~Formation pause and touch resume~~ *(Implemented 2026-12-17 by Codex — `5c71910`: separate local menu state from the lead’s hold and wait for matching flight updates before moving again)*

- [x] ~~Browser-aware touch layout~~ *(Implemented 2026-12-17 by Codex — `fac4409`: visible viewport dimensions drive HUD, camera, renderer and pointer coordinates, with compact controls in short landscape windows)*

- [x] ~~Automatic controller handoff~~ *(Implemented 2026-12-17 by Codex — `95dd916`: standard gamepad selection with manual overrides and touch fallback)*

- [x] ~~Cooperative formation flight~~ *(Implemented 2026-12-17 by Codex — `12bf9c2`: interpolated aircraft, cyan chart markers and shared encounter state)*

- [x] ~~Touch flight controls~~ *(Implemented 2026-12-17 by Codex — `12bf9c2`: independent thumbstick, rudder, power and ground actions)*

- [x] ~~Flight control parity~~ *(Implemented 2026-12-17 by Codex — `6dfda84`: full airborne control authority at low level and through dives)*

- [x] ~~Horizon-stable chase~~ *(Implemented 2026-12-17 by Codex — `6dfda84`: centred roll framing and terrain clearance)*

- [x] ~~Swept scenery contacts~~ *(Implemented 2026-12-17 by Codex — `6dfda84`: airframe sections against indexed scenery)*

- [ ] Hit Stop
- [x] ~~Screen Shake~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: trauma-based screen shake & recoil kick in CameraRig.ts)*
- [x] ~~Camera Lag / Smoothing~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: spring-damped chase camera & mode transition blending in CameraRig.ts)*
- [ ] Camera Look-Ahead
- [ ] Coyote Time
- [ ] Input Buffering
- [ ] Animation Canceling
- [ ] Juice
- [ ] Haptics / Rumble
- [x] ~~Responsive Controls~~ *(Implemented 2026-12-16 by Neon — `3f601e4`: IL-2 expo curves + plug-and-play USB joystick/keyboard hybrid in InputManager.ts)*
- [ ] Easing Curves
- [ ] Squash & Stretch
- [ ] Anticipation
- [ ] Follow-Through

## Audio

- [x] ~~Replace electronic mission chimes and synthetic music fallbacks.~~ *(Implemented 2026-12-21 by Codex — `30e78c3` — Removed the success arpeggio. First Light leads into a three-track orchestral battle rotation with sampled strings, brass, winds and percussion.)*

- [ ] Spatial Audio
- [ ] HRTF
- [ ] Occlusion / Obstruction
- [ ] Reverb Zones
- [ ] Convolution Reverb
- [ ] Ambisonics
- [x] ~~Procedural Audio~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: procedural Web Audio engine/gun/explosion/chime synth in SoundEngine.ts)*
- [ ] Adaptive Music
- [ ] Dynamic Mixing
- [ ] Footstep Surface Detection
- [ ] Doppler Effect
- [x] ~~Ambient Soundscapes~~ *(Implemented 2026-12-13 by Neon — `8dccca0`: continuous engine, water, rain & stall buffet audio in SoundEngine.ts)*

## World Building

- [ ] World Partition / Streaming
- [ ] Open World Streaming
- [ ] Procedural Content Generation (PCG)
- [ ] Data Layers
- [ ] Level Instances
- [ ] Landscape Sculpting
- [ ] Spline Tools
- [ ] Road Generation
- [ ] Set Dressing
- [ ] Environmental Storytelling
- [ ] Composition
- [ ] Leading Lines
- [ ] Value Hierarchy
- [ ] Color Scripting
- [ ] Silhouette Readability
- [ ] Scale Reference
- [ ] Clutter / Props

## Performance

- [x] ~~Controller bandwidth~~ *(Implemented 2026-12-17 by Codex — `12bf9c2`: omit formation streams for phone-only crew)*

- [x] ~~Mobile rendering presets~~ *(Implemented 2026-12-17 by Codex — `12bf9c2`: cap render scale before GPU initialization and bypass expensive passes on touch devices)*

- [x] ~~Frame Budget~~ *(Implemented 2026-12-17 by Codex — `6dfda84`: rolling frame samples and delayed quality recovery targeting 60 fps)*
- [ ] GPU Profiling
- [ ] Draw Call Batching
- [ ] Async Compute
- [ ] Shader Caching
- [ ] PSO Precaching
- [ ] Variable Rate Shading
- [ ] Overdraw Reduction
- [ ] Memory Streaming
- [ ] Bindless Rendering
- [ ] Render Graph
