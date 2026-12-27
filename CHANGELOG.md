# Central Change Log — MAYDAY: PACIFIC (`Catalina-Rescue`)

> ## MANDATORY AGENT HANDOFF PROTOCOL (ASTRA / NEON / ALL AGENTS)
>
> This is the **single source of truth** for completed work across all agents and platforms (**Astra**, **Neon**, **Claude**, **Codex**, **Gemini**, and human contributors).
>
> **Rules for every agent before committing & pushing:**
> 1. **Read this file, [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md), [`GAME_DESIGN.md`](./GAME_DESIGN.md), and [`AGENTS.md`](./AGENTS.md) first** to understand what the previous agent completed, design techniques to apply, and what is next.
> 2. **Every time you implement a feature or fix a bug:**
>    - **Tick it off and cross it out** (`- [x] ~~...~~`) in [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md).
>    - **Tick off and cross out implemented visual, audio, animation, physics, game-feel, world-building, or performance items** in [`GAME_DESIGN.md`](./GAME_DESIGN.md) (`- [x] ~~Item~~ *(Implemented YYYY-MM-DD by <Agent/Provider> — `<short-commit>`: brief note)*`), and cross-reference major design upgrades here.
>    - **Append a dated entry below** listing the agent name, commit hash (or PR), summary of changes, and verification results (`npm test` / `npm run build`).
> 3. **Never leave completed items unticked** in `FEATURES_AND_BUGS.md` or `GAME_DESIGN.md`, and never duplicate work already checked off here.

---

## 2026-12-27

- Codex `70a4ff3` updated Solo Play entry and return, controller-aware briefings and remapping, skydiving cameras and physics, the freefall sound and peripheral grade, people and forests. See **Existing flights** in GAME_DESIGN.md.
  - Runtime changes cover `src/game/{GameEngine,JumpFlight,JumpLook,Skydive,Bailout}`, `src/audio/SkydiveAudio.ts`, PostFX, BlenderArt, JumpBody, JumpWing, SkydiveScene, Dispatch previews, the input and menu modules, and SkydivePanel. Added the jumper GLB and reproducible script in `tools/blender/jumper`. Updated BLENDER.md and package.json.
  - Aircraft and people changed in `src/entities`, CatalinaCanopy, RecoveryDeck, AlpineParty, AlpineRescueScene, SurvivalRaft and TasmanRescueScene. Foliage changed in PacificWorld, PacificGroves, CanopyDetail, CanopyLeaves, CanopySites, MissionRange, Tasman, Queenstown, Wānaka, Milford and their landscape modules.
  - Production build passed with the existing bundle size warning. All 1,997 Node checks passed. Browser coverage included six title layouts, saved kit reload, invite routing, four solo mission exits, simulated controller swaps and chord remaps. The Wānaka jump test exercised free look, camera toggles, a roll, recovery and returning to Solo. Three isolated offline audio runs measured 17–18 dB less wind after inflation, no clipping and clean pause. Hardware and full-mix checks remain open.

- Codex `ad20597` integrated seven Blender exports. The Corsair and Catalina retain their moving surfaces and gain radial engine detail. The Corsair cockpit keeps its live instruments. The carrier gains rigging and deck fittings. Near palms, basalt, arch crests and broken aircraft use vertex-painted geometry. See **Existing flights** in GAME_DESIGN.md and the [11 before-and-after pairs](VISUAL_HISTORY.html#f4uclose).
  - Artwork and loading live in `tools/blender/*/build.py`, `src/graphics/art/`, `src/world/coast.glb` and `BlenderArt.ts`. Changed Catalina, LandPlane, SettledWrecks, WreckDetail, Carrier, DispatchProps, DispatchScene, HangarView, ArchCrown, NatureScene, CoastDetail and CoastModels. Updated BLENDER.md, tools/build-coast.mjs, package.json, the hangar and coast tests and the new art loading, GLB and flight view checks.
  - Build passed with the existing large bundle warning. All 1,958 tests passed. Staged comparison cameras verified attached meshes in the running game. The hangar test covered all seven aircraft with desktop controller input and emulated touch. The final close-ups include revised radial engines and a rounded F4U instrument shroud. The archived cockpit images came from the earlier hangar run. The offline history contains 74 stages and 282 checksum-verified captures.
  - Edge 159 on Radeon D3D11, high preset, 1280 × 720, 15 cadet bots and six seconds of Corsair fire per sample. An empty page and both builds ran at 29.95 Hz with normal browser timing. With frame limiting and GPU vsync disabled only in the test browser, the original averaged 84.82 FPS with p95 16.5 ms and the updated build averaged 106.25 FPS with p95 12.0 ms. Short runs demonstrate rendering capacity for this scene. They do not establish a speed gain or guarantee sustained presentation at 60 FPS. No public deployment or physical phone test.

- Codex `5e67e38` added the [Blender handoff](BLENDER.md), `tests/blender_asset.py` and `tests/blender_preview.js`. Blender 5.3.1 exported the 5.14 m beacon with 1,200 triangles and four colours. Edge rendered it and the existing 818-triangle coastal asset. A deliberately missing node failed as expected. No runtime or shipped art changes. Production build passed with the existing chunk size warning and all 1,947 tests passed. The current 15-bot Corsair baseline on this Radeon laptop in Edge at 1280 × 720 averaged 59.91 FPS over 360 frames, with median 16.7 ms, p95 16.9 ms, median 99 draws and 640,413 submitted triangles. This measures the existing game before Blender integration.

- Codex `1b632c0` made variable swell part of the shared ocean. Whitewater follows arch feet, spray breaks over exposed headlands and floating objects respond to the waves. Each of the 12 Canyon Run layouts now combines six arches with two climb and dive pairs and four banks. Solo bank bonuses leave multiplayer times untouched. See **Water** and **Existing flights** in GAME_DESIGN.md.
  - Changed `src/world/{WaveSets,PacificWorld,Milford,MissionRange}`, `src/entities/MissionEntities`, `src/graphics/{ArchWater,ArchSpray,HeadlandSpray,TasmanCoast,MilfordCruises,FjordScene,RecoveryDeck,TorpedoTrail,NatureScene,DispatchProps}`, `src/game/{CanyonGate,CanyonRound,CircuitTrial,GameEngine,NatureMission,NatureRoutes}`, `src/ui/{CircuitDisplay,CrewLink,LapReplay,LobbyUI,ModeLibrary}`, package.json and the related ocean, canyon, flight capture and vessel tests.
  - `npm run build` passed with the bundle size warning. `npm test` passed 1,947/1,947. Scripted solo replay and a two-client race exercised all 14 gates and lobby return. `tests/flight_art.py --mixed` exposed a shader include formatting error, fixed and retested. Local built-game checks in Edge measured 57.5 FPS in Rift Valley, 60.0 in Island Fury and 60.2 in Hurricane Hunter. Milford Sound at 1600 × 900 returned 59.9 FPS with a 16.9 ms 95th percentile frame time over 120 frames. Short samples only. Emulated touch reached the pursuit stage. Physical phone and internet racing remain untested for this build.
- Codex `ba085c4` refined cave geology, coastal vegetation, Milford light and mist, fighter controls, burn smoke and drop steam. See **Existing flights** and **Smoke / Fire Simulation** in GAME_DESIGN.md.
  - Changed `src/entities/{FighterControls,LandPlane}`, `src/game/GameEngine`, `src/graphics/{ArchWater,CaveSurface,FireScene,MilfordLandscape,MilfordMist,MilfordSurface,NatureArch,NatureScene,TasmanCoast}`, `src/world/{CanopyDetail,CanopySites,CoastDetail,CoastModels,Milford,MissionRange,PacificWorld}`, `src/ui/FjordDisplay`, fjord-display.css, types.ts, package.json and related tests and capture scripts.
  - Build and 1,920/1,920 tests passed. Checked pursuit with two local pilots and firefighting on desktop and emulated touch. The [offline visual history](VISUAL_HISTORY.html) now holds 72 milestones and 260 snapshots, including eight paired comparisons and eight wave and course views. Checksums, switching and slider navigation passed at 1440 and 390 px. Both commits are local.

- Codex `d96281c` verified on Fly v119 in Singapore. Checked four terrain files, their credits and the two-pilot Homeward Run reconnaissance, matching points and return to the same private room. The offline history contains 69 milestones across 141 views with 236 captures. Tested navigation and comparisons at desktop and narrow widths with all 227 earlier image checksums preserved. See HANDOFF.md.

- Codex `d96281c` — Fjord Pursuit. See GAME_DESIGN.md for the three courses, pursuit, HUD, visibility, evasion and scoring. Added FjordRoutes, FjordHunters, FjordPursuit, FjordScene, FjordDisplay and fjord-display.css. Updated server/relay.mjs, AlpineJoin, FighterLOD, FlightLabels, Formation, GameEngine, DispatchProps, DispatchScene, MultiplayerClient, MultiplayerProtocol, startGame, style.css, types, CrewLink, DispatchBrief, DispatchPreview, FlightMap, HudUI, LobbyUI, ModeLibrary, PublicFlights, package.json, tests/fjord*, flight_menu.py, hosted.py, mode_library.py, profile_network.mjs and public-client.mjs. Passed 1,899 tests and the public build. Real flight dynamics and simulated control inputs escaped all three routes in calm air. Browser checks covered recon and pursuit, desktop, cockpit, touch, squall, rear contacts, an actual fighter tag, the debrief, paired pilots, lobby return and mode selection.

- Codex `787f0d6` verified on Fly v118 in Singapore. Confirmed the terrain files and credits, then used a private production room to guide the lead C172 to Stirling Falls with an emulated touch navigator. The wing pilot stayed on NZMF. The local history now has 68 milestones, 132 views and 227 captures. Verified the previous 220 image hashes and tested desktop and phone layouts offline. See HANDOFF.md.

- Codex `787f0d6` — Milford Sound shared Free Flight. See GAME_DESIGN.md for runway spacing and chart guidance. Updated server/relay.mjs, MultiplayerClient, MultiplayerProtocol, startGame, GameEngine, AlpineJoin, Formation, AlpineChart, AlpineRelief, Milford, AlpineOpsChart, CrewLink, DispatchBrief, LobbyUI, ModeLibrary, PublicFlights, crew-link.css and src/assets/maps/milford.jpg. Updated package.json, tests for Alpine relief, briefings, networking, public flights, formation, joins, crew, menu navigation and region switching, hosted.py and capture_maps.py. Public build and 1,855 tests passed. Browser checks covered the two-pilot round trip between Wānaka and Milford, touch Ops, a third pilot arriving on the runway, public discovery, desktop and mobile menus. Optional tests/milford-crowd.mjs delivered 9,600 of 9,600 updates in two one-second windows at 20 Hz across 16 loopback sockets with a disconnect and rejoin. Rendering and internet transit are outside the diagnostic.

- Codex `6c6decb` verified on Fly v117 in Singapore. Checked all four delivered terrain grids and their credits, flew Stirling Falls on desktop and cycled NAV on an emulated phone. Desktop frame cadence over two seconds was 59.9 FPS locally and 59.9 FPS on the production build. The offline archive now contains 67 milestones across 125 views with 220 captures. Checksums of all 207 earlier captures matched. Tested history navigation, comparisons and full-screen viewing at 1440 and 390 px. See HANDOFF.md.

- Codex `6c6decb` — Milford Sound / Piopiotahi. See GAME_DESIGN.md for the landscape, aviation and weather changes. Added tools/milford.py, public/milford.bin, Milford, MilfordGrid, MilfordAirport, MilfordLandscape, MilfordSurface, MilfordMist and MilfordCruises. Updated terrain credits, .dockerignore, hosted relay routes, AlpineSurface, TasmanCoast, PacificWorld, QueenstownGrid, WanakaGrid, DispatchScene, DispatchLandscape, DispatchProps, DispatchBrief, FlightLabels, FlightMap, HudUI, LobbyUI, ModeLibrary, style.css, GameEngine, types and startGame. Added tests/milford*.mjs and tests/milford.py, updated hosted.py, mode_library.py and package.json. 1,821 tests and the public build passed. Edge verified all six starts, cockpit, emulated touch, storm and dusk, desktop and mobile mode navigation. The terrain and runway are game adaptations.

- Codex `0c1847a` on Fly v116. Singapore health, terrain files and a production Wānaka skydive verified. The reserve landing finished 4.4 m from centre, followed by a short final retry with weather locked. Offline history expanded to 65 milestones, 116 views and 207 captures. Verified previous checksums, navigation and comparison at desktop and narrow widths. The Free Flight jump check in tests/skydive_free.py uses calm conditions to keep its straight climb repeatable. See HANDOFF.md.

- Codex `0c1847a` — Wānaka Skydive. See GAME_DESIGN.md for the field, canopy preview and precision approach. Changed GameEngine, FlightLabels, JumpFlight, JumpRun, Skydive, SkydiveScene, DispatchScene, DispatchProps, DispatchJumper, startGame, types, LobbyUI, ModeLibrary, HudUI, SkydivePanel, DispatchPreview, solo-setup and skydive styles. Updated package.json and the hosted, menu, skydive, jump-run and Wānaka jump tests. All 1,787 tests and the public build passed. Edge verified Wānaka short final, manual and reserve openings, retry, desktop and touch controls, and Motueka regression coverage.

- Codex `00fce79` on Fly v115. Singapore health, terrain assets, live 16-aircraft Free-for-all and paired Air Tag verified. The local visual history now has 64 milestones, 110 views and 201 captures. Earlier checksums, navigation and comparison checked at desktop and narrow widths. See HANDOFF.md.

- Codex `00fce79` — Glendhu Bay dogfights and Wānaka Air Tag. See GAME_DESIGN.md. Changed server/{arena,bots,relay,rescue,rescue-ground,wanaka-grid,flood}, Docker packaging, network protocol and client, startGame, Arena, LocalArena, GameEngine, Formation, AirTag, TagRound, FlightLabels, WanakaGrid, Wanaka, AirframeContacts, DispatchScene, LobbyUI, CrewLink and FlightMap. Added tests/wanaka-{arena,battle-relay,ground,rescue,tag}.mjs and extended public client, network, crew, browser and menu coverage. All 1,777 tests and the public build passed. Edge exercised solo touch, paired battles, 14 bots, paired Air Tag, returning to Tasman, and desktop and mobile mode selection. The two-second local 16-aircraft sample recorded 59.9 FPS at 1440×900 on the guest.

- Codex `dd3207b` on Fly v114. Verified Singapore health, terrain downloads, live Wānaka wing flight, navigator route, camera switch and return to lobby. The offline gallery now covers 63 milestones, 105 views and 196 captures. Preserved all earlier checksums and verified desktop and narrow layouts, comparison and zoom. See HANDOFF.md.

- Codex `dd3207b` — Wānaka formation flying and live alpine Ops maps. See GAME_DESIGN.md. Changed relay, MultiplayerClient and Protocol, startGame, GameEngine, Formation, AlpineJoin, ControlBindings, lobby and crew UI, public listings, preview assets, AlpineOpsChart, AlpineRelief, AlpineChart and both alpine loaders. Updated package.json and coverage for regional capabilities, client plans, wing joins, phone navigation, public and late arrivals, terrain caching, interrupted downloads and return to room. All 1,755 tests and the public build passed. Checked paired C172 flights, late Catalina start, public Corsair join, interrupted loading, desktop and phone menus and both Ops charts with camera switching in Edge.

- Codex `b6bbc25` on Fly v113. Verified Singapore health, terrain downloads and a live Lake Hāwea flight. The offline gallery now covers 62 milestones, 100 views and 191 captures. Preserved earlier checksums and verified navigation, zoom and the comparison slider at 1440 and 390 pixels. See HANDOFF.md.

- Codex `b6bbc25` — Wānaka solo free flight. See GAME_DESIGN.md. Added public/wanaka.bin and credits, tools/{wanaka,queenstown}.py, hosting and Docker packaging. Changed world/{Wanaka,WanakaGrid,AlpineChart,AlpineTiles,PacificWorld,Queenstown,QueenstownGrid}, graphics/{WanakaAirport,WanakaLandscape,HaweaLake,AlpineSurface,DispatchLandscape,DispatchProps,DispatchScene}, types, startGame, GameEngine, FlightLabels, LobbyUI, ModeLibrary, DispatchBrief, FlightMap and HudUI. Updated package.json, tests/{hosted,mode_library,queenstown}.py and tests/{wanaka-*,hawea-lake}.mjs. All 1,730 tests and the public build passed. Edge checked six starts, NZWF final in the cockpit, cold start, navigation on emulated touch, both menu sizes and the Queenstown touch regression.

- Codex `5412916` on Fly v112. Singapore health and terrain assets verified. Two concurrent private Fly rooms with two fresh Edge profiles each verified the ridge search and return to the original lobby in one room and assisted approach, pickup and shared rescue credit in the other. The offline archive now has 61 milestones and 185 captures. Compared all earlier hashes, desktop and narrow layouts, old and new scenes, zoom and the comparison slider. See HANDOFF.md.

- Codex `5412916` — Mountain Rescue. See GAME_DESIGN.md. Added game/Alpine{Rescue,Routes}, graphics/AlpineRescueScene, ui/AlpineDisplay and alpine-display.css. Updated GameEngine, Formation, FlightLabels, startGame, types, CrewLink, DispatchBrief, FlightMap, HudUI, LobbyUI, ModeLibrary, PublicFlights, MultiplayerClient, MultiplayerProtocol, server/relay, package.json and tests/{flight_menu,hosted,mode_library,profile_network,public-client,queenstown-formation,queenstown-guided,queenstown-rescue,queenstown-rescue-relay,queenstown-routes,queenstown_mission}. 1,692 npm tests passed. Public npm run build passed with the existing bundle warning. Flight simulation verified all three routes and practice starts with lake assist. Edge on loopback verified a full guided rescue on an emulated phone in 250 seconds, matching search and landing outcomes for two clients, lobby return, desktop and mobile menus and six phone starts. Final UI review moved the ridge label above the chase plane and removed the duplicate phone status strip.

- Codex `ae01034` on Fly v111. Singapore health and terrain asset comparisons passed. A private live room verified two C172s over Queenstown Bay, individual pause and resume, a cold Catalina start with a third pilot joining late, and return to the original lobby for all three. The offline visual history now includes 60 milestones with 180 captures. Verified the 176 earlier hashes and the desktop and phone-width comparison controls. See HANDOFF.md.

- Codex `ae01034` — Shared Queenstown Free Flight. See GAME_DESIGN.md. Updated server/relay, MultiplayerClient, MultiplayerProtocol, startGame, types, GameEngine, Formation, AlpineJoin, FlightDynamics, CrewLink, LobbyUI, ModeLibrary, PublicFlights, FlightMap, FormationGuide, flight-map.css and input controls, layout and styles. Tests registered in package.json and hosted.py. Added queenstown crew, public directory, departures, formation, guide, relay and join cases. Extended camera-input, client-traffic, flight_menu, mode_library, profile_network, public-client, queenstown, touch-trigger and touch_layout. 1,669 npm tests passed. Public npm run build passed with existing size warning. Edge loopback covered three pilots including late arrival, separate Ops navigation on emulated mobile, wingman pause, lobby return, mobile NAV, public join and leave, desktop and mobile menus and custom touch layout. All seven airframes cleared takeoff simulation in calm and 10 m/s tailwind. Lone Queenstown Free Flight hosts send one update a second until another player arrives.

- Codex `3a55799` on Fly v110. Singapore health and terrain asset comparisons passed. Two fresh Edge profiles flew team battle and Air Tag over Queenstown, returned to the crew lobby and switched to Tasman in both modes. The team test also confirmed two moving bots and separate personal loadouts. Offline gameplay history verified at desktop and 390 px, with 172 existing captures preserved and four new ones. See HANDOFF.md.

- Codex `3a55799` — Queenstown multiplayer and solo competition. See GAME_DESIGN.md. Dockerfile, .dockerignore and server/{queenstown-grid,rescue-ground,arena,relay,bots} share terrain sampling and route bots. Updated src/world/Queenstown{,Grid}, game/{AirTag,Arena,FlightLabels,Formation,GameEngine,LocalArena,TagRound}, DispatchScene, Multiplayer{Client,Protocol}, startGame, types, styles, crew-link, CrewLink, FlightMap, LobbyUI, PublicFlights and the Queenstown thumbnail. Added package.json coverage and tests/queenstown-{arena,bots,ground,tag}.mjs, queenstown_{battle,tag}.py and updated hosted, arena_frames, tasman_solo, profile_network and public-client. All 1,637 npm tests passed. Public npm run build passed with the existing bundle warning. Local hosted Edge checks covered two pilots with two bots, a full room with 14 bots, Air Tag, read-only guest settings, same-room Tasman rematch and emulated touch. Solo Mustang cockpit with 15 bots averaged 59.91 FPS over 12 seconds, p95 17 ms on Radeon 680M at 1280×720. No network performance claim.

- Codex `43273ae` on Fly v109. Singapore health passed. Live Edge smoke verified a single fresh session flying Queenstown peaks, Tasman final and Queenstown final with correct charts, three separate Completed entries and ASL peaks of 1,892, 233 and 538 metres. Both live grids and the credits matched local files. Local two-client Motueka rescue passed from initial flare through touchdown, taxi and pickup. Offline history verified at 1440 and 390 px. All 161 earlier hashes retained with eleven new captures. See HANDOFF.md for reproduction.

- Codex `43273ae` — Queenstown solo free flight. See GAME_DESIGN.md. tools/queenstown.py, public/queenstown.bin, terrain-credits.txt, .dockerignore and server/hosted.mjs supply the on-demand grid. Queenstown, QueenstownGrid, AlpineTiles, AlpineSurface, QueenstownAirport, QueenstownDistrict, QueenstownForest, PacificWorld and TasmanCoast generate the playable landscape. GameEngine, startGame, types, FlightLabels, FlightMap, HudUI, LobbyUI, ModeLibrary and Dispatch{Landscape,Props,Scene,Preview} connect five starts, terrain contacts, chart, approach cues and preview. Tests in package.json, tests/{queenstown,queenstown-soar,alpine-tiles}.mjs and {hosted,queenstown,mode_library,tasman_gallery}.py. All 1,620 npm tests passed. Public npm run build passed with the existing chunk warning. Real Edge with Radeon D3D11 at 1280×720 on the C172 final averaged 59.91 FPS over 10.02 seconds before and after scenery detailing, p95 16.8 ms both runs. Desktop and emulated touch mode selection, cold start, all spawns and cockpit passed. Solo gameplay is a simulation with a stylized town, lake and main runway.

- Codex `a6d06a1` live on Fly v108. Singapore HTTP check passed. A fresh solo Edge session caught wire 3, relaunched, qualified with 893 points and retained one landing and one Deckhand medal after reload. Hosted pilot log, career debrief, profiles and profile transfer passed. `0b7446e` adds tools/history-viewer.mjs for the local archive. See GAME_DESIGN.md and HANDOFF.md. Verified the offline viewer at 1440 and 390 px, retaining all 157 earlier image hashes and adding four captures.

- Codex `a6d06a1` — Ten pilot service medals. See GAME_DESIGN.md. FlightService, ServiceRecord, GameEngine and CloudField track live flight conditions. PilotLog, Career, ProfileBackup and server/backup.mjs preserve records and flag captures. ServiceMedals, HudUI, PilotLogUI and service-medals, pilot-log and career-debrief CSS show progress and unlocks. Tests in package.json, tests/{service-log,service-backup,flight-service}.mjs, service_medals.py and deck_landing.py. All 1,587 npm tests and public npm run build passed with the existing chunk warning. Edge checked seeded desktop and emulated touch pilots, a scripted low flight threshold crossing and a guided carrier stop and relaunch with one Deckhand award.

- Codex `3441428` — Fly v107 in Singapore passed HTTP health. Two live Edge clients verified the Rift Valley radar strike, two pursuers, synchronized orders and return to the same private lobby. The fuel branch reached reconnaissance with no fighters on a live emulated phone. Coastal Strike still showed a fighter-free return on both local clients. HANDOFF.md records the offline gallery update. All 153 earlier checksums matched. Gallery controls passed desktop and narrow layout checks with 55 stages, 71 views and 157 captures.

- Codex `3441428` — Operation Blackout. See GAME_DESIGN.md. Breakwater, CoastalGun, BombRack, MissionEntities, GameEngine, FuelDepot and DispatchProps implement the branches, shore installations and Rift Valley lane. FlightLabels, types, startGame, MultiplayerClient, server/relay.mjs, CrewLink, DispatchBrief, FlightMap, HudUI, LobbyUI, ModeLibrary, PublicFlights and naval-sight.css integrate setup, orders and results. Tests in package.json, tests/hosted.py, public-rooms.mjs, blackout.mjs, blackout_pair.py, blackout_solo.py and blackout_depot.py. Public npm run build passed with the existing chunk warning. All 1,568 npm tests passed. Edge exercised both site drops with live physics, desktop and emulated touch controls, two clients on Rift Valley and scripted scans or casualties and return for both debriefs.

## 2026-12-26

- Codex `5b29349` — Fly v106 in Singapore passed HTTP health. Two private Edge clients on the live site verified shared Rift Valley setup, race countdown, rival positions and return to the same room. Rechecked solo splits and ghost replay locally. HANDOFF.md records the offline gallery update, now 53 milestones and 153 captures. All 151 prior checksums matched. Gallery controls passed desktop and narrow layout checks.

- Codex `5b29349` — Multiplayer Canyon Racing. CanyonRace, CanyonRound, NatureMission, Formation, GameEngine, types and startGame handle the grid, course, reported gate validation, recovery, results and return. MultiplayerClient, server/relay.mjs, ModeLibrary, CrewLink, LobbyUI and PublicFlights integrate the roster and room listings. CanyonRaceDisplay, NatureDisplay, HudUI and nature.css show race status. See GAME_DESIGN.md. Updated tests/public-rooms.mjs for the 12-pilot cap. Registered tests/canyon-round.mjs and tests/canyon-recovery.mjs in package.json. Public npm run build passed with existing chunk warning. All 1,556 npm tests passed. tests/canyon_pair.py verified two Edge clients on reverse Island Fury, including a manual return after the first gate and a complete 14-gate run with 180 ms inbound delay on each browser, matching results and automatic lobby return.

- Codex verified Fly v105 (`56ac2c0`) in Singapore and updated HANDOFF.md. Live HTTP check passed. Rift Valley menu preview, reverse and forward briefs, launch with ghost disabled, chart and HUD, exit and mode change verified in Edge. Offline gallery checked at 1440 and 390 px widths. The full record and retry flow used scripted samples locally. Real phone testing and simultaneous racing are outstanding.

- Codex `56ac2c0` — Solo Canyon Run trials. CircuitTrial, NatureMission, GameEngine, LapPlayback and types handle recording, comparison and review. PersonalBests, ProfileBackup, PilotProfiles and server/backup.mjs preserve per-map times. LobbyUI, DispatchProps, DispatchScene, FlightMap, CircuitDisplay, HudUI, LapReplay, NatureDisplay, lap-replay.css and nature.css add route setup, preview, map guidance, ghost splits and debrief. See GAME_DESIGN.md. Added tests/canyon-profile.mjs and canyon-trial.mjs to package.json, plus tests/canyon_trial.py. Public npm run build passed with existing chunk warning. All 1,540 npm tests passed. Scripted reverse flight and retry in Edge verified 14 splits, ghost, replay and arch five time loss with desktop and emulated touch.

- Codex verified Fly v104 (`f31eec9`) in Singapore and updated HANDOFF.md. HTTP health passed after wake. Live browser launched Rift Valley Jungle Tunnel and Storm Reach Hurricane Hunter, fetched the GLB with model/gltf-binary and returned to the menu. All six Pacific regions passed four seeds for each of Canyon Run, Hurricane Hunter and Emergency Landing with NATURE_ALL=1. Desktop 1440×810 and emulated touch 915×412 launches passed, with short desktop samples around 60 FPS. Offline visual history verified at 1440 and 390 px widths. Physical phone performance and extended play remain open.

- Codex `f31eec9` — See GAME_DESIGN.md for Canyon Run, Hurricane Hunter, biome and shoreline detail. GameEngine, NatureContacts, NatureMission, NatureRoutes, FireMission, NatureScene, NatureArch, CloudField, NatureWeather, PacificWorld, MissionRange, Seabirds, Cascades and server/highlands.mjs integrate routes, cliffs, birds and waterfalls. FlightMap and types carry chart relief. CoastModels, CoastDetail, CanopyDetail, coast.glb, server/hosted.mjs and tools/*coast*.mjs add near models. Package tests and tests/{epic-*,coast*,nature-mission,landscape,hosted} cover flight, assets and rendering. Public npm run build passed with the existing chunk warning. All 1,531 npm tests passed.

- Codex verified Fly v103 (`9252d1e`) in Singapore and updated HANDOFF.md. HTTP health passed. Edge verified default off in settings, both optional chunks and notices served, live Catalina launch and reverting to standard. Additional six-second local cockpit samples at 1440×810 averaged 59.91 FPS standard, 59.24 SMAA, 59.41 with contact shadows. Offline visual history verified at desktop and mobile widths, 48 milestones across 55 views with 135 captures.

- Codex `9252d1e` — Detail effects in Graphics, FlightSettings, GameEngine, PostFX, EdgePass, ContactPass and n8ao.d.ts. Package manifests, public/detail-fx-notices.txt, hosted.mjs and .dockerignore deliver optional dependencies and notices. See GAME_DESIGN.md. Tests in detail-fx.mjs and detail_fx.py. All 1,522 npm tests passed, public npm run build passed with existing chunk warning. Matched Catalina frames restored exactly in the sampled area. Short 1440×810 Radeon Edge free flight measured 59.91 FPS with standard, SMAA and contact modes (2.4 s each).

- Codex verified Fly v102 (`8390fa6`) in Singapore and updated HANDOFF.md. HTTP health passed. A fresh Edge session made no default HDR request. One opt-in request returned 200 and reached Ready after 4.34 seconds on this connection. Disabling the sky during flight succeeded. Local history comparison passed at desktop and mobile widths with 45 milestones and 129 captures.

- Codex `8390fa6` — Photographic lighting across Graphics, FlightSettings and CSS, GameEngine, PacificWorld and PhotoEnvironment, PhotoDecode.worker and PhotoPixels. HDR and attribution in public/lighting, streamed by server/hosted.mjs with Docker allowlist. See GAME_DESIGN.md. Tests in tests/hosted.py, photo_sky.py, photo_pixels.mjs and photo_lifecycle.mjs registered through the harness and package.json. All 1,517 npm tests passed and public npm run build passed with the existing chunk warning. Edge verified no default request, a matching 16:00 flight, fallback after download failure, camera switching and disabling.

- Codex verified Fly v101 (`bfc5f8a`) in Singapore and updated HANDOFF.md. HTTP health passed. Edge confirmed the automatic default, selected manual operation, advanced pitch from the keyboard and displayed 13% pitch, 100% cooling and 3% heat in the live Catalina cockpit. The offline gallery passed desktop and mobile checks with 43 milestones and 126 captures.

- Codex `bfc5f8a` — Manual engine management in EngineControls, FlightDynamics, GameEngine, types, ControlBindings, InputManager, FlightSettings, HudUI, flight-settings.css and engine-readout.css. Catalina, Mitchell, LandPlane, CatalinaTextures and SoundEngine reflect RPM. See GAME_DESIGN.md. Updated package.json and engine tests. All 1,513 npm tests passed and public npm run build passed with the existing chunk warning. Edge verified keyboard controls, automatic circuit override, preference persistence and in-flight adjustments on desktop and emulated phone. Physical hardware remains untested.

- Codex verified Fly v100 (`3a52c67`) in Singapore and updated HANDOFF.md. HTTP health passed. Both Edge pilots launched into a private production duel with the new bundle and healthy engines. Failure and recovery used local fixtures only. The local history passed desktop and mobile checks with 42 milestones and 123 captures.

- Codex `3a52c67` — Catalina combat engine damage and recovery in Formation, FormationEngines, FormationSmoke, GameEngine, types, CrewLink, HudUI and stall-cue.css. See GAME_DESIGN.md. Updated package.json, tests/hosted.py and formation and duel tests. All 1,501 npm tests passed. Public npm run build passed with its existing chunk warning. Edge fixtures verified asymmetric damage, windmilling, partial and full co-op repair, duel lockout and the guest cue through a local relay with simulated hull damage.

- Codex verified Fly v99 (`6ca066b`) in Singapore and updated HANDOFF.md. HTTP health passed. Edge launched both Tasman air starts on production and displayed all five live instruments in each cockpit. The offline gallery passed desktop and mobile comparison checks with 41 milestones and 120 captures.

- Codex `6ca066b` — Cessna and Spitfire detail in LandPlane, CockpitDetails, CabinKit, ExteriorKit, TrainerCabin, SpitfireCabin, CessnaExterior and SpitfireExterior. See GAME_DESIGN.md. Tests in tasman-detail.mjs, tasman_detail.py, cockpits.py and package.json. All 1,483 npm tests and public npm run build passed with the existing chunk warning. Edge verified camera cycling, simulated controller sweeps and mobile layouts. Final matched exterior views stayed at 33 and 41 aircraft draws with 1,872 and 1,728 additional triangles respectively. Cabin fittings added 1,392 and 1,316. Remote counts unchanged.

- Codex verified Fly v98 (`d9a082b`) in Singapore and updated HANDOFF.md. HTTP health passed. Live Edge launched Lagoon Circuit with the manual first-run HUD and loaded the replay bundle. Local assisted run completed in 1:01.17. Offline history passed desktop and phone checks with 39 milestones and 110 captures.

- Codex `d9a082b` — Circuit personal-best review in CircuitTrial, LapPlayback, CircuitDisplay, LapChart, LapReplay, lap-replay.css and MenuEdit. See GAME_DESIGN.md. Added course and playback tests in package.json and tests, plus browser checks in circuit_trial.py and lap_comparison.py. All 1,479 npm tests passed and the public npm run build passed with the existing chunk warning. Edge verified the assisted Lagoon lap, retry ghost, touch layout and simulated controller seeking. Physical laps remain outstanding.

- Codex verified Fly v97 (`30fade3`) in Singapore and updated HANDOFF.md. HTTP health passed. A private live co-op flight with two Edge clients received 43 lead and 28 wing updates. Rescue paint was visible from the stock lead's rear camera. Offline history passed desktop and mobile checks with 38 milestones and 107 captures.

- Codex `30fade3` — Shared co-op paint and fighter recognition bands. Updated GameEngine, Formation, TasmanFlight, Arena, FighterLOD, RemotePaint, LandPlane, Mitchell, relay, MultiplayerProtocol, HangarPaint, LobbyUI and PilotLogUI. Added formation, Mitchell, fighter band and browser checks in tests, hosted.py and package.json. See GAME_DESIGN.md. All 1,464 npm tests passed and the public npm run build passed with the existing chunk warning. Eight fighters in Edge kept the same 64 near and 8 distant draws. Two local pilots verified paint delivery and rear camera visibility. tests/livery.py now waits through the launch fade. Solo paint passed on three airframes and touch previews passed at 320×568 and 915×360.

- Codex verified Fly v96 (`7c9eab0`) in Singapore and updated HANDOFF.md. HTTP health passed. The production Edge run tested six distinct map previews, chart expansion and collapse, zoom and shoreline pixels at 24 combinations of region, display and scale. Phone input was emulated. Local regression also passed all six circuit starts and the Spitfire naval bomb check.

- Codex `7c9eab0` — Pacific navigation charts (GAME_DESIGN.md). Updated rescue-ground and declarations, PacificWorld, GameEngine, types, ChartTerrain, ChartArt, ChartTile, DispatchMap, FlightMap and CSS. Menu paths are built by Vite. The game prepares chart tiles from the selected region's geometry before flight. Updated package, hosted.py, chart, map, terrain and pursuit tests. All 1,450 npm tests passed, public npm run build passed with existing chunk warning. Checked 442,368 elevation samples, 24 AI cliff passes (minimum 73.3 m), desktop and emulated phone views at two zoom levels in six regions.

- Codex verified Fly v95 (`524538e`) in Singapore and updated HANDOFF.md. HTTP health passed. Edge with emulated WebXR on the live site confirmed stereo draws in Pacific and Tasman free flight, Circuit, firefighting and Rescue, plus unsupported fallback, denial recovery, F8 recenter and exit. No physical headset used.

- Codex `524538e` — Seated cockpit VR (GAME_DESIGN.md). Updated GameEngine, FlightVR, CockpitSession, SeatedRig, CockpitKneeboard, CockpitVR and CSS, ControlBindings, InputManager, package.json, hosted.py and five targeted test files. Public npm run build passed with the existing chunk warning and all 1,433 npm tests passed. Emulated WebXR in Edge rendered both eyes and verified permission denial, re-entry, head turn, recenter, Escape, system exit and desktop restoration. Physical Quest 3 verification pending.

- Codex verified Fly v94 (`1a2b17c`) in Singapore and updated HANDOFF.md. HTTP health passed. Private three-client production rescue confirmed a gunner sector mark, Ops rescue pod mark and pilot C mark with distance and text radio feedback at each station. Phone input was emulated.

- Codex `1a2b17c` — Rescue radio captions and crew spotting (GAME_DESIGN.md). Changed GameEngine, Spotter, startGame, types, HudUI, CrewSignals, CrewLink, CSS, relay, input bindings, TouchPilot, TouchEditor and TouchLayout. Updated package.json and hosted tests with spotter, mark_binding, mark_relay, crew_marks, director and touch_layout coverage. Public npm run build passed with the existing chunk warning. 1,416 npm tests passed. Checked a private three-seat crew, keyboard, touch emulation, marker expiry and retry in Edge.

- Codex verified Fly v93 (`eb3d234`) in Singapore. HTTP health passed. A private three-client Edge flight checked the read-only custom briefing, Act I and shared Grade C after a deliberate impact, with separate gunner and Ops callouts. HANDOFF.md updated.

- Codex `eb3d234` — Custom rescue acts, bounded reinforcement spawns, guest briefings and shared crew debriefs (GAME_DESIGN.md). Updated MissionDirector, CoopCrewSystem, MissionEntities, GameEngine, types, MultiplayerClient, relay, CrewLink, HudUI, LobbyUI, ModeLibrary, PublicFlights, SortieReport and related CSS. Added director and reinforcement tests in package.json and hosted.py, updated mode_library.py. Public npm run build passed with existing chunk warning and all 1,407 npm tests passed. Edge checks covered touch emulation, retry, private crew, a peaceful Grade A return and an armed Veteran interception.

- Codex verified Fly v92 (`56d81f0`), HTTP health and a private Free-for-all. The lead hit water, saw the impact banner and respawned while the emulated mobile guest kept flying. Offline archive comparisons passed at 390 and 1440 px, 33 stages and 92 captures.

- Codex `56d81f0` — Destruction playback (GAME_DESIGN.md, Game Feel). Arena, CrashFragments, CrashReplay, CrashContactFX, GameEngine, CrashFate, crash-fate.css, HudUI, package and crash camera, contact and replay tests. Public npm run build passed with existing chunk warning. 1,394 npm tests passed. Radeon desktop captures compared before and after at four stages. Hosted keyboard and landscape touch dives held water and ground banners for 3.05–3.06 s before results. Both restarted correctly. Private arena guest kept flying through the host crash and respawn.

- Codex verified Fly v91 (`7d58810`). HTTP health passed. Dropping the live test host's socket in a private Coastal Strike room showed both interruption notices and cleared the obsolete invitation. The lead created a fresh room without reloading. No Edge page errors. Offline archive verified at phone and desktop widths with 31 milestones and 87 captures.

- Codex `7d58810` — Interrupted flight recovery (GAME_DESIGN.md, Game Feel). GameEngine, MultiplayerClient, startGame, CrewLink, crew-link.css, client-traffic.mjs, hosted.py, arena_disconnect.py and coastal_disconnect.py. Public npm run build passed with existing chunk warning and 1,383 npm tests passed. Reproduced v90 continuing after host socket loss. Hosted Edge verified fresh rooms without losses during flight and settings, arena rejoin with the same round ID, voluntary exits and four returns to lobby.

- Codex verified Fly v90 (`896d785`) with passing health, 64.2 s Coastal Strike and both live Edge clients showing victory after the tender overflight. The initial room disconnected during a long clock gap and was lost. tests/coastal.py now flags stale snapshots during the return test. A separate three-seat loopback run verified Ops releasing both bombs. Offline visual history verified at 390 and 1440 px, 30 stages and 86 captures.

- Codex `896d785` — Coastal Strike (GAME_DESIGN.md, Game Feel). Changed CoastalRadar, MissionEntities, Breakwater, CoastalGun, FlightLabels, GameEngine, DispatchProps, startGame, types, crew, map, HUD, menus, public listings, client, relay and test registration. Added coastal.py and coastal-gun.mjs, extended mission, briefing, mode and public-room tests. All 1,380 npm tests passed, public npm run build passed with existing bundle warning. Hosted pilot and emulated phone wingman verified both strikes, return orders and no fighter waves. Both desktop and touch mode-library tests passed.

- Codex verified Fly v89 (`c0bf18e`), passing HTTP health and two live Edge clients tracking six fighters after the first gunboat sank at 14 s. Local direct radar run limited the wave to four on both screens. Offline visual history now has 29 milestones and 84 captures verified at 390 and 1440 px. Physical phone and full tender approach still pending.

- Codex `c0bf18e` — Breakwater strike response (GAME_DESIGN.md, Game Feel). Changed MissionEntities, Breakwater, GameEngine, types, DispatchBrief, HudUI, ModeLibrary, naval-sight.css, package.json, breakwater.mjs/.py, dispatch-brief.mjs and scramble.mjs. Public npm run build passed with the existing chunk warning. npm test passed 1,371 tests. Two hosted Edge clients verified the initial pair, radar destruction, and a separate recon flight with no fighters.

- Codex verified Fly v88 (`34135d8`) in two live Edge sessions. Both pilots saw seven aircraft in Team battle, returned to the same private room, played Tasman Air Tag with complementary roles and live ranks, and returned again without page errors. Guest map selection was locked. HTTP health passed. Verified the offline visual history at desktop and mobile widths with 28 milestones and 82 captures.

- Codex `34135d8` — Tasman solo and multiplayer Free-for-all, Team battle and Air Tag, terrain cover and mobile scoreboard spacing. See GAME_DESIGN.md under Game Feel. Changed server arena, bots, relay and rescue-ground, client arena, tag, formation, labels, engine, DispatchProps, multiplayer, contacts, launch and types, lobby and crew screens, map, standings CSS and world terrain, package and hosted/Tasman tests. Public npm run build passed with the existing chunk-size warning, all 1,364 npm tests passed. Hosted Edge verified a failed guest terrain fetch and recovery, two moving bots, synchronized host fire, read-only settings, Air Tag roles and lobby return. Emulated phone exercised eight-plane teams and four-plane Air Tag.

- Codex verified Fly v87 (`3cd08fb`) in two fresh desktop Edge flights. The Cessna jump run and Abel Tasman B-25 both loaded the matching startGame-CxIbKj7t.js bundle without page or shader errors. HTTP health passed. Verified four new offline comparisons, 27 milestones and 79 captures total.

- Codex `3cd08fb` — Motueka streets, homes, orchard planting, terrain shading, tidal flats and NZMK runway detail. See GAME_DESIGN.md under Game Feel and ROADMAP.md for matched frame times. Files include graphics AirfieldBuildings, AirfieldVerge, RunwayPaint, TasmanFields, TasmanHomes, TasmanTrees, MotuekaTown, TasmanCoast and TasmanSurface, world PacificWorld, Tasman and TasmanActivity, package.json and three Tasman test files. All 1,347 npm tests and the public npm run build passed with the existing bundle-size warning. Local desktop and touch jumps passed during integration. The emulated phone landed 13.6 m from centre.

- Codex verified Fly v86 (`65b78fc`) on the live site with a 915×412 touch browser. The reserve deployed and the pilot held Flare, landed 13.9 m from centre and scored 811/1,000. Steering controls cleared at touchdown, no page errors and Fly HTTP check passed. Offline gameplay history verified at 1440 and 390 px, 25 milestones and 71 captures.

- Codex `65b78fc` — Motueka Skydive, optional free-flight exit, first-person jump, manual and reserve opening, pilot steering, obstacle contact and precision scoring. See GAME_DESIGN.md under Game Feel. Updated JumpFlight, JumpRun, Skydive, GameEngine, FlightLabels, SkydiveScene, SkydiveAudio, SoundEngine, InputManager, SceneryContacts, HudUI, LobbyUI, ModeLibrary, SkydivePanel and CSS, startGame, types, package.json and hosted/skydiving tests. Public npm run build passed with the existing chunk warning. All 1,344 npm tests passed. Hosted Edge exercised the climb, exit, manual opening, pause/resume and touch landing.

- Codex verified Fly v85 (`fed9e2d`) in a private two-browser room. The wingman armed Water assist on the 2 km approach, landed 719 m short and boarded the crew at 59 m and 5 kt. Both browsers reached Crew rescued with no page errors. Fly health passed.

- Codex `fed9e2d` — Tasman Water assist, mixed taxi and airborne cover, pilot identification and individual rescue credit. See GAME_DESIGN.md under Game Feel. Updated game FlightLabels, GameEngine and Tasman modules, TasmanRescueScene, types, CrewLink, HudUI, LobbyUI, TasmanRescuePanel and CSS, package.json and crew/Tasman/hosted tests. All 1,336 npm tests passed and the public npm run build succeeded with the chunk-size warning. Two local Edge pilots completed a 2 km approach, splashdown and boarding. Three browsers agreed on the pickup and credit with and without 250 ms added inbound delay.

### Player-flown Tasman rescue · Codex · `739e77e` · Fly v84

- Production health passed. Two Edge sessions in one private Fly room completed bailout, SOS, flare, taxi from 145 m and pickup. The wingman reported boarding at 57 m and 15 kt. Both pilots saw Crew rescued.

- Added sinking or bailout entry, steerable descent, shared raft coordinates, separate rescue aircraft, water or airborne approaches, shared pickup and an AI launch if all rescuers leave. See GAME_DESIGN.md under Game Feel.
- Changed src/game/{Bailout,GameEngine,TasmanContact,TasmanFlight,TasmanRescue}, graphics/TasmanRescueScene, startGame, types, ui/{CrewLink,HudUI,LobbyUI,ModeLibrary,TasmanBailPanel,TasmanRescuePanel}, crew and Tasman styles, package.json and tests for crew, contacts, bailouts, transfer and hosted pickup.
- Public npm run build passed with chunk warning. npm test passed 1,329 tests. Hosted Edge verified pilot pickup after sinking and after a 231 m parachute displacement, airborne controls and departure to launch fallback, touch bailout through boat pickup, and emulated Ops recovery.

### Tasman liferaft · Codex · `b1d1992` · Fly v83

- Production health passed. Completed the live drill on a 915×412 emulated touch screen. A local keyboard test verified SOS, pause, resume and the missed-flare outcome.

- Shared Tasman aircraft, a dedicated drill and a rescue launch after sinking. Pilot or Ops can signal and fire the flare. See GAME_DESIGN.md under Game Feel.
- Changed game/{GameEngine,FlightLabels,TasmanRescue}, graphics/TasmanRescueScene, types, ui/{CrewLink,HudUI,LobbyUI,ModeLibrary,TasmanRescuePanel}, rescue and crew styles, package.json, tests/{hosted,crew-pump,tasman-rescue,tasman_rescue,tasman_crew}.
- npm test passed 1,312 tests. Public npm run build passed with the chunk warning. Local hosted Edge verified solo and host with touch-emulated Ops, both signals, crew camera, pickup and debrief. The drill starts at sinking. An unplanned ditching through the complete sequence still needs a flight test.

### Squadron controls · Codex · `46279db` · Fly v82

- Production verified in a private room with a desktop host and emulated phone. Both joined, the host removed the wingman and locked the room from Squadron, and the guest saw the exit notice with no reconnect shortcut. Fly health passed after wake.

- Added host removal with optional locking, a guest exit notice and on-device incident text downloads. See GAME_DESIGN.md under Game Feel. No ban or report service.
- Changed server/relay.mjs, src/net/Multiplayer{Client,Protocol}.ts, src/ui/{CrewLink,RoomRoster,PlayerActions,IncidentReport}.ts and roster and action styles, package.json, tests/hosted.py and removal and incident tests.
- npm test passed 1,305 tests. Public npm run build passed with the bundle size warning. Hosted Edge checks passed for mobile reporting, cancellation, lock, refresh, unlocked re-entry to the same arena and crew scrolling.

### Public flights · Codex · `f7bc381` · Fly v81

- Fly passed its health check. Live desktop host and emulated phone guest verified private default, directory refresh, code entry and wing readiness. Public listing, revocation and joining in progress were verified on the isolated hosted relay. The archive passed both widths with 20 milestones and 56 captures.

- Added opt-in discovery in Host / Join. The directory shows current room occupancy, known mode and map labels and active arena status. It omits callsigns, invite codes and profile fields. Locking or changing hosts revokes listings. Local LAN legacy discovery is unchanged.
- See GAME_DESIGN.md → Game Feel. Touched server/relay.mjs, MultiplayerClient, MultiplayerProtocol, CrewLink, PublicFlights, related styles, package.json, tests/hosted.py and five public directory tests.
- Public build and 1,296 tests passed. Hosted Edge checks covered phone discovery, direct code fallback, live arena joining, host migration and private handoff. Isolated UI checks covered stale replies, duplicate refreshes, retry and focus.

### Liferaft rescue · Codex · `79eb3b3` · Fly v80

- Production health passed. Two fresh Edge contexts entered the public arena. Closing the host page left the emulated phone wingman in flight with a one-pilot scoreboard. The offline archive passed desktop and phone checks with 19 milestones and 54 captures.

- Sunk arena pilots can use SOS, Nearby radio, pickup and manual respawn. Fixed the Enter shortcut when SOS has focus. See GAME_DESIGN.md → Game Feel for raft motion and appearance.
- Changed server arena and rescue modules, Arena, GameEngine, Bailout, SurvivalRaft, RoomVoice, types, RespawnKit and RescueDisplay with styles. Added tests for host churn, sinking, raft rendering and Nearby radio. Updated package and hosted runners.
- 1,286 tests and production build passed. Two local Edge clients with scripted aircraft poses verified sinking, touch SOS, pickup and return, then parachute rescue and keyboard SOS. Four sockets completed five host transfers on a controlled clock without duplicating scores. No physical-device or cross-network claim.

### Catalina damage control · Codex · `e1fa4f9` · Fly v79

- Production health passed. Live desktop and emulated mobile both sealed the hull and returned to the menu. Verified the offline history at 1440 and 390 px with 18 milestones, 20 views and 51 captures.

- See GAME_DESIGN.md → Game Feel. Added recoverable flooding to Pacific crew sorties, a dedicated water drill, above-water Ops view, visible discharge and a sinking sequence. The initial takeoff run encountered an island, so the drill now uses the clear lanes tested for carrier recovery.
- Changed GameEngine, CrewFlood, CrewCamera, BilgeDischarge, InputManager, startGame, types, CrewLink, LobbyUI, HudUI, crew styles, test registration and six test files.
- Public build and 1,275 tests passed. Hosted Edge checks covered keyboard sinking, restart, repair, takeoff and climb to 55 m, desktop and touch pump controls, and independent Ops input with two browser clients. Physical hardware and internet crew timing remain unverified.

### Carrier qualification and Pacific Strike · Codex · `90d65cf` and `a5f7f3e` · Fly v78

- Fly health passed. Live desktop and emulated phone checks opened the carrier approach, returned to the menu and released a torpedo in Operation Breakwater. Offline archive verified at 1440 and 390 px with 17 milestones, 18 views and 47 captures.

- Added moving carrier recovery, assisted and manual approach, service and launch. See GAME_DESIGN.md → Game Feel. Touched DeckQualification, DeckAssist, CarrierRoutes, RecoveryDeck, PacificWorld, DispatchScene, DispatchProps, SoundEngine, DeckDisplay, menu, HUD, mission configuration and tests.
- Added high and low naval entries, weapon switching, projected course, water entry, wake and crew controls. Shifted the low lane 32 m to port after a three-client test reproduced a tender mast collision. Touched GameEngine, TorpedoRack, TorpedoLead, TorpedoTrail, NavalSight, CrewLink, DispatchBrief, HudUI, LobbyUI, bindings, startGame, types, relay, package scripts and tests.
- Verified 1,263 tests and public production build. Edge covered carrier recovery, 39 mode choices, naval strikes on desktop and emulated touch, plus three local clients sharing a B-25 rack and launching independently from a wing aircraft. Physical devices and internet timing remain untested.

### Guardian Angel · Codex · `4822a5f` · Fly v77

- Verified live health after idle start, Nearby and rescue UI registration and the updated pilot paint menu.

- Added arena pilot recovery, steering and SOS, a raft and flare, map guidance, career credit and a rescue medal. Added proximity voice, shared paint and backward-compatible compact updates. See GAME_DESIGN.md under Game Feel. Changed server arena, codec, islands, terrain, rescue and relay modules, src game, net, entities, world, graphics, input and UI modules, Dockerfile, .dockerignore, package.json and tests.
- All 1,215 tests and the public build passed. Edge verified two-client recovery with scripted positions, remote paint after respawn and three-client WebRTC audio gating with synthetic microphones. Independent physics runs landed and boarded in clear, dynamic and squall weather.
- An isolated 60-second 16-client loopback test retained score and paint after host transfer, reconnect and rematch. Minimum 19.99 Hz, 65.12 ms maximum gap. Concurrent workloads previously produced 671 ms gaps. Physical networks and hardware remain unverified.
- The offline history added three unedited frames. The original archive and the new bailout comparison passed offline checks at desktop and mobile widths.

### Relief operations and flight challenges · Codex · `2fb063e` · Fly v76

- Solo relief routes, freight, formation, replay ghosts, controller conflict review and forward respawns. Updated game, graphics, physics, input, UI and world modules under src, server/{arena,control,bots}.mjs, package.json and tests. See GAME_DESIGN.md under Game Feel.
- npm test passed 1,182 tests. The public build passed with a bundle size warning. Edge verified all 38 menu choices at desktop and phone sizes, two simulated controllers, an abandoned flight across reload and a failed Fireline flight leading to Island Freight. All 142 heavy cargo routes passed in calm weather. Full-room and physical-device trials remain open.
- Fly v76 passed health checks. Verified live freight, formation and water release with keyboard and emulated touch for firefighting.
- Preserved 36 unedited frames in the local visual history and added tests/history_capture.py. Checked the archive offline in Edge at 1440 and 390 pixels, including the slider, image decoding and expanded views. See HANDOFF.md for capture instructions.

### Forces of Nature · Codex · `d152b9b` · Fly v75

- [Game Feel](GAME_DESIGN.md#game-feel) and [Atmosphere & Sky](GAME_DESIGN.md#atmosphere--sky) describe six new solo modes, shared firefighting and volcanic rescue, online Air Tag, mobile editing, weather and ice. Updated the dispatch previews, flight map, controls, HUD and results.
- Files include `src/game`, `src/graphics`, `src/audio`, `src/physics`, `src/input`, `src/net`, `src/ui`, `src/world/PacificWorld.ts`, `src/startGame.ts`, `src/types.ts`, `server/relay.mjs`, `package.json` and `tests`.
- Passed 1,135 automated tests and the public build. Browser checks covered 35 menu choices, six solo launches, all three multiplayer modes with two clients, same-room returns and touch editing. Controlled co-op trials delivered 17 survivors and extinguished both hotspots. Extended physics checks covered 72 flights, 24 search scenarios and six full firefighting runs.
- In isolated Edge samples the six modes averaged 59.9 browser frames/s at 1440 × 900 and in a 915 × 412 touch viewport on the same desktop GPU. The initial concurrent desktop fire sample measured 52.6. Phone hardware and live 16-pilot performance are unverified.

## 2026-12-22

### Volcanic Evacuation · Codex · `a7ab310` · Fly v74

- Published `a1e9916` to Catalina-Rescue and Fly. Health returned 200 and the live Heavy lift launch on Coral Crown, pause and exit passed in Edge. Movable mobile controls remain a requirement in `FEATURES_AND_BUGS.md`.

- [Game Feel](GAME_DESIGN.md#game-feel) covers the solo Catalina rescue. Fly three timed approaches across 87 itineraries, taxi near each raft and take survivors back to the tender. A missed pickup keeps the next site playable. Career rescue credit requires delivery.
- Changed game and route logic in `src/game`, `src/startGame.ts`, `src/types.ts`, landing and mass handling in `src/mechanics` and `src/physics`, eruption effects and passenger models in `src/audio`, `src/entities`, `src/graphics` and `src/world`, menus and flight displays in `src/ui`, test registration in `package.json` and checks in `tests`.
- Verified 1,083 tests and the public build. Simulated all 87 routes on Ace in Standard, Heavy lift and Aftershocks. A real-time Edge pilot using flight controls delivered seven people in 217 seconds. Browser checks covered menu layouts, ordinary rescue after exit, full and partial delivery, two failure cases, pause, retry and a new route. Desktop Edge recorded 59.9 FPS across 24 summit views at 1440 × 900 and 12 emulated touch views on the same GPU. The offline audio test verified eruption distance, stereo direction and cancellation. A second real-time flight delivered 18 of 18 in 164 seconds on Coral Crown.

- **Codex · Fly v73 · `e20372f`** — Published `2a67bc1`. Fly health passed, both public JavaScript bundles matched the production build. Live two-pilot checks covered roster, readiness, two dogfight returns, Free Flight, co-op and independent guest exit. Updated HANDOFF.md and CHANGELOG.md.

- **Codex · `2a67bc1` · [Squadron lobby, voice and match return](GAME_DESIGN.md#game-feel)** — Live roster, R3 talk and same-room relaunch. Updated relay, MultiplayerClient, startGame, RoomRoster, LobbyUI, CrewLink, HudUI, VoiceChat, VoicePad, InputManager, pause and roster styles and six test files. Production build and 1,054 tests passed. Local Edge verified two manual arena returns, Free Flight, co-op, independent departure, automatic scored return and relaunch, and three-way voice with simulated R3.

- **Codex · Fly v72 · `ba5e509`** — Published `6fc0ab4` and `8e9e164`. Health and public build hash verified. Two live pilots verified docked crew, locked mode/map/bot settings, independent kits, launch and exit.

- **Codex · `6fc0ab4` · [Shared room setup](GAME_DESIGN.md#game-feel)** — Invite links and Host / Join now use the room dock. Guests see live, locked host settings and keep personal crew actions. Updated main, startGame, CrewLink, LobbyUI, ModeLibrary, solo-setup.css and hosted, mode_library, shared_setup browser tests. Build and 1,051 automated checks passed, plus shared setup, pre-host loadout, all mode choices on desktop and emulated touch, and remote station tests.

- **Codex · `8e9e164` · [Multiplayer layout](GAME_DESIGN.md#game-feel)** — Shared right-hand setup with Solo Play. Host / Join follows mode selection. Updated ModeLibrary, LobbyUI, DispatchPreview, SortieKeys, room-dock.css, solo-setup.css and tests/{hosted,mode_library}.py. Build and 1,051 tests passed. Edge passed all 25 choices on desktop and emulated mobile, pre-host kit and 46 hosted kit changes.

- **Codex · Fly v71 · `ec25184`** — Published game code `25cbb8f` to Singapore. Health and production bundle verification passed. Two live browser pilots launched in a Corsair and a Spitfire with separate guns, then left the room independently. No account or hosting changes.

- **Codex · `25cbb8f` · Preserve round credit during host changes and reuse bot targeting buffers** — [Game feel](GAME_DESIGN.md#game-feel). Settle timed free-for-all before removing a departing winner. Reconnects recover the winning identity and personal capture totals, without restoring flag possession. Bot target selection reuses array storage. Files include `server/{arena,bots}.mjs`, `tests/{arena-transfer,bot-benchmark}.mjs`, `tests/quick_room.py`, `tests/hosted.py`, `package.json`, `README.md`. Production build and 1,051 tests passed. The 15-minute, 16-client loopback test retained the score and transferred the rematch. Two scripted pilots with 14 bots agreed on 182–183 over 20 minutes at 19.96 updates/s. In three alternating runs of the local benchmark, median bot-loop time was 6.3% lower. One pair regressed under load, so timings are indicative only.

- **Codex · `25cbb8f` · Clear mission exits and compact touch menus** — [Game feel](GAME_DESIGN.md#game-feel). Menu opens flight controls. Exit mission records an unfinished solo flight as Departed. Direct Leave room is available from connected duel and crew results. Manual respawn displays directional controller hints. Files include `src/game/GameEngine.ts`, `src/startGame.ts`, HUD and pause UI, `tests/{exit_mission,exit_touch,exit_duel,respawn_kit}.py`. Production build and 1,051 tests passed. Local Edge covered Rescue, Circuit, Breakwater, solo dogfight and Free Flight. Touch pause passed at 740×305, 915×360 and 360×915. Physical devices still need verification.

- **Codex · `25cbb8f` · Reliable aircraft selection and direct returns to Crew lobby** — [Game feel](GAME_DESIGN.md#game-feel). Guests can retry unconfirmed kits. The latest draft survives delayed replies. Host edits stay private until confirmed with the controller. A completed hosted arena now leads directly to room controls. Quick Play shows its ballot from pause and waits for open dialogs to close before revealing the result. Files include `src/ui/{LobbyUI,CrewLink,HudUI,MenuNavigation,RespawnKit}.ts`, `src/startGame.ts`, crew and respawn CSS, and equipment and voting tests. Production build and 1,051 Node tests passed. Edge verified reordered and missing equipment updates, guest-first lobby return, replacement loadouts, D-pad cancellation, and a real-time five-minute vote and second launch.

- **Codex · `2dd2186` · Regression checks for hosted pilot choices, direct exits and Fly packaging** — [Game feel](GAME_DESIGN.md#game-feel). Coverage for rapid edits, mobile Quick Play departure, host duel departure, aircraft chosen before creating a carrier room and the static imports required at runtime. No shipped game code changed. Files include `package.json`, `tests/{menu_planes,exit_duel,exit_touch,prehost_kit,hosted}.py`, `tests/release-files.mjs`. 1,046 tests and production build passed, same JS asset as Fly v70. Edge checked both phone orientations, a Mustang launch with Heavy guns and host departure from a duel. Local WebRTC verified room and team audio using synthetic microphones.

- **Codex · Fly v70 · `2678cdd`** — Published the game through `d31f96f` to the existing Singapore relay. Health passed. Two live Edge pilots launched different aircraft and weapons and left the match independently. See [game feel](GAME_DESIGN.md#game-feel) for the controls and Flag Run. No account storage changes.
- **Codex · Network checks for `acbab5b`** — Local loopback, separate real-time runs, no internet latency claim. In `tests/full-room-soak.mjs`, 16 simulated pilots ran for 15 minutes with a host change, a consistent 1–0 final score and a rematch. Snapshot traffic fell from 3,791 to 2,166 bytes per update (1.21 to 0.69 MB/s for the room), with the slowest pilot at 19.95 Hz in the compact run. In `tests/arena-soak.mjs`, two simulated pilots and 14 bots ran for 35 minutes with each encoding. Average bytes per update were 4,793 and 3,216 respectively. Both pilots agreed on each result. Compact p95 update intervals were 62.52 ms or less, with occasional gaps up to 340 ms.

- **Codex · `d31f96f` · Leave multiplayer from pause and results, and retain aircraft selection across room updates** — [Game feel](GAME_DESIGN.md#game-feel). Leave match works from an active online flight or hosted results. Roster updates respect rapid selection changes and normal completed rounds accept next-flight kits. Duels explain their Catalina restriction. Added missing server modules to the Fly build. Files include `src/startGame.ts`, `src/ui/{LobbyUI,CrewLink,HudUI}.ts`, pause, room and results CSS, `server/{relay,arena}.mjs`, `Dockerfile`, `.dockerignore`, loadout and two-pilot browser tests. Production build and 1,045 tests passed. Two Edge pilots confirmed 46 hosted kit updates across six modes, both pause exits and touch exit after results.

- **Codex · `a386ccd` · Aerial Capture the Flag (Flag Run) in Solo Play and Multiplayer** — [Game feel](GAME_DESIGN.md#game-feel). First to three captures or most at five minutes. Paired launch lanes, AI runners and escorts, first-person compass guidance, map markers, personal medals and portable capture records. Lost signals suspend stale calls and respawn. Controller navigation stays in the selected menu column. Files include `server/{flags,flag-launch,arena,bots,carrier-sites,relay,round-clock}.mjs`, `src/game/{Arena,GameEngine,FlagRun,PilotLog,ProfileBackup}.ts`, menu, HUD, standings, map, report, log and controller UI, `tests/flag*`, kit, room and flight regressions. Build and 1,042 tests passed. Edge verified 25 menu choices, 3–0 hosted captures, a real-time 8v8 local round and rematch, two carrier takeoffs, jitter simulation, touch gauges and reconnect. Simulated pilots and emulated touch only.

- **Codex · `206c7b4` · Show fighter breakups to nearby pilots and recover from a paused duel disconnect** — [Game feel](GAME_DESIGN.md#game-feel). All four fighter shapes shed the damaged section and trail smoke toward impact. The wreck predictor checks higher ridges. HUD markers follow screen position without rewriting unchanged health bars. A paused duel shows its result on disconnect. Files include Arena.ts, ArenaWrecks.ts, Breakup.ts, FighterLOD.ts, WreckSite.ts, HudUI.ts, startGame.ts, package.json and targeting, duel and breakup tests. 1,008 tests and build passed. Edge checked paused disconnects in both directions, lock, range, crossing, and movement on 48 consecutive frames. A synthetic high ridge agreed within one centimetre.

- **Codex · `acbab5b` · Reduce busy-room traffic and smooth clustered position updates** — [Game feel](GAME_DESIGN.md#game-feel). Rooms with eight or more aircraft can send complete compact snapshots, with separate queues for older clients. Rapid pose bursts keep the most recent valid position until the next eligible update. Files include server/arena-codec.mjs, server/arena-codec.d.mts, server/arena.mjs, server/relay.mjs, MultiplayerClient.ts, MultiplayerProtocol.ts, package.json, loopback tests and browser scenarios. 1,002 checks and build passed. Mixed formats, loss recovery, nine-aircraft browser roster, host migration and mobile controls passed locally.

- **Codex · `b159f31` · Select individual aircraft and weapons before a hosted battle** — [Game feel](GAME_DESIGN.md#game-feel). The relay validates launch kits for each pilot. Returning players retain their equipment and later Quick Play rounds respect the voted aircraft. A rejected position send retries with a fresh pose. Files include server/arena.mjs, server/relay.mjs, MultiplayerClient.ts, MultiplayerProtocol.ts, Arena.ts, LobbyUI.ts, DispatchPreview.ts, CrewLink.ts, ArenaLoadout.ts, arena-loadout.css, package.json and multiplayer tests. 991 checks and build passed. Two local browsers checked independent first spawns, standard online damage, carrier starts and map voting. Emulated phone rotation preserved the selections.

- **Codex · `4ae4995` · Show personal round reports and improve dogfight tracking** — [Game feel](GAME_DESIGN.md#game-feel). The results panel shows personal kills, assists and losses. Tied markers favour the closer aircraft. AI holds fire beyond range and ignores protected attack targets. Ended voice tracks offer reconnection. Files include RemoteMotion.ts, TargetLock.ts, HudUI.ts, RoundReport.ts, RoundMedal.ts, RoomVoice.ts, scoreboard and respawn styles, server/bots.mjs, server/orders.mjs and corresponding tests. 988 checks and production build passed. Browser checks covered uneven movement, touch scrolling, a seeded debrief and Quick Play voting. Voice used synthetic tracks.

- **Codex · `bc0e531` · First visit** — [Game feel](GAME_DESIGN.md#game-feel). src/ui/LobbyUI.ts opens Solo Play on ordinary page loads. Updated tests/{menu_landing,mode_library,menu_gamepad,menu_navigation,menu_joystick,crew,graphics_gallery,impact_gallery,water_gallery}.py. All 978 tests and build passed. Verified six browser sizes, all 23 choices, and direct host and invite links locally.

- **Codex · `55761eb` · Menu alignment** — [Game feel](GAME_DESIGN.md#game-feel). Shared the top edge, list sizing and settings headers across Solo Play and Multiplayer in src/ui/ModeLibrary.ts, room-dock.css and solo-setup.css. Added panel position checks to tests/menu_landing.py. All 978 tests, production build, six browser layouts and two-player room checks passed.

- **Codex · `f227d24` · Solo Play** — [Game feel](GAME_DESIGN.md#game-feel). Kept modes on the left and flight settings on the right around the live aircraft preview. Added keyboard and controller navigation and a stacked phone layout. Updated src/ui/{LobbyUI,DispatchPreview,ModeLibrary,MenuNavigation,SortieKeys}.ts, room-dock.css, solo-setup.css, tests/{beta_cutoff,flight_menu,menu_gamepad,menu_joystick,menu_landing,menu_navigation,mode_library}.py and tests/sortie-keys.mjs. All 978 tests and the production build passed. Browser checks covered 23 choices, phone and desktop layouts, simulated joystick and gamepad, scene changes, launch, pause, two-player room controls and the second solo Quick Play round.

### Codex · b2af9d4 · Multiplayer home

- [Game feel](GAME_DESIGN.md#game-feel) · CrewLink, LobbyUI, ModeLibrary, MenuNavigation, startGame, DispatchPreview, DispatchScene, room-dock.css and dispatch-tools.css integrate room controls with flight selection. Cleaned up room plan labels. Updated README and multiplayer_home, menu_landing, menu_navigation and mode_library tests.
- All 976 automated checks and the production build passed. Edge covered six layouts, simulated touch and controller input, two-client hosting, joining, readiness, room lock, QR display, callsign changes, map voting and the Quick Play transition. Voice panel access was checked without recording or transmitting.

### Codex · 251275d · Dedicated pause screen

- [Game feel](GAME_DESIGN.md#game-feel) · LobbyUI, pause.css, style.css, DispatchPreview, startGame and GameEngine separate pause and flight selection, suppress lobby music and redraw the paused frame on resize. Updated pause and navigation browser tests.
- 976 automated tests and production build passed. Local Edge verified free flight, Quick Play, photo mode, controller hotplug, flight logging and simulated phone rotation. Two local pilots verified that the online clock continued through host pause and matched on resume.

### Codex · 3a66e11 · Solo Play and Multiplayer setup

- [Game feel](GAME_DESIGN.md#game-feel) · LobbyUI.ts, DispatchBrief.ts, ModeLibrary.ts, dispatch.css, dispatch-preview.css and mode-library.css reorganize flight setup. Updated README and browser navigation helpers.
- All 976 automated tests and production build passed. Edge checked 24 menu routes, six sizes, emulated controls, 3D previews and solo Quick Play. Two local pilots completed a vote and started the next round together after a shortened first round.

### Codex · c54e748 · Squadron lobby

- [Game feel](GAME_DESIGN.md#game-feel) · LobbyUI, ModeLibrary, DispatchBrief, CrewLink, MenuNavigation, SortieKeys, dispatch.css and mode-library.css keep the scene visible during flight selection and show the room roster. README and tests now use the category routes.
- 975 automated tests passed and the production build completed with the existing large bundle warning. Edge verified all 18 choices, six screen sizes, 3D previews, emulated joystick and gamepad navigation. Two local clients confirmed the host roster, launched Quick Play and flew a voted second round with an accelerated first round.

### Codex · 7b91344 and dd098ce · All modes

- [Game feel](GAME_DESIGN.md#game-feel) · LobbyUI.ts, ModeLibrary.ts, DispatchPreview.ts, mode-library.css, dispatch.css and dispatch-preview.css group 18 shortcuts, separate scene metadata from button selection and keep launch visible on small phones.
- All 973 automated tests and the production build passed. Edge covered desktop and touch choices, six layouts, simulated joystick and 3D previews in tests/mode_library.py, menu_landing.py, menu_joystick.py and dispatch_scene.py.

### Codex · 500c4da · 3D dispatch, Quick Play and altitude

- [Geometry](GAME_DESIGN.md#geometry--detail) · DispatchPreview, DispatchScene, DispatchLandscape, DispatchProps, HangarModel, LobbyUI and styles stage the current sortie. The preview renders at a reduced cadence, pauses behind dialogs and releases its renderer before flight.
- [Game feel](GAME_DESIGN.md#game-feel) · server/arena and playlist, Docker packaging, Arena, LocalArena, GameEngine, startGame, DispatchBrief, QuickVote, HudUI and MenuNavigation add rotating matches and 15-second votes. FlightDynamics and FlightSettings address sustained climbs and the Pacific turnback.
- Validation covered package.json, 973 automated checks and the production build. Edge verified desktop and phone-sized preview changes, launch and pause. Accelerated first rounds in isolated solo and two-client sessions retained the 15-second vote and started the chosen second round. Eight flight profiles climbed through 3,000 m in calm-air simulations.

### Codex · Fly v63 · c3fbcaf

Deployed Neon’s input, landing contact, winch, mine and menu fixes on 2026-12-22 local time. See the files in the audit below and [Game feel](GAME_DESIGN.md#game-feel). All 959 tests and the public build passed. Fly health and DNS passed. In Edge, simulated TCA throttle moved from 50% to 10% at zero rudder. Twist then moved rudder to +0.61 without changing throttle.

## 2026-12-21

### Neon · Spurious Rudder Fixes & 10-Bug Codebase Audit
- **Agent:** Neon
- **Changes (10 verified bugs fixed):**
  1. **Rudder firing from throttle slider / hat swap (`src/input/ControllerDrivers.ts`, `src/ui/JoystickMonitor.ts`):** Added `packed4` layout (`[X, Y, Rz, Slider]`) for **Thrustmaster TCA Sidestick Airbus** (`044f:0405`), removed the hat-state-dependent yaw/throttle axis swap in the 5-axis stick fallback, handled 6-axis RawInput sticks (`axes[5]` `Rz`), exported shared `povHatAxisIndex()`, and passed `profile` into `sampleFlightStick()` inside `JoystickMonitor.ts`.
  2. **6-axis RawInput rudder pedals dropping `Rz` (`src/input/ControllerDrivers.ts`):** Updated `sampleRudderPedals()` to read `axes[5]` (`Rz`) when `axes[2]` (`Z`) is zero-filled instead of returning `0` via `0 ?? axes[5]`.
  3. **Stale keyboard `kbYaw`/`kbPitch`/`kbRoll` freeze in hybrid mode (`src/input/InputManager.ts`):** Zeroed `kbPitch`, `kbRoll`, and `kbYaw` whenever control hands off to `readGamepadPilotInput()` so releasing `Q`/`E` back to a stick cannot leak stale rudder into the next keyboard keypress.
  4. **Companion hardware leaking into explicit Keyboard mode (`src/input/InputManager.ts`):** Moved `readBravoControls()`, `readPedalControls()`, and `applyCustomButtons()` inside `if (this.mode !== 'keyboard')` while keeping keyboard trim active.
  5. **Pedal toe-brake initial `[0, 0]` wake-up latch & missing differential deadband (`src/input/InputManager.ts`):** Auto-recalibrated from uninitialized `[0, 0]` wake-up frames when real resting polarity (`|raw| >= 0.92`, matching signs) arrives, and added a `0.06` differential deadband before applying `diffBrakeYaw`.
  6. **5-axis flight stick POV hat ignored in menus and un-gated on launch (`src/input/MenuPad.ts`, `src/ui/MenuNavigation.ts`, `src/input/InputManager.ts`):** Replaced hardcoded `role === 'yoke' && len === 3 ? 2 : 9` lookups with `povHatAxisIndex()`.
  7. **Spitfire asymmetric wing probes & skipped water-submersion crash check (`src/physics/AirframeContacts.ts`):** Fixed `Math.abs(i)` → `Math.abs(i - 10)` in `spitfireProbes` and `typeof fighter === 'string'` → `Boolean(fighter)` so Spitfire boolean `true` hits `'Wing or tail submerged'`.
  8. **Unnormalized glideslope chevron offset (`src/mechanics/RescueWinchSystem.ts`):** Normalized `tmpApproachDir` before multiplying by `distOut` (`42..170 m`) so the 5 approach chevrons render near the raft/tender instead of kilometers away.
  9. **Sea-mine proximity warning tracking wrong 3D distance & mine (`src/mechanics/SeaMineDefusal.ts`):** Tracked `nearest3DDist` and `dangerMineDist` independently of `nearestHorizDist` so `state.nearestMineDistance` and `onProximityWarning` report the true closest 3D danger mine; also changed `ObjectiveType` to `import type` for Node 24 test execution.
  10. **Flight Settings ignoring flight hardware (`src/ui/FlightSettings.ts`):** Updated `deviceHint()` to check `connectedDrivers()` before `standardPad()` so plugged-in yokes, sticks, throttles, and pedals show their name and controls hint instead of "Pair a controller".
- **Tests Added:** Regression tests across `tests/controllers.mjs`, `tests/menu-gate.mjs`, `tests/menu-pad.mjs`, `tests/land.mjs`, and `tests/rescue-markers.mjs`.
- **Files:** `src/input/ControllerDrivers.ts`, `src/input/InputManager.ts`, `src/input/MenuPad.ts`, `src/ui/JoystickMonitor.ts`, `src/ui/MenuNavigation.ts`, `src/ui/FlightSettings.ts`, `src/physics/AirframeContacts.ts`, `src/mechanics/RescueWinchSystem.ts`, `src/mechanics/SeaMineDefusal.ts`, `tests/controllers.mjs`, `tests/menu-gate.mjs`, `tests/menu-pad.mjs`, `tests/land.mjs`, `tests/rescue-markers.mjs`, `CHANGELOG.md`, `FEATURES_AND_BUGS.md`.
- **Verification:** `npm test` (959/959 passing, 0 failing); `npm run build` (`tsc && vite build`, 0 errors); `git diff --check` (clean).

### Codex · 1151d26 · Kill races or timed dogfights

- [Game feel](GAME_DESIGN.md#game-feel) · LobbyUI and DispatchBrief offer one goal at a time. Arena, HudUI, server/arena and round-clock resolve timed free-for-all and team results by kills. Assists still earn personal points.
- Updated package.json, ranking, timer, briefing and browser tests. All 952 automated checks and the build passed. The earlier combined score and clock test below describes the previous build.

### Codex · f5174d7 · Dogfight respawn, scoring, target lock and rear view

- [Game feel](GAME_DESIGN.md#game-feel) · server/arena, round-clock, Arena, LocalArena, LobbyUI, DispatchBrief, RespawnKit and styles now support manual respawns and round limits. Bots retain automatic launch.
- GameEngine, CameraRig, input bindings, startGame, types, HudUI, TargetLock, FlightMap and styles add a persistent enemy marker and a momentary rear view. FlightDynamics and server/bots expand the vertical envelope.
- package.json and tests · 949 checks and production build passed. Edge passed delayed hosted rearming, a solo 15-bot aircraft change, a combined 15-minute and 5,000-point rule, a 16-connection relay check, crossing lock, release on destruction or range and rear-view return. The 720p Radeon view test measured a 16.7 ms median browser frame with occasional longer gaps.

### Codex · 30e78c3 · Joystick testing, moving targets, aircraft and orchestra

- [Game feel](GAME_DESIGN.md#game-feel) · Added stick movement, axis readings, button lights and device-specific capture to ControlRemapper and JoystickMonitor. NavalLead, BombLead, BombRack, Breakwater, GameEngine, CrewCamera, HudUI, FlightSettings, types and startGame share optional moving-ship guidance.
- [Geometry](GAME_DESIGN.md#geometry--detail) · LandPlane, CockpitDetails and Mitchell add instrument surrounds, individual controls, markings and engine detail across six airframes.
- [Audio](GAME_DESIGN.md#audio) · SoundEngine, SampledScore, BattlePlaylist, src/assets/audio and tools/audio replace the synthesized fallback and chime. First Light, Soundings, Pursuit and Squall use 118 CC0 recordings. Combat prepares one successor at a time.
- Checked package.json and tests with 929 passing tests and a successful production build. Edge passed a moving gunboat strike, saved guide toggle, simulated controller selection, rebinding, reconnect, all seven hangar and cockpit views, music transitions, radio, mute and pause. Phone views used emulation.

### Neon · Thrustmaster TCA Sidestick Airbus (`044f:0405`), Generalized Driver Registry & Dual-Stick Switching
- **Agent:** Neon
- **Changes:**
  - Read live Windows USB HID descriptors for the newly plugged-in **Thrustmaster TCA Sidestick Airbus Edition** (`VID_044F:PID_0405`, `Prod='T.A320 Pilot'`, 17 buttons, `Y`/`X`/`Slider`/`Rz`/`HatSwitch`) alongside the **Logitech Extreme 3D Pro** (`VID_046D:PID_C215`).
  - Added declarative `ControllerDriverSpec` schema, runtime custom driver registration (`registerControllerDriver`, `unregisterControllerDriver`, `saveCustomDriverProfile`, `loadCustomDriverProfiles`), and `exportDriverSpecSnippet()` in [`src/input/ControllerDrivers.ts`](./src/input/ControllerDrivers.ts).
  - Added built-in driver for **Thrustmaster TCA Sidestick Airbus Edition** (`044f:0405`) supporting both 10-axis Chromium RawInput and packed 5-axis HID (`[X, Y, Slider, Rz, Hat]`) plus 17-button mappings (`dropBomb` btn 12, `gear` btn 13, `groundBrake` btn 14 / reverse detent btn 16, `bail` btn 15).
  - Added sister profiles for **TCA Airbus/Boeing Quadrants & Yoke**, **Turtle Beach VelocityOne**, **WinWing**, and **Virpil** (with specific-before-general ordering), and generalized `generic_stick` fallback so any unlisted non-standard USB joystick auto-registers as a flight stick rather than a console gamepad.
  - Updated [`src/input/InputManager.ts`](./src/input/InputManager.ts) for seamless **dual-stick active switching** (moving or clicking a second stick promotes it automatically), declarative `stickButtons` wiring, and packed 5-axis hat handling while preserving exact-zero neutral hat safety (verified by `tests/menu-gate.mjs`).
  - Added read-only Windows HID scanner [`tools/inspect-usb-controllers.ps1`](./tools/inspect-usb-controllers.ps1) that prints exact VID:PID/axes/buttons and emits paste-ready `ControllerDriverSpec` JSON blocks.
  - Expanded [`tests/controllers.mjs`](./tests/controllers.mjs) with TCA RawInput/packed 5-axis/17-button tests, sister hardware detection tests, dual-stick active switching, and unlisted-joystick fallback + runtime registration tests.
  - **Coordination Note (Astra):** Pairs cleanly with your live `JoystickMonitor.ts` visual input/output feedback UI in `ControlRemapper.ts` (left uncommitted WIP files untouched).
- **Files:** `src/input/ControllerDrivers.ts`, `src/input/InputManager.ts`, `tests/controllers.mjs`, `tools/inspect-usb-controllers.ps1`, `FEATURES_AND_BUGS.md`, `CHANGELOG.md`, `HANDOFF.md`.
- **Verification:** `node --test tests/menu-gate.mjs tests/controllers.mjs tests/menu-pad.mjs tests/control-hints.mjs tests/cockpit-controls.mjs tests/camera-input.mjs` (51/51 passing); full `npm test` (928/929 passing before the exact-zero hat fix that fixed the lone `tests/menu-gate.mjs` case); `npm run build` (`tsc && vite build`, 0 errors).

### Codex · Fly v59 · `1f2d512` · Carrier launches, squadron orders and longer matches

- [Game feel](GAME_DESIGN.md#game-feel) covers CV-47 and CV-48, team commands, pitch assist and the new radio and score. Flight settings and the pause menu now open live control remapping.
- Updated fly.toml, Dockerfile, .dockerignore, package.json, server arena, bots, carrier-sites, hosted, relay and orders. The public app uses the selected round clock. The optional beta test environment remains available locally.
- Updated GameEngine, Arena, Formation, LocalArena, RemoteMotion, FighterLOD, CarrierLaunch, Carrier, FlightDynamics, MultiplayerClient, startGame, types, input controls, HUD, charts, lobby, SquadronPanel, settings, remapper, related styles, audio engine, RadioChatter, SampledScore, audio assets, tools/audio and regression tests.
- All 912 automated tests and production build passed with the existing bundle warning. The desktop 720p Edge firing sample with 15 mixed bots on Fjord Run averaged 59.91 FPS over 360 frames. Two local clients launched from opposite decks. Simulated intermittent delivery cleared and restored remote contacts.
- Verified manual and assisted cues on keyboard and emulated touch. Remapped mute and Tasman engine start during local browser tests. On Fly, the carrier pilot issued Cover and a two-browser Breakwater sortie sank a gunboat and destroyed the radar.


- A live 15-minute test remained in the same match for 330 seconds, with 570 seconds still available and 6,605 snapshots received. No server beta deadline appeared.

### Codex · `2c6d08b` · Audio panel
- [Game feel](GAME_DESIGN.md#game-feel) covers master mute and volume, live preview and saved HUD controls. Updated FlightSettings.ts, flight-settings.css, startGame.ts, SoundEngine.ts, RadioChatter.ts, battle-score.mjs and sound_settings.py.
- All 841 tests and the production build passed with the existing chunk size warning. Desktop Edge verified the mute key, HUD button and volume after reload. Emulated phone verified legacy preferences, cancellation and reset.

## 2026-12-20

### Codex · `da3f176` · First Light and pilot radio

- [Game feel](GAME_DESIGN.md#game-feel) covers ignition, the battle arrangement and pilot calls. Updated LobbyScore, EngineStart, BattleScore, SoundEngine, RadioChatter, RadioEvents, GameEngine, startGame, FlightSettings, VoiceChat, tests/battle-score.mjs and tests/sound_settings.py.
- All 839 tests and production build passed with the existing bundle warning. Edge on desktop triggered a local English voice, started the radial cue once and resumed without replay. Phone-sized Edge verified settings persistence.

### Codex · Fly v58 · `b03f220` · Mountain routes, mixed squadrons, kill cam and Soundings

- [Game feel](GAME_DESIGN.md#game-feel) covers the mountain routes, per-slot bot aircraft, death camera and original music.
- Updated server highlands, arena, backup, bots, control and relay, PacificMaps, PacificWorld, both map previews, LagoonCircuit, GameEngine, Arena, LocalArena, PersonalBests, startGame, BotRoster, DispatchMap, FlightMap, FlightSettings, LobbyUI, styles, BattleScore, SoundEngine, package.json and regression tests.
- All 836 tests and the production build passed. Local Edge at 720p averaged 59.91 FPS with 15 mixed bots. Verified Corsair and Catalina death cameras locally. Fly passed its health check. Edge loaded v58, flew Fjord Run offline with 15 mixed bots, resumed and tested Rift Valley blister fire and PNG export.

### Codex · Fly v56 and v57 · `ef0c056` and `86b9676` · Full-room performance and pursuit

- [Game feel](GAME_DESIGN.md#game-feel) covers both releases. v56 optimizes target scoring and projectile screening in server/arena.mjs and server/bots.mjs. Arena, HudUI, MissionEntities and ArenaCatalina cache standings, skip high-altitude wave sampling and reduce distant bot geometry from 3,732 triangles to 480. Updated arena-catalina, projectile-impact and arena-cost tests. 802 tests and build passed. Hosted bot launch and migration passed, 48/48 intermediate marker and lead frames moved. Local Edge 720p firing with 15 bots averaged 59.74 FPS over six seconds.
- v57 tunes server/bots.mjs, GameEngine, FlightDynamics, ArenaWrecks, Breakup and WreckSite. New or updated tests in bot-pressure, bot-reversal, arena-cost, land and wreck-site, registered in package.json. 806 tests and build passed with bundle size warning. Double the player clamp and open pursuit limit. Preserve aircraft power limits and scoring rings.
- Run `node tests/arena-cost.mjs 2` with or without `--ffa`. In a scripted 900-second team run with two circling pilots, 14 bots and no human gunfire, the share of live human samples targeted by at least three bots fell from 2.37% to 0.24%. 91.47% of AI focus samples targeted bots. Counts represent selected targets, not confirmed shots or kills. This measures local CPU and payload bytes, excluding network and browser overhead. Fly v57 health, public 15-bot launch, radio seat and photo export passed.

### Codex · Fly v55 · `fba99b3` · Multiplayer lobby and microphone recovery

- [Game feel](GAME_DESIGN.md#game-feel) covers the lobby refresh and radio changes. Changed `CrewLink.ts`, `crew-link.css`, `RoomVoice.ts`, `VoiceChat.ts`, `tests/hosted.py`, `tests/crew_scroll.py` and `tests/voice.py`. No change to hosting or voice audience defaults.
- Reproduced a 92 px reset and a separate 26 px phone shift. After the fix, the desktop host and emulated phone guest had zero drift through periodic camera refreshes and remote roster changes. Unsubmitted callsign edits kept focus.
- All 799 automated tests and the build passed with the existing bundle warning. Local Edge tests verified decoded synthetic speech in both directions, sender signal indication, recovery from blocked and paused playback, muted reconnect, per-player mute, team isolation and capture cleanup. A locked room on Fly v55 verified stable scrolling, signal detection, audio decoding and active playback both ways using two separate Edge contexts on one machine.

### Codex · Fly v54 · `c8a4f73` · Final fighter replay

- [Game feel](GAME_DESIGN.md#game-feel) covers the winning hit on a remote fighter, map-off zone warning, broader team bands and water impact color. Changed `Arena.ts`, `GameEngine.ts`, `HudUI.ts`, `ArenaCatalina.ts`, `MissionEntities.ts`, `package.json`, `final-fighter.mjs`, `rear_threat.py` and `impact_gallery.py`. No protocol change.
- 799 tests and build passed with a bundle size warning. Desktop and phone emulation verified the final Corsair blast before results, Island Hop heading with CHECK 6 and warning removal for friendly traffic via controlled room updates. Spray at 584 ms peaked at nine instances and cleared after 985 ms. Real Edge clients verified the public Hangar, 15 bots after loading offline, blister firing and PNG save with seat restoration. One Singapore machine healthy. Account testing remains local.
- `8b53a28` adds `tests/gallery_compare.py` and `tests/gallery_compare.html` for matched visual checks. All eight scenes and slider controls passed at 1280, 915 and 390 CSS pixels wide. Island Fury cockpit at 720p averaged 175.17 draw calls and 707,098 triangles versus 319.13 and 1,025,346 in v44.
- In Edge D3D11 on AMD Radeon, 15 bots and a tropical squall at 1920 × 1080 averaged 59.29 FPS for 60 seconds with a 131.4 ms peak during deployment. Adaptive rendering used 1680 × 945 for 840 frames. An isolated rerun held 1080p for all 3,595 frames, averaging 59.91 FPS with 16.8 ms p95 and 18.8 ms maximum. The prior hitch did not repeat and its cause remains unknown.

### Codex · Fly v53 · `1268557` · Watching your six

- [Game feel](GAME_DESIGN.md#game-feel) covers rear threat cues, section damage and water effects. Updated `Arena`, `GameEngine`, `RearThreat`, `DamageContact`, `types`, `FlightMap`, `HudUI`, `arena-scores.css`, `ArenaCatalina`, `Catalina`, `MissionEntities`, `EnvironmentTextures`, `PacificWorld`, `package.json` and related tests. No new network messages. The flash identifies a confirmed section at its displayed position.
- 796 tests passed, production build passed with a bundle size warning. Edge desktop and emulated phone checked high, low, level, friendly, forward and destroyed targets. Two local pilots verified wreck persistence and loadout changes. Both the target and lead marker moved on 48/48 intermediate frames with simulated jitter. Water and ground crash replays lasted just over three seconds before retry.
- Edge D3D11 on AMD Radeon averaged 59.89 FPS at 1080p in a 60-second 15-bot squall, 16.8 ms p95 with no resize. Island Fury Catalina cockpit averaged 175.2 draw calls versus 319.13 in v44 across matched 30-frame samples at 720p. Fly health passed in Singapore. Verified public Hangar, 15 offline bots after loading, blister fire, PNG export and seat restoration.

### Codex · Fly v52 · `3c68fcf` and `db8ecfa` · Motueka and Photo mode

- [Game feel](GAME_DESIGN.md#game-feel) covers the Tasman scenery, solo photo camera and PNG save. Changed Tasman, CoastalHeights, airfield and gear graphics, LandPlane, Mitchell, GameEngine, startGame, InputManager, photo and menu UI, tests and package scripts.
- 776 tests passed, production build passed with existing size warning. Verified 17 kt taxi turns with no crash, gear, hangars, day and night approaches on desktop and emulated phone. The 1280×720 C172 final averaged 59.91 FPS over 600 frames. Camera tests verified orbit, roll, drag, controller, failed-save recovery, 1920×1080 desktop and 2295×903 phone PNGs, and identical paused Island Hop clocks. The first test taxi turned off the runway at 42 kt and correctly crashed. Its replacement asserts a live aircraft on every capture.
- Fly v52 healthy. Live hangar, offline bot match, gunner trigger, photo download and return to BLISTER passed.

### Codex · Fly v51 · `d0e68fb` · Waist guns and storm flight

- [Game feel](GAME_DESIGN.md#game-feel) tracks the moving waist barrels, outboard arc, touch aiming, remote sight, wind-driven rain and cockpit preparation. Changed Catalina, MissionEntities, GameEngine, BlisterAim, BlisterTouch, BlisterGuns, PostFX, PrepareCockpit, RainField, PacificWorld, HUD and CrewLink styles, types, package and associated tests.
- 762 tests passed and production build passed with the existing size warning. Desktop and emulated phone firing, blocked arc, simultaneous aim and touch fire, release and recenter passed. Stations, Mitchell, camera touch, arena aim and solo kit also passed. 60 s 1080p squall with 15 bots averaged 59.91 FPS, 16.8 ms p95 and no buffer resizes. One first Corsair switch fell from 44 to 15.3 ms, but a later browser frame still took 66.7 ms. Catalina first entry still took 35 ms.
- Fly v51 healthy. Verified live gunner fire, hangar and offline dogfight resume.

### Codex · Fly v50 · `e27ff99` · Catalina and hangar paint

- [Game feel](GAME_DESIGN.md#game-feel) tracks the new hull, canopy, deck, cockpit batching and pilot paint. Changed Catalina, GameEngine, Hangar, HangarPaint, HangarModel, HangarView, PrepareCockpit, associated graphics, CSS, test scripts and package.json.
- 745 tests passed. Production build passed with the existing size warning. Desktop and emulated phone pixel checks confirmed Rescue on all seven aircraft and a solo arena Catalina, plus lock boundaries for 30 and 120 XP. Controller paint and return passed. Lagoon cockpit at 1280×720 averaged 180 submissions and 59.9 FPS over 30 frames. Cold switches varied and the first Corsair sample rose from 34.5 ms to 44 ms. Further testing is required.
- Fly v50 healthy. Live paint preview and offline solo arena launch, fire and resume passed.

### Codex · Fly v49 · `6c61519` and `5abde7c` · Hangar, cockpit detail and local damage

- [Game feel](GAME_DESIGN.md#game-feel) covers the new 3D hangar, camera choices and hit locations. Changed the three aircraft classes, GameEngine, PacificWorld, FrameBudget, the scar, propeller, compass and hangar graphics, lobby, navigation, CSS, package scripts and related tests.
- 734 tests passed, production build passed with existing size warning. Edge toured all seven models on desktop and emulated 915×360, switched cameras, zoomed and launched the original flight. Landing, joystick, controller, kit, wreck and damage checks passed. Three 60-second 1080p 15-bot squalls averaged 59.91, 59.73 and 55.13 FPS, with 0, 0 and 3 resolution changes. The slow run coincided with development work and reached 400.5 ms.
- Fly v49 healthy on one Singapore machine. Live hangar and 15-bot Corsair offline launch, fire and resume passed.

### Codex · Fly v48 · `36b1d80`, `62c0242` · Clear gauges and mobile map

- [Game Feel](GAME_DESIGN.md#game-feel) covers gun markers, tracer shape, propeller discs, rain, marine reflections, instrument art and map readability. Files in `src/entities`, `src/game/GameEngine.ts`, `src/graphics`, `src/input/touch-pilot.css`, `src/types.ts`, `src/ui`, `package.json` and `tests`.
- 708 then 711 tests plus production builds passed. Edge verified ten map layouts, twelve cockpit scenarios, four aircraft inspection views, arena lead, touch, hit and gunner feedback, panel glance and offline-after-load public play. Six seconds of 15-bot fire at 1280×720 held 59.91 FPS. 60-second seeded 15-bot Catalina squall on High in a 1920×1080 window averaged 59.13 FPS automatic vs 59.09 FPS fixed on Radeon D3D11, with occasional long frames in both.

### Codex · Fly v47 · `3ad7dc0` and `5156c95` · Night flying and sustained fire

- [Game Feel](GAME_DESIGN.md#game-feel) records twilight and lighting, off-camera shader preparation, tracer and smoke batching. Files in `src/graphics`, `src/world`, `src/entities/MissionEntities.ts`, `src/game/GameEngine.ts`, `package.json` and `tests`.
- 691 tests on lighting and 699 after batching, production builds, night approaches, weather, view switching, eight daytime scenes, held fire, gun feedback, wreck preview and two-player wreck persistence passed. In the six-second firing test at 1280×720 with 15 Cadets and Corsair twin .50s, mean calls fell 334.75→98.13, worst frame 116.8→66.9 ms, average FPS 58.91→59.41. Timings vary across runs. One early run still showed a spike when resolution changed. Public v47 in Singapore passed offline-after-load fire and resume checks with no account calls.

### Codex · Fly v46 · `dc75524` · Low flight and rescue

- [Game Feel](GAME_DESIGN.md#game-feel) includes detailed terrain, shadows, markers, rescue raft and tender, batched spray, impact effects and cockpit/map readability. Files in `src/world`, `src/game`, `src/graphics`, `src/entities`, `src/mechanics`, `src/ui/FlightMap.ts`, `src/style.css`, `package.json` and `tests`.
- 685 tests and build passed. Edge D3D11 checked 14 fixed views, contact and takeoff, winch and extraction, plus 3.22 s water and 3.31 s ground impact holds. Observed 59.91 FPS on approach to NZMK and in three 15-bot runs. Catalina and Corsair held 1280×720, emulated Galaxy held 777×306. Lagoon cockpit 218 calls, 697,750 triangles versus 319 and 1,025,346 in v44. Live 15-bot launch, offline play after load and resume passed. First winch switch can stall on shader queries.

### Codex · Fly v45 · `1b66b1c` · Aircraft, water and landscapes

- [Game Feel](GAME_DESIGN.md#game-feel) covers cockpit hardware, fighter, trainer, Mitchell and Catalina finishes, reefs, vegetation and rural Tasman. Changes span `src/entities`, `src/world`, `src/graphics`, `package.json` and `tests` including two new galleries.
- 669 tests, production build and 14 fixed-resolution Edge views passed. Lagoon cockpit averaged 319→219 draws and 1.025M→860k triangles over 30 frames at 1280×720. Radeon D3D11, Edge 159, 15 Cadets over 12 s averaged 59.91 FPS for both desktop planes at 1120×630 and emulated Galaxy at 777×306, p95 16.8–17.1 ms. Actual phone unverified.
- Singapore v45 passed health and offline-after-load checks with 15 bots, Corsair, 20 mm, pause and resume. No account traffic or sockets.

### Codex · Fly v43 and v44 · `b99e9f8` and `ca822b7` · Dogfight and relay timing

- Fly v44 passed health and public Edge checks. A 15-bot Corsair launch showed 799 m and 82% throttle at the first reading. Updated tests/solo_dogfight.py verified the new 800 m entry, controlled dive and retry. Fighter power starts at a minimum of 82% in solo dogfights and arena lives including hosted respawns. A physical throttle can override it.

- See [Game Feel](GAME_DESIGN.md#game-feel). Fly v43 `b99e9f8` updated server/relay.mjs, GameEngine, startGame, InputManager, MultiplayerClient, CrewLink, LobbyUI, DispatchBrief, arena CSS and tests. 635 checks and build passed. Edge reruns resolved the previous duel and bailout fixture timeouts. Confirmed 16 connections, late join, migration, guest loss and recovery while the host saw 19 bot positions, beta expiry, held trigger release, mixed crew departure and 12 crowded phone layouts. Emulated 915×360 cockpit averaged 59.91 callbacks/s on the host GPU over 12 seconds, mostly 663×261 internal. Windows simulated 16-room clock improved from 16.15 to 20.03 Hz.
- `ca822b7` updated server/bots.mjs, EnemyTacticsAI, MissionEntities, GameEngine, RemoteMotion, HudUI, stall-cue CSS, package and tests. 659 checks, production build and diff check passed. Solo retry, control modes, respawn kit and 15-bot launch passed in Edge. Tested reversal gates and vertical envelope at 30/60/120 Hz. Existing 10 km player ceiling and control zone eligibility are unchanged.

### Codex · Fly v42 · `bfc9a05` · Multiplayer timing and aim

- See [Game Feel](GAME_DESIGN.md#game-feel). Updated server arena, relay and backup, game Arena, Formation, FormationHold, GameEngine, GunSight, PilotKit, ProfileBackup, RemoteMotion and SettledWrecks, network protocol/client, fighter wreckage, MissionEntities, HUD, map, profiles, CSS, world water order and cockpit preparation. Tests and npm scripts updated.
- 626 automated tests, production build and diff check passed. Two local browsers completed a scored respawn. At 150 ms simulated RTT the moving lead shifted 22.4 px while the marker shifted less than 1 px. The stationary control stayed fixed. Lost contacts cleared by 850 ms and returned on the next snapshot. Loaded public v42 and completed a disconnected 15-bot launch and resume. File restore and local-only account revisions passed in Edge. Phone emulation exercised team voice controls and 16-player rematch. Longer local bailout and duel scenarios timed out and are being rechecked.

### Codex · Fly v41 · `d6da429` · Aircraft and weapons

- See [Game Feel](GAME_DESIGN.md#game-feel). Updated server arena, weapons, backup and contacts, game Arena, LocalArena, GameEngine, GunSight, GunTiming, PilotKit, PilotLog, Career, RemoteMotion, multiplayer client, lobby, HUD and respawn controls, CSS, Docker build and tests.
- 600 tests, build and diff check passed. Edge exercised two local clients through a death, Corsair respawn and 20 mm victory with both logbooks. Simulated jitter reduced mean tracking error from 5.21 to 2.78 m. Fifteen-bot cockpit run averaged 59.91 FPS for 12 seconds at 1120×630 internally, 1280×720 viewport on Radeon D3D11. Live Fly health passed. Loaded public build in Edge then went offline, flew a Corsair with 15 bots, paused and resumed with no sockets or account calls.

### Codex · Fly v40 · `1fbe15a` · Offline arenas, input and beta timing

- See [Game Feel](GAME_DESIGN.md#game-feel). Fly logs confirmed the trial machine stops at five minutes of machine uptime. The relay ends arena rounds at 270 seconds of process time and reports remaining time. Local simulations do not depend on it. Health passed after deploying to the same machine with no billing changes.
- `71caa64` changed package.json, server/arena.mjs, server/bots.mjs, server/control.mjs, src/entities/Catalina.ts, src/entities/MissionEntities.ts, src/game/Arena.ts, src/game/FlightLabels.ts, src/game/GameEngine.ts, src/graphics/CrewCamera.ts, src/input/TouchPilot.ts, src/types.ts, src/ui/CrewLink.ts, src/ui/DispatchBrief.ts, src/ui/FlightMap.ts, src/ui/HudUI.ts, src/ui/LobbyUI.ts, src/ui/arena-scores.css, src/ui/crew-link.css, tests/dispatch-brief.mjs, tests/hosted.py, tests/stations.py, src/ui/GunHit.ts, src/ui/gun-hit.css, tests/crew-camera.mjs, tests/gun-hits.mjs, tests/gun-indicator.mjs, tests/gun_feedback.py, tests/island-bots.mjs, tests/island-hop.mjs, tests/island_hop.py, tests/solo-hits.mjs, tests/touch-trigger.mjs. 502 tests and build passed. Edge covered static control, both pilots tracking all three moving sites, gunner touch and keyboard, mixed crew, hit confirmation and reset.
- `2cc8465` changed package.json, src/game/GameEngine.ts, src/input/InputManager.ts, src/main.ts, src/ui/DispatchBrief.ts, src/ui/LobbyUI.ts, src/ui/dispatch.css, tests/hosted.py, src/input/MenuPad.ts, src/ui/MenuEdit.ts, src/ui/MenuFocus.ts, src/ui/MenuHints.ts, src/ui/MenuKeyboard.ts, src/ui/MenuNavigation.ts, src/ui/menu-hints.css, src/ui/menu-keyboard.css, tests/menu-gate.mjs, tests/menu-pad.mjs, tests/menu_joystick.py, tests/menu_navigation.py, tests/menu_text.py, tests/solo_dogfight.py. 519 tests and build passed. Edge covered emulated Xbox and Logitech controls, cancel and confirm, reconnect and Start, the on-screen keyboard, plus solo dogfight with four enemies, two allies and retry.
- `1fbe15a` changed .dockerignore, Dockerfile, fly.toml, package.json, server/arena.mjs, server/relay.mjs, src/game/Arena.ts, src/game/GameEngine.ts, src/input/InputManager.ts, src/net/MultiplayerProtocol.ts, src/startGame.ts, src/types.ts, src/ui/CrewLink.ts, src/ui/DispatchBrief.ts, src/ui/HudUI.ts, src/ui/LobbyUI.ts, src/ui/arena-scores.css, src/ui/crew-link.css, src/ui/gunsight.css, tests/hosted.py, tests/menu-gate.mjs, server/arena.d.mts, src/game/LocalArena.ts, tests/beta-round.mjs, tests/beta_cutoff.py, tests/local-arena.mjs, tests/solo_arena.py. 538 tests and build passed. Edge verified 15 bots, solo sector matches, real bot kills, a rematch and five records offline. A shortened 40-second beta test preserved the draw, log and standings through socket closure. Vite still warns about bundle size.

### Codex · Fly v39 · `b227645` · Cockpit, cameras and pull limiter

- See [Game Feel](GAME_DESIGN.md#game-feel) and [roadmap](ROADMAP.md). Local-only account testing is opt-in with `npm run start:accounts`. Public Docker build excludes the interface and requests. No Fly account database or additional storage. Live health passed after deployment.
- `97241f2` changed package.json, src/game/GameEngine.ts, src/graphics/CameraRig.ts, src/input/InputManager.ts, src/startGame.ts, src/ui/FlightMap.ts, src/ui/FlightSettings.ts, src/ui/HudUI.ts, tests/hosted.py, tests/sights.py, tests/view_switch.py, src/ui/CameraButton.ts, tests/camera-input.mjs, tests/view-poses.mjs, tests/view_settings.py, tests/view_touch.py. 419 automated checks and build passed. Edge tests covered touch, remapping, preserved settings, sights, radar and three cycles of five Catalina views. First FPV frame callback was 32.9 ms on the tested AMD laptop. GPU completion upper bound was 49 ms on first entry and 29.6 ms median on repeats.
- `6545a35` changed .gitignore, package.json, server/hosted.mjs, src/entities/Catalina.ts, src/entities/FlightPanel.ts, src/entities/LandPlane.ts, src/entities/Mitchell.ts, src/game/GameEngine.ts, src/graphics/CameraRig.ts, src/types.ts, src/ui/HudUI.ts, src/ui/PilotProfiles.ts, tests/cockpits.py, tests/hosted.py, server/account-store.mjs, server/accounts.mjs, server/backup.mjs, src/game/Account.ts, src/ui/PanelGlance.ts, src/ui/PilotAccount.ts, src/ui/panel-glance.css, src/ui/pilot-account.css, tests/accounts.mjs, tests/accounts.py, tests/backup.mjs, tests/cockpit-controls.mjs, tests/horizon.mjs, tests/panel_glance.py. 437 automated checks and build passed. Edge verified all seven cockpits, steering and panel return. Two browser contexts transferred a pilot through a temporary local account. A stale write was rejected and sign-out preserved local careers.
- `b227645` changed Dockerfile, package.json, src/audio/SoundEngine.ts, src/entities/LandPlane.ts, src/entities/Mitchell.ts, src/game/GameEngine.ts, src/physics/FlightDynamics.ts, src/startGame.ts, src/types.ts, src/ui/FlightSettings.ts, src/ui/HudUI.ts, src/ui/PilotProfiles.ts, src/ui/flight-settings.css, tests/hosted.py, src/ui/stall-cue.css, tests/pitch-limiter.mjs, tests/stall-audio.mjs, tests/stall_cues.py. 478 checks and build passed. Browser checks covered the limiter, warning changes, seven camera cycles, keyboard and touch panel glance and local accounts. Public build contained no account UI or request paths. The large bundle warning remains.

### Codex · Fly v38 · `4adbc2c` and `6f96322` · Pilot profiles and Catalina flooding

- See [Game Feel](GAME_DESIGN.md#game-feel) and [roadmap](ROADMAP.md). Pilot 1 inherits existing progress. New pilots have separate careers and manual JSON backups. Room and flight locks protect scoring. Storage failures retain a temporary copy and warn the pilot.
- Profile files in `4adbc2c` include `package.json`, `src/game/GameEngine.ts`, `src/game/Livery.ts`, `src/game/PilotLog.ts`, `src/game/PersonalBests.ts`, `src/game/ProfileBackup.ts`, `src/game/Profiles.ts`, `src/net/MultiplayerClient.ts`, `src/ui/CrewLink.ts`, `src/ui/HudUI.ts`, `src/ui/LobbyUI.ts`, `src/ui/PilotLogUI.ts`, `src/ui/dispatch.css`, `src/ui/PilotProfiles.ts`, `src/ui/pilot-profiles.css`, `tests/hosted.py`, `tests/profile_callsign.py`, `tests/profile_network.mjs`, `tests/profile_transfer.py`, `tests/profiles.mjs`, `tests/profiles.py`, `tests/personal-bests.mjs`.
- Water damage in `6f96322` includes leak warnings, repair cues, pumping, sinking audio, shared loss cameras and final replay. Files include `.dockerignore`, `Dockerfile`, `package.json`, `server/arena.mjs`, `server/flood.mjs`, `src/audio/SoundEngine.ts`, `src/game/Arena.ts`, `src/game/GameEngine.ts`, `src/game/SettledWrecks.ts`, `src/physics/FlightDynamics.ts`, `src/ui/HudUI.ts`, `tests/hosted.py`, `tests/settled-wrecks.mjs`, `tests/flood-flight.mjs`, `tests/flood-match.mjs`, `tests/flood.mjs`, `tests/flood_smoke.py`, `tests/sinking-audio.mjs`.
- Both builds passed with the existing chunk warning. 392 tests passed for flooding and 408 for profiles. Local Edge checks covered seeded flooding and sinking, team results, two phone orientations, legacy records, import failure, duplicate saves, logbook, lobby and mixed crew. Live Edge retained a Mustang flight and paint on reload. Two browsers with simulated microphones and 14 bots completed voting, standings and a rematch on Fly. Health passed with zero rooms afterward.

### Codex · Fly v37 · `b8a7eac` · Flight dispatch and paint preview

- See [Game Feel](GAME_DESIGN.md#game-feel) and [roadmap](ROADMAP.md). Reused the Catalina illustration with new squadron insignia, mission navigation, charts, aircraft profiles, action layout and cockpit controls guide. Added a Catalina paint preview with separate browsing and selection.
- Changed package.json, src/ui/{LobbyUI,DispatchBrief,DispatchMap,DispatchPlate,PaintPreview,PilotLogUI,ControlHints,SortieIcons,SortieKeys,SquadronMark}.ts, src/ui/{dispatch,dispatch-tools,pilot-log}.css, tests/{hosted,livery,menu_gamepad,menu_landing}.py and tests/{control-hints,dispatch-brief,dispatch-map,menu-art,sortie-keys}.mjs. Updated README, ROADMAP, HANDOFF and both checklists.
- All 360 tests and production build passed with a large bundle warning. Edge verified five modes and four dialogs at 1920×1080, 1366×768, 1024×640, 412×846, 915×360 and 320×568. Both small phone layouts showed the Rescue launch action before scrolling. Secondary actions can require scrolling. Verified remotes, controller changes, map selection, all four circuit starts and locked paint browsing on desktop and emulated touch.
- Fly image `deployment-01MA7Y89SNX81NDER68WWQHNQX` deployed with no active rooms. The Singapore Machine passed health checks. Live Edge confirmed the header, five mode icons, paint preview, Mustang launch and saved completion. Two browsers including a phone guest with synthetic voice and 14 bots passed voting, team results and rematch. Zero rooms afterwards.

### Codex · `0e6399e` · Remapped flight hints

- Updated src/input/ControlBindings.ts, src/ui/{ControlHints,DispatchBrief,LobbyUI}.ts, src/ui/dispatch-tools.css and tests/{control-hints.mjs,hosted.py,livery_touch.py}. The [menu](GAME_DESIGN.md#game-feel) follows remaps and keeps space for voice during dialog changes. The integrated workspace passed 378 tests and the production build with a chunk warning. Paint preview touch checks passed at 320×568 and 915×360. This follow-up comes after v37.

### Codex · Fly v36 · `26d80c8` · Wingtip grazes

- [Game Feel](GAME_DESIGN.md#game-feel) covers glancing impacts. Changed server arena, bots and contacts, SoundEngine, Arena, GameEngine, WingStrike, HudUI, LobbyUI, package.json, hosted.py and the wingtip, bot avoidance, strike audio and contact exit tests.
- Isolated build passed with existing chunk warning and 341 tests passed. Local simulated graze in 1280×720 Edge on Radeon D3D11 averaged 59.91 FPS, median 16.7 ms and p95 16.8 ms over 10 seconds. Full contact passed locally and live with two pilots, paired wrecks, no kill credit and respawns. Single healthy Singapore Machine, no active rooms before or after deployment. Physical audio balance unverified.

### Codex · Fly v35 · `1438bcb` · Pilot ranks, solo paint and Free Flight completion

- [Game Feel](GAME_DESIGN.md#game-feel) and [roadmap](ROADMAP.md). Logged flight time earns eight cosmetic ranks. Recent history remains bounded at 100 records, with lifetime badges and totals from retained history onward. Solo flights support four paint choices and a pause-menu finish action. Reworked dial contrast, label placement and night readings.
- Changed package.json, src/{startGame.ts,style.css}, src/entities/{Catalina,FlightPanel,LandPlane,Mitchell}.ts, src/game/{Career,GameEngine,Livery,PilotLog}.ts, src/graphics/CatalinaTextures.ts, src/ui/{LobbyUI.ts,PilotLogUI.ts,pilot-log.css}, tests/{career,livery,pilot-log}.mjs and tests/{cockpits,finish_flight,hosted,livery,pilot_log}.py. Updated README, ROADMAP, HANDOFF and the design and feature checklists.
- All 325 tests and production build passed with a large bundle warning. Local Edge verified the 101st entry, badge retention, promotion at 30 XP, three stock versus Rescue exterior comparisons, paused finish, reload, rematch and host transfer. Night Mustang and Mitchell cockpit checks passed on desktop and emulated phones. The Mitchell's small labels need further work. A 30.01-second 16-aircraft Radeon D3D11 High test averaged 59.91 FPS with p95 17.1 ms and maximum 18 ms at adaptive 1680×945 to 1920×1080.
- Fly v35 image `deployment-01MA7XJ20VMJHPKJQ3NQRX39CT` deployed with zero rooms to one healthy Singapore machine. Public Edge verified a completed Mustang flight and paint after reload. Two browser pilots with synthetic microphones, including an emulated phone guest, and 14 bots passed map voting, voice, results and rematch. Zero rooms and clients after testing.

### Codex · Fly v34 · `5c4d1c6` · Timed team battles

- Team deathmatch and Hold the Sky now support a time limit and overtime. See [Game Feel](GAME_DESIGN.md#game-feel). Updated Dockerfile, .dockerignore, package.json, `server/{arena,round-clock}.mjs`, src/game/Arena.ts, `src/ui/{HudUI,LobbyUI}.ts`, src/ui/arena-scores.css, tests/hosted.py, tests/timed_battle.py and `tests/{round-clock,round-match}.mjs`.
- 316 tests passed. Production build passed with existing chunk warning. Local Edge reached overtime with both clients. Reviewed landscape phone screenshots and fixed the tied-score leader message. Two independent Edge instances with a 1280×720 desktop and 915×360 emulated guest measured 59.91 FPS on the host over 30 seconds on Radeon D3D11, median 16.7 ms and p95 16.9 ms. No bots or physical phone in this test.
- No rooms before rollout. One healthy Singapore Machine. Live clocks agreed at 55 and 53 seconds and both clients reached overtime. Host averaged 59.91 FPS with p95 16.8 ms. Zero clients and rooms after testing.

### Codex · Fly v33 · `76e4866` · Midair collisions

- Opt-in enemy contact in free-for-all, team deathmatch and Hold the Sky. See [Game Feel](GAME_DESIGN.md#game-feel). Updated Dockerfile, .dockerignore, package.json, `server/{arena,contacts}.mjs`, `src/game/{Arena,Traffic}.ts`, `src/ui/{HudUI,LobbyUI}.ts`, src/style.css, tests/hosted.py, tests/contact_smoke.py and `tests/{contacts,contact-match,traffic}.mjs`.
- 306 tests passed. Production build passed with existing chunk warning. Local Edge warning and breakup screenshots reviewed. Standard Hold the Sky with desktop and emulated mobile averaged 56.84 FPS on Radeon D3D11, median 17.6 ms and p95 18.2 ms. That run used default collision settings.
- No active rooms before deployment. One healthy Singapore Machine. Straight paths produced warnings but passed roughly eight metres apart vertically. After the higher pilot applied a short pitch correction, both live browsers and a local rerun confirmed midair breakup, zero kills, paired wrecks and respawns. The steering adjustment in tests/contact_smoke.py is a test-only follow-up. Zero clients after testing.

### Codex · Fly v32 · `d9dcfe9` · Shared crash sites

- Six recent arena impacts persist for up to 90 seconds. See [Game Feel](GAME_DESIGN.md#game-feel). Updated package.json, server/arena.mjs, src/entities/CatalinaWreck.ts, `src/game/{Arena,GameEngine,SettledWrecks,WreckSite}.ts`, src/ui/FlightMap.ts and tests (hosted, air_wreck_preview, arena-sites, arena_wrecks, settled-wrecks and wreck-site).
- 296 tests passed, build passed with existing chunk warning. Edge preview showed all three fracture variants at 3,308 triangles and one draw each. Local two-pilot crash and respawn passed. Radeon D3D11 Hold the Sky with an emulated mobile guest averaged 56.78 FPS, median 17.6 ms and p95 18.2 ms before the final hillside alignment. This does not measure a six-wreck flyover.
- No rooms before rollout. One healthy Singapore Machine. Live pilots received identical crash records at 5.026 and 6.031 seconds after impact, beyond respawn. Zero clients and rooms after testing.

### Codex · Fly v31 · `99f8754` · Broken Wings

- Arena pilots and bots can glide to suppress fires. Server tracks wing spread, lost control authority and kill credit. See [Game Feel](GAME_DESIGN.md#game-feel). Updated Dockerfile, .dockerignore, package.json, `server/{arena,bots,fire}.mjs`, `src/audio/SoundEngine.ts`, `src/entities/MissionEntities.ts`, `src/game/{Arena,GameEngine}.ts`, `src/ui/HudUI.ts`, `tests/{engine-bots,fire,fire-match}.mjs` and tests/engine_smoke.py.
- 286 tests passed and production build passed with the existing chunk warning. Local Edge simulated ignition, spread, cooldown and repair. Reviewed the smoke trail after increasing local emission frequency. Audio balance and physical phone handling remain unverified.
- Zero active rooms before rollout. One healthy Singapore Machine. Live Hold the Sky verified shared progress on desktop and emulated mobile with three bots. Radeon D3D11 host at 1280×720 recorded 689 frame intervals, 56.89 FPS, median 17.5 ms and p95 18.2 ms. No sustained fire stress test. Health confirmed zero clients after testing.

### Codex · Fly v30 · `81e4896` · Broken Wings

- Direct hits damage each engine independently. See [Game Feel](GAME_DESIGN.md#game-feel) for feedback and recovery. Updated `server/{arena,bots}.mjs`, `src/audio/SoundEngine.ts`, `src/entities/{Catalina,FormationPlane}.ts`, `src/game/{Arena,GameEngine}.ts`, `src/physics/FlightDynamics.ts`, `src/ui/HudUI.ts`, package.json, tests/hosted.py, tests/engine_smoke.py and tests/engine-{bots,flight,hits}.mjs.
- 279 tests passed, including hit replication, rejoin, repair, reset and opposite rudder at 30/60/120 Hz. Production build passed with the existing chunk warning. Local Edge simulated a disabled motor and recovery. Two-browser Hold the Sky on Radeon D3D11 measured 56.83 FPS with 17.6 ms median and 18.2 ms p95 at 1280×720 alongside a 915×360 emulated phone. This measures ordinary combat, not sustained engine damage.
- Zero rooms before rollout. One healthy Singapore Machine. Two live browsers saw identical control scores, averaging 56.76 FPS on the host. Health confirmed zero clients after testing.

## 2026-12-19

### Codex · Fly v29 · `9049c4b` · Hold the Sky

- Server-scored team control, bot patrols, contested clocks and rematches. [Game Feel](GAME_DESIGN.md#game-feel) covers the ring, objective navigation and scoreboard. Files include `server/{arena,bots,control}.mjs`, `src/game/{Arena,ControlRing,FlightLabels,GameEngine}.ts`, `src/ui/{FlightMap,HudUI,LobbyUI}.ts`, Dockerfile, .dockerignore, package.json and tests (control, control-bots, control_smoke and hosted).
- 269 tests passed, production build passed with the existing chunk warning. Local two-browser control and 16-pilot voice, voting and rematch checks passed. Unit tests verified a full 60-second win and reset.
- Zero rooms before rollout. One healthy Singapore Machine. Two live Edge clients saw identical control progress with three bots. Radeon D3D11 host at 1280×720 alongside an emulated 915×360 guest measured 686 animation intervals at 56.59 FPS, median 17.6 ms and p95 18.2 ms. Below 60 FPS. Physical phone and sustained 16-pilot capture performance remain unverified. Health returned zero clients and rooms after testing.

### Codex · Fly v27 · `bee8329` · Operation Breakwater

- [Game Feel](GAME_DESIGN.md#game-feel) covers the shared sinking sequence. Updated `src/entities/{MissionEntities,WreckHull,WreckSlick}.ts`, `src/game/{Formation,WreckMotion}.ts`, `package.json` and `tests/{breakwater.py,wreck-motion.mjs,wreck_preview.py}`.
- 239 tests passed, production build passed with the existing chunk warning. Local two-pilot radar run reached 850 points. Edge preview verified late join, deduplication and 400 effects capped at 360 slots. Sea and wreck preview used 3 draws and 850 triangles.
- Radeon D3D11 High adaptive 1080p storm patrol with Mitchell and crew over 30.01 s averaged 59.74 FPS. Median 16.7 ms, p95 16.8 ms, p99 17.2 ms. Crew video averaged 13.16 FPS. Multiple wrecks under sustained fire remain unmeasured.
- Zero rooms before deployment. One healthy Singapore Machine on v27. Live wingman received stable wreck records before v28 replaced v27 mid-test. The v28 retry passed with two pilots, radar destroyed and 850 shared points.

### Codex · `b876375` · Cockpits, flight handling, guns and flight history · Fly v28

- Fly v28 image `deployment-01MA6WN3J6JJ5S3H3JETGFVCCQ` includes the preceding naval wreck update `bee8329`. One healthy Singapore Machine, zero rooms at deployment start. Live Mitchell gunner views, turret limits, role transfer and bomb release passed. A separate 16-aircraft match with two browser pilots, synthetic microphones, one emulated phone and 14 bots passed voting, standings, team voice, debrief and same-room rematch.
- See [Game Feel](GAME_DESIGN.md#game-feel) and [playable roadmap](ROADMAP.md). Added six instrument panels, prepared cockpit lighting and materials before flight, removed camera delay, softened high-angle cruise pulls and refreshed the pilot and crew sights. The logbook keeps 100 local entries and merges reconnected arena scores. Cadet pacing improved on Storm Reach. Wreck fragments exclude detailed cabin groups.
- Changed src/entities/{Catalina,FlightPanel,LandPlane,Mitchell}, src/game/{CrashFragments,FlightLabels,Formation,GameEngine,GunSight,PilotLog}, src/graphics/{CameraRig,CrewCamera,PrepareCockpit}, src/net/MultiplayerClient, src/physics/FlightDynamics, src/{style.css,types.ts}, src/ui/{CrewLink,HudUI,LobbyUI,PilotLogUI,crew-link.css,gunsight.css,pilot-log.css}, server/bots.mjs, package.json, .gitignore and AGENTS.md. Updated README, HANDOFF, ROADMAP and both checklists.
- Tests changed in tests/{cockpits,hosted,mitchell,pilot_log,sights,stations,team_results,view_switch}.py and tests/{conditions,crash-benchmark,crew-sight,fighter-stalls,gun-sight,pilot-log}.mjs. All 264 tests and production build passed with a large chunk warning. Edge verified seven cockpit cycles, emulated Mustang touch layout, blister and pilot firing, mobile crew controls, mixed seats, Mitchell turret limits, logbook reload and touch scroll, team scores, rematch, host migration and bot difficulty.
- Radeon D3D11, 16 aircraft, High, adaptive 1680×945–1920×1080, 30.01 s. Mean 59.91 FPS, p95 16.8 ms, max 17.6 ms. Separate Edge input-to-frame tests measured first Catalina cockpit entry at 945 ms before and 34–46 ms after. Repeat entry took 9–18 ms. These measure browser timing, not physical display latency. Calm-air fighter cruise tests moved full-pull stall onset from 0.55–0.63 s to 1.23–1.57 s. A 70% pull stayed clear over two seconds.

### Codex · `d9b4c55` · Aircraft destruction before results · Fly v26

- Split aircraft geometry into up to seven independent sections. Added surface-specific explosions, debris, smoke and a terrain-aware camera. Free flight and mission crashes hold for about three seconds. Arena respawn clocks continue. Both teams see the decisive shootdown before standings. See [Game Feel](GAME_DESIGN.md#game-feel) and the [playable roadmap](ROADMAP.md).
- Changed src/game/{GameEngine,Arena,Breakup,CrashReplay,CrashFragments,CrashBlast}.ts and tests/{conditions.mjs,crash_replay.py,hosted.py,team_results.py}. Updated README, ROADMAP, HANDOFF and both checklists.
- 237 tests and production build passed with a large chunk warning. Local Edge verified Pacific and Tasman impacts, retries, co-op recovery, arena bailout and respawn, final kills for both teams, host transfer, rematch, duel draws and three rounds. The first free-for-all dive did not register the expected banner. A controlled dive based on observed vertical speed and an isolated server passed twice.
- Radeon D3D11, High, 16 aircraft, 30.01 s at adaptive 1680×945 to 1920×1080. Mean 59.64 FPS, median 16.7 ms, p95 16.8 ms, maximum 133.6 ms. General battle measurement only.
- Fly v26 image `deployment-01MA6VJDV4TMW13W47QZP03B22` passed health checks on one Singapore Machine. Zero rooms before rollout and after testing. `python -u tests/crash_replay.py --live` verified Pacific and Tasman impacts, retries and free-for-all respawn while the guest kept flying. `python -u tests/battle_smoke.py --live --vote --debrief --mobile-guest` verified voting, voice, results and rematch with two browser pilots using synthetic microphones and 14 bots. The guest used phone emulation.

### Codex · `d94c2fc` · Team bot tactics

- Updated server/bots.mjs, package.json and tests/{bot-flight,bot-energy,bot-targets,bot-benchmark}.mjs. Pilots trade altitude for speed and wait for a clear shot. Veteran and Ace bots can cover a damaged wingman and choose less crowded targets. See [Game Feel](GAME_DESIGN.md#game-feel).
- 236 tests passed and production build passed with chunk warning. Eight deterministic five-minute matches measured pacing on Lagoon and Storm Reach. On Lagoon equal-skill Cadet, Veteran and Ace matches averaged 3.2, 11.2 and 21.4 kills per minute respectively.

### Codex · `78fd21c` · Breakwater radar · Fly v25

- Optional coastal fort takes gunfire and bomb damage. Loss of its radar cuts gunboat range from 550 to 260 m, slows fire and awards 350 points once. See [Game Feel](GAME_DESIGN.md#game-feel).
- Files include src/entities/{CoastalRadar,MissionEntities}.ts, src/game/{BombRack,Breakwater,GameEngine}.ts, src/style.css, src/types.ts, src/ui/{CrewLink,FlightMap,HudUI,LobbyUI}.ts, src/world/PacificWorld.ts and tests/{breakwater.mjs,breakwater.py,hosted.py}.
- An in-progress bot test initially failed. The isolated radar snapshot passed 228 tests. After bot fixes landed in `d94c2fc`, the integrated build passed 236 tests, npm run build with a large chunk warning and two-browser radar verification. Recon branch also passed locally. Excluded concurrent crash replay edits.
- Local B-25 storm patrol on Edge ANGLE Radeon D3D11 with crew, High 1080p adaptive rendering. Pilot averaged 59.54 FPS over 30.01 s, median 16.7 ms, p95 16.8 ms, p99 17.1 ms, maximum 83.5 ms. Crew averaged 14.03 FPS with a 172 ms maximum gap. Resolution varied between 1440×810 and 1920×1080.
- No rooms before rollout. Fly v25 image deployment-01MA6TZ77XPYHKC5FK600E4X6A on one Singapore Machine 7845740ad01628. Live lead sank a boat and destroyed the radar. Both pilots saw the outage and the lead reported 850 points. Healthy with zero rooms and clients after exit. Trial uptime limit remains.

### Codex · `899e518` · Operation Breakwater · Fly v24

- Added optional branching naval orders in Free Flight with shared scan and score progress. Wing clients now follow replicated boat motion and shots. See [Game Feel](GAME_DESIGN.md#game-feel) for the release cue and navigation changes.
- Files include package.json and src/{entities/MissionEntities,game/Breakwater,game/Formation,game/GameEngine,startGame,types,ui/CrewLink,ui/FlightMap,ui/HudUI,ui/LobbyUI}.ts plus tests/{benchmark,breakwater,hosted}.py and tests/breakwater.mjs.
- npm test passed 226 tests. npm run build passed with a large chunk warning. Two local Edge pilots triggered both routes. Reviewed lobby, desktop and short touch viewport captures. Pilot fire and map regressions passed. Unit tests covered both returns and bonus deduplication. The browser checks stopped after branch selection.
- Local 1080p High storm B-25 patrol with a gunner browser, Edge ANGLE Radeon D3D11. Over 30.01 s pilot average 59.88 FPS, median 16.7 ms, p95 16.9 ms, p99 17.2 ms, maximum 33.4 ms. Rendered 596 frames at 1680×945 and 1,201 at 1920×1080. Crew averaged 14.63 FPS with a maximum 94 ms gap.
- Zero rooms before rollout. Fly v24 image deployment-01MA6S6HF2BS06MQTFK0NV6Z0N passed health checks on one Singapore Machine 7845740ad01628. Live host bombed on cue and both browsers received strike orders with 500 team points at 14 s. Healthy after exit with zero clients and rooms. Fly trial uptime limit remains.

### Codex · `f0a2e31` · B-25 Mitchell · Fly v23

- Added the sixth priority combat aircraft, a twin-engine bomber with shared throttle, independent nose and dorsal guns, tricycle gear and a sea-level bombsight for Operations in Free Flight. See [Game Feel](GAME_DESIGN.md#game-feel).
- Files in src include entities/Mitchell.ts, game/{Formation,GameEngine}.ts, graphics/CrewCamera.ts, physics/{AirframeContacts,FlightDynamics}.ts, types.ts, ui/CrewLink.ts and world/SceneryContacts.ts. Tests changed in tests/{benchmark,corsair,hosted,mitchell}.py and tests/land.mjs.
- npm test passed 221 tests. npm run build passed with a large chunk warning. Local Edge mitchell, bomberwing and stations passed. Reviewed cockpit, chase, turret and bombsight captures. Adjusted the cockpit shell to clear the instruments and repeated both bomber scenarios.
- Edge ANGLE Radeon D3D11, High storm dogfight, six enemies and three escorts with a local gunner browser at 1080p pilot output. Over 30.01 s the pilot averaged 59.91 FPS, median 16.7 ms, p95 16.8 ms and p99 17.1 ms. Adaptive resolution rendered 595 frames at 1680×945 and 1,203 at 1920×1080. Crew video averaged 14.73 FPS with a 141 ms maximum gap. Physical phone latency remains unverified.
- No rooms before rollout. Fly v23 image deployment-01MA6QCKHVX37KD7TDASQP15KS on one Singapore Machine 7845740ad01628. Live two-browser check passed rear gunner fire and safety limit, fullscreen Ops transfer, bombsight and remote release. Health OK with no rooms or clients after exit. Trial uptime restriction remains.

### Codex · `a99ab7b` · P-51 Mustang and formation gear · Fly v22

- Added the P-51 Mustang in Pacific Free Flight, Co-op and Tasman. Strong roll response in fast dives, six guns, scoop collisions and a bubble canopy. Formation pilots exchange gear travel via an optional pose field. See [Game Feel](GAME_DESIGN.md#game-feel).
- Files in src include entities/LandPlane.ts, game/{Formation,GameEngine}.ts, net/{MultiplayerClient,MultiplayerProtocol}.ts, physics/{AirframeContacts,FlightDynamics}.ts, types.ts and world/SceneryContacts.ts. Tests changed in tests/{benchmark,corsair,hosted}.py and tests/{land,room}.mjs.
- npm test passed 210 tests. npm run build passed with a large chunk warning. Local Edge mustang, zero, corsair and pilotfire passed. Reviewed cockpit, gear, runway and chase images. Darkened the canopy frame, animated tail wheels and repeated the three affected fighter scenarios.
- Edge ANGLE Radeon D3D11, High storm dogfight with six enemies and three escorts, 30.01 s at 1080p. 1,798 frames averaged 59.91 FPS, median 16.7 ms, p95 16.8 ms and p99 17.1 ms. Adaptive resolution rendered 595 frames at 1680×945 and 1,203 at 1920×1080.
- No rooms before rollout. Fly v22 image deployment-01MA6NKS8H7XF5XDBC5K3V2VH0 on one Singapore Machine 7845740ad01628 passed health checks. Two live browsers verified launch, six gun ports, cockpit, gear travel in both directions across the network and wingman bomb release. Trial uptime restriction remains.

### Codex · `59633e3` · A6M Zero · Fly v21

- Added the Zero in Pacific Free Flight, Co-op and Tasman with low-speed agility, heavier controls in dives, four gun ports and retractable gear. Centralized fighter choices, firing positions and lobby handling tips. See [Game Feel](GAME_DESIGN.md#game-feel).
- Files in src include entities/LandPlane.ts, game/{Formation,GameEngine}.ts, input/ControlBindings.ts, physics/{AirframeContacts,FlightDynamics}.ts, startGame.ts, style.css, types.ts, ui/LobbyUI.ts and world/SceneryContacts.ts. Tests in tests/{benchmark,corsair,hosted}.py and tests/land.mjs.
- npm test passed 198 tests. npm run build passed with a large chunk warning. Local Edge zero, corsair and pilotfire checks passed. Reviewed cockpit, chase, gear and runway captures, joined canopy rails to the frame and repeated the Zero checks. Shot spacing checks account for crosswind drift.
- Edge ANGLE Radeon D3D11, High storm dogfight with six enemies and three escorts, 30.01 s at 1080p. 1,798 frames averaged 59.91 FPS, median 16.7 ms, p95 16.9 ms and p99 17.1 ms. Adaptive resolution rendered 594 frames at 1680×945 and 1,204 at 1920×1080.
- Zero active rooms before rollout. Fly v21 image deployment-01MA6KWSTMPNDH1HGBHGQVWN5D on one Singapore Machine 7845740ad01628. Two live pilots verified launch, four firing positions, cockpit, gear and wingman bomb. Healthy with no clients or rooms after exit. Trial uptime restriction remains.

### Codex · `817e81b` · F4U Corsair · Fly v20

- Added the Corsair for Pacific Free Flight, Co-op and Motueka departures. Shared flights replicate the fighter type and gun ports. Adjusted instrument clearance and voice button placement. See [Game Feel](GAME_DESIGN.md#game-feel).
- Files under src include entities/LandPlane.ts, game/{Formation,GameEngine}.ts, physics/{AirframeContacts,FlightDynamics}.ts, startGame.ts, types.ts, ui/LobbyUI.ts, ui/voice-chat.css and world/SceneryContacts.ts. Tests changed in tests/{benchmark,corsair,hosted}.py and tests/land.mjs.
- npm test passed 186 tests. npm run build passed with a chunk size warning. Local Edge corsair and pilotfire checks passed including runway gear lock and shared Spitfire bombing. Reviewed chase and cockpit captures.
- Hardware Radeon D3D11 Edge, High storm dogfight, 30.01 s at 1920×1080 output. 1,798 frames averaged 59.91 FPS, median 16.7 ms, p95 16.9 ms and p99 17.2 ms. Adaptive rendering used 1680×945 for 593 frames and native for 1,205.
- Preflight zero rooms. Released archive to one Singapore Machine 7845740ad01628, image deployment-01MA6J638SKX6VD41YBG2R4EB1. Fly check passed. Two live pilots verified the Corsair, six gun ports, cockpit, retractable gear and wing bomb. Health returned OK with zero clients and rooms after exit. Trial uptime restriction remains.

### Codex · `2e2b027`, `b62f2b8` · Team radio and Fly v19

- Team Deathmatch pilots can limit outgoing microphone audio to teammates and still hear room calls. Changing audience disarms the mic. Team stays selected but silent when assignments expire. See [Game Feel](GAME_DESIGN.md#game-feel) and [voice notes](VOICE.md).
- Updated src/net/RoomVoice.ts, src/ui/VoiceChat.ts, src/ui/voice-chat.css, package.json, tests/{team-radio.mjs,team_voice.py,team_mobile.py,hosted.py,battle_smoke.py,voice.py}, README.md, VOICE.md, HANDOFF.md, ROADMAP.md and both checklists.
- All 175 tests and production build passed with the existing chunk warning. Local Edge confirmed Team audio on the ally and near-zero decoded energy on the opponent. Room restored both. Checked mobile touch controls in both orientations, map votes and 16-aircraft rematch. The full room check connected all 120 pairs and measured a signal above baseline at all 15 listeners using synthetic microphones on one computer. Checked outgoing track teardown.
- Released `deployment-01MA6GWF2TZG3H2K42G11T0KRE` after checking zero active rooms. Single Singapore Machine passed health checks. Live desktop host and emulated phone guest with 14 bots verified votes, loadouts, voice connection, Red victory, Team selection through rematch and return to Room. Zero rooms afterward.

### Codex · `94e85f1` · Wingman loadouts and Fly v18

- Room rosters show equipment for each pilot and assigned crew. Wingmen in Pacific Catalina Free Flight and Co-op can select Rescue, Gunship or Scout presets. Competitive modes retain equal defaults. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed server/relay.mjs, src/game/{WingKits,Formation,GameEngine}.ts, src/net/{MultiplayerClient,MultiplayerProtocol}.ts, src/startGame.ts, src/ui/{CrewLink.ts,LobbyUI.ts,crew-link.css}, tests/{battle_smoke.py,mixedcrew.py,room.mjs} and the handoff documents.
- 172 tests passed. Production build passed with chunk warning. Mixed crew browser check verified equipment sharing, locked duels and Scout launch. Increased short-screen roster height after screenshot review and retested the two-player mobile view. Radeon D3D11 High 16-aircraft team benchmark before the roster height change averaged 59.91 FPS over 30 seconds at adaptive 1680×945 to 1920×1080. Median 16.7 ms, p95 16.9 ms, max 17.7 ms.
- Zero rooms before deploying `deployment-01MA6GEHWFDWJZEV801ADCG31J`. One healthy Singapore Machine. Live battle_smoke.py --live --vote --debrief --mobile-guest verified voting, Gunship sync, competitive reset, synthetic voice, Coral, Red victory and same-room rematch with two Edge clients and 14 bots. Zero rooms afterward. Fly trial limits remain.

### Codex · `9019f15` · Map voting and Fly v17

- Room members vote on four Pacific previews. The host can adopt a clear leader or pick another map. Tallies follow seat changes and clear on departure, without changing readiness. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed server/relay.mjs, src/net/{MultiplayerClient,MultiplayerProtocol}.ts, src/ui/{CrewLink.ts,LobbyUI.ts,crew-link.css}, tests/{battle_smoke.py,hosted.py,room.mjs}. Updated both checklists, README, ROADMAP and HANDOFF.
- 171 tests passed. Production build passed with chunk warning. Local Edge voting and maps passed, including chart previews and circuit crossings. Inspected desktop and emulated phone ballot screenshots. Radeon D3D11 High team battle with 15 bots and one pilot averaged 59.91 FPS over 30 seconds at adaptive 1680×945 to 1920×1080. Median 16.7 ms, p95 16.9 ms, max 17.6 ms.
- Zero rooms before deploying `deployment-01MA6EPSAQGTH1N2RNP9MQ2GKK`. Single Singapore Machine healthy. Live battle_smoke.py --live --vote --debrief --mobile-guest passed vote sync, tie, clear, host application, readiness, voice, Coral, Red victory and same-room rematch using two Edge clients and 14 bots. Zero rooms afterward. Fly trial limits remain.

### Codex · `bdfc8cf` · Pilot bailout and Fly v16

- Hold C or the HUD control for one second in a damaged arena aircraft at 100 m or higher. The relay awards a single kill to the last attacker. Follow the descending parachute during the standard respawn. Extraction is still open. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed server/arena.mjs, src/game/{Arena,Bailout,GameEngine}.ts, src/input/{ControlBindings,InputManager}.ts, src/startGame.ts, src/ui/{HudUI.ts,arena-scores.css}, tests/arena.py and tests/{conditions,controllers,room}.mjs. Updated both ledgers, README, HANDOFF and ROADMAP.
- 170 tests passed and production build passed with chunk warning. Local Edge verified release-to-cancel, pointer hold, deployment, score and respawn. Screenshot review led to darker lines and hiding stale instruments and gunsight. High team battle, Radeon D3D11, 15 bots plus pilot, 30 seconds averaged 59.91 FPS at adaptive 1680×945 to 1920×1080. Median 16.7 ms, p95 16.8 ms, max 17.6 ms.
- Zero rooms before deploying `deployment-01MA6D0AR4D5P5KBYHRNHWQ9TX`. Singapore Machine healthy. Live battle_smoke.py --live --debrief --mobile-guest passed five-digit entry, readiness, synthetic voice, Coral, Red win and same-room rematch with two Edge clients and 14 bots. Zero rooms afterward. Fly trial limits remain.

### Codex · `4710a66` · Water recovery and Fly v15

- Damaged arena pilots can land on water, idle for eight seconds and fly again with full control. The client reports idle water contact and the relay checks height, speed and continuity. Gunfire, hits or loss of contact interrupt the timer. No respawn, score change or shield. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed flight-test.mjs, server/arena.mjs, src/game/{Arena,GameEngine}.ts, src/physics/FlightDynamics.ts, src/ui/HudUI.ts, tests/arena.py and tests/room.mjs. Updated both checklists, README, ROADMAP and HANDOFF.
- 166 tests passed. Build passed with chunk warning. Real flight physics test covered a calm touchdown and idle. Local Edge used a controlled water pose to verify the repair countdown, warning clearance, unchanged scores, subsequent shootdown and host transfer. A 30-second 16-aircraft High team benchmark on Radeon D3D11 averaged 59.91 FPS at adaptive 1680×945 to 1920×1080. Median 16.7 ms, p95 16.9 ms and maximum 17.7 ms.
- Zero rooms before deploying image `deployment-01MA6B78KGAXD0RRE981F37QF0`. One healthy Singapore Machine. Live battle_smoke.py --live --debrief --mobile-guest verified code entry, readiness, synthetic voice, Coral, Red victory and same-room rematch with two Edge clients and 14 bots. Zero rooms afterward. Fly trial limits remain.

### Codex · `a454bbc` · Live arena breakup and Fly v14

- The relay distinguishes gun kills from crashes. In ongoing battles the downed pilot follows the wreck, then watches an available survivor until respawn. Teams only watch allies. Up to three nearby remote wrecks simulate at once within 2 km. Only the fall runs faster. A winning kill still goes directly to standings. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed server/arena.mjs, src/entities/FormationPlane.ts, src/game/{Arena,ArenaWrecks,Breakup,GameEngine}.ts, src/ui/HudUI.ts, tests/arena.py and tests/{conditions,room}.mjs. Updated README, HANDOFF, ROADMAP and both checklists.
- 164 tests passed. Production build passed with chunk warning. Local Edge verified wing separation, impact, respawn, teammate view after a crash, camera return, host transfer and full-room behavior. Radeon D3D11 High, 30 seconds with one pilot and 15 bots at adaptive 1680×945 to 1920×1080 averaged 59.91 FPS. Median 16.7 ms, p95 16.9 ms and max 17.5 ms. Simultaneous breakup performance on physical phones remains unmeasured.
- Zero rooms before deploy. Single Singapore Machine passed health on image `deployment-01MA69H3F5P1HXEWE85Z60PJYR`. Live battle_smoke.py --live --debrief --mobile-guest passed code entry, readiness, synthetic voice, Coral, Red victory and same-room rematch with two Edge clients and 14 bots. Zero rooms after verification. Fly trial limits remain.

### Codex · `9b32eaa` · Arena surface damage and Fly v13

- Free-for-all and team battles now register rotated wings and tail, retain damage on reconnect and restore control after respawn. Human pilots get warnings and asymmetric controls, bots lose maneuverability and nearby aircraft trail smoke from damaged parts. See [Game Feel](GAME_DESIGN.md#game-feel). Fixed a rematch race between host transfer and stale standings exposed by team_results.
- Changed server/{arena,bots}.mjs, src/game/{Arena,GameEngine}.ts, src/ui/HudUI.ts, tests/arena.py and tests/{bot-flight,room}.mjs. Updated both checklists, README, roadmap and handoff.
- 162 tests passed. Build passed with chunk warning. Local Edge arena verified wingtip damage, warning, respawn and migration. Team results passed after the fix. Touch emulation passed in both orientations. High 16-aircraft teams ran at 59.91 FPS for 30 seconds on Radeon D3D11 before the debrief fix. Frame time median 16.7 ms, p95 16.9 ms, max 17.5 ms. Adaptive 1680×945 to 1920×1080. One human pilot and 15 bots.
- Zero rooms before deploy. Single Singapore Machine on image `deployment-01MA67VFCWRFEH5GM1BQMBKQAZ` passed health. Live battle_smoke.py --live --debrief --mobile-guest verified two Edge clients, 14 bots, synthetic voice, Coral, Red victory and same-room rematch. Zero rooms after verification. Fly trial session limits still apply.

### Codex · `f2d8288` · Mobile and internet validation

- tests/team_mobile.py passed on local Edge with touch and a synthetic microphone at 412×846 and 915×360 CSS pixels, DPR 3.5. Verified simultaneous banking and firing, release, scroll, rotation, push-to-talk, results and a 16-aircraft rematch. The test waits for viewport layout and scroll completion after initial timing failures.
- tests/battle_smoke.py on Fly v12 passed with a desktop host, emulated landscape phone guest and 14 bots. Both saw Red win and joined the same rematch. Both browser pilots ran on one computer. Physical phone performance, microphone quality and cross-network reachability remain unmeasured.
- Fly stopped the trial Machine at five minutes of uptime mid-match. A repeat three-minute battle within the trial window delivered 3,592 updates per desktop client, 63 ms p95 update interval, 187 and 359 ms maximum gaps and matching 44–2 scores. Voice connected and both public checks left zero rooms.
- Updated README.md, HANDOFF.md, GAME_DESIGN.md, ROADMAP.md, FEATURES_AND_BUGS.md and CHANGELOG.md. All 160 tests and production build passed with a large chunk warning.

### Codex · `76f228a` · Team results and Fly v12

- Team Deathmatch now awards 250 points for an assist within ten seconds of a kill. Hosts can set a kill target or play indefinitely. The relay freezes final standings and lets the current host restart with the same settings. Storm Reach bots recover earlier from dives. The full-speed dive fixture improved minimum clearance from 38 m to 73 m. See [game design](GAME_DESIGN.md).
- Runtime changes in server/arena.mjs, server/bots.mjs, src/game/Arena.ts, src/game/GameEngine.ts, src/startGame.ts, src/style.css, src/ui/HudUI.ts, src/ui/LobbyUI.ts and src/ui/arena-scores.css.
- Updated package.json, tests/bot-flight.mjs, tests/team-results.mjs, tests/hosted.py, tests/team_results.py, tests/team_mobile.py, tests/phone_session.py and tests/battle_smoke.py. All 160 tests passed and the production build passed with the existing chunk size warning. Local Edge checked wins by both teams, host transfer, rematch and bot joins.
- Deployed `76f228a` including `34f00b5` to mayday-pacific.fly.dev after verifying no active rooms. Fly v12 image `deployment-01MA6662VT8RWZJQSRGN2JMCWT` passed health checks on the single Singapore Machine.

### Codex · `34f00b5` · Duel fragment impacts

- src/game/Breakup.ts keeps detached panels moving through the camera hold. Each panel produces one smaller splash or dust puff at the surface under it, independently of the fuselage. Reused rotation and flame vectors in the fixed-step loop. See [Game Feel](GAME_DESIGN.md#game-feel).
- tests/conditions.mjs covers both surfaces after the main impact. Isolated v11 source plus this change passed 152 tests, production build (chunk-size warning) and the complete local Edge duel including collision, rematch and disconnect. First run timed out awaiting wing separation. Unchanged rerun passed.
- Radeon D3D11 Edge High, 1080p viewport, adaptive 945p–1080p, 30 seconds of storm dogfight with crew. 59.81 FPS, median 16.7 ms, p95 16.8 ms, worst 66.8 ms. Crew 14.3 FPS with 234 ms maximum gap. This measures general gameplay, not replay speed.
- Local commit for the next integrated release. Concurrent team results work is in progress in the shared checkout. Keep one Fly release owner.

### Codex · `d0ae921` · Multiplayer dogfight bots

- Released Fly v11 from a scoped archive with no active rooms. Image `deployment-01MA64X7H0C487YPK3TSN482GZ` on Singapore Machine `7845740ad01628` passed health and DNS. Public Edge check `tests/battle_smoke.py --live --teams --bots` passed five-digit joining, readiness, synthetic voice, Coral Crown, two human pilots, a Red Ace and two Blue Cadets. Zero rooms and clients remained after verification.

- Host Team Deathmatch with separate Red and Blue AI counts and skills, or fly free-for-all against bots. Human pilots displace bots at 16 aircraft. The lobby reports the launch roster, and standings label AI skill. Co-op escorts have their own difficulty. Enemy fighters in duels can target either pilot. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed .dockerignore, Dockerfile, package.json, server/{arena,bots}.mjs, src/{startGame,types}.ts, src/style.css, src/ai/EnemyTacticsAI.ts, src/entities/MissionEntities.ts, src/game/{Arena,Escorts,Formation,GameEngine}.ts, src/ui/{HudUI,LobbyUI}.ts, src/ui/arena-scores.css, tests/{ai-skill,bot-flight,bots}.mjs and tests/{battle_smoke,benchmark,dogfight_bots,hosted}.py.
- Passed 151 Node tests, production build with the existing chunk warning and diff checks. Local Edge exercised phone-sized controls, solo bot launches, late joining, over-capacity previews, skill changes and host migration. Arena and mixed crew checks also passed during integration.
- On Radeon D3D11 at 1920×1080 High, one pilot and 15 Veteran bots averaged 59.91 fps for 30 seconds after warmup. Frame time p95 was 17.0 ms and p99 was 17.3 ms. Adaptive resolution ranged from 1680×945 to 1920×1080. No crew video in this sample. In a one-minute relay simulation, rounded poses reduced outgoing JSON per listener from 104.4 to 70.3 kB/s. Terrain clearance uses altitude floors.

### Codex · `0d8dd81` · Team Deathmatch on Fly v10

- New pilots fill the smaller side. Allied shots cause no damage. Team kill totals survive departures and respawns. See [Game Feel](GAME_DESIGN.md#game-feel) for chart markers and standings. Battles continue until the host starts another flight. Voice is room-wide.
- Changed server/arena.mjs, src/game/Arena.ts, src/types.ts, src/ui/{LobbyUI,HudUI,FlightMap}.ts, src/ui/arena-scores.css and tests/{room.mjs,arena.py,battle_smoke.py}. Updated README, HANDOFF, ROADMAP and both checklists.
- 136 tests passed. Production build passed with the chunk size warning. Local Edge arena checks passed including FFA recovery, team mode after migration, a third pilot joining, and a separate 16-slot FFA with synthetic peers.
- Radeon D3D11 hardware, 30 seconds of High storm dogfight with crew, 1080p viewport and adaptive 1680×945 to 1440×810 rendering. 59.01 FPS, median 16.7 ms, p95 16.8 ms, worst 83.5 ms. Crew averaged 13.03 FPS with a 547 ms maximum gap. Sustained 60 and smooth crew video remain open.
- Zero rooms before publishing the scoped archive. Single Singapore Machine passed health on image `deployment-01MA64D2TGJ7BJHT56JP3TJTDH`. Live `tests/battle_smoke.py --live --teams` passed code entry, readiness, synthetic voice connection, Coral and two opposing pilot rows. Zero rooms after verification.

### Codex · `3eb988c` · 16-person rooms and voice

- Published Fly v9 from a scoped Git archive after confirming zero rooms. Image `deployment-01MA63G98JQNHG5RJZ41PRQWH7` on Singapore Machine `7845740ad01628` passed DNS and health checks. Two Edge sessions on the public site verified five-digit joining, readiness, synthetic microphone connection, free-for-all launch on Coral Crown and both standings rows. The test ended with zero rooms and clients. No TURN service was provisioned in this release.

- Added free-for-all scoring, late joins, independent lives, same-tab score recovery and host transfer. The expanded map shows pilot callsigns. Duels now track wing and tail damage. See [Game Feel](GAME_DESIGN.md#game-feel).
- Added room-wide WebRTC voice with opt-in microphone access, Y or touch push-to-talk, open mic and individual mute. See [hosting notes](VOICE.md). Improved mobile roster, invite paste, map preview and crew results visibility.
- Changed Dockerfile, .dockerignore, package.json, server/{arena,relay,voice}.mjs, src/{main,startGame,types}.ts, game/{Arena,Duel,Formation,GameEngine,JoinPosition}.ts, graphics/FrameBudget.ts, net/{MultiplayerProtocol,RoomVoice}.ts, ui/{CrewLink,FlightMap,FlightSettings,HudUI,LobbyUI,VoiceChat}.ts and ui/{arena-scores,crew-link,voice-chat}.css under src. Tests cover arena, battle_smoke, benchmark, conditions, duel, frame-budget, hosted, room, spawns and voice.
- Passed 135/135 Node tests, production build (large chunk warning), diff checks and local Edge scenarios for pilot fire, stations, standings, duel, mixed crew, arena, maps and voice. One rendered pilot with 15 simulated pilots filled the room, the 17th was refused. Three rendered pilots tested migration, former host return and mode switching. Four browser instances connected 16 synthetic voice users across 120 pairs. One browser process alone did not sustain all pairs.
- Provisional Edge ANGLE Radeon 0x1681, D3D11, 1920×1080 High, 5.5 s warmup and 30 s per run before the voice integration. Free Flight averaged 59.81 fps, p95/p99 16.9/17.2 ms, 3 estimated missed intervals at 1680×945 to 1920×1080. Storm with six fighters, three escorts and one crew feed averaged 59.61 fps, p95/p99 16.8/17.1 ms, 9 estimated misses and a 116.9 ms worst frame at 1440×810 to 1680×945. Crew displayed 435 frames at 14.5 fps. Thermal soak, physical phones and geographically distributed load remain open.

## 2026-12-18

### Codex · `d6a81f4` · Competitive aircraft breakup

- Duel and First to 3 now follow a lethal hit through impact before debrief and respawn. Outer wing and tail contacts can cause mutual loss. The host supplies the last poses, both pilots simulate detached sections and the crew feed follows the camera. See [Game Feel](GAME_DESIGN.md#game-feel).
- This is a post-loss sequence using the formation model. High descents are compressed. Guns use a preset damaged side. Ordinary co-op contact remains nonlethal.
- Changed src/entities/{FormationPlane,MissionEntities}.ts, src/game/{Breakup,Formation,FriendlyContacts,GameEngine}.ts, src/graphics/CrewCamera.ts, src/style.css, tests/conditions.mjs and tests/duel.py.
- Passed 119 npm tests, npm run build (large chunk warning) and python tests/hosted.py. Inspected the breakup screenshot. Tested water and terrain at 320 and 10,000 m, 20 and 60 fps. Edge verified both pilots see wing separation before the draw and First to 3 still respawns.

### Codex · `bc58db1` · First to 3

- Published Fly v7 after confirming no active rooms. Health passed and two Edge sessions joined and launched First to 3 on the public site.

- New two-pilot Dogfight rule with automatic five-second respawns for both aircraft, mirrored scores, separate gun kills and fresh rematches. Draws award no round points. See [Game Feel](GAME_DESIGN.md#game-feel).
- Updated src/game/{Duel,Formation,GameEngine}.ts, src/startGame.ts, src/types.ts, src/ui/{CrewLink,FlightResults,HudUI,LobbyUI}.ts, tests/conditions.mjs and tests/duel.py.
- Passed 117 npm tests, npm run build (large chunk warning) and python tests/hosted.py. Local Edge sessions verified three gun kills, both automatic round restarts, opposing results and score reset using a controlled test firing lane.

### Codex · `1fce673` · Fly v6 · Storm Reach and multiplayer flight controls

- Published to https://mayday-pacific.fly.dev/ after finding zero active rooms. Fly v5 previously released `ca68f1e` with the shared flight preview. See [Game Feel](GAME_DESIGN.md#game-feel).
- Room callsigns and waiting-room settings, pilot remapping and optional controller chords, game-rendered map backgrounds, Storm Reach, Storm Chase, expanded airspace and armed Pacific Spitfires. Free Flight includes shared bombs and optional naval targets. Duel remains Catalina-only.
- Files touched include flight-test.mjs, server/relay.mjs, src/entities/LandPlane.ts, src/game/BombRack.ts, src/game/Formation.ts, src/game/GameEngine.ts, src/game/LagoonCircuit.ts, src/graphics/CrewCamera.ts, src/input/ControlBindings.ts, src/input/InputManager.ts, src/net/MultiplayerClient.ts, src/net/MultiplayerProtocol.ts, src/physics/AirframeContacts.ts, src/physics/FlightDynamics.ts, src/startGame.ts, src/style.css, src/types.ts, src/ui/ControlRemapper.ts, src/ui/CrewLink.ts, src/ui/FlightSettings.ts, src/ui/HudUI.ts, src/ui/LobbyUI.ts, src/ui/control-remapper.css, src/ui/crew-link.css, src/ui/flight-settings.css, src/world/PacificMaps.ts, src/world/PacificWorld.ts, src/assets/maps/*.jpg, tests/capture_maps.py, tests/circuit.mjs, tests/controllers.mjs, tests/maps.py, tests/mixedcrew.py, tests/pilotfire.py, tests/room.mjs.
- Passed 115 npm tests, npm run build (large chunk warning), tests/maps.py and tests/hosted.py in local Edge. Verified live health, joining, rename, combo options, readiness, Storm Reach Spitfire, bomb release and camera in two sessions. Physical hardware, remote crew remapping and destructive aircraft spirals remain open.

### Codex · `aab169b` · Shared match preview

- The host sees readiness and launch blockers while selecting a flight. Guests see the proposed sortie and map with dogfight rules and AI counts. Switching settings preserves readiness. Custom missions show a generic label. See [Game Feel](GAME_DESIGN.md#game-feel).
- Updated src/ui/LobbyUI.ts, src/ui/CrewLink.ts, src/ui/crew-link.css and tests/mixedcrew.py. Lobby rebuilds preserve the selected flight and options.
- Passed 108 npm tests, npm run build (large chunk warning) and python tests/hosted.py in Edge including draft changes, loadout rebuild, automatic starts and gameplay. Local only.

### Codex · `e5f5380` · Fly.io v4

- Deployed the full game and relay to https://mayday-pacific.fly.dev/ on the existing Singapore Machine. Updated HANDOFF.md and FEATURES_AND_BUGS.md.
- All 108 tests and the production build passed. Fly health passed. Two Edge sessions verified five-digit joining, gunner readiness, free flight and a live 320×180 Data saver feed.

### Codex · `a4c85f2` · Crew camera data saver

- Added a saved per-viewer 320×180 option and roster video statistics. Healthy connections retain the 15 fps target. Camera round trip includes the display acknowledgement returning to the pilot. Physical phone latency remains unmeasured. See [Game Feel](GAME_DESIGN.md#game-feel).
- Updated src/graphics/CrewCamera.ts, src/graphics/FrameWindow.ts, src/ui/CrewLink.ts, src/ui/crew-link.css, tests/room.mjs and tests/stations.py.
- Passed 108 npm tests, npm run build (large chunk warning) and python tests/hosted.py in Edge. Verified live quality changes, feedback timeout, fullscreen controls and multiplayer gameplay.

### Codex · `29a9c41` · Co-op pilot reconnection

- A disconnected wingman can choose Reconnect in the same tab and retain aircraft credit. The relay remembers the last 64 departures per room. Private one-use tickets grant no seat or lock privileges. See [Game Feel](GAME_DESIGN.md#game-feel).
- Updated server/relay.mjs, src/net/{MultiplayerClient,MultiplayerProtocol}.ts, src/game/{Formation,GameEngine}.ts, src/startGame.ts, src/ui/{CrewLink,HudUI}.ts, tests/room.mjs and tests/standings.py.
- Passed 107 npm tests, npm run build (large chunk warning) and python tests/hosted.py in Edge. Four clients verified a fresh socket, retained kill credit, crew reassignment and clean rematch. Long Wi-Fi outages on physical phones remain untested.

### Codex · `9b53e99` · Duel shot registration and simultaneous hits

- The referee resolves all projectile hits for one step together. Opposing lethal fire in the same step draws. Pilot hit counters exclude collisions and AI damage. Wingman rounds tolerate two closely delivered packets while checking firing intervals and sustained rate. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed `src/game/{Duel,Formation,GameEngine,SharedShots}.ts`, `src/entities/MissionEntities.ts`, `src/types.ts`, `src/ui/HudUI.ts`, `tests/{conditions.mjs,duel.py}`.
- Passed 106/106 tests and production build (large bundle warning). Local Edge multiplayer verified both eight-hit wins, paired shot delivery and matching collision draws with simulated jitter. Simultaneous lethal projectile hits were tested at referee level in both processing orders. No public deployment or real WAN test.

### Codex · `d4b643f` · Needle Pass and Reef Run

- Added two courses to Circuit, each with a dispatch preview, route on the moving chart and separate best time. Original Lagoon Circuit records keep their existing storage key. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed `src/game/{GameEngine,LagoonCircuit}.ts`, `src/ui/{CrewLink,FlightMap,HudUI,LobbyUI}.ts`, `tests/{circuit.mjs,maps.py}`.
- Passed 102/102 tests and production build (large bundle warning). Physics tests completed both new routes at 20 and 60 Hz with assisted steering, half flaps and reduced power after launch. Edge tested previews and the first gate of each course plus rescue and free flight. Inspected a Needle Pass screenshot. No hardware FPS benchmark or full manual lap. Local only.

### Codex · `149035c` · Twin Spires and Coral Crown

- Added two fictional Pacific maps alongside the original islands. Dispatch previews, host-selected map replication, chart labels and independent rescue records support switching regions. Circuit and Tasman keep their original routes. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed `src/world/{PacificMaps,PacificWorld}.ts`, `src/game/{GameEngine,Formation}.ts`, `src/ui/{LobbyUI,HudUI,FlightMap,CrewLink}.ts`, `src/{startGame.ts,style.css,types.ts}`, `tests/{conditions.mjs,maps.py,mixedcrew.py}`.
- Passed 98/98 tests and production build (large bundle warning). Inspected local Edge screenshots of Coral Crown Free Flight and Twin Spires Rescue. Four-browser multiplayer verified the host changing regions on restart and the wingman and crew receiving the region. Hardware FPS and extended AI clearance still need field testing. Local only.

### Codex · `813d977` · Two-thumb firing and rescue observation

- Added a hold-to-fire pilot button alongside flaps. Free Flight now defaults to the same mouse and keyboard gunner as Dogfight. Remote gunners retain priority. Unopposed rescues, Lagoon Circuit and Tasman have no gunfire. Custom missions with enemies keep defensive fire. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed `src/game/GameEngine.ts`, `src/input/{InputManager.ts,TouchPilot.ts,touch-pilot.css}`, `src/{startGame.ts,style.css,types.ts}`, `src/ui/{CrewLink,HudUI,LobbyUI}.ts`, `tests/{land.mjs,crewlink.py,hosted.py,pilotfire.py}`.
- Passed 97/97 tests and production build (large bundle warning). Isolated Edge hosted suite tested the unarmed rescue observer, simultaneous touch stick and Fire, replicated shots, release, and portrait flaps. Phone emulation only. The separate legacy Vite crewlink script was updated but not run. Local only.

### Codex · `5b013ae` · Co-op wingman recovery

- Downed wingmen and their stations share a six-second countdown before joining the moving formation with full hull and existing credit. A team finish during recovery updates points and standings for the whole aircraft. Reset pose interpolation across losses to avoid false collision paths. Lead losses and competitive duels still end the round. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed `src/game/{WingRecovery,Formation,GameEngine}.ts`, `src/net/MultiplayerClient.ts`, `src/types.ts`, `src/ui/{CrewLink,FlightResults,HudUI}.ts`, `tests/{conditions.mjs,standings.py}`.
- Passed 96/96 tests and production build (large bundle warning). Edge hosted suite passed. Reran the four-browser standings check after the interpolation change, including disappearance and return on the host HUD. The test supplies lethal damage, clock steps and a team victory through controlled relay packets. Local only.

### Codex · `4985b03` · Crew dogfight results

- Gunner and operations screens show the pilot's dogfight result, points and co-op standings. Camera requests and station inputs pause during the result screen and resume automatically in the next flight. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed `src/style.css`, `src/ui/{CrewLink,HudUI,FlightResults}.ts`, `src/ui/crew-link.css`, `tests/{standings,duel}.py`.
- Passed 94/94 unit tests, production build (large bundle warning) and isolated Edge hosted suite. Four browsers verified a landscape gunner and portrait controls-only wing operations station through scoring and rematch. A targeted duel rerun verified Operations received both win and loss points. Emulated mobile layouts only. Local only.

### Codex · `5b9ddee` · Co-op dogfight standings

- The host credits the aircraft that finishes a fighter and gives one assist to each other contributing aircraft. Crew share their pilot's row, AI escorts share a separate row and pilots see the totals on the HUD and results screen. Only the host starts rematches. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed `src/entities/MissionEntities.ts`, `src/game/{FlightScores,Escorts,Formation,GameEngine}.ts`, `src/{style.css,types.ts}`, `src/ui/HudUI.ts` and `tests/{conditions.mjs,hosted.py,standings.py}`.
- Passed 94/94 tests and build (large bundle warning). The isolated Edge suite used a controlled close-range wing pose and aim with normal firing, hit detection, scoreboard replication and rematch reset. Local only.

### Codex · `a635d95` · Duel outcomes and replacement pilots

- A shared collision can now destroy both aircraft and end in a draw. A departing wingman forfeits without fabricated damage. A replacement can ready up without the old round forcing them out. Loss of the referee cancels the guest round. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed `src/game/{Duel,Formation,GameEngine}.ts`, `src/types.ts`, `src/ui/HudUI.ts`, `tests/conditions.mjs` and `tests/duel.py`.
- Passed 92/92 tests and production build (large bundle warning). Edge hosted checks included both pilot departures, replacement, rematches and real shots. Collision draws tested at referee level. Local only.

### Codex · `f3c4a9d` · Adaptive crew video

- Each station acknowledges decoded images on a rendering tick. The pilot limits outstanding frames to three per viewer, or two at reduced detail. A stalled link falls back to 320×180 at up to 10 fps. Twelve consecutive fast replies restore 512×288. Older viewers retain the original stream. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed `src/graphics/{CrewCamera,FrameWindow}.ts`, `src/net/MultiplayerClient.ts`, `src/ui/CrewLink.ts`, `tests/{stations.py,mixedcrew.py,room.mjs}`.
- Passed 90/90 tests, production build (large bundle warning) and `python tests/hosted.py` in Edge including suppressed display feedback, fullscreen transfers, two-pilot duel, four-player lobby, shots and damage. Hardware phone latency remains unmeasured. Local only.

### Codex · `90d40af` · Pilot-controlled Spitfire gear

- Stalls and low passes no longer deploy the wheels. Runway and final starts have gear down. Abel Tasman and Māpua starts have gear up. The Bravo lever now selects gear position without pulsing the brakes. See [Game Feel](GAME_DESIGN.md#game-feel).
- Changed `src/entities/LandPlane.ts`, `src/game/GameEngine.ts`, `src/physics/FlightDynamics.ts`, `src/input/{InputManager,ControlBindings}.ts`, `src/{startGame,types}.ts`, `src/ui/{HudUI.ts,LobbyUI.ts,flight-settings.css}` and `tests/{controllers.mjs,land.mjs,gear.py}`.
- Passed 88/88 tests and production build (large bundle warning). Headless Edge flew the built Tasman sortie, lowered with G, raised by touch and checked portrait toolbar visibility. Controllers were simulated. Local only.

### Codex · `dbe7172` · Fullscreen crew stations

- Added fullscreen and viewport fallback, desktop mouse fire, G/O transfers and a clear camera sightline. The scheduler targets a 65 ms interval, shares matching views and drops encodes over 250 ms. See [Game design](GAME_DESIGN.md).
- Changed src/game/GameEngine.ts, src/graphics/CrewCamera.ts, src/ui/{CrewLink.ts,crew-link.css}, tests/{hosted,stations}.py.
- 85 Node tests and production build passed with the known chunk warning. Edge hosted.py passed fullscreen and three compact layouts, both duel results and four-browser co-op. Reviewed screenshots/desktop-gunner.jpg before and after fixing turret clipping. Real network latency remains unmeasured. Local only.

## 2026-12-17

### Codex · `7ec3969` · Two-pilot duels

- Added opt-in host versus wingman duels with independent crews, 0–6 hostile AI fighters, red rival markers, shared hull damage and a host rematch. Co-op remains the default. See [Game design](GAME_DESIGN.md).
- Changed src/{startGame.ts,style.css,types.ts}, src/entities/MissionEntities.ts, src/game/{Duel,Formation,GameEngine}.ts, src/ui/{CrewLink,FlightMap,HudUI,LobbyUI}.ts and tests/{conditions.mjs,duel.py,hosted.py}.
- 85 tests and build passed with existing bundle warning. Edge hosted.py verified both win directions and a rematch with controlled test poses and shot alignment, a third player joining crew, then the four-browser co-op regression. Local only.

### Codex · `fb492de` · Formation gunfire

- Lead, crew, wingman and AI shots share tracer events. The host validates standard wing turret shots and computes AI damage and kills. The shooter skips its own echo. See [Game design](GAME_DESIGN.md).
- Changed src/entities/MissionEntities.ts, src/game/{Formation,GameEngine,SharedShots}.ts and tests/{conditions.mjs,mixedcrew.py}.
- All 83 Node checks and the production build passed with the known bundle warning. Edge hosted.py passed with four local sessions, including live lead gunner and wing pilot fire events. Remote timing and competitive damage remain open. No deployment.

### Neon · Backlog & Astra Pickup Queue — Crash Destruction Physics, Bombing Strike Mode, Tasman Skydive Simulator & New Modes
- **Agent:** Neon
- **Changes:** Added five user-requested roadmap features to [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md) and [`HANDOFF.md`](./HANDOFF.md) for Astra to pick up and implement:
  1. **Destructive Crash Animations, Collision Physics & Post-Crash Fate Banner** (breakup/wreckage/fire/smoke physics for terrain, water & plane-to-plane crashes, continuing gameplay/camera briefly with a fate banner instead of abruptly ending the map).
  2. **Bombing Mechanic & Anti-Defense Strike Game Mode** (ballistic bomb-drop / bombsight targeting land-based gun batteries/defenses and ocean-based gunboats/naval targets).
  3. **Tasman / Motueka Skydive Simulator (Easter Egg & Game Mode)** (jump-out Easter egg loosely over Motueka Airport + full fly-to-altitude Skydive mode with first-person exit/freefall VFX and controllable parachute canopy, clean to split out later).
  4. **High-Fidelity Motueka / Tasman Map & Future NZ Drop Zones** (higher visual accuracy & beauty around Motueka/Tasman Bay, expanding later to **Lake Taupō** and **Wānaka / Queenstown**).
  5. **Aerial Capture the Flag / Plane Tag & Tasman Dogfight Modes** (CTF / plane-tag plus multiplayer dogfights on both Pacific and Tasman maps).
- **Files:** `FEATURES_AND_BUGS.md`, `CHANGELOG.md`, `HANDOFF.md`.

### Neon · Fly.io Production Deployment (`mayday-pacific.fly.dev`, v3)
- **Agent:** Neon
- **Changes:**
  - Deployed commit `1c3dda4` (Honeycomb Alpha/Bravo/Charlie + Xbox drivers, pre-flight Controls & Keybindings Remapper, and latest multiplayer/crew builds) to Fly.io (`fly deploy --ha=false`) keeping a single `shared-cpu-1x:512MB` Machine (`7845740ad01628` in `sin`).
  - Built and pushed 57 MB image `registry.fly.io/mayday-pacific:deployment-01MA1GPYN71JEKDDBX8DTY45P1` (release v3).
- **Verification:** `fly status` & `fly machines list` confirmed 1 Machine in `sin`; `GET https://mayday-pacific.fly.dev/health` returned `200 OK` (`{"ok":true,"protocol":1,"rooms":0,"clients":0}`); `GET https://mayday-pacific.fly.dev/` returned `200 OK` serving `/assets/index-RTaSa2uI.js`.

### Neon · Pre-Flight Controls & Keybindings Remapper + Honeycomb Pitch-to-Throttle Fix
- **Agent:** Neon
- **Changes:**
  - Fixed the root cause where a throttle quadrant (e.g., Honeycomb Bravo at gamepad index `0`) could be passed into `readGamepadPilotInput()` and route levers onto Pitch/Roll: `InputManager.ts` now rejects `throttle` / `pedals` devices from Pilot Roll/Pitch routing and redirects to the primary yoke/stick.
  - Created [`src/input/ControlBindings.ts`](./src/input/ControlBindings.ts) with `localStorage` persistence (`mayday.controlBindings.v1`), stable VID:PID `deviceKeyForGamepad`, live reload events, and switch-safe axis/button capture (`snapshotGamepadState`, `detectMovedAxis`, `detectNewButtonPress` ignoring already-held Honeycomb latching switches).
  - Updated [`src/input/InputManager.ts`](./src/input/InputManager.ts) to support custom remapping of all keyboard flight/crew keys, analog flight axes (Roll, Pitch, Yaw, Throttle 1/2, Flaps Lever, Left/Right Toe Brakes with Invert + Deadzone + Expo), and controller buttons across Honeycomb Alpha/Bravo/Charlie, Xbox, Logitech E3D, and any connected USB controller.
  - Created [`src/ui/ControlRemapper.ts`](./src/ui/ControlRemapper.ts) + [`src/ui/control-remapper.css`](./src/ui/control-remapper.css) and wired **Controls & Keybinds** (`#btn-controls`) on the Dispatch screen and **Remap Keys, Axes & Buttons** (`#btn-lobby-remap`) inside Custom Mission in [`src/ui/LobbyUI.ts`](./src/ui/LobbyUI.ts), complete with a live USB hardware monitor.
  - Expanded [`tests/controllers.mjs`](./tests/controllers.mjs) with regression tests for Bravo-at-index-0 pitch/roll isolation, persistence/capture, and custom axis/key/button overrides.
- **Files:** `src/input/ControlBindings.ts`, `src/input/InputManager.ts`, `src/ui/ControlRemapper.ts`, `src/ui/control-remapper.css`, `src/ui/LobbyUI.ts`, `tests/controllers.mjs`, `FEATURES_AND_BUGS.md`, `CHANGELOG.md`, `HANDOFF.md`.
- **Verification:** `npm test` (82/82 passing), `npm run build` (`tsc && vite build`, 0 errors).

### Neon · USB Flight Hardware & Xbox Controller Auto-Detection Driver Suite (Honeycomb Alpha / Bravo / Charlie)
- **Agent:** Neon
- **Changes:**
  - Read exact Windows USB HID descriptors for the plugged-in **Honeycomb Alpha Flight Controls** (`VID_294B:PID_1900`, 2 axes + POV hat + 35 buttons), **Honeycomb Bravo Throttle Quadrant** (`VID_294B:PID_1901`, 6 axes + 48 buttons), and **Honeycomb Charlie Rudder Pedals** (`VID_294B:PID_1903`, 3 axes).
  - Created modular [`src/input/ControllerDrivers.ts`](./src/input/ControllerDrivers.ts) with VID/PID + name auto-detection for Honeycomb Alpha/Bravo/Charlie, Xbox/PlayStation standard gamepads, Logitech Extreme 3D Pro, Thrustmaster (T.16000M, TWCS, TFRP, T.Flight/Warthog HOTAS), Saitek/Logitech Pro Flight (Yoke, Quadrant, Pedals, X52/X56), VKB (Gladiator, T-Rudder), and CH Products.
  - Updated [`src/input/Devices.ts`](./src/input/Devices.ts) (`isStandard` excludes flight hardware; added `connectedDrivers()`) and [`src/input/InputManager.ts`](./src/input/InputManager.ts) to fuse Alpha yoke + Bravo twin-lever thrust/differential yaw/flaps/trim wheel/gear + Charlie rudder & auto-calibrating toe brakes (`+1`/`-1`/`0` resting polarities) + Xbox standard controls (`X` fire, `A` ground/winch, `B` assist, `Y` camera, `RT/LT` throttle, `LB/RB` + right stick rudder, `D-Pad` flaps/trim).
  - Updated [`src/ui/LobbyUI.ts`](./src/ui/LobbyUI.ts) and [`src/types.ts`](./src/types.ts) so Pilot seat auto-assigns only to primary sticks/yokes (never throttles/pedals) and displays multi-device rig telemetry (`HONEYCOMB RIG READY (ALPHA + BRAVO + CHARLIE)`).
  - Added [`tests/controllers.mjs`](./tests/controllers.mjs) covering hardware auto-detection, `[Bravo, Alpha, Charlie]` Windows enumeration fusion, multi-polarity toe-brake calibration, and Xbox controls.
  - **Next Handoff Note (Astra):** Next session will push the integrated multiplayer + hardware build to **Fly.io** (`mayday-pacific.fly.dev`) for live online hosting.
- **Files:** `src/input/ControllerDrivers.ts`, `src/input/Devices.ts`, `src/input/InputManager.ts`, `src/ui/LobbyUI.ts`, `src/types.ts`, `tests/controllers.mjs`, `package.json`, `FEATURES_AND_BUGS.md`, `CHANGELOG.md`, `HANDOFF.md`.
- **Verification:** `npm test` (79/79 passing), `npm run build` (`tsc && vite build`, 0 errors).

### Codex · `f9f7f9b` · Ready lobby and shared flight start

- Added five-digit codes, a named roster, readiness checks, automatic Pacific Free Flight and Dogfight starts and one to six selectable enemy fighters. See [Game design](GAME_DESIGN.md).
- Changed server/relay.mjs, src/net/{MultiplayerClient,MultiplayerProtocol}.ts, src/startGame.ts, src/ui/{CrewLink,LobbyUI}.ts, src/ui/crew-link.css and tests/{crewlink,mixedcrew}.py.
- 82 tests and build passed with existing chunk warning. Edge hosted.py passed with four browsers including a blocked start and automatic launch. lan.py passed QR, manual joining and Tasman. Local only.

### Codex · `2683147` · Crew camera shortcuts

- Added Xbox shoulder-button view selection and left-stick centring in src/ui/CrewLink.ts and crew-link.css. Extended tests/mixedcrew.py. See [Game design](GAME_DESIGN.md).
- 82 tests, build and local hosted.py passed with a simulated gamepad. Physical pairing remains unverified.

### Codex · `6edfc76` · Crew reconnect

- Restored aircraft, role and view on manual retry in src/ui/CrewLink.ts. See [Game design](GAME_DESIGN.md). Extended tests/mixedcrew.py with a wingman operations reconnect.
- Production build passed with existing chunk warning. 79 tests passed including four concurrent controller tests. Four local Edge sessions passed tests/hosted.py. No deployment.

### Codex · `e78888b` · Independent live crew stations

- Host in the current tab. Join another pilot on the lead or a wing aircraft, change camera and aim independently, or launch a personal aircraft from a phone. Pilots can assign AI independently for vacant seats. See [Game design](GAME_DESIGN.md).
- Changed server/relay.mjs, src/{main,game/GameEngine,graphics/CrewCamera,net/MultiplayerClient,net/MultiplayerProtocol,ui/CrewLink,ui/FlightSettings}.ts, src/ui/crew-link.css, tests/{crewlink,lan,mixedcrew}.py and tests/room.mjs.
- Production build passed with existing bundle warning. 75 Node tests passed. Edge passed hosted.py, lan.py, controls.py and mixedcrew.py against Fly. The landscape capture confirmed the full view and fire button fit. Hardware pairing and sustained mobile video performance remain unverified.

### Codex · `4b0846d` · Fly.io and Windows launcher

- Deployed the Docker build at https://mayday-pacific.fly.dev/ on one idle-stopping Singapore Machine. Fly rejected Sydney placement. The Windows launcher reuses the running local game. See [Game design](GAME_DESIGN.md).
- Changed fly.toml, Start Local Game.bat, server/lan.mjs and tests/mixedcrew.py. Both launcher paths, production build, 74 Node tests, Fly health and four-browser HTTPS/WSS passed. The crossing fixture now sweeps a range of network delays.

### Codex · `be0bd1a` · Shared dogfight threats

- Live human wingmen now compete with escorts for enemy attention even with zero AI companions. The host sends individual hit events tied to the current sortie. Damaged wingmen trail smoke. See [Game design](GAME_DESIGN.md).
- Changed src/game/{Escorts,Formation,GameEngine}.ts, tests/conditions.mjs and tests/mixedcrew.py.
- 74 Node tests and production build passed with the existing chunk warning. Unit checks cover targeting, first contact and removal. Four Edge sessions on LAN and hosted loopback passed with injected damage events after restart. The LAN run also verified the damage amount excluded stale events. Enemy tracers still render on the lead only.

### Codex · `0ccb2a4` · Crew room locks

- Hosts can close and reopen admission while current players keep their seats. Hosted connections cannot list rooms. Added a 128-client ceiling and eight joins per socket per 30 seconds. See [Game design](GAME_DESIGN.md).
- Changed package.json, server/relay.mjs, src/net/{MultiplayerClient,MultiplayerProtocol}.ts, src/ui/CrewLink.ts, tests/mixedcrew.py and tests/room.mjs.
- 72 Node tests and production build passed with existing chunk warning. Four Edge sessions passed locked refusal, retry and flight checks on hosted loopback and LAN. No external deployment.

### Codex · `29bc77d` · Single-port hosting preview

- Added a combined game and relay listener, compressed build assets and same-origin QR invitations. LAN mode remains separate. See [Game design](GAME_DESIGN.md).
- Changed Dockerfile, .dockerignore, package.json, server/{hosted,relay}.mjs, src/net/MultiplayerProtocol.ts, src/ui/CrewLink.ts and tests/{hosted,mixedcrew}.py. README covers setup.
- All 71 tests and production build passed with the existing large chunk warning. Four Edge sessions passed on both hosted loopback and LAN launchers. Hosted routing and origin checks passed. Docker unavailable locally. No public deployment or external HTTPS test.

### Codex · `4ebb7f0` · Friendly aircraft contacts

- The lead checks swept hull, wing and tail boxes for formation aircraft and sends targeted damage events. Sustained overlaps register once. Poses older than half a second drop out. See [Game design](GAME_DESIGN.md).
- Changed src/game/{Formation,FriendlyContacts,GameEngine}.ts, src/net/MultiplayerClient.ts, tests/conditions.mjs and tests/mixedcrew.py.
- All 71 Node tests and production build passed with the existing chunk warning. Edge mixedcrew.py passed with four browsers and a simulated collision after a host restart. Both pilots took damage.

### Codex · `372a765` · AI escort damage

- Island Fury opponents can pursue nearby AI escorts. Damaged allies trail smoke and turn amber on the chart at 50% health. At 30% they break off and follow the lead. The host shares surviving escorts and their health. See [Game design](GAME_DESIGN.md).
- Changed src/entities/MissionEntities.ts, src/game/{Escorts,Formation,GameEngine}.ts, src/types.ts, src/ui/FlightMap.ts, tests/conditions.mjs and tests/mixedcrew.py.
- Production build and 69 tests passed. Unit coverage includes a near miss, swept hit, disengagement and one-time loss. Four Edge sessions confirmed shared health data on join and reset on restart. Physical contact between allied planes remains open.

### Codex · `3ad4339` · Late joins and shared restarts

- Pacific Free Flight and Dogfight wingmen spawn behind the moving lead, with altitude checks along the approach and clearance from nearby allies. Same-mode host retries reset wingmen and clear stale aircraft interpolation. See [Game design](GAME_DESIGN.md).
- Changed src/game/{Formation,GameEngine,JoinPosition}.ts, src/net/{MultiplayerClient,MultiplayerProtocol}.ts, tests/conditions.mjs and tests/mixedcrew.py.
- Production build and 68 Node tests passed. Four Edge sessions verified first wingman position after a delayed join, host restart with a new flight ID and changed allied count, shared weather, pause, phone traffic filtering and departure. Extended background suspension remains untested.

### Codex · `44a7135` · Formation weather and clock

- Pacific Dogfight and Free Flight share the lead's weather sample, hour, wind, turbulence and wave timing. Wingman settings show current shared conditions and keep graphics and controls local. See [Game design](GAME_DESIGN.md).
- Changed src/game/{Formation,GameEngine}.ts, src/physics/WeatherSystem.ts, src/startGame.ts, src/ui/FlightSettings.ts, src/world/PacificWorld.ts, tests/conditions.mjs and tests/mixedcrew.py.
- All 67 Node tests and production build passed with the existing bundle warning. Four Edge sessions verified a midnight storm with calm air on join, then a live switch to clear weather and 50 kt wind, plus pause and resume. Individual rain particles and cloud drift remain local.

### Codex · `5c71910` · Shared flight pause and mobile resume

- Wingmen hold when the lead pauses, flight types differ or the shared flight stops updating. Resume flight works from the dispatch menu on touchscreens. See [Game design](GAME_DESIGN.md).
- Changed src/game/{GameEngine,FormationHold}.ts, src/startGame.ts, src/style.css, src/ui/LobbyUI.ts, tests/conditions.mjs and tests/mixedcrew.py.
- Verified 66 passing Node tests, production build with the existing bundle warning and four Edge sessions. The wingman altitude held steady during pause and allied aircraft returned on resume.

### Codex · `fac4409` · Mobile browser bars

- Aligned the camera, HUD and rendering area to the visual viewport, including offset and rotation changes. Short touch landscape layouts cap HUD zoom at 100% to keep controls visible. See [Game design](GAME_DESIGN.md).
- Changed index.html, src/style.css, src/game/GameEngine.ts, src/input/{InputManager.ts,touch-pilot.css}, src/ui/{Viewport.ts,FlightSettings.ts,flight-settings.css} and tests/viewport.py.
- Production build and 65 Node tests passed. Edge passed viewport.py, controls.py and mobile.py. Six simulated viewport states covered visible bars, collapsed bars, offsets, rotation, HUD scaling and a left map. Physical Android Brave remains unverified.

### Codex · `95dd916` · Controller detection and portrait views

- Saved pilot and camera choices, automatic Xbox input, live settings, disconnection fallback, crew gamepad support and mobile flap control. Portrait cameras and HUD now preserve wing clearance and readable instrumentation. See [Game design](GAME_DESIGN.md).
- Changed src/game/GameEngine.ts, graphics/CameraRig.ts, input/{Devices,InputManager,TouchPilot,touch-pilot.css}, startGame.ts, types.ts, ui/{CrewLink,FlightSettings,HudUI,LobbyUI,flight-settings.css} and tests/controls.py.
- 65 Node tests and production build passed. Edge controls.py passed with a simulated standard Xbox pad, including camera persistence, trigger input, touch fallback and portrait overlap assertions. mobile.py and lan.py passed during integration. Physical Bluetooth testing remains open.

### Codex · `12bf9c2` · Mobile rendering and mixed crews

- Touch devices default to Mobile. Choose a render scale, shadows and effects independently. The adaptive frame budget affects the scene while the HUD retains CSS resolution. A two-thumb interface supports piloting. Phone controllers skip the 3D module and formation traffic.
- Wingmen share Pacific Free Flight or Dogfight with pilot and phone crew. The lead owns enemy poses and team score. Select zero to three friendly AI aircraft. See [Game design](GAME_DESIGN.md) for animation, controls and performance.
- Files include server/relay.mjs, src/startGame.ts, style.css, types.ts, entities/{FormationPlane,MissionEntities}, game/{Escorts,Formation,GameEngine}, graphics/{FrameBudget,Graphics}, input/TouchPilot and CSS, ui/{CrewLink,FlightMap,FlightSettings,HudUI,LobbyUI}, crew and settings CSS, tests/{conditions.mjs,mixedcrew.py,mobile.py}.
- `npm test` passed 65/65. Production build passed with a large game chunk warning. Edge tests passed for mixedcrew, mobile and LAN. Confirmed instruments without 3D messages on both controller sessions. Mobile emulation exercised 3× density, portrait/landscape, settings persistence, reduced power and stick input. The observed FPS sample is not a sustained hardware benchmark.


### Codex · `6dfda84` · QR crew sessions, flight parity and Tasman contacts

- The LAN launcher starts both processes. A dedicated host tab displays QR invites, room roles and relay latency.
- Circuit enters clean at Free Flight speed. Takeoff shaping ends when the player releases or manoeuvres. Chase stays centred through rolls. Each Tasman hangar, tree, mast and building has its own collision bounds.
- [Game design](GAME_DESIGN.md) records vertex wind, ground cover, adaptive rendering, camera and flight changes.
- Files include package manifests, server/lan.mjs, src/startGame.ts, game/GameEngine, graphics/CameraRig and FrameBudget, physics/FlightDynamics, ui/CrewLink and its CSS, FlightSettings, world/PacificWorld, Tasman and SceneryContacts, tests/browser.py, conditions.mjs, crewlink.py, land.mjs and lan.py.
- Verification passed for 63 Node tests and production build. Edge passed browser.py, tasman.py and lan.py including QR image decoding, independent touch contexts, selection of Kaiteriteri, storms, rescue pickup and first gate. Physical phones and sustained 60 FPS remain unverified. Vite warns about the 895 kB game chunk.


### Game Design Prompt Checklist (`GAME_DESIGN.md`) & Multi-Agent Discovery Wiring
- **Agent:** Neon
- **Changes:**
  - Installed the full 17-category, 345-item [`GAME_DESIGN.md`](./GAME_DESIGN.md) visual, audio, animation, VFX/physics, game-feel, world-building, and performance prompt checklist (with 28 already-implemented core rendering, weather, ocean, flight-physics, camera-feel, and procedural-audio items ticked off against commits `8dccca0`, `3f601e4`, and `0102942`).
  - Added [`CLAUDE.md`](./CLAUDE.md) and wired [`GAME_DESIGN.md`](./GAME_DESIGN.md) discovery into [`AGENTS.md`](./AGENTS.md), [`CHANGELOG.md`](./CHANGELOG.md), [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md), [`HANDOFF.md`](./HANDOFF.md), and [`README.md`](./README.md).
- **Files:** `GAME_DESIGN.md`, `CLAUDE.md`, `AGENTS.md`, `CHANGELOG.md`, `FEATURES_AND_BUGS.md`, `HANDOFF.md`, `README.md`.
- **Verification:** Verified `GAME_DESIGN.md` contains all 17 categories (18 `##` headings), 345 checklist items (28 implemented ticked), and 0 remaining template placeholders.

### Backlog & Handoff Ledger Update
- **Agent:** Neon
- **Changes:** Added three user-requested priorities to [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md): (1) unified Free-Flight 6-DOF physics & unrestricted aerobatics across Dogfight, Circuit, Tasman, and Rescue with per-aircraft handling, (2) scannable QR code join URL + dedicated browser-tab Crew Host session, and (3) expanded multi-player Dogfight + friendly AI wingmen. Also recorded unlogged commit `0102942` below and refreshed [`HANDOFF.md`](./HANDOFF.md).
- **Files:** `FEATURES_AND_BUGS.md`, `CHANGELOG.md`, `HANDOFF.md`.

---

## 2026-12-16

### Tasman Bay (NZMK), Three Flyable Aircraft, Weather/Time Settings, Flight Map & Shared LAN Crew Link (`0102942`)
- **Agent:** Human / Astra
- **Changes:**
  - Added Tasman Bay (NZMK) scenery with Mapzen terrain mesh (`src/world/Tasman.ts`, `public/tasman.bin`, `src/world/landmarks.ts`) and runway/hangar/airborne spawns.
  - Added Cessna 172 and Spitfire (`src/entities/LandPlane.ts`) alongside the PBY Catalina, with per-aircraft profiles (`landStats`) and ground/runway taxi, steering, and wheel braking in `FlightDynamics.ts`.
  - Added live weather/time settings (`src/ui/FlightSettings.ts`), interactive flight map (`src/ui/FlightMap.ts`), and shared LAN Crew Link dialog + preview/relay launcher (`src/ui/CrewLink.ts`, `server/lan.mjs`), plus regression tests (`tests/land.mjs`, `tests/conditions.mjs`).
- **Files:** `src/world/Tasman.ts`, `src/world/landmarks.ts`, `public/tasman.bin`, `src/entities/LandPlane.ts`, `src/physics/FlightDynamics.ts`, `src/physics/WeatherSystem.ts`, `src/game/GameEngine.ts`, `src/ui/CrewLink.ts`, `src/ui/FlightMap.ts`, `src/ui/FlightSettings.ts`, `server/lan.mjs`, `tests/land.mjs`, `tests/conditions.mjs`.
- **Verification:** `npm test` (50/50 passing).

### Multi-Agent Handoff Ledger & Orchestration Protocol
- **Agent:** Neon
- **Changes:** Added central [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md), [`CHANGELOG.md`](./CHANGELOG.md), and [`AGENTS.md`](./AGENTS.md) with mandatory tick-off/strikethrough rules so Astra and Neon can hand off features and bug fixes cleanly across platforms.
- **Files:** `FEATURES_AND_BUGS.md`, `CHANGELOG.md`, `AGENTS.md`, `README.md`.

### True Unassisted 6-DOF Roll, Pitch, Stall & Dive Physics (`68e7155`)
- **Agent:** Neon
- **Changes:**
  - Disabled auto-enabled Flight Assist (`approachAssist = false`) on Rescue Run and Lagoon Circuit so all sorties launch in true manual 6-DOF control (Flight Assist remains opt-in via `B` or Joystick Btn 5).
  - Removed the cruise-speed clean-wing accelerated-stall cancellation in `FlightDynamics.ts` and tightened rudder-assist override (`> 0.08` stick input immediately disables rudder-bank linkage).
  - Holding full roll now continues past 360° into a true descending corkscrew spiral; pulling full aft stick at cruise speed genuinely stalls the wing; pushing full forward dives cleanly through vertical.
  - Added regression tests for continuous multi-roll corkscrew spirals and cruise-speed full-pull stalls.
- **Files:** `src/physics/FlightDynamics.ts`, `src/input/InputManager.ts`, `src/game/GameEngine.ts`, `src/ui/LobbyUI.ts`, `flight-test.mjs`.
- **Verification:** `npm test` (31/31 passing), `npm run build` (0 errors).

### Plug-and-Play Logitech Extreme 3D Pro USB Joystick Support & Latest Sortie Sync (`3f601e4`)
- **Agent:** Neon
- **Changes:**
  - Added native **Logitech Extreme 3D Pro** (`VID_046D&PID_C215`) support with Windows Chromium 10-axis DirectInput mapping (`axes[0]` Roll, `axes[1]` Pitch, `axes[5]` Twist Rudder, `axes[6]` Throttle Slider, `axes[9]` 8-way POV Hat) plus 4-axis fallback.
  - Auto-assigned detected USB flight sticks to Pilot with seamless hybrid keyboard/stick control, trigger fire, thumb winch/defuse, stick flaps/assist/camera buttons, POV hat trim & FPV free-look, and live Dispatch axis telemetry.
  - Synced local Lagoon Circuit, Airframe Contacts, Dispatch modes, and 29 flight/circuit/AI tests to `Catalina-Rescue`, and ignored temporary `screenshots/`.
- **Files:** `src/input/InputManager.ts`, `src/ui/LobbyUI.ts`, `src/game/GameEngine.ts`, `src/game/LagoonCircuit.ts`, `src/physics/AirframeContacts.ts`, `tests/`, `README.md`, `.gitignore`.
- **Verification:** Live browser check confirmed real hardware axis/throttle telemetry & zero console errors; `npm test` (29/29 passing); `npm run build` (0 errors).

---

## 2026-12-13

### AAA 9-Specialist Swarm Overhaul (`8dccca0`)
- **Agent:** Neon (Swarm Coordinator + 9 specialist workers)
- **Changes:**
  - Built 6-DOF IL-2 Sturmovik quaternion flight dynamics (`FlightDynamics.ts`) & dynamic Pacific weather (`WeatherSystem.ts`).
  - Created 2048×2048 weathered PBR Catalina textures (`CatalinaTextures.ts`), moving control surfaces, amphibious wheel wells, high-G wingtip vortices, and 12-dial + live green radar CRT FPV cockpit (`Catalina.ts`).
  - Upgraded Pacific ocean shader with 6-wave swells, shallow turquoise island lagoons, breaking surf, volumetric cumulus sky + god-rays, coastal boulders, valley mist, 6-frond palms, and squall rain (`PacificWorld.ts`, `EnvironmentTextures.ts`).
  - Added 4-station `CameraRig.ts`, `PostFX.ts`, `EnemyTacticsAI.ts`, `RescueWinchSystem.ts`, `SeaMineDefusal.ts`, `CoopCrewSystem.ts`, `MissionDirector.ts`, Image-1 compass-tape `HudUI.ts`, procedural `SoundEngine.ts`, and LAN WebSocket relay (`server/relay.mjs`, `src/net/`).
- **Verification:** `npm run build` (0 errors), browser QA verified zero console/WebGL errors.

---

## 2026-12-12

### Initial Playable Prototype — MAYDAY: PACIFIC (`62396c9`)
- **Agent:** Neon
- **Changes:** Scaffolded Vite + TypeScript + Three.js 60 FPS flying-boat co-op prototype with AoE2-style 3-seat Crew Lobby, AI backfill, PBY Catalina exterior/FPV, rescue rafts, sea mines, enemy patrol fighters/gunboats, marine radar HUD, and concept art renders (`concepts/`).
