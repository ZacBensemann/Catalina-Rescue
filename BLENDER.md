# MAYDAY Pacific · Blender handoff

The project ships eight Blender exports. The Corsair, cockpit, Catalina, carrier, arches and wreckage use optional vertex-painted fittings over the original models. The coast export replaces three near-detail meshes. The skydiver replaces a temporary articulated body. Keep the animated airframes, physics, live instruments and fallback geometry intact.

## Check the workstation

From the project root with the game dependencies, Python Playwright and Edge installed, run the following commands. The first uses the local Blender web games skill and the second uses an existing game asset.

```powershell
python tests/blender_asset.py
python tests/blender_asset.py src/world/coast.glb --require trunk --require frond --require rock
```

The first command exports the skill's beacon in a fresh Blender background session. Set `BLENDER_EXE` to pin another executable. Expect a base at zero, a 5.14 m height, four colours and 1,200 triangles. Each invocation opens a private loopback Vite server, renders the GLB in headless Edge through Three.js GLTFLoader and saves a PNG and JSON report to a new folder under `screenshots/blender/`. Inspect the preview, bounds, runtime node positions, clips and single-view draw counts. This isolated check cannot measure gameplay performance or prove an aircraft fits its collision volume.

## Parallel work

One integrator owns shared loaders, runtime edits, builds, profiling, promotion into `src/` and release. Independent owners can prepare source and test candidates concurrently. Use the lane name for `tools/blender/<lane>/` (editable generators or source) and `screenshots/blender/<lane>/<revision>/` (unpublished output). Choose fresh paths for every export. Avoid concurrent GPU bakes and benchmarks.

Model in metres with Blender +X starboard, +Y forward and +Z up. Export Y-up once. All coordinates below use game-local +X right, +Y up, −Z forward. Leave the flight origin intact. Confirm pivots, include only intended objects, pack textures inside GLB and bake unsupported materials. Keep weather, water, gameplay collision and flight dynamics in the existing runtime.

| Owner | Interface to preserve |
|---|---|
| `corsair` | `LandPlane.ts` has a 12.5 m span, a gull bend near X ±2, Y −0.63, a prop pivot at (0, 0.16, −3.88), and main gear pivots at (±2.04, −0.63, −1.11). Keep separate hinges for flaps, rudder, ailerons and elevators. The procedural vertex layout used by `FighterControls.ts` requires an adapter for imported surfaces. |
| `catalina` | Match `FlyingBoatHull.ts` from Z −9.90 to 9.85 and the step at Z 0.80. Prop pivots are (±3.9, 3.24, −3.97). Retain independent first-person visibility for hull, wings and engines. Check `HangarModel.ts` for primitive-based gear detection. |
| `cockpit` | Separate Corsair interior rooted at the flight origin. Eye (0, 1.02, 1.14). Keep the sightline, live instruments and pilot controls. Coordinate the canopy seam with the Corsair owner. Preserve `userData.interior` during integration. |
| `carrier` | Replace the hull and island only. Match `Carrier.ts` at the waterline with the 38 × 270 m deck at Y 18. Keep the runtime deck layer, light and wire bindings in `RecoveryDeck.ts`. Test launch and recovery along X −4. |
| `forest` | Preserve `CoastModels.ts` single meshes `trunk`, `frond`, `rock`, identity transforms, vertex colours and unit normals. Trunk ends at +9 m Y. Frond extends to +6.2 m Z for wind. Keep the combined file under 256 KiB and retain instancing. |
| `arches` | Author basalt and karst outcrops outside the surveyed passages. Preserve the `NatureArch.ts` vault profile, sea-level intersections and outward winding for spray. Merge into the indexed rock shell before contact sampling. Keep each route under 120,000 triangles and verify `tests/arch-art.mjs`. |
| `damage` | `CrashFragments.ts` splits triangle centres into seven regions. Keep seams around 20% and 48% of half-span and 56% of nose and tail extents. Supply colour or tint for fragments and check decal placement against `ScarMounts.ts`. Formation planes and wrecks have separate models. |
| `jumper` | `JumpBody.ts` binds 12 neutral, vertex-painted meshes into a hierarchy at runtime. Keep the pivots in `tests/blender-models.mjs`, one shared material and at most 10,000 triangles. Both soles meet Y 0. The harness meets the open risers at (±0.21, 1.47, 0). |

For a new Corsair revision, use a fresh output path. The animated propeller remains on the runtime aircraft.

```powershell
$scripts = Join-Path $HOME '.codex/skills/blender-web-games/scripts'
$out = 'screenshots/blender/corsair/v03/corsair.glb'
python "$scripts/run_blender.py" tools/blender/corsair/build.py $out
if ($LASTEXITCODE -eq 0) { python tests/blender_asset.py $out --require CorsairExterior }
```

Each owner returns the source, staged GLB, node and material mapping, review folder, known issues and suggested LOD. The integrator promotes approved exports to `src/graphics/art/<lane>.glb` or, for forest, `src/world/coast.glb`. Run `node --test tests/blender-models.mjs tests/art-loading.mjs tests/coast-detail.mjs`. The loading tests cover stale, failed and overlapping loads and independent disposal. The legacy procedural coast generator writes only a comparison file under screenshots.

Keep new fittings texture-free unless their loader and disposal policy change. The seven optional kits cache decoded templates and give each owner its own disposable buffers. Arch tops hide beyond 2.6 km, ship fittings beyond 1.4 km and wreck details beyond 360 m. Coral and Lagoon palms and rocks switch in at 85 m and out at 105 m. Other coastal meshes retain the 150/180 m thresholds.

## Rebuild the skydiver

Run from the project root. The generator refuses to overwrite an existing candidate. Change the revision folder on each run.

```powershell
$scripts = Join-Path $HOME '.codex/skills/blender-web-games/scripts'
$out = 'screenshots/blender/jumper/v02/jumper.glb'
python "$scripts/run_blender.py" tools/blender/jumper/build.py $out
if ($LASTEXITCODE -eq 0) { python tests/blender_asset.py $out --require Rig --require Helmet --require GloveL --require BootR }
```

The preview shows a neutral stance. After promoting the candidate to `src/graphics/art/jumper.glb`, run `node --test tests/blender-models.mjs tests/art-loading.mjs`. These checks use the shipped file and cover the mid-turn model swap, joint lengths, grip positions, steering, flare and boot contact. In chase view, check line attachment at opening and both hands during turns. Keep the body update before the canopy update so the toggles follow the current frame.

## Compare in flight

Use a unique gallery label for each build. Run captures and measurements sequentially on the same hardware, graphics backend and power profile. Repeat with the candidate. `tests/art_views.py` runs from source and asserts kit presence. Use `--source <pre-Blender-checkout>` for a baseline without those nodes. It uses the in-game photo renderer and a scripted crash record for the wreck view.

```powershell
npm run build
$env:GALLERY_LABEL = 'art-candidate'
python tests/art_views.py screenshots/blender/art-candidate
python tests/hosted.py --only inspect_aircraft corsair
python tests/hangar.py
python tests/combat_frames.py
```

Check chase, cockpit, hangar, mobile layout, landing gear, weapon sockets, multiplayer visibility, cold and failed load, restart and LOD transitions. Compare bytes, draws, triangles, median and p95 frame times in combat. Aim for 60 FPS on desktop. Collect matched in-game views for the offline visual history. Keep isolated model previews separate. Run the full project checks before committing. Publication remains a separate decision.
