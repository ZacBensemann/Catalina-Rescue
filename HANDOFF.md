# Quick Agent Handoff — MAYDAY: PACIFIC (`Catalina-Rescue`)

**Last Updated:** 2026-12-17 · **Last Agent:** Codex · **Repo:** `https://github.com/ZacBensemann/Catalina-Rescue` (`main`)

> **Mandatory Handoff Rule:** Every time you implement a feature or fix a bug, you **MUST** tick it off with strikethrough (`- [x] ~~...~~`) in [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md), tick off any shipped visual/audio/feel/physics/performance prompts in [`GAME_DESIGN.md`](./GAME_DESIGN.md), and log the completed entry (date, agent name, commit hash, verification) in [`CHANGELOG.md`](./CHANGELOG.md). See [`AGENTS.md`](./AGENTS.md) and [`CLAUDE.md`](./CLAUDE.md).

---

## 1. Current State (Verified Green)

Crew room locks shipped in `0ccb2a4`. Hosted limits are per socket and reset on reconnect. Single-port hosting preview `29bc77d` passes `python tests/hosted.py` on loopback. See README for configuration. Fly deployment `4b0846d` runs at https://mayday-pacific.fly.dev/ in Singapore. Live views and aircraft-specific crew shipped in `e78888b`. Test with tests/hosted.py. Deploy only on explicit request and keep a single Machine.

Viewport checkpoint `fac4409`. Run `python tests/viewport.py` against the built LAN server and check screenshots/bars-open.jpg and screenshots/bars-portrait.jpg.

Mobile controls checkpoint `95dd916`. Run `python tests/controls.py` against the built LAN server for simulated Xbox and touch coverage. Real gamepad and phone verification remains open.

- **Build:** `npm run build` (`tsc && vite build`) — **0 errors**
- **Tests:** `npm test` (`node --test flight-test.mjs tests/pilot.mjs tests/circuit.mjs tests/land.mjs tests/conditions.mjs tests/room.mjs`) — **75 / 75 passing**
- **Dev Server:** `npm run dev` → `http://localhost:5173/` (LAN `--host` enabled)
- **Multiplayer Relay (optional):** `node server/relay.mjs` → `ws://0.0.0.0:5174` (zero-dependency Node WebSocket room server) or `npm run lan` (`server/lan.mjs`)

### What's Working Right Now
- **5 Sorties on Dispatch:** Rescue (`01 / Orange Smoke`), Dogfight (`02 / Island Fury`), Free Flight (`03 / Open Pacific`), Lagoon Circuit (`04 / Lagoon Circuit`), and Tasman Bay NZMK (`05 / Tasman Bay` with Cessna 172, Spitfire, and PBY Catalina), plus **Custom Mission** (AoE2-style 3-seat Crew Roster + AI backfill, modular Catalina loadout, weather presets).
- **True Unassisted 6-DOF Flight (`src/physics/FlightDynamics.ts`):** Pure quaternion aerobatics (zero gimbal lock), continuous roll into corkscrew spirals with no bank cap, authentic cruise/slow-speed stalls & wing-drop recovery, vertical dives, 3-stage flaps (`[`/`]` or `1/2/3`), elevator trim (`U`/`J`/`H`), flying-boat water planing & swept airframe contacts (`AirframeContacts.ts`). Flight Assist starts **OFF** by default (`B` or Joystick Btn 5 to toggle).
- **Plug-and-Play USB Joystick (`src/input/InputManager.ts`):** Native **Logitech Extreme 3D Pro** (`VID_046D&PID_C215`) 10-axis Windows DirectInput (`axes[0]` roll, `axes[1]` pitch, `axes[5]` twist rudder, `axes[6]` throttle slider, `axes[9]` 8-way POV hat) + 4-axis fallback, auto-assigned to Pilot with live Dispatch telemetry, trigger fire, thumb winch/defuse, flaps, assist, camera cycle, and hybrid keyboard fallback. Also supports Honeycomb Alpha/Bravo & Xbox controllers.
- **Visuals, Map, Settings & Audio:** 2048px weathered PBR PBY-5A Catalina with moving control surfaces & 12-dial + live green radar CRT FPV cockpit (`Catalina.ts`, `CatalinaTextures.ts`), `LandPlane.ts` (Cessna 172 & Spitfire), 6-wave GPU Pacific ocean + Tasman Bay terrain (`PacificWorld.ts`, `Tasman.ts`), interactive `FlightMap.ts`, live `FlightSettings.ts`, 4-station camera rig (`V`), `PostFX.ts`, and procedural Web Audio (`SoundEngine.ts`).
- **Gameplay & Crew Systems Ready:** `RescueWinchSystem.ts`, `SeaMineDefusal.ts`, `EnemyTacticsAI.ts`, `CoopCrewSystem.ts`, `MissionDirector.ts`, `MultiplayerClient.ts`, and `CrewLink.ts` + `server/lan.mjs`.

---

## 2. Key Map of the Codebase

| Area | Files |
| :--- | :--- |
| Entry & Loop | `src/main.ts`, `src/game/GameEngine.ts`, `src/types.ts` |
| Flight & Weather | `src/physics/FlightDynamics.ts`, `src/physics/WeatherSystem.ts`, `src/physics/AirframeContacts.ts` |
| Controls & AI | `src/input/InputManager.ts`, `src/ai/CrewAI.ts`, `src/ai/EnemyTacticsAI.ts` |
| Aircraft & World | `src/entities/Catalina.ts`, `src/entities/LandPlane.ts`, `src/graphics/CatalinaTextures.ts`, `src/world/PacificWorld.ts`, `src/world/Tasman.ts`, `src/world/landmarks.ts` |
| Camera, VFX & Audio | `src/graphics/CameraRig.ts`, `src/graphics/PostFX.ts`, `src/entities/MissionEntities.ts`, `src/audio/SoundEngine.ts` |
| Rescue, Co-Op & Net | `src/mechanics/RescueWinchSystem.ts`, `src/mechanics/SeaMineDefusal.ts`, `src/coop/CoopCrewSystem.ts`, `src/coop/MissionDirector.ts`, `src/net/MultiplayerClient.ts`, `server/relay.mjs`, `server/lan.mjs` |
| UI & Circuit | `src/ui/LobbyUI.ts`, `src/ui/HudUI.ts`, `src/ui/CrewLink.ts`, `src/ui/FlightMap.ts`, `src/ui/FlightSettings.ts`, `src/style.css`, `src/game/LagoonCircuit.ts` |
| Tests & Concept Art | `flight-test.mjs`, `tests/pilot.mjs`, `tests/circuit.mjs`, `tests/land.mjs`, `tests/conditions.mjs`, `concepts/` |

---

## 3. Recommended Next Pickups (See `FEATURES_AND_BUGS.md`)

Current checkpoint `12bf9c2` adds mixed-crew multiplayer, escorts and mobile graphics. Prior checkpoint `6dfda84` ships airborne control parity, QR host tabs, adaptive resolution, foliage animation and individual Tasman scenery contacts. Start the built game and relay together with `npm run lan`. See README for phone setup.

1. **Real device QA** — Check QR join and reconnect on phones.
2. **Frame pacing** — Profile sustained performance on the target GPU.
3. **Formation follow-up** — Shared pause shipped in `5c71910`. Shared weather shipped in `44a7135`. Shared restart and late-join placement shipped in `3ad4339`. Verify prolonged suspension and reconnects. AI escort damage shipped in `372a765`. Friendly contacts shipped in `4ebb7f0`. Human wingman targeting shipped in `be0bd1a`. Mirror enemy tracers on guest screens. Test with `python tests/mixedcrew.py` against `npm run lan`.
4. **Graphics Leap & Controller Remapper:** WebGPU renderer + 4K HDRI + `.glb` pipeline + `SMAA`/`N8AO`, and in-Lobby axis/button remapper (`localStorage`).

---

## 4. Local Notes

- Local working clone: `c:\Projects\Games\Multi-user-game-collab`
- Git remotes: `catalina` → `https://github.com/ZacBensemann/Catalina-Rescue.git` (primary), `origin` → `Multi-user-game-collab.git`
- Target hardware on hand: **Logitech Extreme 3D Pro** (currently plugged in), **Honeycomb Alpha Flight Controls Yoke & Bravo Throttle Quadrant**, **Xbox One controllers**, and future **Meta Quest 3 WebXR** target.
