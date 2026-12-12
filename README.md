# MAYDAY: PACIFIC — Multi-User Flying-Boat Co-Op

A 60fps 3D browser game built with **Three.js + TypeScript + Vite**, featuring an **Age of Empires II-style Crew & AI Lobby**, live multi-controller support (**Honeycomb Alpha Yoke & Bravo Throttle, Joysticks, Xbox One controllers, and Keyboard/Mouse**), toggleable **Chase Cam & FPV Cockpit Cam**, rescue winching, sea-mine defusal, and AI patrol fighters & gunboats.

## Run Locally

```bash
npm install
npm run dev
```

Then open `http://localhost:5173` in Chrome or Edge.

## Controls & Crew Roles

Every seat in the lobby can be assigned to **Keyboard/Mouse**, any **connected USB Controller / Flight Yoke**, or **AI Crewmate** (seamless backfill):

- **Pilot (Helm):** `W/S` or `Up/Down` (Pitch), `A/D` or `Left/Right` (Bank/Roll), `Q/E` (Rudder), `Shift/Ctrl` (Throttle) — or Honeycomb Alpha Yoke + Bravo Throttle / Joystick / Xbox controller.
- **Gunner (Defense):** Mouse Aim + Left Click / `Space` to fire — or Xbox Right Stick / Joystick + Trigger.
- **Ops / Rescue:** `F` or `Enter` (Winch downed pilots / Disarm sea mines when close & low), `R` (Hull Repair) — or Xbox buttons `A/X/RT` and `Y/LB`.
- **In-Flight Shortcuts:** `V` (Toggle Chase / FPV Cockpit), `M` (Mute Audio), `Esc` (Crew Lobby / Pause).
