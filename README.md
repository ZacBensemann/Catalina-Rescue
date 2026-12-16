# MAYDAY: PACIFIC — Multi-User Flying-Boat Co-Op

> **Multi-Agent Handoff & Backlog:** See [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md) for planned features & known bugs, [`CHANGELOG.md`](./CHANGELOG.md) for the central completed change log, [`GAME_DESIGN.md`](./GAME_DESIGN.md) for the 17-category (345-item) game-design prompt checklist, and [`AGENTS.md`](./AGENTS.md) / [`CLAUDE.md`](./CLAUDE.md) for the mandatory cross-agent handoff protocol (Astra / Neon / Claude). Every implemented feature, bug fix, or design upgrade **must** be crossed off in `FEATURES_AND_BUGS.md` / `GAME_DESIGN.md` and recorded in `CHANGELOG.md`.

A 60fps 3D browser game built with **Three.js + TypeScript + Vite**, featuring an **Age of Empires II-style Crew & AI Lobby**, live multi-controller support (**Honeycomb Alpha Yoke & Bravo Throttle, Joysticks, Xbox One controllers, and Keyboard/Mouse**), toggleable **Chase Cam & FPV Cockpit Cam**, rescue winching, sea-mine defusal, and AI patrol fighters & gunboats.

## Run Locally

```bash
npm install
npm run dev
```

Then open `http://localhost:5173` in Chrome or Edge.

## Flight modes

Choose **Rescue**, **Dogfight** or **Free flight** at dispatch. Dogfight starts over the lagoon against three AI aircraft. Free flight starts at 320 m with no objectives. Both start with manual control. In manual flight, hold A or D to roll, S to pull up, W to push over. Full rudder with Q or E coordinates a banked turn when the wings are clean. Release back pressure if stalled, regain airspeed and ease back to level flight.

V cycles chase, cockpit, waist and winch cameras. Each new flight starts in chase. Terrain contact, striking the tender, a submerged wing, midair contact and severe water impacts can end the sortie.

## Orange Smoke

Choose **Fly rescue run** for a timed single rescue. The Catalina starts on final with landing flaps and flight assist engaged. Keep the raft within 70 m, below 48 m altitude and at or below 75 kt while the crew hoists the survivor. When the tender appears, hold D for a right turn. Release near the indicated bearing, correct for wind and pass within 115 m of the tender below 65 m. The fastest completed time is saved in this browser.

Press B to toggle coordinated banking and altitude assistance. Press V to switch views and Escape to pause or resume. Custom Mission opens the original crew, weather and equipment settings.

Run `npm test` with Node 24 for the cruise and approach simulations at 20, 30, 60 and 120 Hz. Run `npm run build` to type-check and produce the browser bundle.

## Controls & Crew Roles

Every seat in the lobby can be assigned to **Keyboard/Mouse**, any **connected USB Controller / Flight Yoke**, or **AI Crewmate** (seamless backfill):

- **Pilot (Helm):** `W/S` or `Up/Down` (Pitch), `A/D` or `Left/Right` (Bank/Roll), `Q/E` (Rudder), `Shift/Ctrl` (Throttle) — or Honeycomb Alpha Yoke + Bravo Throttle / Logitech Extreme 3D Pro / Xbox controller.
- **USB Flight Joystick (Logitech Extreme 3D Pro — Plug & Play):** Move the stick or press any button to wake it in Chrome/Edge; it auto-assigns to Pilot (with hybrid keyboard fallback):
  - **Stick X / Y:** Roll & Pitch (IL-2 non-linear expo curve)
  - **Twist Handle:** Rudder
  - **Base Throttle Lever:** Engine Throttle (keyboard `Shift`/`Ctrl` also works until slider moves)
  - **8-Way POV Hat:** Elevator Trim (Up/Down) & FPV Cockpit Free-Look (Left/Right)
  - **Trigger (Btn 1):** Fire Guns · **Thumb (Btn 2):** Winch / Mine Defuse
  - **Top Buttons 3 / 4:** Flaps Up / Down · **Btn 5:** Flight Assist (`B`) · **Btn 6:** Cycle Camera (`V`)
  - **Base Buttons 7–12:** Hull Repair (`7`), Reset Trim (`8`), Invert Pitch (`9`), Pause (`10`), Trim Down/Up (`11`/`12`)
- **Gunner (Defense):** Mouse Aim + Left Click / `Space` to fire — or Xbox Right Stick / Joystick + Trigger.
- **Ops / Rescue:** `F` or `Enter` (Winch downed pilots / Disarm sea mines when close & low), `R` (Hull Repair) — or Xbox buttons `A/X/RT` and `Y/LB`.
- **In-Flight Shortcuts:** `V` (Toggle Chase / FPV Cockpit), `M` (Mute Audio), `Esc` (Crew Lobby / Pause).
