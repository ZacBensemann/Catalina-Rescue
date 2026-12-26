# Quick Agent Handoff — MAYDAY: PACIFIC (`Catalina-Rescue`)

[Ranked development roadmap](ROADMAP.md) · Playable goals, immersion, advanced controls and hardware performance targets.

**Last Updated:** 2026-12-27 · **Last Agent:** Codex · **Repo:** `https://github.com/ZacBensemann/Catalina-Rescue` (`main`)

> **Controller support in v60:** Added **Thrustmaster TCA Sidestick Airbus (`044f:0405`, `T.A320 Pilot`)** driver, declarative `ControllerDriverSpec` registry + unlisted-joystick auto-detection + `tools/inspect-usb-controllers.ps1`, sister TCA/Turtle Beach/WinWing/Virpil profiles, and seamless dual-stick active switching (`src/input/ControllerDrivers.ts`, `src/input/InputManager.ts`, `tests/controllers.mjs`). Verified 51/51 targeted controller/input tests (including `menu-gate.mjs`) and `npm run build` (0 errors). Pairs with Astra's `JoystickMonitor.ts` visual I/O feedback work.

## Resume prompt for a new chat

Solo Play → Flight school & contracts → Skydive. Pick Wānaka or Motueka. Fly the climb or choose Short final at 780 m AGL. Hold course until the cue around 320 m out. Tap Jump or use the fire binding, release, then open manually or let the reserve open at 240 m AGL. Steer toward the centre and flare in the last 12 m. For a jump in solo Free Flight, enter a 1.6 km radius of the field at or above 600 m AGL. Wind changes the ground track and may require circling back. Multiplayer jumps remain open.

Run `python tests/hosted.py --only wanaka_preview wanaka_jump wanaka_climb wanaka_jump_touch wanaka_free_jump` after a public build. The preview switches fields on desktop and landscape touch. The short final captures a neutral landing. Use `python tests/wanaka_jump.py --live` for a solo production check. Wānaka's target is clear of both runways on the northeast grass at local (110, 71, −80). Keep Hāwea water at local y=65, separate from dry ground at the same elevation.

Solo Play or Multiplayer → Free-for-all, Team battle or Air Tag → Wānaka · NZWF. Arena spawns are centred over Glendhu Bay. Air Tag uses a separate two-kilometre radius circle. Both local and relay referees read server/wanaka-grid.mjs and the same 80 m raster. Afloat rescues retain the existing y=0 raft signal and the renderer samples the surface. Hāwea repair and flood rules use an offset of 65 m. Refresh older clients before joining these modes.

Check with `python tests/hosted.py --only wanaka_solo wanaka_battle wanaka_tag mode_library` on a public build. Set `$env:WANAKA_FFA='1'` before wanaka_battle for two Edge pilots plus 14 bots. A two-second sample on each of the local and Fly relays measured 59.9 FPS (16.8 ms p95) for the foreground 1440×900 guest. Capture timing varies. Physical phone and sustained mixed-network load remain open.

Multiplayer → Free flight · Wānaka. Pick a plane and start as host. Guests can join a private or public flight and take Wingman to fly their own plane of that type. Older clients should refresh and rejoin. NZWF queues 16 aircraft at 28 m intervals. A navigator on Ops can choose any of nine destinations on the assigned aircraft. On both alpine Free Flight maps, Ops opens a terrain chart by default, with camera views available through the selector. Chart mode stops camera streaming and reuses the pilot terrain loader locally. Mountain Rescue retains its own objective view.

Reproduce using a public build and `python tests/hosted.py --only wanaka_late wanaka_public wanaka_ops queenstown_ops wanaka_switch`. The last scenario checks a switch to Queenstown during a delayed Wānaka download. The Ops route uses two C172s and a third client with emulated touch at 915×412. Host timing and aircraft separation vary with loading speed. Use `python tests/queenstown_crew.py --wanaka --ops --live` for a flight with two pilots and a navigator on the production relay.

Solo Play → Free flight · Wānaka. NZWF offers runway, engine off and final approach, plus Glendhu Bay, Roys Peak and Lake Hāwea. Use T or touch NAV for nine destinations. Local heights are relative to Wānaka, 277 m ASL. Hāwea is a separate water surface 65 m higher. The grid stores its lake mask separately from dry land at the same elevation. NZWF's runway is at local y=71. The airfield, terrain, shoreline and visual approach cues are game adaptations.

Use a public build and `python tests/hosted.py --only wanaka wanaka_fpv wanaka_touch wanaka_cold wanaka_perf` to repeat the gallery. C172 at 14:00, flight timing may vary. The Hāwea two-second rAF sample on the local AMD laptop averaged 59.9 FPS at 1600×900 with a 16.8 ms 95th percentile. A physical phone remains untested. Run `python tests/queenstown.py --wanaka --only hawea --live --fps` to sample the public version.

Solo Play or Multiplayer → Mountain Rescue. All three routes offer ridge search or final approach. Stay 70–460 m above the ridge site and within 400 m for two continuous seconds. Descend over Lake Wakatipu, land and slow below 13 kt within 75 m of the raft for four seconds. Select Approach assist after the search for optional automatic descent and taxi. The shared host owns the six-minute clock and per-pilot holds. Different pilots can complete the two stages.

Run `python tests/hosted.py --only alpine_preview queenstown_mission` for all six starts at 915×412 and a two-browser ridge pass. Use `--only alpine_full` for the four-minute emulated phone run from Queenstown Hill. Use `--only alpine_pair_final` to fly two Catalinas through the landing, pickup and debrief. tests/queenstown-guided.mjs checks all routes in the physics simulator. Capture timing varies, particularly during the transfer to the raft.

Multiplayer → Free flight · Queenstown. Pick the aircraft type and one of five departures. The host launches while ready wingmen fly separate, non-contact planes. Run `python tests/hosted.py --only queenstown_late queenstown_ops queenstown_public queenstown_touch` against a fresh public build. The first test captures two C172s over the lake, then a third pilot joining a cold Catalina line. The second uses a touch Ops station to set Lake Wakatipu on the lead. The public directory test requires loopback. Tap the chart bearing strip to cycle pilots or hide it. Expand the chart to use it on narrow screens. NAV shares the movable MARK slot on both NZ maps. Older clients need a refresh before shared Queenstown Free Flight.

Queenstown supports Free-for-all, Team battle and Air Tag in solo and online play. Run `python tests/hosted.py --only queenstown_battle queenstown_tag queenstown_solo` for the two-browser rematch and touch checks. Set `$env:QUEENSTOWN_FFA='1'` for the 14-bot variant of queenstown_battle, then clear it before the team run. Use `$env:ARENA_MAP='queenstown'` with tests/arena_frames.py for the local cockpit benchmark. Game captures on the shared map are taken after the HUD and scoreboard appear. Aircraft and timing can vary. Older clients must refresh before this region starts.

Queenstown also has five solo Free Flight starts. Run `python tests/hosted.py --only queenstown queenstown_touch queenstown_fpv queenstown_cold` after building. To measure Edge rAF on final, set `$env:GALLERY_FRAMES='1'` and `$env:GALLERY_QUEENSTOWN='1'` and run `python tests/hosted.py --only tasman_gallery`. The gallery pairs the first playable local pass and the revised detail pass, both at 14:00 from the same starts. Time to the HUD and scenery timing can vary. Local water is y=0, with a 310 m offset in ASL readouts. Airfield ground is y=47. Use the region-specific coast mask. The relay now shares the elevation grid.

Pilot logbook → Service medals. Run `python tests/service_medals.py` against local Vite for seeded career screenshots, and `python tests/hosted.py --only deck_landing pilot_log career_debrief profiles profile_transfer` for public-build checks. `python tests/deck_landing.py --live` uses a fresh solo browser on Fly. Counts start with v108 flights. No historical flight telemetry is inferred.

Operation Blackout is in Solo Play and Multiplayer. For the two-pilot run, use `python tests/blackout_pair.py` with a local Vite client and private relay started by the script. For desktop and emulated touch run `python tests/hosted.py --only blackout_solo blackout_touch` after building. `python tests/blackout_depot.py` uses a fixed in-game inspection camera, HUD drops and scripted follow-up scans, casualties and returns. The remaining check is low approach and reconnect play on separate physical devices.

Run `python tests/hosted.py --only tasman_battle tasman_tag tasman_solo`. Motueka uses the existing arena rules with `tasmanArena:true` and a lagoon compatibility field. Keep the terrain file available to both the relay and browser. The Tasman free-flight simulator uses its own control loop.

Compare the Motueka town, orchards, NZMK runway and Abel Tasman coast in the visual history. Capture with `python tests/hosted.py --only tasman_gallery skydive` and a unique `GALLERY_LABEL`. The town shot is skydive-desktop-climb.jpg. Set `GALLERY_FRAMES=1` for the isolated 600-frame approach benchmark with tasman_gallery alone.

Run `python tests/hosted.py --only skydive skydive_touch skydive_free` for manual opening, mobile landing and the optional Tasman jump. Test the simulation with `node --test tests/skydive.mjs`.

Test with `python tests/hosted.py --only tasman_pair tasman_cover tasman_bail tasman_crew`. Set `TASMAN_PAIR_BAIL=1` for the two-pilot parachute variant. Run `python tests/hosted.py --only tasman_approach tasman_three` for the assisted glide and mixed taxi/airborne starts. Set `LOADOUT_DELAY=1` for 250 ms inbound delay in tasman_three.

Run `python tests/hosted.py --only removal_lobby removal_arena crew_scroll` to check reports, host controls and mid-flight removal. An unlocked room permits manual rejoining.

Test public discovery with `python tests/hosted.py --only public_flights public_arena` and `python tests/public_component.py`. Live rooms are private by default. Direct invites keep working after unlisting.

Test arena sinking and keyboard SOS with `python tests/hosted.py --only sunk_pair rescue_pair`. The fixture scripts poses and shot direction. For repeated host migration run `node --test tests/host-churn.mjs`.

Test Catalina damage control (`e1fa4f9`) with `python tests/hosted.py --only flood_outcomes flood_pair flood_drill`. See ROADMAP.md for the water start and Ops procedure.

Test Carrier qualification (90d65cf) and Pacific Strike (a5f7f3e) with `python tests/hosted.py --only deck_landing deck_check naval_sight naval_pair`. Check the low flight passes the tender and that Ops sees the pilot switch back to bombs.

Test Guardian Angel (`4822a5f`) with `python tests/hosted.py --only rescue_pair nearby_voice` and `node tests/full-room-soak.mjs 1 --packed`. See ROADMAP.md for flight instructions.

Fly v76 introduced `2fb063e`. Try Solo Play → Relief operations → Fireline. A failed fire sends the crew to deliver cargo. Exiting before the outcome preserves the current flight. Run `python tests/hosted.py --only operations forces mode_library controller_chords` on the public build.

### Gameplay evolution

Open [VISUAL_HISTORY.html](VISUAL_HISTORY.html) locally. This portable archive stays out of Git and the production image. It contains 65 milestones across 116 views with 207 captures. After the skill writer appends a milestone, run `node tools/history-viewer.mjs` once and recheck the file with `record.mjs --check`. The navigation controls are local to this viewer. Use Latest for Wānaka landing and append #wexit, #wfall, #wcanopy, #wjumpmobile, #wjumpmenu, #wffa, #wteam, #wtag, #wops, #mountain or #blackoutdepot to the local URL for a direct link. Select Fuel depot for the Blackout before and after view. Blackout approach and Touch bomb run show the two-player Rift Valley run and the touch HUD. Canyon Racing and Race results show a paired reverse race. Reproduce with `$env:CANYON_FINISH='1'`, `$env:CANYON_DELAY_MS='180'`, then `python tests/canyon_pair.py`. Without those variables the same check exercises an early return to the lobby. Race setup, Ghost flight, Arch review and Touch replay show the solo Canyon Run trials. Select Rift Valley arches for the canyon update or Palm grove for identical camera positions before and after model loading. The first two are replays of 62396c9 and 8dccca0 at 1440×900, 2 s after the untouched default rescue HUD appeared, without a fixed seed. Legacy stages use local file modification dates, with timing and camera differences noted. Compare Island Fury reef or Deck approach for paired views. Naval sight compares two different approaches within one build.

For future visible changes use the vis-dev-hist skill. With a local build running, set `$env:GAME_URL='http://127.0.0.1:4187'` to the actual local origin and run `python tests/history_capture.py`. The baseline is Rescue, seed 4711, 1440×900, chase camera and two seconds after ignition. Inspect the new folder in screenshots. Append only verified milestones with stable scene IDs (rescue, menu, cockpit, circuit, touch, fighter, reef, carrier, bailout, disaster, weather, gates, contracts, raft, formation) using the skill writer and run its --check. Preserve the original HTML and check the slider offline.

Fly v75 introduced Forces of Nature (`d152b9b`). Use `VITE_PUBLIC_BUILD=true` for the build and serve it with `npm start`. Test Solo Play → Forces of Nature, Multiplayer → Forces of Nature, and Settings → Pilot → Touch layout. Run `python tests/hosted.py --only forces nature_pair touch_layout mode_library` and `python tests/nature_rescue.py` for two-client completion checks. Physical device and full room trials are pending.

Earlier v74 added Solo Play → Volcanic Evacuation. Verified Heavy lift on Coral Crown, pause and return to Solo Play on Fly. Run `python tests/hosted.py --only volcano mode_library menu_landing` against a fresh public build. Run `python tests/volcano_flow.py` for outcomes and `python tests/volcano_pilot.py` for a real-time flight. The latter two launch their own local server. Set EVAC_MAP=coral, EVAC_SEED=23 and EVAC_INCIDENT="Heavy lift" for a full 18-passenger flight. No Fly settings or room protocol changes.

Previous v73 passed two-pilot roster, two arena returns, Free Flight, co-op and independent guest exit. Run tests/hosted.py --only return_lobby online_kit voice. Host End match for all preserves the lobby. Quick Play keeps voting. Physical R3 testing pending.

**Current build** · [Fly v116](https://mayday-pacific.fly.dev/) at game commit `0c1847a` · Singapore, one 512 MB machine, idle stop enabled. No server-wide beta clock. Accounts still local only.

- Fly v72 passed live locked guest setup, independent kits, launch and exit. Run tests/hosted.py --only shared_setup mode_library stations. Compare public bundles with VITE_PUBLIC_BUILD=true.
- Fly v71 passed health, bundle comparison and a live two-pilot room check with independent aircraft, guns and exits.
- `25cbb8f` adds loadout retry, debrief-to-room changes, touch and solo exits, transfer scoring and bot optimizations. For delayed selections run tests/hosted.py --only hosted_loadout menu_planes with LOADOUT_DELAY=1. For a full timed room use REALTIME_QUICK_ROOM=1 and VOTE_WHILE_PAUSED=settings with tests/quick_room.py. VOTE_HOST_EXIT=1 exercises voting after promotion. Tests use simulated pilots.
- Test-only follow-up `2dd2186` checks deployment dependencies and online exits. The production build generated the same game bundle as v70. During the 180 s desktop run of tests/arena_frames.py (Mustang, 15 Cadets, squall, auto resolution) Edge on integrated AMD averaged 59.91 FPS at 1280×720. An earlier development sample dropped to 29.52 FPS. Performance can vary with load. Galaxy landscape emulation on that same GPU held 59.91 FPS at a 777×306 drawing buffer over 120 s. Physical mobile hardware still needs testing.
- Fly v70 passed health. Two live Edge sessions joined the same room, launched with different guns and aircraft, and used Leave match independently. The public and local production builds both load `startGame-lhzLlBI8.js`.
- `d31f96f` adds direct online exits and fixes stale aircraft selections. Run tests/menu_planes.py and tests/hosted_loadout.py against loopback.
- `a386ccd` adds Flag Run. Run tests/flag_run.py against loopback, optionally with FLAG_SQUADRON=1 for 8v8, and tests/team_carrier_pair.py with FLAG_CARRIERS=1.
- `206c7b4` adds remote fighter breakups, responsive markers and paused disconnect outcomes. `acbab5b` adds the negotiated 8+ aircraft compact format and a single pending pose per pilot. `b159f31` enables hosted first-launch aircraft and guns. `4ae4995` adds round reports, bot and voice fixes. Run tests/full-room-soak.mjs and tests/arena-soak.mjs with --packed for the new format. No live internet benchmark yet.
- `bc0e531` opens Solo Play on first visit except for host and invite links. First-load tests passed.
- Fly v69 passed health and live Edge checks. Both panel pairs start at y=126 at 1440×900.
- v69 `f227d24` matches Solo Play to the Multiplayer layout. 978 tests and build passed. Check both menus with tests/menu_landing.py and tests/mode_library.py.
- v69 `b2af9d4` integrates room controls into Multiplayer. 976 checks and build passed. Run tests/multiplayer_home.py on a local GAME_URL to exercise the host and wingman. Weekly stop updated to 45% remaining.
- v68 ships the dedicated pause screen from `251275d`. Public Edge verified pause, flight setup and return to the same solo Quick Play match at 04:58. Fly health passed. 976 checks and build passed. Two local pilots verified that the online clock continued through host pause and matched on resume.
- v67 uses Solo Play and Multiplayer, then rules, map, aircraft and bots. 976 automated checks and build passed. Public Edge verified Tasman, Host / Join, seven-minute team selection and solo Quick Play at 05:00. Fly health passed.
- v66 `c54e748` replaces All modes with three dropdowns, Host / Join and a squad readiness list. 975 tests, production build, home and controller checks and a two-client Quick Play session passed. See tests/flight_menu.py for shared navigation. Public Tasman preview and solo Quick Play launch verified in Edge.
- v65 groups 18 presets and actions in All modes. See tests/mode_library.py and tests/menu_landing.py.
- v64 shipped 3D dispatch, Quick Play and individual climb profiles. Dogfight → Rules → Quick Play opens on the selected map with a five-minute timer. Three votes are offered after replay. See tests/quick_play.py, tests/quick_room.py and tests/dispatch_scene.py. All 973 automated checks and production build passed. Weekly stop is 55% remaining for this batch.
- For sustained climbing use full power, neutral pitch and two taps of trim up from a clean cruise. Service-height references are in README.md. Further work includes physical phone testing and full-length playlist sessions over real networks.
- v63 includes the input and mechanics fixes. 959 tests and public build passed. Live TCA input isolation passed with simulated hardware. Quick Play and end-of-round voting shipped in v64.
- Dogfight now offers kill races or timed rounds, manual respawn after three seconds, comma to lock and period to check six. See f5174d7 and 1151d26. 952 automated checks and build passed. Prioritize short rounds with varied maps and objectives. Physical joystick input and real-network frame timing remain to verify.
- Use Controls & Keybinds → Test inputs with one device selected. Try Settings → Moving ship bomb guide during Operation Breakwater. Match the gold cross to the ship diamond. Inspect the improved aircraft in Hangar. Lobby and dogfight now use four stereo orchestral tracks with no synthesized fallback.
- Verified 929 tests, production build, Edge checks of joystick, sights, cockpit and music. Fly passed health and DNS checks. Try both physical sticks together and check pilot feedback on orchestral balance.
- Choose Dogfight → Team battle → Team carriers with allied bots. Advance to 90% power. Use Orders for Cover, Attack, Regroup, Defend or Free hunt. Free flight also has optional CV-47 starts.
- Use Settings → Audio for the orchestral score and generated radio clips. See tools/audio/README.md for offline rendering. Use Settings → Pilot for pitch assist. Existing manual settings remain manual.
- Previous v59 checks included 912 tests and build, two local carrier launches and orders, simulated touch, live Breakwater gunboat and radar strike, public carrier flight, audio assets and key bindings. Next test sustained 16-pilot rounds across physical devices and different networks.

## Earlier handoffs

> [Fly v58](https://mayday-pacific.fly.dev/) at `b03f220` was followed by local sound work in `da3f176` and `2c6d08b`. Both are included in v59.

> [Fly v57](https://mayday-pacific.fly.dev/) at `86b9676`. Offline 15-bot Corsair and gunner smoke passed. Local accounts on port 8098 only. Watch squad targeting and workload via tests/arena-cost.mjs. Next · expanded mountain regions.

> [Fly v55](https://mayday-pacific.fly.dev/) at `fba99b3`. Public accounts off. Local-only profile server refreshed on port 8098.

- Retest Multiplayer with two physical devices. Join voice on both. Check Mic signal detected on the sender, Play crew audio on the listener and Reconnect voice if needed. The connection trace used synthetic microphones on one computer, so the original device pair remains unverified.
- Next · Investigate any remaining reports using input activity, playback status and device information. No TURN server provisioned.

> [Fly v54](https://mayday-pacific.fly.dev/) at `c8a4f73`. Public accounts off. The local account server at http://127.0.0.1:8098 uses this build.

- Try Solo vs bots or Island Hop with the map off. Watch for CHECK 6 and the final fighter explosion. Flight comparison in `screenshots/compare.html`, instructions in README. Example replay in `screenshots/pass30-rear-threat-phone-final.png`.
- Next · Track isolated long frames and first cockpit switches, profile on real phone hardware and extend team paint to remote fighters. Verify between two internet connections.

> [Fly v53](https://mayday-pacific.fly.dev/) at `1268557`. Public accounts off. Local account tests on port 8098.

- Try Solo vs bots with a Corsair and 15 enemies. A ring marks the pursuer and CHECK 6 means directly behind. Switch to a Catalina for the blister, then pause for Photo mode. Local comparison in `screenshots/compare.html` has eight matched scenes.
- Next · Spectator view of a final fighter loss, first-view frame pacing on phone hardware, then team markings for the fighter fleet.

> [Fly v52](https://mayday-pacific.fly.dev/) at `db8ecfa`. Public accounts off. Local test accounts stay on port 8098.

- Solo pause → Photo mode → Save PNG. Try Motueka on approach and the new hangar buildings. The airport geography uses the existing raster with six extreme single-cell coastal spikes filtered at load. Farm and village details are illustrative.
- Next · Improve contact visibility, pursuit awareness, impact placement and boat wake.

> [Fly v51](https://mayday-pacific.fly.dev/) at `d0e68fb`. Public accounts off. Local test accounts stay on port 8098.

- Free Flight → Catalina → BLISTER. Drag on the glass, hold Fire separately and double-tap to recenter.
- Next · Improve Motueka scenery and remove isolated coastal elevation spikes. Test slow taxi and confirm no crash overlay during captures.

> [Fly v50](https://mayday-pacific.fly.dev/) at `e27ff99`. Public accounts off. Local test accounts stay on port 8098.

- Inspect the new Catalina in Hangar. Paint previews keep the current view and only Apply changes your next solo sortie.
- Next · Test first use of new seats, blister guns, gunner warnings and storm flight.

> [Fly v49](https://mayday-pacific.fly.dev/) at `5abde7c`. Public accounts off. Local test accounts stay on port 8098.

- Check the Hangar from dispatch. Browsing leaves the actual sortie unchanged. The emulated phone passed drag, zoom, cockpit, return and launch.
- Next · Preview and apply solo paint, refine the Catalina and recheck first cockpit access in arenas.

> [Fly v48](https://mayday-pacific.fly.dev/) at `62c0242`. Public accounts off, local-only account testing on 8098.

- 711 checks and build passed. Mobile map rotation, 15 bots and cockpit framing checked. Hardware S24 and two real internet connections still unverified.
- Next · Test visible wing and tail damage in arena and duel, retest automatic resolution in a sustained squall.

> [Fly v47](https://mayday-pacific.fly.dev/) at `5156c95`. Accounts remain local on 8098. Portable saves are available publicly.

- 699 tests and build passed. Two cycles in each of two aircraft, weather, night runway, shooting and wrecks checked. Radeon Edge on desktop, no physical phone or remote network pair verification.
- Next · Remove range tags from cockpit gauges and check camera response on a touch viewport.

> [Fly v46](https://mayday-pacific.fly.dev/) at `dc75524`. Public accounts excluded. Local testing on 8098.

- 685 checks plus rescue, impact and camera captures. 15 bots 59.91 FPS on Radeon desktop and emulated Galaxy. No physical phone or internet pair test.
- Next · Investigate first winch stall and verify navigation lighting at night.

> [Fly v45](https://mayday-pacific.fly.dev/) at `1b66b1c`. Public accounts off. Local-only testing on port 8098.

- Aircraft paint, cockpit and islands verified in 14 views. 669 tests passed. 15 bots held 59.91 FPS on desktop and emulated mobile. Physical S24 and remote internet pair remain unverified.
- Next check · Low passes, night lighting, map visibility and crash visuals.

> [Fly v44](https://mayday-pacific.fly.dev/) at `ca822b7`. Online accounts remain local-only on port 8098. No paid services requested.

- 659 automated tests and build passed. Public 15-bot Corsair launch showed 799 m, 82% throttle and the climb display. Local dive and retry passed from 800 m.
- Next playtest · Compare Cadet and Ace on a hard reversal inside 240 m. Check for an opening to turn behind them. Distant bots can still cover the attacker. Check Approach Hold if climbing feels restricted.
- Graphics idea · Bake panel variation and exhaust stains into fighter textures. Compare with the same 15-bot flight. Physical S24 Ultra and two real internet connections remain unverified.

> Fly v42 · `bfc9a05` · Live in Singapore, public accounts excluded. Local accounts refreshed on 127.0.0.1 port 8098. The public build includes portable loadouts, a network-aware lead cue, adaptive formation smoothing, connection warnings and compact solo standings. Real remote hardware jitter still needs field testing.

> Fly v41 · `d6da429` · Solo arena equipment follows the pilot locally. Online starts standard, change kit with 7/8, D-pad or picker during the five-second respawn. Online damage stays standard. Local-only accounts remain excluded.

> Fly v40 · `1fbe15a` · `python -u tests/hosted.py --only solo_arena solo_dogfight menu_navigation menu_joystick menu_text`. Run `--only beta_cutoff` separately. Beta shutdown is based on machine uptime. Local accounts only. No Fly volume or billing changes.

> Fly v39 · `b227645` · Cockpit glance, moving controls, camera input and optional fighter pull limiter. Accounts remain local only per user. Browser checks include `python -u tests/hosted.py --only panel_glance view_touch view_settings stall_cues accounts`. No paid hosting changes.

> Fly v38 · `4adbc2c` · Persistent browser pilots, portable files and arena flooding. Run `python -u tests/hosted.py --only profiles profile_transfer profile_callsign flood_smoke flood_final`. No account sync. Check usage directly before further work. The user wants a 50% weekly reserve.

> Fly v37 · `b8a7eac` · New landing screen and Catalina paint preview. Run `python -u tests/hosted.py --only menu_landing menu_gamepad livery livery_touch maps`. Include subsequent binding fixes `0e6399e` in the next release. The weekly reserve is 50%. Use the active scheduler for recovery and continue immediately between batches.

> Fly v36 · `26d80c8` · Survivable wingtip grazes and bot evasion. Test with `python -u tests/hosted.py --only wingtip_smoke contact_smoke`.

> Fly v35 · `1438bcb` · Local pilot careers, unlockable solo paint, solo Free Flight completion and clearer instruments. Run `python -u tests/hosted.py --only finish_flight livery pilot_log team_results`. Check the smallest Mitchell gauges, aircraft preview and squadron markings next. Follow the active weekly budget in the development schedule.

> Fly v34 · `5c4d1c6` · Timed team battles support overtime. Run `python -u tests/hosted.py --only timed_battle` after building. Verify full-room frame pacing separately from the two-pilot benchmark.

> Fly v33 · `76e4866` · Midair collisions are optional in team and free-for-all battles. Run `python -u tests/hosted.py --only contact_smoke control_smoke` after building. Check network jitter and high-latency near misses across physical devices.

> Fly v32 · `d9dcfe9` · Recent arena crash sites survive respawns. Run `python -u tests/hosted.py --only arena_wrecks control_smoke` after building. Check a six-wreck flyover before increasing the cap.

> Fly v31 · `99f8754` · Arena engine fires spread to the wing after 12 seconds. Glide at ≤10% throttle for three seconds. Verify audio balance on real speakers and test multiple fires in a full room.

> Fly v30 · `81e4896` · Arena Catalina engines can fail independently. Run `python -u tests/hosted.py --only engine_smoke control_smoke` after building. Engine HUD simulation is loopback-only. Verify physical audio balance and mobile handling in a real damaged flight.

> Fly v29 · `9049c4b` · Hold the Sky shipped. Run `python -u tests/hosted.py --only control_smoke debrief` after building. Check frame pacing in two browsers and longest contested rounds before adding multiple sectors.

> Fly v27 (`bee8329`) introduced shared naval wrecks. Fly v28 superseded it during verification. Check for other releases before deploying and rerun `python -u tests/breakwater.py --live --radar` after any restart.

> Continue MAYDAY Pacific in `C:\Projects\Games\Multi-user-game-collab`. Read AGENTS.md, the backlog, changelog, design checklist, CLAUDE.md and ROADMAP.md. Use this checkout because local commits may be ahead of GitHub. Check status, coordinate with the existing recurring developer and sync safely via `git pull --ff-only catalina main`. Preserve concurrent edits and private attachments. Give parallel agents separate files and keep one release owner.
>
> Start with the highest incomplete playable outcome. Team combat supports assists, optional kill targets, final standings and rematches. Keep the first flight simple, advanced controls remappable and mobile controls inside the visible viewport. Target sustained 60 FPS on the Ryzen 7 6800H ThinkBook with integrated Radeon graphics and 16 GB RAM. Measure hardware frame times and crew video separately.

Fly v28 · `b876375` · [Playable roadmap](ROADMAP.md#playable-roadmap--19-december-2026). Six upgraded cockpits, faster view switches, eased cruise pulls, gunner safety and local logbook. Includes the v27 naval wrecks. All 264 tests and production build passed. Live Mitchell and 16-aircraft rematch passed. Next checks include night instruments, more working switches, sustained phone frame times and lifetime logbook milestones. The current weekly reserve is 50%. Check the account meter for the extra reset at the stopping point and pause before using a replenished allowance.

Fly v26 · `d9b4c55` · [Crash and recovery](README.md#crash-and-recovery). Live checks passed for Pacific and Tasman crashes, retries, free-for-all respawn and a 16-aircraft team rematch. Run `python -u tests/crash_replay.py --live` and `python -u tests/battle_smoke.py --live --vote --debrief --mobile-guest`. See the [release log](CHANGELOG.md) for the deployment and frame timings.

Fly v25 · `78fd21c` includes radar and bot changes `d94c2fc`. Two live pilots verified destruction and shared points via `python -u tests/breakwater.py --live --radar`. Crash replay work was in progress outside this release.

Fly v24 · `899e518` · [Operation Breakwater](README.md#operation-breakwater). Live host and wingman verified the strike transition using `python -u tests/breakwater.py --live`. Recon tested locally. Both final returns have unit coverage only.

Fly v23 · `f0a2e31` · B-25 Mitchell verified with `python -u tests/mitchell.py --live`. See [crew instructions](README.md#fly-the-b-25-mitchell-with-friends). Rank 5 shipped in the next release.

Fly v22 · `a99ab7b` · Mustang and formation gear travel verified with `python -u tests/corsair.py --aircraft mustang --live`. Existing nonfighter poses are unchanged.

Fly v21 · `59633e3` · A6M Zero verified with two live pilots using `python -u tests/corsair.py --aircraft zero --live`. High storm dogfight averaged 59.91 FPS with adaptive resolution.

Fly v20 · `817e81b` · Corsair live in Pacific Free Flight, Co-op and Tasman. Two live pilots passed `python -u tests/corsair.py --live`. See [verification](CHANGELOG.md#2026-12-19).

Team radio checkpoint `2e2b027`. After building, run `python -u tests/hosted.py --only team_voice team_mobile debrief voice`. Set VOICE_FULL_ROOM=1 for all 120 peer pairs. See [voice notes](VOICE.md) for the Team setting and silent fallback.

Fly trial warning (19 December 2026). Machine logs confirmed a forced stop at five minutes of uptime even with a match underway. Each stop clears rooms. Check /health before a public test. Use `--live --debrief --mobile-guest` for a short desktop and emulated phone match.
>
> Run npm test, npm run build and browser checks. Update all ledgers with scoped local commit hashes. Publish tested milestones from a clean snapshot to https://mayday-pacific.fly.dev/ only when health is good and rooms are empty. Verify one Machine and live multiplayer. Record the release. Continue after interruptions. There is no 35% usage cutoff.

Earlier build `94e85f1` adds room loadouts. Run `python -u tests/hosted.py --only mixedcrew` for the Scout launch regression. Run `python -u tests/hosted.py --only voting maps` and add `--vote` to the live debrief check. Check ongoing crash and replay work before picking up rank 7. Run `python -u tests/hosted.py --only radar` to verify the optional coastal strike. Run `python -u tests/hosted.py --only breakwater recon pilotfire maps`. For B-25 regressions run `python -u tests/hosted.py --only mitchell bomberwing`. Use the fighter catalog in src/types.ts and compare against existing aircraft with `python -u tests/hosted.py --only mustang zero corsair pilotfire`. Standard matches respawn after five seconds. Persistent raft rescue is still open. Check the ranked backlog for the next playable outcome. Preserve the relay's life and score authority. Preserve server/bots.mjs in deployment archives. After building, run `python -u tests/hosted.py` and `python -u tests/hosted.py --only team_results team_mobile dogfight_bots arena maps voice`. Use `python -u tests/benchmark.py --mode teams --seconds 30` to measure a full arena. Public checks use `tests/battle_smoke.py --live --debrief` or `--live --soak`. Run `tests/phone_session.py --live` when a phone tester is available. Keep controlled firing scenarios local. See the [release log](CHANGELOG.md) and [voice notes](VOICE.md). Keep a single relay Machine while rooms are in memory.

> **Mandatory Handoff Rule:** Every time you implement a feature or fix a bug, you **MUST** tick it off with strikethrough (`- [x] ~~...~~`) in [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md), tick off any shipped visual/audio/feel/physics/performance prompts in [`GAME_DESIGN.md`](./GAME_DESIGN.md), and log the completed entry (date, agent name, commit hash, verification) in [`CHANGELOG.md`](./CHANGELOG.md). See [`AGENTS.md`](./AGENTS.md) and [`CLAUDE.md`](./CLAUDE.md).

---

## 1. Current State (Verified Green)

Lobby preview `aab169b` sends flightPlan from the host while choosing a sortie. Selection changes preserve ready flags. Test with tests/mixedcrew.py. First published on Fly v5. Fly v6 adds callsign editing, settings, controller chords, Storm Reach and armed Spitfires. Run tests/maps.py and tests/hosted.py. First to 3 `bc58db1` supports two-pilot competitive respawns, round wins and aircraft gun kills. Competitive breakup `d6a81f4` uses the host pose and local fixed-step replay. tests/duel.py checks a gun loss, wing contact, impact and respawn. Next priorities include larger matches and extending breakup to other modes.

Crew camera `a4c85f2` adds per-viewer Data saver and roster video statistics. Compare camera round trip and frame rate on physical phones with Data saver on and off.

Duel shot timing `9b53e99` uses two-round burst tolerance and per-step damage. Run `python tests/hosted.py` for confirmed shot counts, jittered collision draws and rematches.

Circuit `d4b643f` now uses all three Pacific maps. Run `node --test tests/circuit.mjs` for full assisted laps and `python tests/maps.py` for browser starts.

Pacific map selection `149035c` supports Rescue, Free Flight and Dogfight. Run `python tests/maps.py` against a local server for screenshots. The hosted suite changes regions on a co-op restart.

Touch pilot fire and rescue observation `813d977` are covered by `tests/pilotfire.py` in the hosted suite. Physical device checks remain open.

Co-op wing recovery `5b013ae` uses six lead flight seconds. The four-browser standings test covers rejoining and a host win during the countdown. A lead loss still ends the round.

Crew dogfight results `4985b03` are covered by `tests/standings.py` and `tests/duel.py` in the hosted suite. Test on a physical phone next.

Co-op aircraft standings `5b9ddee` are included in the isolated hosted tests. As of `29a9c41`, same-tab co-op retries restore a score ID via a private single-use ticket. Seat ownership and duel forfeits still follow connection IDs. AI escorts share one row.

Duel recovery `a635d95` supports replacement wingmen after a forfeit. Run `python tests/hosted.py` after building. Simultaneous collision damage is covered by `tests/conditions.mjs`.

Adaptive camera delivery `f3c4a9d` uses per-viewer decode feedback. Run `python tests/hosted.py` after building to verify the slow-viewer fallback and multiplayer. Manual Spitfire gear `90d40af` has a standalone `python tests/gear.py` smoke test.

Local station controls `dbe7172` add F for fullscreen and G/O for available seat changes. Run tests/stations.py against the LAN launcher or tests/hosted.py in isolation. Physical phone latency is unverified.

Local lobby `f9f7f9b` uses five-digit codes. Restart the relay alongside the client. Xbox camera controls shipped locally in `2683147`. Formation tracers and host resolution of wingman shots against AI shipped locally in `fb492de`. Duel mode `7ec3969` supports two pilots plus crew. Larger team battles remain open.

Manual reconnect restores the same aircraft, role and camera in the current tab (`6edfc76`, local only).

Crew room locks shipped in `0ccb2a4`. Hosted limits are per socket and reset on reconnect. Single-port hosting preview `29bc77d` passes `python tests/hosted.py` on loopback. See README for configuration. Fly deployment v7 (`deployment-01MA2TTQXZ3M6MSQQXBETJF1XH`, commit `bc58db1`) runs at https://mayday-pacific.fly.dev/ on a single `sin` Machine (`7845740ad01628`). Live views and aircraft-specific crew shipped in `e78888b`. Test with tests/hosted.py. The user requested publishing tested milestones. Check /health for active rooms before deployment, keep a single Machine and verify live multiplayer.

Viewport checkpoint `fac4409`. Run `python tests/viewport.py` against the built LAN server and check screenshots/bars-open.jpg and screenshots/bars-portrait.jpg.

Mobile controls checkpoint `95dd916`. Run `python tests/controls.py` against the built LAN server for simulated Xbox and touch coverage. Real gamepad and phone verification remains open.

- **Build:** `npm run build` (`tsc && vite build`) — **0 errors**
- **Tests:** `npm test` (`node --test flight-test.mjs tests/pilot.mjs tests/circuit.mjs tests/land.mjs tests/conditions.mjs tests/room.mjs tests/controllers.mjs`) — **119 / 119 passing**
- **Dev Server:** `npm run dev` → `http://localhost:5173/` (LAN `--host` enabled)
- **Multiplayer Relay (optional):** `node server/relay.mjs` → `ws://0.0.0.0:5174` (zero-dependency Node WebSocket room server) or `npm run lan` (`server/lan.mjs`)

### What's Working Right Now
- **5 Sorties on Dispatch:** Rescue (`01 / Orange Smoke`), Dogfight (`02 / Island Fury`), Free Flight (`03 / Open Pacific`), Lagoon Circuit (`04 / Lagoon Circuit`), and Tasman Bay NZMK (`05 / Tasman Bay` with Cessna 172, Spitfire, and PBY Catalina), plus **Custom Mission** (AoE2-style 3-seat Crew Roster + AI backfill, modular Catalina loadout, weather presets).
- **True Unassisted 6-DOF Flight (`src/physics/FlightDynamics.ts`):** Pure quaternion aerobatics (zero gimbal lock), continuous roll into corkscrew spirals with no bank cap, authentic cruise/slow-speed stalls & wing-drop recovery, vertical dives, 3-stage flaps (`[`/`]` or `1/2/3`), elevator trim (`U`/`J`/`H`), flying-boat water planing & swept airframe contacts (`AirframeContacts.ts`). Flight Assist starts **OFF** by default (`B` or Joystick Btn 5 to toggle).
- **Plug-and-Play USB Flight Hardware, Xbox Drivers & Pre-Flight Remapper (`src/input/ControllerDrivers.ts`, `src/input/ControlBindings.ts`, `src/ui/ControlRemapper.ts`, `src/input/InputManager.ts`):** VID/PID + name auto-detection for **Honeycomb Alpha Yoke** (`294b:1900`), **Honeycomb Bravo Throttle** (`294b:1901` twin-lever thrust + differential yaw, analog/switch flaps, trim wheel, AP/gear), **Honeycomb Charlie Rudder Pedals** (`294b:1903` rudder + auto-calibrating toe brakes), **Xbox / PlayStation** pads, **Logitech Extreme 3D Pro** (`046d:c215`), Thrustmaster, Saitek, VKB, and CH Products. Includes **Controls & Keybinds** dialog in Lobby/Dispatch (`localStorage` persistence) with live hardware axis/button monitor, invert, deadzone, and click-to-capture remapping.
- **Visuals, Map, Settings & Audio:** 2048px weathered PBR PBY-5A Catalina with moving control surfaces & 12-dial + live green radar CRT FPV cockpit (`Catalina.ts`, `CatalinaTextures.ts`), `LandPlane.ts` (Cessna 172 & Spitfire), 6-wave GPU Pacific ocean + Tasman Bay terrain (`PacificWorld.ts`, `Tasman.ts`), interactive `FlightMap.ts`, live `FlightSettings.ts`, 4-station camera rig (`V`), `PostFX.ts`, and procedural Web Audio (`SoundEngine.ts`).
- **Gameplay & Crew Systems Ready:** `RescueWinchSystem.ts`, `SeaMineDefusal.ts`, `EnemyTacticsAI.ts`, `CoopCrewSystem.ts`, `MissionDirector.ts`, `MultiplayerClient.ts`, and `CrewLink.ts` + `server/lan.mjs`.

---

## 2. Key Map of the Codebase

| Area | Files |
| :--- | :--- |
| Entry & Loop | `src/main.ts`, `src/game/GameEngine.ts`, `src/types.ts` |
| Flight & Weather | `src/physics/FlightDynamics.ts`, `src/physics/WeatherSystem.ts`, `src/physics/AirframeContacts.ts` |
| Controls & AI | `src/input/ControllerDrivers.ts`, `src/input/ControlBindings.ts`, `src/input/Devices.ts`, `src/input/InputManager.ts`, `src/ai/CrewAI.ts`, `src/ai/EnemyTacticsAI.ts` |
| Aircraft & World | `src/entities/Catalina.ts`, `src/entities/LandPlane.ts`, `src/graphics/CatalinaTextures.ts`, `src/world/PacificWorld.ts`, `src/world/Tasman.ts`, `src/world/landmarks.ts` |
| Camera, VFX & Audio | `src/graphics/CameraRig.ts`, `src/graphics/PostFX.ts`, `src/entities/MissionEntities.ts`, `src/audio/SoundEngine.ts` |
| Rescue, Co-Op & Net | `src/mechanics/RescueWinchSystem.ts`, `src/mechanics/SeaMineDefusal.ts`, `src/coop/CoopCrewSystem.ts`, `src/coop/MissionDirector.ts`, `src/net/MultiplayerClient.ts`, `server/relay.mjs`, `server/lan.mjs` |
| UI & Circuit | `src/ui/LobbyUI.ts`, `src/ui/ControlRemapper.ts`, `src/ui/HudUI.ts`, `src/ui/CrewLink.ts`, `src/ui/FlightMap.ts`, `src/ui/FlightSettings.ts`, `src/style.css`, `src/game/LagoonCircuit.ts` |
| Tests & Concept Art | `flight-test.mjs`, `tests/pilot.mjs`, `tests/circuit.mjs`, `tests/land.mjs`, `tests/conditions.mjs`, `tests/room.mjs`, `tests/controllers.mjs`, `concepts/` |

---

## 3. Recommended Next Pickups (See `FEATURES_AND_BUGS.md`)

1. **Destructive Crash Animations, Collision Physics & Post-Crash Fate Banner (Astra Pickup)** — Breakup/wreckage/fire physics for terrain, water, and plane-to-plane collisions, keeping gameplay/camera live for a cinematic beat with a "You have crashed / You have died" fate banner instead of abruptly ending the map.
2. **Bombing Mechanic & Anti-Defense Strike Mode (Astra Pickup)** — Ballistic bomb-drop / bombsight targeting land-based batteries/defenses and ocean-based gunboats/naval targets.
3. **Tasman / Motueka Skydive Simulator & High-Fidelity NZ Scenery (Astra Pickup)** — Jump-out Easter egg loosely over Motueka Airport + dedicated fly-to-altitude Skydive mode (first-person exit/freefall VFX + controllable parachute), plus high-fidelity Motueka/Tasman Bay scenery (with future NZ drop zones: Lake Taupō, Wānaka / Queenstown).
4. **Aerial Capture the Flag / Plane Tag & Tasman Dogfights (Astra Pickup)** — Plane-tag / CTF mode and multiplayer dogfighting on the Tasman map as well as the Pacific.
5. **Real device QA** — Check QR join and reconnect on phones against `https://mayday-pacific.fly.dev/`, plus live browser verification with Honeycomb Alpha/Bravo/Charlie and Xbox hardware.
6. **Frame pacing** — Profile sustained performance on the target GPU.
7. **Formation follow-up** — Shared pause shipped in `5c71910`. Shared weather shipped in `44a7135`. Shared restart and late-join placement shipped in `3ad4339`. Verify prolonged suspension and reconnects. AI escort damage shipped in `372a765`. Friendly contacts shipped in `4ebb7f0`. Human wingman targeting shipped in `be0bd1a`. Check tracer timing under latency. Test with `python tests/mixedcrew.py` against `npm run lan`.
8. **Graphics Leap:** WebGPU renderer + 4K HDRI + `.glb` pipeline + `SMAA`/`N8AO`.

---

## 4. Local Notes

- Local working clone: `c:\Projects\Games\Multi-user-game-collab`
- Git remotes: `catalina` → `https://github.com/ZacBensemann/Catalina-Rescue.git` (primary), `origin` → `Multi-user-game-collab.git`
- Target hardware on hand: **Honeycomb Alpha Flight Controls Yoke (`294b:1900`), Bravo Throttle Quadrant (`294b:1901`), & Charlie Rudder Pedals (`294b:1903`)** (currently plugged in), **Logitech Extreme 3D Pro**, **Xbox One / Wireless controllers**, and future **Meta Quest 3 WebXR** target.
