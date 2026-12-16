# Quick Agent Handoff — MAYDAY: PACIFIC (`Catalina-Rescue`)

**Last Updated:** 2026-12-16 · **Last Agent:** Neon · **Repo:** `https://github.com/ZacBensemann/Catalina-Rescue` (`main`)

> **Mandatory Handoff Rule:** Every time you implement a feature or fix a bug, you **MUST** tick it off with strikethrough (`- [x] ~~...~~`) in [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md) and log the completed entry (date, agent name, commit hash, verification) in [`CHANGELOG.md`](./CHANGELOG.md). See [`AGENTS.md`](./AGENTS.md).

---

## 1. Current State (Verified Green)

- **Build:** `npm run build` (`tsc && vite build`) — **0 errors**
- **Tests:** `npm test` (`node --test flight-test.mjs tests/pilot.mjs tests/circuit.mjs`) — **31 / 31 passing**
- **Dev Server:** `npm run dev` → `http://localhost:5173/` (LAN `--host` enabled)
- **Multiplayer Relay (optional):** `node server/relay.mjs` → `ws://0.0.0.0:5174` (zero-dependency Node WebSocket room server)

### What's Working Right Now
- **4 Sorties on Dispatch:** Rescue (`01 / Orange Smoke`), Dogfight (`02 / Island Fury`), Free Flight (`03 / Open Pacific`), Lagoon Circuit (`04 / Lagoon Circuit`), plus **Custom Mission** (AoE2-style 3-seat Crew Roster + AI backfill, modular Catalina loadout, weather presets).
- **True Unassisted 6-DOF Flight (`src/physics/FlightDynamics.ts`):** Pure quaternion aerobatics (zero gimbal lock), continuous roll into corkscrew spirals with no bank cap, authentic cruise/slow-speed stalls & wing-drop recovery, vertical dives, 3-stage flaps (`[`/`]` or `1/2/3`), elevator trim (`U`/`J`/`H`), flying-boat water planing & swept airframe contacts (`AirframeContacts.ts`). Flight Assist starts **OFF** by default (`B` or Joystick Btn 5 to toggle).
- **Plug-and-Play USB Joystick (`src/input/InputManager.ts`):** Native **Logitech Extreme 3D Pro** (`VID_046D&PID_C215`) 10-axis Windows DirectInput (`axes[0]` roll, `axes[1]` pitch, `axes[5]` twist rudder, `axes[6]` throttle slider, `axes[9]` 8-way POV hat) + 4-axis fallback, auto-assigned to Pilot with live Dispatch telemetry, trigger fire, thumb winch/defuse, flaps, assist, camera cycle, and hybrid keyboard fallback. Also supports Honeycomb Alpha/Bravo & Xbox controllers.
- **Visuals & Audio:** 2048px weathered PBR PBY-5A Catalina with moving control surfaces & 12-dial + live green radar CRT FPV cockpit (`Catalina.ts`, `CatalinaTextures.ts`), 6-wave GPU Pacific ocean with shallow island lagoons & surf (`PacificWorld.ts`), volumetric cumulus sky & god-rays, 4-station camera rig (`V`: Chase / FPV / Blister Gunner / Belly Winch), `PostFX.ts`, billowing wind-drifting orange flare smoke, and procedural Web Audio (`SoundEngine.ts`).
- **Gameplay Systems Ready:** `RescueWinchSystem.ts` (3D catenary pendulum cable + water-landing grading), `SeaMineDefusal.ts` (3-stage defusal + contact detonation), `EnemyTacticsAI.ts` (WWII Boom-and-Zoom squadrons + gunboat flak), `CoopCrewSystem.ts`, `MissionDirector.ts`, `MultiplayerClient.ts`.

---

## 2. Key Map of the Codebase

| Area | Files |
| :--- | :--- |
| Entry & Loop | `src/main.ts`, `src/game/GameEngine.ts`, `src/types.ts` |
| Flight & Weather | `src/physics/FlightDynamics.ts`, `src/physics/WeatherSystem.ts`, `src/physics/AirframeContacts.ts` |
| Controls & AI | `src/input/InputManager.ts`, `src/ai/CrewAI.ts`, `src/ai/EnemyTacticsAI.ts` |
| Aircraft & World | `src/entities/Catalina.ts`, `src/graphics/CatalinaTextures.ts`, `src/world/PacificWorld.ts`, `src/graphics/EnvironmentTextures.ts` |
| Camera, VFX & Audio | `src/graphics/CameraRig.ts`, `src/graphics/PostFX.ts`, `src/entities/MissionEntities.ts`, `src/audio/SoundEngine.ts` |
| Rescue, Co-Op & Net | `src/mechanics/RescueWinchSystem.ts`, `src/mechanics/SeaMineDefusal.ts`, `src/coop/CoopCrewSystem.ts`, `src/coop/MissionDirector.ts`, `src/net/MultiplayerClient.ts`, `server/relay.mjs` |
| UI & Circuit | `src/ui/LobbyUI.ts`, `src/ui/HudUI.ts`, `src/style.css`, `src/game/LagoonCircuit.ts` |
| Tests & Concept Art | `flight-test.mjs`, `tests/pilot.mjs`, `tests/circuit.mjs`, `concepts/` |

---

## 3. Recommended Next Pickups (See `FEATURES_AND_BUGS.md`)

1. **Graphics Leap (User Priority):** Migrate renderer to `THREE.WebGPURenderer` (with WebGL2 fallback) + load a real 4K CC0 golden-hour HDRI + add a `.glb` sculpted PBR model pipeline (Catalina, Zero, palms) + `pmndrs/postprocessing` (`SMAA` + `N8AO`).
2. **Co-Op & Multiplayer UI:** Wire Host/Join room codes & remote Wingman rendering into `LobbyUI.ts` / `GameEngine.ts`, plus surface the `CoopCrewSystem` radio feed & `MissionDirector` medals/MVP debrief in the HUD/end modal.
3. **Controller Remapper:** Add an in-Lobby axis/button remapper (persisted to `localStorage`) for Logitech Extreme 3D Pro, Honeycomb Alpha/Bravo, and Xbox controllers.
4. **Quick Polish:** Ensure `#btn-hud-cam` displays all 4 camera names cleanly (`CHASE`, `FPV`, `BLISTER`, `WINCH`) and boost Catalina shadow contrast on the waves at 15–55 m altitude.

---

## 4. Local Notes

- Local working clone: `c:\Projects\Games\Multi-user-game-collab`
- Git remotes: `catalina` → `https://github.com/ZacBensemann/Catalina-Rescue.git` (primary), `origin` → `Multi-user-game-collab.git`
- Target hardware on hand: **Logitech Extreme 3D Pro** (currently plugged in), **Honeycomb Alpha Flight Controls Yoke & Bravo Throttle Quadrant**, **Xbox One controllers**, and future **Meta Quest 3 WebXR** target.
