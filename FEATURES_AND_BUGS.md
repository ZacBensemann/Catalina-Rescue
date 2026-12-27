# Features & Bugs Backlog — MAYDAY: PACIFIC (`Catalina-Rescue`)

[Current development goal](ROADMAP.md) · Improve visual realism, variety, detail and replay value in existing modes. Defer every backlog item that would add another game mode.

> ## MANDATORY AGENT ORCHESTRATION RULE (READ FIRST — ASTRA / NEON / ALL AGENTS)
>
> This file, [`CHANGELOG.md`](./CHANGELOG.md), and [`GAME_DESIGN.md`](./GAME_DESIGN.md) are the **central handoff & design ledger** enabling seamless multi-agent orchestration across platforms (so **Astra** can pick up where **Neon** left off, and **Neon** can pick up where **Astra** left off).
>
> **Whenever you implement ANY feature or fix ANY bug from this list, you MUST:**
> 1. **Cross it off in this file (`FEATURES_AND_BUGS.md`)**: change `- [ ]` to `- [x]` and wrap the item in strikethrough (`~~...~~`) with the date, agent name, and commit hash.
> 2. **Record it as completed in [`CHANGELOG.md`](./CHANGELOG.md)** under the current date with:
>    - Agent name (e.g., `Neon`, `Astra`, `Human`)
>    - Summary of what changed and key files touched
>    - Verification status (`npm test`, `npm run build`, browser QA)
> 3. **Keep newly requested features/bugs added to the open sections below** before ending a session so the next agent has an accurate queue.

---

## People, canopy flight and landscapes · 2026-12-27

- [x] ~~Expand Solo Play on entry and when returning from a solo flight. Preserve room links, pause and custom setup.~~ Codex `70a4ff3`.
- [x] ~~Show connected controller actions, remaps, chords and fallback keyboard labels. Allow free look and a chase camera while jumping.~~ Codex `70a4ff3`.
- [x] ~~Model canopy energy, spirals, rolls, stalls, recovery and flare. Add a speed-sensitive stereo slipstream and a cool peripheral rush.~~ Codex `70a4ff3`.
- [x] ~~Upgrade the jumper, flight and gun crews, signal officer, rescuers, passengers, hikers and bailout models. Thicken Pacific and New Zealand vegetation.~~ Codex `70a4ff3`.
- [ ] Compare the Motueka approach, hangars, drop zone, river and shoreline with local pilot observations. Keep measured scenery distinct from game adjustments.
- [ ] Confirm the new jump actions on physical sticks, including circular thumbstick gates, and listen to canopy opening in the full mix.

## Art tools · 2026-12-27

- [x] ~~Integrate Blender exterior and cockpit fittings, carrier hardware, coastal palms, arch crests and settled wreckage. Keep existing flight mechanics and save matched captures.~~ Codex `ad20597`. [Compare the flights](VISUAL_HISTORY.html#f4uclose).
- [ ] Check the heavier shoreline and cockpit views during sustained flight on a physical phone and a desktop running at 60 Hz or higher. Check idle browser cadence alongside the combat sample.

- [x] ~~Prepare parallel Blender work and verify a staged export with the game's Three.js loader.~~ Codex `5e67e38`. See [Blender handoff](BLENDER.md) for project dimensions, source ownership and comparison commands.

## Ocean flights and Canyon Run · 2026-12-27

- [x] ~~Make variable swell standard in every ocean mode. Drive whitecaps, shallow water, wakes and floating props from the changing sea.~~ Codex `1b632c0`.
- [x] ~~Show breakers and receding foam against actual arch feet and spray on exposed Pacific headlands.~~ Codex `ba085c4`, `1b632c0`.
- [x] ~~Break up repeated arches with climbs, dives and quick reversing banks. Keep personal records separate from the original courses.~~ Codex `1b632c0`.
- [x] ~~Improve cave surfaces, coastal vegetation, Milford lighting and mist, wildfire smoke, drop feedback and moving fighter controls.~~ Codex `ba085c4`.
- [ ] Profile sustained low passes through Rift Valley on desktop and a physical phone. The short desktop sample reached 57.5 FPS. Check bank cue readability with human pilots and repeat the race over the internet.

## Public flights · 2026-12-26

- [x] ~~Browse opt-in rooms by mode, map and player count without entering an invite code.~~
- [x] ~~Join an ongoing public arena, retain invite access and unlist on lock or host transfer.~~
- [x] ~~Add a host-managed removal action and explicit player reporting path for open lobbies.~~ *(Codex, 2026-12-26, `46279db` — optional room lock and local report download. No automatic submission.)*

## Catalina damage control · 2026-12-26

- [x] ~~Extend flooding, water drag, repair and sinking to Pacific Catalina crew flights.~~
- [x] ~~Add a solo and hosted drill with a clear takeoff lane, visible discharge and pilot or Ops pumping.~~
- [x] ~~Move the submerged downward Ops camera above the leaking hull.~~
- [ ] Test a damaged seaplane and a reconnecting Ops player on separate networks in rough seas.

## Pacific Strike · 2026-12-26

- [x] ~~Land a Corsair on a moving carrier, catch a wire, service and launch again across six maps.~~
- [x] ~~Soften distant island reflections on approach.~~
- [x] ~~Choose high or low naval entry, clear the tender mast, and switch between bombs and torpedoes with keyboard, touch or a mapped button.~~
- [x] ~~Let B-25 Ops select and release the pilot's weapon with independent wing aircraft.~~
- [ ] Check wing strikes and track alignment between physical devices with high relay latency.

## Guardian Angel · 2026-12-26

- [x] ~~Steer an arena parachute, signal from a raft and recover a human pilot with a Catalina.~~
- [x] ~~Show a Guardian Angel medal, credit rescues in the log and retain optional respawn.~~
- [x] ~~Add opt-in Nearby radio for arena pilots, with distance and stale-feed checks.~~
- [x] ~~Replicate earned arena paint on human aircraft through respawn and reconnect.~~
- [ ] Check SOS and radio between physical devices on separate networks, including real microphone routing, headset switching and browser backgrounding.
- [x] ~~Extend raft recovery to sinking hulls in Pacific arenas.~~
- [x] ~~Keep SOS keyboard controls separate from respawn and compute pickup guidance from horizontal ground speed.~~
- [x] ~~Test score retention across repeated host transfers, duplicate requests and delayed life events.~~
- [x] ~~Extend raft recovery to Tasman crew flights.~~ *(Codex, 2026-12-26, `b1d1992` — pilot or Ops can guide the rescue launch after sinking.)*
- [x] ~~Add the full Tasman Bay bailout and pickup by a second human Catalina with independent cover aircraft.~~ *(Codex, 2026-12-26, `739e77e` — wingmen can collect or circle. Verified one player-flown rescuer.)*
- [x] ~~Fly a complete 2 km approach through touchdown and verify simultaneous cover under latency.~~ *(Codex, 2026-12-26, `fed9e2d` — two-player glide and mixed starts with three browsers at 250 ms added inbound delay.)*
- [ ] Test unplanned hard landings in coastal inlets and off-course approaches in squalls.

## Flight operations · 2026-12-26

- [x] ~~Link three relief flights by outcome and pilot, including a next briefing and a final report.~~
- [x] ~~Deliver cargo with variable weight, an optional diversion and a choice of sea states.~~
- [x] ~~Add timed formation gates, personal circuit ghosts, splits and local standings.~~
- [x] ~~Reward uncontested airfield captures with a closer respawn.~~
- [x] ~~Show controller combination conflicts and retry incomplete combinations.~~
- [x] ~~Animate Pacific seabirds, Tasman traffic and ground crews.~~
- [x] ~~Keep a single offline gameplay history with repeatable rescue captures.~~
- [ ] Test identical physical joystick models and physical phone reach. Combine full-room forward respawns with real cross-network latency.

## Forces of Nature · 2026-12-26

- [x] ~~Protect coastal villages with a refillable water bomber~~ *(Codex, `d152b9b`, solo and co-op.)*
- [x] ~~Fly through changing cloud banks, squalls, lightning and hurricane winds~~ *(Codex, `d152b9b`, includes cloud base, icing and directional thunder.)*
- [x] ~~Add Hurricane Hunter, Search and Rescue, Emergency Landing and Canyon Run~~ *(Codex, `d152b9b`, all six Pacific maps.)*
- [x] ~~Add Air Tag with solo bots and multiplayer, and share Volcanic Evacuation among pilots~~ *(Codex, `d152b9b`.)*
- [ ] Measure physical phone frame times and actual thumb reach on the revised controls. Check a full Air Tag room over mixed networks and assess co-op balance with more than two simultaneous water bombers.

## High-Priority Next Up (2026-12-17)

- [x] ~~**Unified Free-Flight 6-DOF Physics & Aerobatics Across All Modes (Dogfight, Circuit, Tasman, Rescue):** Match Free Flight's unassisted 6-DOF physics, control feel, and unrestricted aerobatics (full rolls, corkscrew spirals, loops, stalls, dives — no banking caps) across Dogfight, Lagoon Circuit, Tasman Bay, and Rescue, while preserving distinct per-aircraft characteristics (Cessna 172, Spitfire, PBY Catalina & loadouts). Investigate `FlightDynamics.ts` (`rotationLimit` & low-altitude pitch clamp in `pavement` mode, `coordinatedTurn` rudder-bank linkage, high-speed pitch stiffness), `GameEngine.ts` (initial `0.5` flap / low-airspeed spawns in Circuit & Tasman), and Dogfight camera/assist behavior so every mode handles cleanly like Free Flight.~~ *(Completed 2026-12-17 by Codex — `6dfda84`)*
- [x] ~~**QR Code Crew Link & Dedicated Browser-Tab Host Mode:** Render a scannable QR code in `src/ui/CrewLink.ts` encoding the live join URL (`?crew=1&code=<ROOM>`) so phones/tablets can scan and jump straight into the crew room without typing URLs or room codes. Upgrade Host Crew so hosting opens/runs in a dedicated separate browser tab that holds the game session alive for all players as long as that host tab stays open (eliminating manual CLI relay juggling where possible).~~ *(Completed 2026-12-17 by Codex — `6dfda84`)*
- [x] ~~**Expanded Dogfight Multiplayer & Friendly AI Wingmen:** Allow more human players in Dogfight (multi-ship wingmen + multi-crew seats in the same sortie) and add friendly AI wingmen flying and fighting alongside the player against enemy fighters/gunboats (with configurable ally count).~~ *(Completed 2026-12-17 by Codex — `12bf9c2`)*

## New Feature Ideas & Modes Roadmap — For Astra Pickup (2026-12-17)

- [x] ~~Evacuate stranded groups during an eruption~~ *(2026-12-22, Codex, `a7ab310`) Solo Play → Volcanic Evacuation adds three timed Catalina pickups and a tender return on all six Pacific maps. Choose a new route or retry the same dispatch.*
- [ ] Verify the evacuation HUD, boarding feedback and sustained frame times on a physical phone. Browser touch emulation uses the desktop GPU.

- [x] ~~**Destructive Crash Animations, Collision Physics & Post-Crash Fate Banner:** Replace abrupt sortie termination on terrain, water, and mid-air plane-to-plane crashes with destructive crash animations and crash/breakup physics (wing/fuselage debris, fire/smoke plumes, tumbling wreckage, impact splash/skid physics). Keep gameplay/camera running for a cinematic beat after impact while showing a non-abrupt fate banner ("You have crashed / You have died" describing the fate of the aircraft & crew) before offering retry/respawn.~~ *(Codex, 2026-12-26, `56d81f0` — Destructive impacts, sinking, skids and tracking replay before results. Collision loss uses the relay flag. No invented crew fatalities.)*
- [ ] Exercise a paired lethal collision and a one-sided graze on physical devices. Verify banner placement and the final kill replay.
- [x] ~~Check long host suspension in Coastal Strike. A room disappeared across an eleven-minute test clock gap and a lost debrief was shown. Verify the disconnect explanation on resume.~~ *(Codex, 2026-12-26, `7d58810` — Simulated suspended timers and dropped real host and guest sockets in browser flights. Physical laptop sleep remains untested.)*
- [x] ~~**Bombing Mechanic & Anti-Defense Strike Game Mode:** Add a ballistic bomb-drop / bombsight mechanic (usable by Pilot or Ops/Bombardier station) and a dedicated Strike game mode targeting land-based batteries/installations and ocean-based gunboats/naval defenses with splash damage, craters/plumes, and AA resistance.~~ *(Codex, 2026-12-26, `896d785` — Coastal Strike combines the B-25 Pilot and Ops rack with a gunboat, radar-linked gun emplacement and return to the tender.)*
- [x] ~~**Tasman / Motueka Skydive Simulator (Easter Egg & Dedicated Game Mode):** On the Tasman (NZMK Motueka) map, allow jumping out of the plane as an Easter egg when flying loosely over Motueka Airport — plus a dedicated Skydive Simulator game mode where you fly yourself up to jump altitude and exit — featuring a first-person jump exit & freefall visual experience and controllable parachute canopy flight back to the drop zone (architected cleanly so it can later be split into a standalone Skydive Simulator if desired).~~ *(Codex, 2026-12-26, `65b78fc` — Solo Play and the optional Tasman free-flight exit.)*
- [x] ~~Detail Motueka streets and homes, orchard blocks, NZMK hangars, grass, asphalt, shoreline and relief chart.~~ *(Codex, 2026-12-26, `3cd08fb` — 1,743 homes and 15 traffic loops, tidal colour from the existing height grid.)*
- [ ] **High-Fidelity Motueka / Tasman Map & Future NZ Drop Zones:** Significantly upgrade the visual beauty, terrain detail, landmarks, coastline, and geographic accuracy of the Motueka / Tasman Bay region for low-altitude flight and skydiving, with future NZ expansion planned for **Lake Taupō** and **Wānaka / Queenstown**.
- [x] ~~**Plane Tag & Tasman Dogfight Modes:** Add a plane-tag game mode alongside expanded multiplayer Dogfights (including dogfighting on the Tasman map as well as the Pacific).~~ *(Codex, 2026-12-26, `34135d8` — Tasman · Motueka in solo and multiplayer Free-for-all, Team battle and Air Tag.)*
- [ ] Measure a full Tasman room on physical phones and mixed home/mobile networks. Check ridge pursuit and re-entry in poor visibility.

## Graphics & Rendering Roadmap

- [x] ~~Keep destroyed gunboats visible across formation flights and late joins.~~ *(Completed 2026-12-19 by Codex — `bee8329`)*
- [ ] Measure sustained frame times with several smoking wrecks and a connected gunner.

- [ ] **WebGPU Renderer Upgrade:** Migrate Three.js renderer to `THREE.WebGPURenderer` (with automatic WebGL2 fallback) + TSL volumetric 3D clouds and GPU compute FFT ocean waves.
- [x] ~~**4K Photographic HDRI Sky & IBL:** Load a CC0 golden-hour Pacific HDRI (`.hdr` / `.exr`) via `RGBELoader` + `PMREMGenerator` for realistic metallic/glass reflections.~~ *(Codex, 2026-12-26, `8390fa6` — Opt-in Poly Haven coastal lighting. Noordhoek Sunset is a lighting reference, not a Pacific location capture.)*
- [ ] Measure peak HDR decode memory and first upload stalls on physical phones. Compare a location-matched Pacific sunset if one becomes available.
- [x] ~~Load PBR palm trunks, fronds and basalt rocks from GLB with a procedural fallback.~~ *(Codex `f31eec9` — Pacific shores. Aircraft and tender replacements remain below.)*
- [x] ~~Race personal ghosts through Canyon Run and compare arch splits, individually paced sections and local standings.~~ *(Codex `56ac2c0` — All six maps, both directions. Profile backups retain fastest times. Flight traces stay on the original device.)*
- [x] ~~Explore Milford Sound / Piopiotahi in solo Free Flight.~~ *(2026-12-27 by Codex — `6c6decb`. Six starts, terrain-aware approach, local harbour, waterfalls and live menu views.)*
- [x] ~~Share Milford Sound Free Flight with other pilots and an Operations navigator.~~ *(2026-12-27 by Codex — `787f0d6`. Public and private crews, six starts, terrain preloading, live navigation, coordinated runway queues and late arrivals.)*
- [x] ~~Add fjord pursuits to Milford Sound.~~ *(2026-12-27 by Codex — `d96281c`. Solo and shared low-level Corsair reconnaissance with two pursuing fighters, three courses and terrain-aware sight lines.)*
- [ ] Check sustained Milford Sound frame times on a physical phone. Measure full-room performance on separate networks with mixed devices and a busy runway.
- [ ] **Deferred** · Add rescue routes to Milford Sound.
- [x] ~~Extend skydiving to Wānaka.~~ *(2026-12-27 by Codex — `0c1847a`. Fly the climb, start close to the exit or jump from solo Free Flight. Both fields have steering cues and a scored grass landing.)*
- [x] ~~Run team battles, free-for-all and Air Tag over Lake Wānaka alone or in a room.~~ *(2026-12-27 by Codex — `00fce79`. Ridge cover, safe bot turns, Glendhu Bay starts, raised lake flooding, upper lake rescue and guest map checks.)*
- [x] ~~Share Wānaka Free Flight, including public flights, runway starts, late joins and crew navigation.~~ *(2026-12-27 by Codex — `dd3207b`. Both alpine regions now give Ops a terrain chart with a live course.)*
- [x] ~~Fly Wānaka from NZWF and land a Catalina on either lake.~~ *(2026-12-27 by Codex — `b6bbc25`. Six starts, nine landmarks, cockpit guidance and elevated lake physics.)*
- [x] ~~Add mountain rescue at Queenstown for solo and multiplayer Catalina crews.~~ *(2026-12-27 by Codex — `5412916`. Three ridge searches, six-minute mission timer, raft recoveries and separate landing practice.)*
- [x] ~~Share Queenstown Free Flight, see formation bearings and let the crew select landmarks.~~ *(2026-12-27 by Codex — `ae01034`. Ground starts, alpine joins, late arrivals and individual navigation.)*
- [x] ~~Cycle landmarks on touch devices in New Zealand Free Flight.~~ *(2026-12-27 by Codex — `ae01034`. NAV shares the saved Crew Mark button placement.)*
- [x] ~~Open Queenstown to solo and multiplayer free-for-all, team battle and Air Tag with consistent terrain and cockpit charts.~~ *(2026-12-27 by Codex — `3a55799`. Shared elevation, bot clearance, pilot loadouts and lobby return.)*
- [x] ~~Add a solo Queenstown flight area with the Remarkables, Lake Wakatipu, NZQN departures and landing practice.~~ *(2026-12-27 by Codex — `43273ae`. Five starts, nine landmarks and terrain-aware chart.)*
- [ ] Check alpine performance on a physical phone. Try mixed-network pickups in crosswinds on all three routes.
- [x] ~~Keep the visual history comparison visible on phones as the number of scenes grows.~~ *(Codex `0b7446e` — Scene picker, previous and next, Latest and direct links.)*
- [x] ~~Give pilots service medals in flight debriefs and track their progress in the logbook and portable saves.~~ *(Codex `a6d06a1` — Ten medals, peak altitude, low flight distance and safe landings.)*
- [ ] Add Kiwi As once five distinct New Zealand airfields support landings. Extend The Last One Home to a squadron mission with a return objective.
- [ ] Verify human crew and rescue medals with separate physical devices and a full three-seat co-op sortie.
- [x] ~~Make naval mission orders and fighter launches respond to the first shore target destroyed.~~ *(Codex `3441428` — Operation Blackout, solo and co-op.)*
- [x] ~~Keep the shore targets above water and clear of the Rift Valley headland.~~ *(Codex `3441428` — Western approach for all three patrol missions.)*
- [ ] Fly Blackout with separate physical devices, including a crew bombing run from the low torpedo approach and a reconnect after the first strike.
- [x] ~~Extend Canyon Racing to simultaneous multiplayer with shared route direction, start timing, checkpoint validation and finish order.~~ *(Codex `5b29349` — Host referees 2–12 pilots. Paired Edge check with simulated 180 ms inbound delay.)*
- [ ] Check Canyon Racing with 12 physical clients across networks. Test touch reach, pause recovery and disconnects on real phones.
- [x] ~~Build varied fly-through caverns and mountain channels for Canyon Run and give Hurricane Hunter a larger storm system.~~ *(Codex `f31eec9` — 14 formations, map-specific sequences, radar relief, weather, birds and vegetation.)*
- [ ] Assess low-pass scenery transitions, waterfall visibility in heavy cloud and sustained phone performance across all six routes.
- [ ] **Sculpted `.glb` 3D Asset Pipeline:** Add `GLTFLoader` support to swap procedural meshes for sculpted PBR `.glb` models (PBY-5A Catalina, Zero fighter, Seaplane Tender, tropical palms, coastal boulders) while preserving moving props, control surfaces, and hitboxes.
- [x] ~~**Post-Processing Polish:** Integrate `pmndrs/postprocessing` (`SMAA` anti-aliasing + `N8AO` ambient occlusion) for crisp edges and grounded cockpit/wing contact shadows at 60 FPS.~~ *(Codex, 2026-12-26, `9252d1e` — Optional modes. Short Edge Radeon chase samples at 1440×810 reached 59.9 FPS.)*
- [ ] Measure sustained detail effects in full 16-player storms and on mobile hardware before considering a default change.

## Flight Physics, Hardware & Controls

- [x] ~~Move and save individual touch controls~~ *(2026-12-26, Codex, `d152b9b` — Settings → Pilot → Touch layout. Eight controls, size, opacity, per-orientation storage, cancel and reset.)*

- [x] ~~**Spurious Rudder Firing & 10-Bug Audit Fixes:** Fixed TCA Airbus 4-axis `packed4` rudder/slider mapping, 5-axis hat-state yaw/throttle swap, 6-axis RawInput stick/pedal `Rz` rudder fallback, hybrid `kbYaw` stale carryover, explicit `keyboard` mode hardware isolation, pedal `[0, 0]` wake-up recalibration + symmetric brake differential deadband, 5-axis POV hat menu/gating via shared `povHatAxisIndex()`, Spitfire symmetric wing probes + boolean submersion detection, `RescueWinchSystem` normalized glideslope chevron offsets, `SeaMineDefusal` 3D proximity danger distance/mine tracking, and `FlightSettings` flight-hardware `deviceHint()`.~~ *(Completed 2026-12-21 by Neon — `npm test` 959/959, `npm run build` 0 errors)*

- [x] ~~**In-Lobby Axis & Button Remapper:** Add an interactive controller binding UI (saved to `localStorage`) for custom axis mapping, deadzones, expo curves, and button assignments across Logitech Extreme 3D Pro, Honeycomb Alpha/Bravo, and Xbox controllers.~~ *(Completed 2026-12-17 by Neon — `src/input/ControlBindings.ts`, `src/ui/ControlRemapper.ts`, `InputManager.ts`, `LobbyUI.ts`, `tests/controllers.mjs` 82/82 passing)*
- [x] ~~**Honeycomb Bravo Multi-Lever Mapping:** Map separate Throttle 1/2, Prop Pitch, and Mixture levers + physical Flap/Trim switches on the Honeycomb Bravo Throttle Quadrant.~~ *(Completed 2026-12-17 by Neon — `src/input/ControllerDrivers.ts` + `InputManager.ts`)*
- [x] ~~**Thrustmaster TCA Sidestick Airbus Edition (`VID_044F:PID_0405`, `T.A320 Pilot`) + Generalized Driver Registry & Dual-Stick Switching:** Declarative `ControllerDriverSpec` registry with runtime custom driver registration & snippet export (`exportDriverSpecSnippet`), automatic unlisted non-standard USB joystick detection (`generic_stick`), Windows HID inspector (`tools/inspect-usb-controllers.ps1`), sister profiles (TCA Quadrant/Boeing, Turtle Beach VelocityOne, WinWing, Virpil), RawInput + packed 5-axis HID support, 17-button bindings (bomb/gear/brake/bail/reverse detent), and active dual-stick switching.~~ *(Completed 2026-12-21 by Neon — `tests/controllers.mjs` + `menu-gate.mjs` 51/51 passing, full suite 928/929 + fixed `menu-gate.mjs`, `npm run build` 0 errors)*
- [x] ~~**Honeycomb Alpha/Bravo/Charlie + Xbox + Standard Flight Controller Auto-Detection Driver Suite:** Auto-detects plugged-in USB hardware by VID/PID (`294b:1900` Alpha Yoke, `294b:1901` Bravo Throttle, `294b:1903` Charlie Rudder Pedals, `045e:*` Xbox, `046d:c215` Logitech E3D, Thrustmaster, Saitek, VKB, CH), fuses yoke + twin-lever thrust + rudder + auto-calibrating toe brakes, and displays rig telemetry in `LobbyUI.ts`.~~ *(Completed 2026-12-17 by Neon — `tests/controllers.mjs` 79/79 passing)*
- [x] ~~Add differential twin-engine thrust with single-engine failure and asymmetric yaw in Catalina arena battles.~~ *(Completed 2026-12-20 by Codex — `81e4896`)*
- [x] ~~Extend engine failures to co-op and duels.~~ *(Codex, 2026-12-26, `3a52c67` — Catalina formation damage, differential yaw, crew warnings and repair.)*
- [x] ~~Add optional prop-pitch and radiator cowl-flap heat management.~~ *(Codex, 2026-12-26, `bfc5f8a` — Manual mode with independent control axes, heat guidance and cockpit feedback.)*
- [ ] Verify spare physical lever mappings through takeoff, high-power climb and cruise on the Bravo.
- [x] ~~**Plug-and-Play Logitech Extreme 3D Pro USB Joystick (`VID_046D&PID_C215`):** 10-axis Windows DirectInput (`axes[5]` twist rudder, `axes[6]` throttle slider, `axes[9]` POV hat) + 4-axis fallback, auto-assign to Pilot, trigger fire, winch/flaps/assist/cam buttons, and live Dispatch telemetry.~~ *(Completed 2026-12-16 by Neon — `3f601e4`, logged in `CHANGELOG.md`)*
- [x] ~~**True Unassisted 6-DOF Roll/Pitch/Stall/Dive Physics:** Removed forced Flight Assist on Rescue & Circuit sorties and cruise-speed stall blocker so full roll spirals continuously without a bank cap, full aft pitch stalls cleanly, and full forward push dives vertically.~~ *(Completed 2026-12-16 by Neon — `68e7155`, logged in `CHANGELOG.md`)*

## Multiplayer, Co-Op & VR

- [x] ~~Show aircraft and readiness in the centre of the lobby while editing settings~~ (Codex, 2026-12-22, `2a67bc1`)
- [x] ~~Hold R3 for push-to-talk and tap for landing gear~~ (Codex, 2026-12-22, `2a67bc1`)
- [x] ~~Let the host return everyone to the room and keep individual departure separate~~ (Codex, 2026-12-22, `2a67bc1`)

- [x] ~~Share host match settings read-only and replace the lobby popup with docked crew controls~~ (Codex, 2026-12-22, `6fc0ab4`)

- [x] ~~Keep multiplayer mode settings on the right like Solo Play~~ (Codex, 2026-12-22, `8e9e164`)

- [x] ~~Preserve round credit during host changes and reuse bot targeting buffers~~ (Codex, 2026-12-22, `25cbb8f`)

- [x] ~~Clear mission exits and compact touch menus~~ (Codex, 2026-12-22, `25cbb8f`)

- [x] ~~Reliable aircraft selection and direct returns to Crew lobby~~ (Codex, 2026-12-22, `25cbb8f`)

- [x] ~~Regression checks for hosted pilot choices, direct exits and Fly packaging~~ (Codex, 2026-12-22, `2dd2186`)

- [x] ~~Leave multiplayer from pause and results, and retain aircraft selection across room updates~~ (Codex, 2026-12-22, `d31f96f`)

- [x] ~~Aerial Capture the Flag (Flag Run) in Solo Play and Multiplayer~~ (Codex, 2026-12-22, `a386ccd`)

- [x] ~~Show fighter breakups to nearby pilots and recover from a paused duel disconnect~~ (Codex, 2026-12-22, `206c7b4`)

- [x] ~~Reduce busy-room traffic and smooth clustered position updates~~ (Codex, 2026-12-22, `acbab5b`)

- [x] ~~Select individual aircraft and weapons before a hosted battle~~ (Codex, 2026-12-22, `b159f31`)

- [x] ~~Show personal round reports and improve dogfight tracking~~ (Codex, 2026-12-22, `4ae4995`)

- [x] ~~Open Solo Play on a fresh visit without taking focus from room invites.~~ (Codex, 2026-12-22, `bc0e531`)

- [x] ~~Align both mode selectors with the top of the settings panel.~~ (Codex, 2026-12-22, `55761eb`)

- [x] ~~Give Solo Play the same persistent list and right-hand settings layout as Multiplayer.~~ (Codex, 2026-12-22, `f227d24`)

- [x] ~~Show hosting, joining and the active room alongside the main Multiplayer menu.~~ *(Completed 2026-12-22 by Codex — `b2af9d4`)*

- [x] ~~Separate pause controls from the main menu and preserve the flight view on resize.~~ *(Completed 2026-12-22 by Codex — `251275d`)*

- [x] ~~Split Solo Play and Multiplayer and put battle rules before map, aircraft and bots.~~ *(Completed 2026-12-22 by Codex — `3a66e11`)*

- [x] ~~Put solo, free flight and multiplayer dropdowns on the start screen alongside the live preview and squad roster.~~ *(Completed 2026-12-22 by Codex — `c54e748`)*

- [x] ~~Group flights into solo challenges, free flight including Tasman, and multiplayer.~~ *(Completed 2026-12-22 by Codex — `7b91344`)*
- [x] ~~Keep launch visible on short portrait phones.~~ *(Completed 2026-12-22 by Codex — `dd098ce`)*

- [x] ~~Show a live 3D scene for the selected map and sortie.~~ *(Completed 2026-12-22 by Codex — `500c4da`)*
- [x] ~~Run a Quick Play playlist with votes between rounds.~~ *(Completed 2026-12-22 by Codex — `500c4da`)*
- [x] ~~Enable sustained climbs through 3,000 metres and model aircraft service ceilings.~~ *(Completed 2026-12-22 by Codex — `500c4da`)*
- [ ] Verify the multiplayer room and aircraft picker with a physical joystick and two phones on different networks. Check scrolling to Key bindings and Pilot logbook on short landscape screens.
- [ ] Check menu frame pacing on a physical phone and compare climbs at different loads and in weather. Test several full Quick Play rounds across separate internet connections.

- [x] ~~Choose either a kill race or a timed match.~~ *(Completed 2026-12-21 by Codex — `1151d26` — 10, 15, 20 or 30 kills or 5, 7, 10 or 15 minutes. Ties go to overtime.)*

- [x] ~~Wait for the pilot to confirm the next aircraft and guns.~~ *(Completed 2026-12-21 by Codex — `f5174d7`)*
- [x] ~~Offer round limits for free-for-all and team matches.~~ *(Completed 2026-12-21 by Codex — `f5174d7`)*
- [x] ~~Keep a selected enemy marked through crossing turns.~~ *(Completed 2026-12-21 by Codex — `f5174d7`)*
- [x] ~~Double the flight ceiling and give dogfights room for vertical turns.~~ *(Completed 2026-12-21 by Codex — `f5174d7`)*
- [ ] Measure frame timing during fast crossing passes over real internet connections. Simulated crossing confirmed stable selection, while some first cockpit transitions still showed long frames locally.

- [x] ~~Show where moving gunboats will be on bomb impact.~~ *(Completed 2026-12-21 by Codex — `30e78c3`)*
- [x] ~~Show live movement and buttons while binding a joystick.~~ *(Completed 2026-12-21 by Codex — `30e78c3`)*
- [x] ~~Bring the six other aircraft closer to the Catalina in close views.~~ *(Completed 2026-12-21 by Codex — `30e78c3`)*
- [x] ~~Replace electronic mission chimes and synthetic music fallbacks.~~ *(Completed 2026-12-21 by Codex — `30e78c3`)*

- [x] ~~Direct AI squadron mates during team battles.~~ *(Completed 2026-12-21 by Codex — `1f2d512`: Cover, Attack, Regroup, Defend and Free hunt share a team cooldown. The server validates leaders and targets.)*
- [x] ~~Optionally launch from Pacific carriers.~~ *(Completed 2026-12-21 by Codex — `1f2d512`: Map-specific launches from CV-47 in Free Flight and opposing decks in Team battle. One lane per team, airborne overflow and launch protection.)*
- [x] ~~Smooth remote aircraft and reduce crowded match costs.~~ *(Completed 2026-12-21 by Codex — `1f2d512`: Bounded pose prediction, queue pressure checks and distant fighter models.)*
- [x] ~~Play recorded orchestral instruments and generated English radio calls.~~ *(Completed 2026-12-21 by Codex — `1f2d512`: Two original orchestral loops, 47 short pilot clips including command replies and crew chat priority.)*
- [x] ~~Adjust live controls in Settings and during pause.~~ *(Completed 2026-12-21 by Codex — `1f2d512`: Remaps update input and HUD prompts without restarting.)*
- [x] ~~Limit excessive forward and back stick pressure with optional pitch assist.~~ *(Completed 2026-12-21 by Codex — `1f2d512`: Defaults on for new settings. Manual pilots retain both positive and negative stalls with directional cues.)*
- [x] ~~Remove the shared beta uptime cutoff on Fly.~~ *(Completed 2026-12-21 by Codex — `1f2d512`: Timed team rounds keep the selected duration and overtime. The server still stops when idle.)*
- [ ] Test carrier starts with several physical controllers on separate networks, including deck handoff after a disconnect.
- [x] ~~Add master audio controls to Flight settings.~~ *(Completed 2026-12-21 by Codex — `2c6d08b`: Preview volume and mute, save across flights and sync the HUD and mute key. Crew chat stays independent.)*

- [x] ~~Fade an original lobby theme into the sound of radial engines starting.~~ *(Completed 2026-12-20 by Codex — `da3f176`: First Light carries into a 1.8-second ignition cue. Solo flights cut in after 1.38 seconds. Online controls remain live.)*
- [x] ~~Carry the lobby horn motif into battle.~~ *(Completed 2026-12-20 by Codex — `da3f176`: Soundings adds rhythmic cello and snare with independent music switches.)*
- [x] ~~Add situational dogfight radio calls.~~ *(Completed 2026-12-20 by Codex — `da3f176`: Local English voices respond to damage, kills, threats and allied losses. Live crew voices take priority.)*
- [ ] Listen for pilot call balance on mobile and across two live crew devices. Compare pilot clarity during live chat and engine noise.
- [x] ~~Fly Fjord Run and Rift Valley.~~ *(Completed 2026-12-20 by Codex — `b03f220`: Two mountain maps with water corridors, shared collision heights, bot clearance and 14 gates each.)*
- [x] ~~Choose individual allied and enemy bot aircraft.~~ *(Completed 2026-12-20 by Codex — `b03f220`: Mix or select each slot and retain choices across respawns.)*
- [x] ~~Follow the attacker after death.~~ *(Completed 2026-12-20 by Codex — `b03f220`: The existing camera briefly follows a surviving shooter during respawn.)*
- [x] ~~Add an original instrumental battle score.~~ *(Completed 2026-12-20 by Codex — `b03f220`: Soundings plays during dogfights with a separate music switch.)*
- [ ] Evaluate full 16-player mixed squadron load on real phones and separate networks, including music and voice intelligibility.
- [x] ~~Reduce full-room simulation and remote aircraft work.~~ *(Completed 2026-12-20 by Codex — `ef0c056`: Preserve 20 Hz and shot authority. Use a simpler hull for distant bots.)*
- [x] ~~Double dogfight height limits and give defensive turns more room to work.~~ *(Completed 2026-12-20 by Codex — `86b9676`: Human hard cap 20 km, open pursuit 5 km. Reduce crowding and delay reacquisition after a break.)*
- [x] ~~Stop the multiplayer lobby jumping to the top on each camera refresh.~~ *(Completed 2026-12-20 by Codex — `fba99b3`: Reset scrolling only on a real expanded-view transition. Reserve the latency line before the first reading.)*
- [x] ~~Recover blocked or paused crew audio and show outgoing microphone activity.~~ *(Completed 2026-12-20 by Codex — `fba99b3`: Retry playback on user interaction, report signal when browsers expose it and reconnect muted without leaving the room.)*
- [ ] Verify connected-but-silent room audio on two physical devices with distinct networks and check the microphone, playback route and Bluetooth audio.
- [x] ~~Compare matched cockpit and chase captures with per-frame rendering counts.~~ *(Completed 2026-12-20 by Codex — `8b53a28`: The local gallery validates PNG dimensions, sample lengths and scene names before generating an interactive split view.)*
- [x] ~~Show a model-specific replay to spectators when a remote fighter takes the final fatal hit.~~ *(Completed 2026-12-20 by Codex — `c8a4f73`: Use the matching aircraft and final pose. Leave bailouts and late joiners out of the destruction sequence.)*
- [x] ~~Keep a rear bearing beside zone guidance with the map off and widen remote Catalina team markings.~~ *(Completed 2026-12-20 by Codex — `c8a4f73`: Protect climb and descent orders. Reuse existing wing and fin surfaces. Add a bright white spray jet and blue foam at water impacts.)*
- [ ] Correlate rare frame gaps above 100 ms with browser and GPU traces during a 15-bot storm. Check both a quiet system and background load.
- [x] ~~Warn pilots about enemies lining up behind them and mark the contact on the map.~~ *(Completed 2026-12-20 by Codex — `1268557`: Clock bearing, height and distance follow the rendered opponent. Flight warnings and objectives take priority.)*
- [x] ~~Show Catalina team markings, section hit sparks and more convincing water contact.~~ *(Completed 2026-12-20 by Codex — `1268557`: Remote Catalina bands, aligned smoke, gun splash, float spray, roundels, tender wash and clean final replay effects.)*
- [x] ~~Extend remote Catalina team bands to the fighter fleet without changing personal paint or adding per-frame draw calls.~~ *(Codex, 2026-12-26, `30fade3` — Hangar paint carries into co-op. Fighter team bands survive both detail levels.)*
- [x] ~~Refine Motueka Airport and the Tasman approaches.~~ *(Completed 2026-12-20 by Codex — `3c68fcf`: Detailed hangars, grass, road and orchard maps, 1,743 distinct homes and wheel contact. A conservative terrain filter corrects six isolated spikes before chart, collision and rendering.)*
- [x] ~~Export a clean aircraft photo from paused solo flight.~~ *(Completed 2026-12-20 by Codex — `db8ecfa`: Separate camera and drag, pinch, roll, zoom or right-stick controls. Save PNG temporarily increases resolution up to a 1080p pixel budget and restores the flight buffer immediately.)*
- [ ] Check photo saving and graphics memory pressure in a physical mobile browser.
- [x] ~~Aim the Catalina waist guns from their real swivel on desktop and touch.~~ *(Completed 2026-12-20 by Codex — `d0e68fb`: Project lead and shots from the same axis, exclude the hull and reduce close-range flash. Drag to aim, hold Fire and double-tap to recenter. Remote gunner sights are clearer.)*
- [x] ~~Add wind-relative rain and layered storm skies while protecting instrument readability.~~ *(Completed 2026-12-20 by Codex — `d0e68fb`: Rain animates from a static buffer, with one draw and a cockpit mask on the existing lens effect.)*
- [x] ~~Prepare cockpit vertex bindings before first use and recheck storm timing.~~ *(Completed 2026-12-20 by Codex — `d0e68fb`: One scissored draw initializes a new seat. Measured a new Corsair and a replacement Mustang in a local arena.)*
- [ ] Measure Catalina first instrument upload and startup duration separately after cockpit preparation.
- [x] ~~Preview paint on the selected aircraft in addition to the Catalina.~~ *(Completed 2026-12-20 by Codex — `e27ff99`: The hangar previews locked finishes on all seven models. Apply saves unlocked paint to this pilot for solo play.)*
- [x] ~~Rebuild the Catalina flying-boat keel, greenhouse and pilot side panels.~~ *(Completed 2026-12-20 by Codex — `e27ff99`: The stepped hull flows into the bow, both crew are behind glass and the cockpit has recessed controls.)*
- [x] ~~Batch Catalina cockpit hardware and measure camera entry for new arena fighters.~~ *(Completed 2026-12-20 by Codex — `e27ff99`: Reduced forward interior submissions from 50 to 31 and delayed radar work until a visible panel update. First view latency remains variable.)*
- [ ] Verify host voice controls with system text scaling on a physical phone.
- [x] ~~Show section damage and refine the aircraft skin.~~ *(Completed 2026-12-20 by Codex — `6c61519`: Duel and arena hits mark the affected wing or tail in one batched layer. Single-engine and Mitchell panels gained weathering.)*
- [x] ~~Reduce unnecessary quality changes after stable flight and recheck storm frame times.~~ *(Completed 2026-12-20 by Codex — `6c61519`: Automatic resolution confirms brief dips before changing quality. Sustained slow frames still trigger adjustment.)*
- [x] ~~Inspect all seven aircraft from outside and inside before launch.~~ *(Completed 2026-12-20 by Codex — `5abde7c`: Hangar renders on demand. Touch, keyboard, mouse and controller browsing preserves the selected flight.)*
- [x] ~~Give fighters distinct windscreens, detailed blades and a working Catalina compass.~~ *(Completed 2026-12-20 by Codex — `5abde7c`: The Mitchell and Cessna gain cabin details, solo arena retains paint through respawn and ocean fog depth matches land.)*
- [x] ~~Keep enemy ranges and the lead guide clear of cockpit instruments.~~ *(Completed 2026-12-20 by Codex — `36b1d80`: An aircraft-specific projection accounts for camera turns. Six desktop and six emulated Galaxy cockpit captures had no estimated dial overlaps.)*
- [x] ~~Measure camera tap response on emulated Galaxy landscape.~~ *(Completed 2026-12-20 by Codex — `36b1d80`: Under 39 ms worst frame gap over two cycles each. First tap to GPU-fence observations 85–86 ms include scheduling.)*
- [x] ~~Refresh reflected sky and ocean highlights, improve Catalina gauges and make the touch map usable with 15 bots.~~ *(Completed 2026-12-20 by Codex — `62c0242`: One prefiltered marine reflection capture. Fixed duplicate contacts and the expanded map covering Fire and Flaps.)*
- [x] ~~Check whether dynamic resolution reallocations still interrupt view changes on integrated graphics.~~ *(Completed 2026-12-20 by Codex — `62c0242`: An automatic 1080p storm run showed four resizes and up to 66.7 ms near them. Fixed resolution still had isolated 116.7 ms gaps.)*
- [x] ~~Resolve first winch camera stall due to late shader compilation.~~ *(Completed 2026-12-20 by Codex — `3ad7dc0`: All viewing directions now prepare materials during loading. In the last instrumented Catalina run, no slow shader query occurred on either winch transition. Adaptive resize hitches remain possible.)*
- [x] ~~Light Motueka runway ends, windows and local aircraft at night.~~ *(Completed 2026-12-20 by Codex — `3ad7dc0`: Warm distant buildings, direction-sensitive green and red threshold rows, local navigation lights and separate sun and moon directions share the current renderer.)*
- [x] ~~Reduce sustained fire rendering work in a 16-plane dogfight.~~ *(Completed 2026-12-20 by Codex — `5156c95`: Two instanced tracer layers and three bounded effects batches bring the mean from 335 draws to 98 without changing shot simulation.)*
- [x] ~~Improve surface flight, directional aircraft shadows and rescue guidance.~~ *(Completed 2026-12-20 by Codex — `dc75524`: Shadows follow seven silhouettes through banks. Spray batches replace per-puff draws. Rescue rings follow the waves and the tender and raft use fewer meshes.)*
- [x] ~~Refine island and Tasman surfaces, cockpit visibility, navigation and impact effects.~~ *(Completed 2026-12-20 by Codex — `dc75524`: Lower-cost palm geometry, layered reefs, dawn skies, darker mist, runway and field detail, 4 km Storm Reach navigation, bearing cues, torn metal, spray and land scars.)*
- [x] ~~Measure first cockpit frame on integrated graphics after cold startup.~~ *(Completed 2026-12-20 by Codex — `dc75524`: First input to GPU completion estimate in fresh 1080p Edge sessions measured 45.2 ms Catalina and 34.5 ms Corsair. A separate winch stall needs investigation.)*
- [x] ~~Compare fighter skin weathering baked into existing texture canvases against the same 15-bot benchmark.~~ *(Completed 2026-12-20 by Codex — `1b66b1c`: Detailed wing seams, hinges, chips and exhaust, with matching remote aircraft, instrument and bomber detail. Corsair and Catalina each averaged 59.91 FPS in Edge.)*
- [x] ~~Filter Pacific reefs and ocean highlights, scale waves with altitude and improve Tasman fields.~~ *(Completed 2026-12-20 by Codex — `1b66b1c`: Full resolution near the surface. Batched Catalina hardware, adaptive resolution and smaller bloom buffers kept the new artwork within the desktop frame budget.)*
- [x] ~~Correct active arena clock drift and show the remaining beta window before launch.~~ *(Completed 2026-12-20 by Codex — `b99e9f8`: Monotonic scheduling targets 20 Hz without catch-up bursts. Block expired arena starts and preserve co-op access.)*
- [x] ~~Keep touch controls clear and prevent held triggers and departed wingmen from resuming unexpectedly.~~ *(Completed 2026-12-20 by Codex — `b99e9f8`: Bail and Fire remain separate on short phones. Release held fire after menu transitions or respawn.)*
- [x] ~~Give solo dogfights more altitude and create openings against close tail pursuit.~~ *(Completed 2026-12-20 by Codex — `ca822b7`: 800 m solo and local kill battle entries, 82% minimum air-start fighter throttle in these dogfights, skill-dependent reaction windows and open-mode bot pursuit up to 2500 m.)*
- [x] ~~Show vertical speed and low-power climb guidance and retain fast fighter dive velocity.~~ *(Completed 2026-12-20 by Codex — `ca822b7`: Chase ALT shows signed m/s. Approach hold is identified. 282 m/s tracking cap with the same 12 m prediction bound.)*
- [ ] Playtest high starts and close pursuit with real pilots and adjust reaction windows if needed.
- [ ] Check escort catch-up speed when the Mustang or Corsair sustains a long straight pass.
- [ ] Check disconnect from a paused duel for an inactive Resume button.
- [x] ~~Smooth aircraft through delayed updates and clear stale targets and gun cues.~~ *(Completed 2026-12-20 by Codex — `bfc9a05`: Online 400 ms and 800 ms warnings. Guest formation buffer trims up to 20 ms after sustained stable traffic. Late shots use up to 150 ms of measured round-trip time for sight prediction only.)*
- [x] ~~Use single-engine wreckage for fallen fighters and gold labels for the tracked target.~~ *(Completed 2026-12-20 by Codex — `bfc9a05`: Shared fighter debris silhouette, preserved Catalina fractures. Large offline rosters open collapsed on shorter screens.)*
- [x] ~~Include per-pilot starting equipment in portable saves with backward-compatible restore.~~ *(Completed 2026-12-20 by Codex — `bfc9a05`: Optional validated kit in v1 files and local account saves. Older files restore stock equipment.)*
- [x] ~~Protect final standings when a host leaves at the beta deadline.~~ *(Completed 2026-12-20 by Codex — `bfc9a05`: Settle before roster changes. Drop redundant updates and cosmetic tracers under pressure, preserve the first final result.)*
- [ ] Measure two real internet connections under jitter and compare online gun lead with the local simulation.
- [x] ~~Choose aircraft and weapon between arena lives and retain preferred solo equipment.~~ *(Completed 2026-12-20 by Codex — `d6da429`: Five aircraft and three guns, keyboard, pad and touch. The 30 XP upgrade applies only to local arenas.)*
- [x] ~~Smooth nearby aircraft, align lead indicators and confirm effective gun range.~~ *(Completed 2026-12-20 by Codex — `d6da429`: Coast at most 75 ms or 12 m. Weapon cadence follows simulation time.)*
- [x] ~~Offer solo free-for-all, team and territory battles with respawns.~~ *(Completed 2026-12-20 by Codex — `1fbe15a`: The browser runs the shared referee and up to 15 bots. Pause suspends the match clock. Hosted arenas use the trial server deadline.)*
- [x] ~~Provide a visible intercept point against arena opponents.~~ *(Completed 2026-12-20 by Codex — `1fbe15a`: An outlined gold diamond tracks moving enemy aircraft in gun range. Dead and allied aircraft are excluded.)*
- [x] ~~Navigate menus, forms and callsigns with a gamepad or flight stick.~~ *(Completed 2026-12-20 by Codex — `2cc8465`: Direction, confirmation, cancel, neutral arming and a gamepad keyboard work with host and solo settings.)*
- [x] ~~Launch Solo vs bots from Dogfight.~~ *(Completed 2026-12-20 by Codex — `2cc8465`: Aircraft, ally and enemy numbers and separate AI difficulty choices work without a room.)*
- [x] ~~Add Island Hop and aircraft hit confirmation.~~ *(Completed 2026-12-20 by Codex — `71caa64`: Three sectors rotate at 30-second intervals. Confirmed gun hits flash separately from firing, including the remote gunner.)*
- [ ] Verify sustained physical joystick hat and throttle interaction when launching from the menu.
- [ ] When paid hosting is approved, revisit MAYDAY_BETA_SECONDS and separate deployments from live battles.
- [x] ~~Add a switchable pull limiter, pre-stall buffet sound and cockpit warnings.~~ *(Completed 2026-12-20 by Codex — `b227645`: Desktop and touch Mustang pulls showed caution then stall, or limiting without a stall. Manual flight remains the default.)*
- [x] ~~Animate flight controls, correct artificial horizons and add a panel glance.~~ *(Completed 2026-12-20 by Codex — `6545a35`: Hold End or Panel in FPV. Instruments follow attitude, wheels and pedals follow deflections.)*
- [x] ~~Try account saves on a local test server.~~ *(Completed 2026-12-20 by Codex — `6545a35`: Explicit save, conflict detection and import as a new pilot. Public builds omit the test interface.)*
- [x] ~~Fix stale cockpit aim, touch view changes and camera resets.~~ *(Completed 2026-12-20 by Codex — `97241f2`: Cockpit and gunner entry read current input. Settings preserve special views, targets reuse markers and the hidden radar no longer draws.)*
- [ ] Compare assisted pulls in turbulence and asymmetric damage with a physical joystick.
- [ ] Defer hosted account storage until the user requests it.
- [x] ~~Save independent pilot careers and transfer backups between devices.~~ *(Completed 2026-12-20 by Codex — `4adbc2c`: Each pilot retains XP, paint, flight history and map records. Multiplayer callsigns and reconnect scores stay separate.)*
- [x] ~~Simulate Catalina hull leaks and sinking in the arena.~~ *(Completed 2026-12-20 by Codex — `6f96322`: Floodwater adds weight. Pumps and idle repairs can save the hull. The final loss camera plays before standings.)*
- [ ] Check profile transfers using a physical phone file picker and another computer.
- [ ] Consider opt-in account sync with conflict recovery for pilot saves.
- [x] ~~Redesign the landing screen with squadron artwork and a clear launch action.~~ *(Completed 2026-12-20 by Codex — `b8a7eac`)*
- [x] ~~Show an aircraft silhouette, map contours and plotted circuit routes in the menu.~~ *(Completed 2026-12-20 by Codex — `b8a7eac`)*
- [x] ~~Preview locked and available solo paint without changing equipped colours.~~ *(Completed 2026-12-20 by Codex — `b8a7eac`)*
- [x] ~~Keep landing hints and flight instructions in sync with remapped keys.~~ *(Completed 2026-12-20 by Codex — `0e6399e`)*
- [x] ~~Allow survivable low-speed wingtip brushes and earlier enemy avoidance.~~ *(Completed 2026-12-20 by Codex — `26d80c8`)*

- [x] ~~Offer timed team battles with sudden-death overtime and synchronized rematch clocks.~~ *(Completed 2026-12-20 by Codex — `5c4d1c6`)*
- [ ] Check a full 16-pilot timed round through host transfer and overtime with mobile and desktop clients.

- [x] ~~Detect midair contact between opposing arena aircraft and show paired breakup, traffic alerts and respawns.~~ *(Completed 2026-12-20 by Codex — `76e4866`)*
- [ ] Test close formation and high-latency crossing passes between separate home and mobile networks. Assess whether glancing hits should be survivable.

- [x] ~~Share recent aircraft wrecks with respawning and late-joining arena pilots.~~ *(Completed 2026-12-20 by Codex — `d9dcfe9`)*
- [ ] Profile a low-altitude flyover of six new wrecks on integrated graphics. Check smoke occlusion from the cockpit.

- [x] ~~Synchronize arena engine fires, wing spread, pilot suppression and bot recovery.~~ *(Completed 2026-12-20 by Codex — `99f8754`)*
- [ ] Check smoke visibility, audio balance and frame pacing with multiple burning aircraft in a full room.

- [x] ~~Add objective-based team battles with a capture zone, AI defenders and cumulative control clocks.~~ *(Completed 2026-12-19 by Codex — `9049c4b`)*
- [ ] Measure time to victory with balanced bot squads and test long stalemates. Profile simultaneous desktop and mobile-sized clients under 16.67 ms per frame.

- [x] ~~**Live LAN / Online Multiplayer Lobby UI:** Wire Host/Join room codes, player roster, seat claiming (`Pilot` / `Gunner` / `Ops` / `Wingman`), and latency readout in `LobbyUI.ts` to `MultiplayerClient.ts` + `server/relay.mjs`.~~ *(Completed 2026-12-17 by Codex — `12bf9c2`)*
- [x] ~~**Wingman Multi-Ship Rendering:** Render remote players' aircraft in 3D using `MultiplayerClient.getInterpolatedWingmen()` at 60 FPS.~~ *(Completed 2026-12-17 by Codex — `12bf9c2`)*
- [x] ~~**Live Crew Radio Chatter & 3D Spotter Pings UI:** Render the `CoopCrewSystem` radio feed banner and `C`-key 3D teammate target pings in `HudUI.ts`.~~ *(Codex, 2026-12-26, `1a2b17c` — Shared rescue radio captions and ten-second crew marks.)*
- [x] ~~**Mission Director Acts & WWII Medals Debrief UI:** Wire Act II/III reinforcement spawns and the `MissionDirector.computeDebrief()` medal/MVP breakdown into the end-of-sortie screen.~~ *(Codex, 2026-12-26, `eb3d234` — Custom mission waves, shared grades, medals and station reports.)*
- [ ] Flight-test the Ace return wave with human crew and check briefing readability on a physical phone.
- [x] ~~**Meta Quest 3 WebXR VR Cockpit Mode:** Enable `renderer.xr.enabled = true`, real-world 1:1 seated cockpit alignment, VR recenter hotkey, and diegetic-only HUD mode.~~ *(Codex, 2026-12-26, `524538e` — Solo seated WebXR implementation. Stereo rendering, yaw and recentering checked in emulation.)*
- [ ] Validate binocular scale, seat position, comfort, input routing and sustained frame timing on a physical Quest 3. Check the kneeboard on the narrower airframes.
- [x] ~~**Fly.io Production Deployment (Next Pickup with Astra):** Deploy latest `main` (including USB controller auto-detection drivers and latest multiplayer host fixes) to `mayday-pacific.fly.dev` (`fly deploy` on single Machine) and verify live multi-crew / wingman play over HTTPS + WSS.~~ *(Deployed 2026-12-17 by Neon — `1c3dda4`, release v3 `deployment-01MA1GPYN71JEKDDBX8DTY45P1`, single Machine `7845740ad01628` in `sin`, `/health` 200)*

## Known Bugs & Polish Queue

- [x] ~~**Camera Mode Button Label:** Verify `#btn-hud-cam` clearly reflects all 4 camera stations (`CHASE`, `FPV`, `BLISTER`, `WINCH`) when cycling with `V` or Joystick Btn 6.~~ *(Completed 2026-12-17 by Codex — `6dfda84`)*
- [x] ~~**Aircraft Shadow Contrast on Ocean:** Strengthen the real-time Catalina silhouette shadow projected on the waves between 15m–55m altitude so it matches the Chase Cam concept render.~~ *(Completed 2026-12-17 by Codex — `0102942`)*
- [ ] **Water-Skim & Spray Tuning:** Add dynamic foam wake persistence behind the hull when planing "on the step" during water landings and takeoffs.
- [ ] **Bundle Size Code-Splitting:** Split Three.js vendor chunk via Vite `manualChunks` to clear the >500 kB build warning and speed up initial page load.

## Flight and environment verification

- [x] ~~Keep flight controls inside the visible screen when mobile browser bars expand or collapse~~ *(Completed 2026-12-17 by Codex — `fac4409`)*
- [ ] Check Android Brave on hardware with browser and navigation bars visible, then collapsed. Compare both orientations with the viewport.py regression screenshots.

- [x] ~~Automatic Xbox pilot selection, live controller hints and manual input overrides~~ *(Completed 2026-12-17 by Codex — `95dd916`)*
- [x] ~~Mobile flaps, saved views, in-flight settings and portrait framing~~ *(Completed 2026-12-17 by Codex — `95dd916`)*
- [ ] Confirm physical Xbox pairing and reconnect on Android, iOS and Windows, including crew stations and browser permission prompts.

- [x] ~~Tasman terrain, airport, three aircraft, engine starts, weather, chart and body-fixed camera~~ *(Completed 2026-12-17 by Codex — `0102942`)*
- [x] ~~Adaptive resolution, wind-driven foliage, individual Tasman obstacles and swept wingtip contacts~~ *(Completed 2026-12-17 by Codex — `6dfda84`)*
- [x] ~~Verify two-finger flight and fire, voice controls, rotation, standings and rematches in S24 Ultra browser emulation.~~ *(Completed 2026-12-19 by Codex — `f2d8288`)*
- [ ] Validate simultaneous physical phone controls on iOS and Android, including interruptions and screen rotation.
- [ ] Recheck uninterrupted long matches after the hosting trial ends. On 2026-12-19 Fly stopped the Machine five minutes after startup during a live battle. In-memory rooms were lost.
- [ ] Profile sustained 60 FPS at Motueka, in storms and during busy Pacific flights. Test quality recovery on integrated graphics.
- [ ] Add split-screen crew views and compare the frame cost with controller-only phones.

- [x] ~~Mobile, Balanced, High detail and Custom graphics presets with saved render scale, effects and shadows~~ *(Completed 2026-12-17 by Codex — `12bf9c2`)*
- [x] ~~Touch steering, rudder, throttle and ground controls plus reduced phone traffic~~ *(Completed 2026-12-17 by Codex — `12bf9c2`)*
- [x] ~~Synchronize host pause and show an explicit waiting state on mismatched sorties. Add touch resume.~~ *(Completed 2026-12-17 by Codex — `5c71910`)*
- [x] ~~Synchronize live formation weather, time of day, sea state and wave timing for pilots joining in progress~~ *(Completed 2026-12-17 by Codex — `44a7135`)*
- [x] ~~Synchronize same-mode host restart and late-join aircraft placement across multiple aircraft.~~ *(Completed 2026-12-17 by Codex — `3ad4339`)*
- [x] ~~Xbox crew camera cycling and reticle centring~~ *(Completed 2026-12-17 by Codex — `2683147`)*
- [x] ~~Edit callsigns, controls and settings without leaving a multiplayer room.~~ *(Completed 2026-12-18 by Codex — `1fce673`)*
- [x] ~~Map flight controls including throttle to keyboard, controller buttons and optional two-button combinations.~~ *(Completed 2026-12-18 by Codex — `1fce673`)*
- [x] ~~Add Storm Reach, a fourth circuit, larger Pacific airspace and map-specific dispatch backgrounds.~~ *(Completed 2026-12-18 by Codex — `1fce673`)*
- [x] ~~Add armed Spitfires to Pacific free flight and co-op dogfights, plus Free Flight bombs and naval targets.~~ *(Completed 2026-12-18 by Codex — `1fce673`)*
- [ ] Extend remapping to remote phone crew shortcuts. Test physical controller chords on an Android phone.
- [x] ~~Add multi-life competitive scoring, gun kills and automatic respawns to two-pilot dogfights.~~ *(Completed 2026-12-18 by Codex — `bc58db1`)*
- [x] ~~Show the aircraft breaking up and exploding on a fatal impact before the results screen across modes.~~ *(Completed 2026-12-19 by Codex — `d9b4c55`)*
- [x] ~~Give team bots defensive cover, airspeed recovery and a clear line of fire.~~ *(Completed 2026-12-19 by Codex — `d94c2fc`)*
- [x] ~~Fit the land planes and B-25 with live instruments and individual cockpit fittings.~~ *(Completed 2026-12-19 by Codex — `b876375`)*
- [x] ~~Reduce first cockpit switch lag and remove the pause on external camera changes.~~ *(Completed 2026-12-19 by Codex — `b876375`)*
- [x] ~~Give fast aircraft more room to turn at cruise before stalling.~~ *(Completed 2026-12-19 by Codex — `b876375`)*
- [x] ~~Align gunsights with the guns, show lead, firing and blocked cues and stop stale camera shots.~~ *(Completed 2026-12-19 by Codex — `b876375`)*
- [x] ~~Keep career totals and badges beyond 100 flights and add eight pilot ranks.~~ *(Completed 2026-12-20 by Codex — `1438bcb`)*
- [x] ~~Allow pilots to finish a solo free flight without crashing.~~ *(Completed 2026-12-20 by Codex — `1438bcb`)*
- [x] ~~Offer cosmetic paint rewards across the seven solo aircraft.~~ *(Completed 2026-12-20 by Codex — `1438bcb`)*
- [x] ~~Improve instrument contrast in daylight and at night.~~ *(Completed 2026-12-20 by Codex — `1438bcb`)*
- [ ] Improve Mitchell instrument text at 915×360 and test on a physical phone.
- [x] ~~Show selected paint in a full aircraft preview and synchronize squadron markings in co-op without obscuring team colours.~~ *(Codex, 2026-12-26, `30fade3` — Hangar paint carries into co-op. Fighter team bands survive both detail levels.)*
- [x] ~~Add a browser pilot logbook and four rolling badges.~~ *(Completed 2026-12-19 by Codex — `b876375`)*
- [x] ~~Tune Cadet combat pacing on Storm Reach.~~ *(Completed 2026-12-19 by Codex — `b876375`)*
- [x] ~~Reduce wreck fragment preparation work.~~ *(Completed 2026-12-19 by Codex — `b876375`)*
- [ ] Check Lagoon Cadet lulls across more seeds. The longest quiet stretch in the reference match rose from 57 to 60 seconds.
- [ ] Compare fighter and bomber switches with the Catalina and make more controls operable. Test gunner feedback on a physical phone.
- [ ] Measure first-impact shader compilation and fragment creation on phone hardware. Keep long-lived wrecks within a fixed draw budget.
- [x] ~~Model wing and tail separation on competitive aircraft contact and show the spiral through impact before the result.~~ *(Completed 2026-12-18 by Codex — `d6a81f4`)*
- [x] ~~Continue detached wing and tail physics after hull impact with separate wave spray and terrain dust.~~ *(Completed 2026-12-19 by Codex — `34f00b5`)*
- [ ] Stabilize the local duel browser fixture. The first left wing separation timed out once before a complete successful rerun.
- [x] ~~Add localized wing and tail damage to arena pilots and AI with visible warnings and per-life reset.~~ *(Completed 2026-12-19 by Codex — `9b32eaa`)*
- [x] ~~Keep the missing-opponent prompt visible when a newly promoted host immediately requests a rematch.~~ *(Completed 2026-12-19 by Codex — `9b32eaa`)*
- [x] ~~Extend breakup beyond duels and follow surviving pilots during arena respawns.~~ *(Completed 2026-12-19 by Codex — `a454bbc`)*
- [x] ~~Let a damaged Catalina ditch safely, repair on water and rejoin the fight without a death or lost score.~~ *(Completed 2026-12-19 by Codex — `4710a66`)*
- [x] ~~Add bailout for damaged arena aircraft, with a parachute view and one kill credited to the last attacker.~~ *(Completed 2026-12-19 by Codex — `bdfc8cf`)*
- [ ] Add persistent survivor and raft rescue handoffs after parachute descent. Preserve arena scoring and avoid extending the standard respawn by default.
- [ ] Evaluate rough-weather repair accessibility under swell and wind with human pilots.
- [ ] Measure frame pacing during simultaneous breakups on a physical phone. Test low-frame-rate impact visibility before respawn.
- [x] ~~Let each room member vote on Pacific maps, show live totals and let the host apply the leader without resetting readiness.~~ *(Completed 2026-12-19 by Codex — `9019f15`)*
- [x] ~~Let pilots send microphone audio only to current teammates, with a visible audience and automatic shutoff on team loss.~~ *(Completed 2026-12-19 by Codex — `2e2b027`)*
- [x] ~~Fly an F4U Corsair with a distinct airframe, handling, guns and retractable gear in Pacific Free Flight, Co-op and Tasman.~~ *(Completed 2026-12-19 by Codex — `817e81b`)*
- [x] ~~Add the A6M Zero with lighter handling and verify replicated combat and ground starts.~~ *(Completed 2026-12-19 by Codex — `59633e3`)*
- [x] ~~Add the P-51 Mustang as a high-speed escort and compare its handling against the Zero and Corsair.~~ *(Completed 2026-12-19 by Codex — `a99ab7b`)*
- [x] ~~Replicate retractable fighter gear between formation pilots, including mid-travel positions.~~ *(Completed 2026-12-19 by Codex — `a99ab7b`)*
- [x] ~~Add the B-25 Mitchell with twin engines and crew stations. Verify each station from a second browser.~~ *(Completed 2026-12-19 by Codex — `f0a2e31`)*
- [x] ~~Branch a mission based on the outcome of a previous encounter. Share objectives with all players.~~ *(Completed 2026-12-19 by Codex — `899e518`)*
- [x] ~~Stop wingman browsers simulating a second gunboat patrol and firing duplicate tracers.~~ *(Completed 2026-12-19 by Codex — `899e518`)*
- [x] ~~Make an early naval strike trigger fighter pursuit and let the crew prevent later waves.~~ *(Codex, 2026-12-26, `c0bf18e` — Breakwater sends three pairs unless radar is destroyed. Recon stays clear of fighters.)*
- [x] ~~Make coastal infrastructure affect naval defence in Breakwater and synchronize its damage with wingmen.~~ *(Completed 2026-12-19 by Codex — `78fd21c`)*
- [ ] Give the bombardier a way to follow a released bomb to impact and return to the sight without distracting the pilot.
- [ ] Fly both Breakwater routes through the final tender approach with a physical mobile crew.
- [ ] Extend the Mitchell bombsight to predict terrain impacts and assess crew video latency on a physical phone.
- [x] ~~Show launch loadouts beside callsigns and roles and allow independent wingman presets in cooperative Catalina flights.~~ *(Completed 2026-12-19 by Codex — `94e85f1`)*
- [ ] Verify 16-person loadout rosters on physical phones and distinguish each Catalina variant on remote exterior models.
- [x] ~~Show the host live readiness and share draft mission, map, rules and AI counts with the room. Preserve selections when the lobby rebuilds.~~ *(Completed 2026-12-18 by Codex — `aab169b`)*
- [x] ~~Five-digit lobby, session names, readiness checks, automatic wingman starts and configurable opposing fighters~~ *(Completed 2026-12-17 by Codex — `f9f7f9b`)*
- [x] ~~Synchronize player and AI tracers and resolve cooperative wingman hits against AI on the lead~~ *(Completed 2026-12-17 by Codex — `fb492de`)*
- [x] ~~Competitive two-pilot hull damage, win/loss and individual round scoring alongside cooperative dogfights~~ *(Completed 2026-12-17 by Codex — `7ec3969`)*
- [x] ~~Resolve simultaneous collision losses as draws and handle disconnected duel pilots and replacements.~~ *(Completed 2026-12-18 by Codex — `a635d95`)*
- [x] ~~Cooperative dogfight kills, assists and shared aircraft standings.~~ *(Completed 2026-12-18 by Codex — `5b9ddee`)*
- [x] ~~Show co-op standings and duel results on crew station screens.~~ *(Completed 2026-12-18 by Codex — `4985b03`)*
- [x] ~~Respawn a downed co-op wingman with their crew and show final team standings if the host finishes during recovery.~~ *(Completed 2026-12-18 by Codex — `5b013ae`)*
- [x] ~~Preserve co-op credit across same-tab pilot reconnections.~~ *(Completed 2026-12-18 by Codex — `29a9c41`)*
- [ ] Test recovery under long Wi-Fi interruptions and tune the six-second delay after playtesting.
- [x] ~~Track confirmed duel hits, resolve simultaneous lethal shots fairly and tolerate delayed pairs of wingman shots.~~ *(Completed 2026-12-18 by Codex — `9b53e99`)*
- [x] ~~Verify collision draws in two live browsers with simulated network jitter.~~ *(Completed 2026-12-18 by Codex — `9b53e99`)*
- [x] ~~Free-for-all for 2–16 pilots with late entry, kill credit, standings, respawns, host transfer and same-tab score recovery.~~ *(Completed 2026-12-19 by Codex — `3eb988c`)*
- [x] ~~Opt-in room voice with push-to-talk, open mic, per-player mute and disconnect cleanup.~~ *(Completed 2026-12-19 by Codex — `3eb988c`)*
- [x] ~~Show damage to duel wings and tail through warnings, flight controls, smoke and breakup.~~ *(Completed 2026-12-19 by Codex — `3eb988c`)*
- [x] ~~Add map previews, invite paste, compact roster, ready tally and visible mobile debrief.~~ *(Completed 2026-12-19 by Codex — `3eb988c`)*
- [x] ~~Adapt effects under load and measure frame pacing and crew video delivery.~~ *(Completed 2026-12-19 by Codex — `3eb988c`)*
- [x] ~~Add team battles with automatic sides, protected allies, shared totals and team chart markers.~~ *(Completed 2026-12-19 by Codex — `0d8dd81`)*
- [x] ~~Add selectable AI teammates and opponents, independent difficulty, solo room starts, human priority and late joining.~~ *(Completed 2026-12-19 by Codex — `d0ae921`)*
- [x] ~~Make duel fighters consider either pilot and share host difficulty with wingmen.~~ *(Completed 2026-12-19 by Codex — `d0ae921`)*
- [x] ~~Prevent prolonged AI turning stalemates and reduce battle snapshot traffic.~~ *(Completed 2026-12-19 by Codex — `d0ae921`)*
- [x] ~~Verify bot skill selection and shared standings in a public team match.~~ *(Completed 2026-12-19 by Codex — `d0ae921`, Fly v11)*
- [x] ~~Measure bot clearance against all four Pacific maps and improve Storm Reach dive recovery.~~ *(Completed 2026-12-19 by Codex — `76f228a`)*
- [ ] Measure full battles with geographically separated pilots. Refresh terrain clearance fixtures when terrain changes.
- [x] ~~Add assists, an optional victory target, a team debrief and same-room rematches.~~ *(Completed 2026-12-19 by Codex — `76f228a`)*
- [ ] Measure hit registration under sustained real-world latency and packet loss.
- [x] ~~Publish 16-player rooms and voice to Fly and verify a two-browser public match.~~ *(Completed 2026-12-19 by Codex — `3eb988c`, Fly v9)*
- [ ] Check USB OTG flight joystick detection on the Galaxy S24 Ultra, including axis travel, throttle, trigger and touch overlay behavior.
- [ ] Test 16 separate devices on different networks with crew video and voice. Evaluate TURN, crew and team channels and selective forwarding before considering 32 players. One Edge process struggled to connect 16 synthetic clients, four processes passed.
- [x] ~~Fullscreen crew controls, mouse aiming and fire, direct role changes, unobstructed nose camera and faster frame scheduling~~ *(Completed 2026-12-18 by Codex — `dbe7172`)*
- [x] ~~Bound crew camera queues and adapt frame size and rate independently per viewer.~~ *(Completed 2026-12-18 by Codex — `f3c4a9d`)*
- [x] ~~Add a per-viewer camera data saver with displayed frame rate, resolution and camera round trip.~~ *(Completed 2026-12-18 by Codex — `a4c85f2`)*
- [x] ~~Deploy the updated multiplayer game and verify public joining and crew video.~~ *(Completed 2026-12-18 by Codex — `e5f5380`, Fly v4)*
- [ ] Measure capture-to-display latency on physical phones and remote desktops. Compare adaptive frame rates, resolution and bandwidth on congested links.
- [x] ~~Give Spitfire pilots manual gear control independent of stalls.~~ *(Completed 2026-12-18 by Codex — `90d40af`)*
- [x] ~~Give Pacific Free Flight and Dogfight pilots the same firing controls, including touch Fire, and disable unnecessary rescue gunfire.~~ *(Completed 2026-12-18 by Codex — `813d977`)*
- [ ] Verify flight-control parity on physical phones and controllers across all missions, including two-thumb aim at different HUD scales.
- [ ] Check Spitfire gear on physical Xbox and Bravo hardware and tune approach drag with pilot feedback.
- [x] ~~Choose between three Pacific regions for Rescue, Free Flight, co-op Dogfight and duels with synchronized terrain and charts.~~ *(Completed 2026-12-18 by Codex — `149035c`)*
- [x] ~~Design new circuit gate routes for Twin Spires and Coral Crown with preview charts and separate records.~~ *(Completed 2026-12-18 by Codex — `d4b643f`)*
- [x] ~~Add Tasman combat starts and bring Spitfire and Cessna cabin and exterior detail closer to the Catalina.~~ *(Codex, 2026-12-26, `6ca066b` — Detailed airframes and pilot fittings. Tasman combat shipped in `34135d8`.)*
- [x] ~~Add per-gate split times and a replay of the personal best to each course.~~ *(Codex, 2026-12-26, `d9a082b` — Six Pacific circuits, best-lap route and timed comparison.)*
- [ ] Verify full manual laps on physical controllers, including replay seeking.
- [x] ~~Replace circular island chart symbols with surveyed procedural coastlines and check AI clearance on extended high-cliff pursuits.~~ *(Codex, 2026-12-26, `7c9eab0` — Terrain-derived dispatch and flight maps across 48 islands. All 24 sustained cliff pursuit cases cleared 60 m.)*
- [x] ~~Restore the previous pilot, role and view on manual reconnect in the same tab~~ *(Completed 2026-12-17 by Codex — `6edfc76`)*
- [ ] Verify rejoining after extended background throttling and reconnecting during a restart.
- [x] ~~AI escorts take damage, draw enemy attention and report damage across the formation~~ *(Completed 2026-12-17 by Codex — `372a765`)*
- [x] ~~Single-port game and relay with same-origin crew invitations~~ *(Completed 2026-12-17 by Codex — `29bc77d`)*
- [x] ~~Hosted connection cap, per-connection join throttling and host-controlled room locks~~ *(Completed 2026-12-17 by Codex — `0ccb2a4`)*
- [x] ~~Deploy Docker game with HTTPS/WSS on Fly.io and add a Windows local test launcher~~ *(Completed 2026-12-17 by Codex — `4b0846d`)*
- [x] ~~Same-tab multiplayer, independent live crew views, phone wingmen, aircraft-specific crew seats and optional AI~~ *(Completed 2026-12-17 by Codex — `e78888b`)*
- [ ] Add limits across reconnects and stronger invitation credentials. Compare camera bandwidth and frame pacing with WebRTC on real phones.
- [x] ~~Friendly aircraft collision checks in Free Flight and Dogfight~~ *(Completed 2026-12-17 by Codex — `4ebb7f0`)*
- [x] ~~Add shared opponent reactions to human wingmen~~ *(Completed 2026-12-17 by Codex — `be0bd1a`)*
- [x] ~~Mirror enemy tracers on wingman screens~~ *(Completed 2026-12-17 by Codex — `fb492de`)*
- [ ] Verify sustained dogfight feedback over high latency, including tracer travel time, remote impacts and hit confirmation.
- [ ] Test physical multi-touch, low-power mode and sustained mobile frame times.
