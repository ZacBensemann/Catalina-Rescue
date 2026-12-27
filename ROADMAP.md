# MAYDAY Pacific • Development roadmap

## Current goal · 27 December 2026

**Polish every existing solo and multiplayer mode to AAA visual standards and make each one more fun to replay. Do not add new game modes.** This goal takes precedence over every earlier ranking and milestone below. Defer all unbuilt modes, including Milford Rescue.

1. **Aircraft and vehicles.** Use the Catalina as the minimum detail benchmark. Refine silhouettes, cockpit instruments, crew, working control surfaces and damage. Use physically based materials, varied liveries and wear that follows how each aircraft is used. Check the result from the cockpit, chase camera and close formation.
2. **Living environments.** Give each location a distinctive skyline, geology, vegetation and weather. Break up repeated arches and cloned scenery with terrain-shaped formations, varied canopy heights and recognisable landmarks. Use atmospheric depth, cloud shadows, surface reflections, spray and wildlife to convey scale and motion. Keep hazards legible at flight speed.
3. **Fun and replay value.** Play each mode through twice. Identify where decisions become repetitive, objectives become unclear or failure feels unfair. Improve route choices, AI counterplay, pacing, controls and audiovisual feedback within the existing rules. For example, let pilots read a gap in the mist and choose between a risky shortcut and cover along a ridge.
4. **Smooth flight.** Target 60 FPS on desktop. Use distance-based detail, instancing and culling to spend rendering time where pilots can see the difference. Scale effects for phones and preserve visibility, responsive controls and multiplayer timing.

**Where to start.** Review the current modes in actual flight. Prioritise the most visible unfinished scenes and the most repetitive stretches of play. Compare before and after on the same route, camera and weather. Record what changed for the pilot, frame times including slow frames, and any remaining gaps. Distinguish phone emulation from hardware checks.

### First polish pass · 27 December 2026

The local build varies the sea across ocean flights and mixes rock passages with open climbs, dives and bank reversals in Canyon Run. Compare the coastal terrain, cockpit, fire and Milford views in the [offline flight history](VISUAL_HISTORY.html). Next, check whether pilots can read the next turn while rolling out of the previous one and measure sustained low-altitude performance in Rift Valley.

## What should it feel like?

A newcomer joins a friend by code, picks a seat and flies. An experienced pilot can set up pedals, a throttle quadrant, a cold start and instrument navigation without leaving the room. In the air, the canopy, instruments, engine sound, radio and other players should tell the story. Make the HUD optional where feasible. The signature mission is to bail out over Tasman Bay, signal from a raft and be picked up by a human Catalina crew while friends fly cover.

**Delivery order** follows the current goal above. Older scores and proposals remain for reference. Use them only where they improve an existing mode. Track verified changes in [Features and bugs](FEATURES_AND_BUGS.md), [Game design](GAME_DESIGN.md) and [Changelog](CHANGELOG.md). Preserve history and record the release and test evidence for each milestone.

**Every release** should work from a clean browser with useful defaults. Keep advanced options discoverable, grouped by task, with persistent preferences, live device feedback, conflict warnings and reset. Avoid hidden controller requirements. Test keyboard, touch, controller, reconnect, a short phone viewport with browser bars and a desktop. Keep readable contrast, scalable type, reduced camera motion and customizable audio. Reject regressions in solo or existing crew flows.

**Room continuity · 22 December 2026.** After a round, choose Crew lobby to change aircraft together. A pilot can retry a change when a connection stalls. Voting survives the host leaving. The remaining check is simultaneous input on separate networks and physical controllers.

**Fly v70 · 22 December 2026.** Flag Run adds a five-minute team objective with one flag per side, pilot capture standings, bot escorts and optional carrier starts. Select it directly in Solo Play or Multiplayer. The next checks are cross-network timing for the two teams and player feedback on capture difficulty on the mountain maps.

## Playable roadmap · 21 December 2026 · Fly v59

| Milestone | What you can play | What would complete the next step |
|---|---|---|
| 1 · Battle Ready | Host by code, vote on a map, ready up, talk by radio or start Solo vs bots without a room. Hosted team rounds can now run for 15 minutes or without a timer | Verify full rooms on home and mobile networks through sustained 20–40 minute sessions |
| 2 · Air Superiority | Offline and hosted battles for up to 16 aircraft, AI on both teams, respawns, assists, rematches, a lead cue, rear-threat warnings, section hit sparks, mixed bot squadrons, two mountain maps, a live death camera and rotating Island Hop sectors. Direct AI wingmen and choose team carrier starts by map | Validate aircraft swaps and forward respawns under cross-network latency |
| 3 · Broken Wings | Damaged controls, structural failure, bailouts, repair and destructive crash replays | Arena engine failures, spreading fire, recent crash sites and Catalina hull flooding are playable. Crew flights now support hull damage control. Arena pilots can call for rescue after sinking. Tasman crews can signal a rescue launch |
| 4 · Pacific Strike | Six combat aircraft across the game, B-25 crew, bombs, naval patrols and destructible coastal radar | Changing shore objectives and cross-network torpedo trials |
| 5 · Living Skies | Moving cloud cells, wind, fog, icing, lightning, hurricane transects and time of day | Test formation tactics in poor visibility |
| 6 · Squadron | Match standings, separate local pilots, portable backups, eight ranks, lifetime totals, four badges and solo paint previews | Verify desktop-to-phone transfers and share earned paint in co-op with consistent teammate markings |
| 7 · New Zealand | Tasman flying, airfields, ground starts, live cockpit instruments, Motueka town and tidal coastline | Queenstown Mountain Rescue, shared and solo flying, NZQN approaches, team battles, free-for-all and Air Tag playable. Wānaka solo and shared free flight, alpine Ops charts and lake landings playable. Wānaka dogfights, Air Tag and solo skydiving playable. Milford Sound solo and shared Free Flight, live Ops charts and three pursuit courses playable. Refine cliff faces, waterfalls, mist and route readability on existing flights. Defer fiord rescues and Taupō |
| 8 · Open War | A battle survives a host change while the relay runs | Persistent territory and contested airfields |
| 9 · Mayday | Arena parachutes, steerable descent and human Catalina retrieval on Pacific maps | Sinking hulls and Tasman rescue launch playable. Tasman bailout and human Catalina pickup playable. Full assisted approach and mixed cover verified. Test coastal crash landings |
| 10 · World of Flight | Free flight, circuits and optional Pacific fighter launches from CV-47 | Motueka and Wānaka solo skydiving playable. Add civilian routes, group jumps and a mission editor |

**Flight dispatch · 20 December 2026.** The landing menu brings the squadron insignia, five flight modes, mission briefing, map and launch controls together. Focus a mode and use the arrow keys to change it, or Home and End to jump to the first and last modes. The Pacific chart shows the islands and plots the start and gates in Circuit. On larger screens the footer shows the selected aircraft’s name and silhouette. Narrow and short landscape layouts omit the silhouette to keep flight controls in reach.

The first end-to-end **Mayday** test should use two players over Tasman Bay. One bails out and signals from the water. The other flies a Catalina from Motueka, locates the beacon, lands safely and takes the survivor home. Both players should see the rescue credited in the same debrief.

## Combat priorities for the next playtest

**What to fly.** Open **Dogfight** outside a room. **Solo vs bots** gives you one life against up to six fighters, with up to three friendly wingmen. **Free-for-all** and **Team battle** give you five-second respawns and up to 15 bots. Once the game loads, these battles run on the device. Pausing freezes the round. **End battle & log** records one departure across all lives.

**Where to fight.** In **Hold the Sky**, defend one zone. In **Island Hop**, chase the active zone across three sectors. It moves every 30 seconds and shows the next bearing eight seconds before the switch. Both modes bank 60 seconds of uncontested control for victory. Hold it uncontested for six seconds to unlock closer respawns. Enemy presence suspends the advantage. Changing sectors resets it.

**Launch from a carrier.** Select a Pacific map and choose **Start → Team carriers** in Team battle. Hosted pilots default to Corsairs and can change their loadout in the room. The first eligible human fighter on each side takes the deck. Apply at least 90% power to release the aircraft. Guns stay safe during launch protection, which ends on clearance or after ten seconds of active flight simulation. Other pilots spawn airborne if the deck is busy. AI and Catalinas always start in the air.

**Direct your wingmen.** In a team battle with friendly AI, open squadron orders with the backquote key or the on-screen button. Choose **1 Cover me**, **2 Attack**, **3 Regroup**, **4 Defend** or **5 Free hunt**. Defend guards the current zone or spawn. The team shares orders for up to 30 seconds. Free hunt releases the wingmen immediately.

**Control a dive.** Fighter pitch assist eases forward and backward stick pressure near a stall. It defaults on for new pilots. Release pressure to reduce the angle of attack, then pull out while you still have altitude. Switch it off in Flight settings for manual control.

**Listen for the launch.** The lobby theme *First Light* fades into the engine start. *Soundings* carries the same horn call into combat. **Settings → Audio** controls game volume, lobby music, dogfight music and pilot radio calls. Crew voice chat stays separate.

**What to change between lives.** The current build lets offline pilots choose an aircraft and weapon before takeoff. Hosts and wingmen can choose their own launch loadout. Defaults are Twin .50 guns on a Catalina or, in team carrier battles, a Corsair. During a respawn, use the arrows or **7** and **8** to choose an aircraft and weapon for the next life. Twin .50 fires fastest, the 20 mm balances rate and damage, and Heavy rewards accurate bursts. Scores carry over. The game remembers each pilot’s last offline launch kit. At 30 XP the pilot earns a 15% damage bonus for offline arenas only. See the [loadout guide](README.md#battle-aircraft-and-weapons).

**How long to fly.** Fly v59 has no shared beta cutoff. In **Team battle → Time limit**, choose Unlimited or 1, 3, 5, 10 or 15 minutes. A tied timed round enters overtime. A late join shares the current round clock and a rematch starts a fresh one. Test the planned 20–40 minute Air Superiority session with a full room.

**Earlier beta and optional deadline tests.** With the previous trial configuration, the shared server clock starts when the relay starts. Arena results settle after 270 seconds at the latest, ahead of the trial machine’s five-minute stop. A late join or a rematch inherits the remaining time. At the deadline, teams compare kills or control time and free-for-all compares points. Ties end in a draw. That trial deadline no longer applies on Fly.

**Local match checks · 20 December.** In a [two-pilot battle](tests/online_kit.py), both browsers saw a queued Corsair and 20 mm cannon appear on respawn. The pilot kept the recorded death, the cannon dealt standard online damage and both logbooks recorded the result. A [shortened relay clock](tests/beta_cutoff.py) settled a tied free-for-all as a draw, kept the standings and one log entry after disconnect, and blocked another hosted launch while leaving Free Flight available.

| Risk | Next check |
|---|---|
| Lost results at shutdown | Join near the real Fly deadline, then compare the last score, winner and one log entry per pilot after disconnect. Repeat with a tied sector battle. The shortened local cutoff test covers only part of this path. |
| Late loadout changes | Change aircraft and weapon during the final second of respawn over a mobile link. Compare the next model, firing rate, score and damage on both screens. Reconnect during the countdown and check that the offline bonus stays out of hosted play. |
| Target jumps or misleading aim | Record a crossing pass on two devices under jitter and packet loss. Compare the displayed lead diamond, impact, confirmed **HIT** and actual damage. Repeat after a long pause and an escort loss. |
| Phone frame drops | Run 15 bots locally on a physical phone, then compare a full hosted room with crew video. Measure first and repeat camera changes, frame times and touch response after the device warms up. |

## Ranked backlog

| Rank | Feature | Priority /100 | Engagement /10 | Effort | Playable outcome |
|---:|---|---:|---:|---|---|
1|Persistent multiplayer battles|99|10|High|Independent respawns and scoring. Join mid-flight. Continue through host death, then host departure. Fly v59 removes the 270-second cutoff and supports timed or unlimited team rounds.|
2|Physical destruction and component damage|98|10|High|Hits affect controls before breakup. Players can recover, bail out or ditch.|
3|Lobby and matchmaking|98|10|Medium|Join or host in one screen, see seats and loadouts, ready up, vote and rematch.|
4|Playable combat aircraft|97|10|High|Six distinct polished aircraft before broadening the roster.|
5|Dynamic missions|97|10|High|New objectives follow the outcomes of previous encounters.|
6|Combined air, land and naval warfare|96|10|Very high|Damage to infrastructure changes the tactical options of both sides.|
7|Explosions, fire, smoke and debris|96|10|Medium|Readable hit types, persistent wrecks and pooled effects.|
8|Progression and unlocks|95|10|Medium|Career, cosmetics and equal competitive access.|
9|Tactical AI|95|10|High|Distinct skill and tactics, terrain avoidance, energy management and disengagement. Wingmen can cover, attack, regroup, defend or resume free hunting.|
10|Team and free-for-all dogfights|95|10|High|Human and AI opponents, assists, score cap and team balance. Team battles support per-map carrier starts.|
11|Large open worlds|94|9|High|Stream detail around aircraft without seams or distant jitter.|
12|Interactive interiors and crew|94|10|High|Working instruments and distinct jobs aboard one aircraft.|
13|Flight physics|94|10|High|Aircraft-specific lift, drag, stalls and engine failures. Switchable fighter pitch assist now covers both pulls and pushes.|
14|Independent crew rendering|93|10|High|Local camera from synchronized state with low-bandwidth video fallback.|
15|Spatial audio and radio|93|10|Medium|Hear bearing, range, cockpit attenuation and distance delay. The lobby and battle scores share a motif. Pilot calls react to combat and yield to crew voices.|
16|Bombing, torpedoes and ground attack|93|9|Medium|Pilot or bombardier can select weapons, sight and attack defended targets.|
17|Weather and volumetric clouds|92|9|High|Moving fronts, turbulence and visibility affect navigation and tactics.|
18|Bailout, parachutes and rescue|92|10|High|Human recovery links combat, survival and rescue.|
19|Carriers and moving decks|91|9|High|Launch, catch a wire, rearm and depart on moving platforms. Fixed carrier launches are playable in Pacific free flight and team battles.|
20|Replays and spectator mode|91|9|Medium|Review the decisive hit or follow survivors while waiting.|
21|Liveries and squadron markings|90|9|Medium|Preview, save and replicate markings.|
22|Controller remapping and chords|90|9|Medium|Bind keyboard, axes, buttons and modifiers per device and role.|
23|Ocean, waves, wakes and reflections|89|9|High|Wave contact, wakes and spray respond to weather and speed.|
24|Ground vehicles and population|89|9|High|Airfields and towns have credible traffic and activity.|
25|Voice and proximity radio|89|9|High|Opt-in crew, squad and proximity channels with mute and push to talk.|
26|Dynamic territorial campaign|88|10|Very high|Supply, territory and losses persist between sorties.|
27|Maintenance, repair and refuelling|88|8|Medium|Bring a damaged aircraft home to return it to service.|
28|Formation and aerobatics|87|9|Medium|Score timing, separation and precision in team challenges.|
29|Skydiving|87|9|High|Motueka exit, freefall, controllable canopy and drop-zone scoring.|
30|Racing and leaderboards|86|9|Medium|Gate splits, personal ghost and fair course-specific results.|
31|Civilian flight and cargo|85|8|Medium|Navigate routes, manage payload, meet delivery windows.|
32|Photographic terrain and landmarks|85|9|Very high|Licensed scenery, coastlines and recognizable approaches.|
33|Mission editor|84|10|Very high|Place spawns, objectives, triggers and weather, validate and share.|
34|Wildlife and ambient life|83|8|Medium|Birds scatter, wind bends foliage and ground crews react.|
35|VR and head tracking|78|9|Very high|Optional tracked view with comfort and fallback controls.|

## Battle and lobby specification

- The [local capacity test](tests/arena.py) used one rendered pilot and 15 simulated clients. All 16 relay connections exchanged aircraft positions in unique slots. The relay refused a 17th connection. The next capacity test needs 16 physical devices across home and mobile networks with voice enabled.
- Three browser pilots verified late entry, host respawn and host migration. The match kept its scores and the former host rejoined as a wingman with the original death count. Four local sockets verified five host transfers, retained scores and rejection of delayed events from earlier lives (79eb3b3). Cross-network timing remains to be checked.
- Keep individual aircraft, shared crews, red and blue teams, free-for-all and configurable AI. Extend the rules to cover lives (none, limited, unlimited), friendly fire, aircraft restrictions, damage, time, score, weather and daylight. Show kills, assists, deaths and points per pilot and aircraft with clear team attribution.
- Hangar with rotating selected aircraft, scenery matching the map, animated ground crew and weather. Persistent party across aircraft, loadout, controls, settings, career and customization. Show callsign, colour, emblem, equipment, team, seat occupancy, invitations, QR, code, ready state and launch countdown. Offer public/private rooms, saved reconnect, map voting and rematches.
- Quick play has sensible automatic graphics, input and crew defaults. Advanced pilots can save curves, sensitivity, dead zones, camera, HUD, assistance, weather and equipment independently. Never silently change a user's bindings.

## Damage and simulation

| Component | Consequence |
|---|---|
|Left / right wing, tips|Asymmetric lift, roll toward missing surface, flutter and reduced authority|
|Rudder, elevator, ailerons|Reduced yaw, pitch and roll respectively|
|Engine and propeller|Asymmetric thrust, vibration, loss of power, smoke and fire|
|Fuel tanks and ammunition|Leaks, ignition and secondary blasts|
|Undercarriage and hydraulics|Gear collapse, uneven landing and sluggish controls|
|Canopy and fuselage|Cracks, wind noise and weakening structure|
|Catalina hull|Flooding after a water landing|

**Rank 2 · Catalina flooding in arena battles.** A hull hit can leave a leak. Water aboard increases drag and lowers the aircraft in the water. An untreated leak at low speed can sink a dry aircraft in 20 seconds. Planing slows the leak. Taking off drains water gradually, but the breach remains. To pump and seal it, settle upright on the water below 15 kt and hold idle for eight uninterrupted seconds. Watch the flood percentage and repair countdown. A fresh aircraft starts dry.

**Next checks.** Ditch in rough water with one engine out, interrupt a repair with gunfire and reconnect while pumping. Compare the flood indication on both pilots’ screens and verify a single kill after sinking. Check phone readability when fire and flooding warnings overlap. Pacific crew pumping and arena sinking rescues are playable. Tasman recovery is still open.

Show penetration sparks, fragments, flutter under load, separation, rolling descent, recovery or bailout, impact spray, floating debris, spectating and respawn. Preserve momentum and energy. Simulate local atmosphere, engine performance, indicated versus true airspeed, propeller efficiency, climb limits, optional oxygen, condensation and contrails. Use service ceilings where practical.

**Flight feature scores** — complete input mapping 100, sensitivity/dead zones 99, aircraft individuality 99, energy retention 98, stall/spin recovery 98, damage aerodynamics 98, asymmetric thrust 97, selectable difficulty 97, independent axis curves 96, G effects 95, weight and fuel 95, ground effect 94, wake turbulence 94, torque 93, crosswind landings 93, trim 92, overspeed breakup 92, compressibility 88, carburettor icing 84, detailed engines 83.

| Setting | Arcade | Realistic | Simulator |
|---|---|---|---|
|Assist / stall recovery|High / assisted|Limited / manual|Off / manual|
|Ammunition / fuel|Regenerates / unlimited|Limited / optional|Finite / full consumption|
|Engine / damage|Automatic / forgiving|Simplified / components|Manual / full|
|Indicators / navigation|Full / GPS|Limited / instruments|Minimal / instruments|
|Startup / camera|Instant / all|Optional / configurable|Cold / restricted|

## Aircraft acquisition order

| Order | Aircraft | Role | Score |
|---:|---|---|---:|
1|Supermarine Spitfire|Agile interceptor|100|
2|PBY Catalina|Rescue and multiplayer crew|99|
3|F4U Corsair|Fast naval fighter|98|
4|Mitsubishi A6M Zero|Light manoeuvrable fighter|97|
5|P-51 Mustang|High-speed escort|96|
6|B-25 Mitchell|Multiplayer medium bomber|95|
7|de Havilland Mosquito|Fast strike|94|
8|P-38 Lightning|Twin-engine fighter|93|
9|B-17 Flying Fortress|Large bomber crew|93|
10|Cessna 172|Training and civilian flight|92|
11|Cessna Caravan|Cargo and skydiving|91|
12|Douglas DC-3|Logistics|90|
13|Grumman Avenger|Torpedoes|89|
14|DHC-6 Twin Otter|Bush flying and skydiving|88|
15|UH-1-style helicopter|Rescue and transport|85|

Each aircraft needs working gauges, animated pedals, column and surfaces, correct gear, startup sequence, distinctive engine and exhaust, navigation lights, variant ammunition, mass, inertia, stall and damage response, period-inspired liveries and interior/exterior inspection.

## Game modes

Reference list only. Improve the modes already playable. All proposed additions are deferred.

| Rank | Mode | Target players | Score |
|---:|---|---:|---:|
1|Team Deathmatch|2–16|99|
2|Air Superiority / Conquest|4–16|99|
3|Free-for-All Dogfight|2–16|98|
4|Cooperative Dynamic Campaign|1–12|98|
5|Naval Strike|1–12|97|
6|Bomber Escort|2–16|96|
7|Open-World Free Flight|1–16|96|
8|Search and Rescue|1–12|95|
9|Capture the Flag|2–16|95|
10|Last Aircraft Standing|2–16|94|
11|Carrier Assault|2–16|94|
12|Cooperative Bomber Crew|2–10|94|
13|Aerial Tag|2–12|93|
14|Canyon Racing|1–12|92|
15|Base Defence|1–12|92|
16|Survival Waves|1–8|91|
17|Emergency Landing Challenge|1–8|90|
18|Multiplayer Skydiving|1–12|90|
19|Bush Flying|1–8|89|
20|Aerobatic Competition|1–8|88|
21|Cargo Delivery|1–8|87|
22|Storm Chasing|1–8|86|
23|Historical Missions|1–12|86|
24|Precision Landing|1–8|85|
25|Flight School|1–4|84|

**Flagship Air Superiority.** In 20–40 minute matches each side defends an airfield, fuel, ammunition, radar, naval support and limited replacement aircraft. AI defenders guard capture zones. Capture forward bases to spawn closer, damage radar to limit detection and target depots to restrict reinforcements. Support mid-match entry and departure.

**Operation Black Tide.** Depart Motueka escorting two bombers over Tasman Bay. Interceptors, a moving storm, an engine failure, incoming warships and a friendly bailout force choices. A damaged runway diverts surviving crews. Also trigger convoy strikes, ace bounties, fuel emergencies, night navigation, carrier support and communications outages from the changing battlefield.

**Combined operations.** Carriers, destroyers, patrol boats, cargo ships, battleships, submarines, landing craft, rescue boats and tankers. Airfields, hangars, radar, AA, fuel, bridges, convoys, coastal batteries, ammunition sites and industry. Track collapsing structures, persistent fires, secondary explosions, damaged runways, sinking ships, oil, debris, craters and smoke over distance.

## Scenery priorities

| Rank | Location | Purpose | Score |
|---:|---|---|---:|
1|Queenstown and Wānaka|Mountain duels and lake landings|100|
2|Abel Tasman and Tasman Bay|Motueka Airport, coastal patrol and rescue|99|
3|Milford Sound|Fjord pursuits|99|
4|Lake Taupō and Tongariro|Volcanic and open-water combat|98|
5|Marlborough Sounds|Channel ambushes|97|
6|Pacific carrier archipelago|Naval operations|97|
7|Aoraki / Mount Cook|High-altitude flight|96|
8|Auckland and Hauraki Gulf|City and maritime approaches|95|
9|Kaikōura|Mountain coastline|95|
10|Wellington Harbour|Crosswinds and urban terrain|94|
11|Tropical volcanic islands|Jungle, rivers and crater lakes|93|
12|Antarctic research station|Snow and poor visibility|93|
13|Norwegian-style fjords|Narrow strike corridors|92|
14|Desert canyon|Racing and pursuit|91|
15|Alpine winter valley|Snow operations|91|

Proposed square side lengths are 10 km training, 20 km arena, 50 km standard multiplayer, 100 km combined warfare and 250 km exploration. Long-term, stream regional NZ terrain. Use level of detail, procedural infill, a floating origin and incremental loading.

## Immersion and visual budget

| Impact /10 | Low cost | Medium cost | High cost |
|---|---|---|---|
10|Atmospheric perspective|Damage and debris, explosion lighting, engine fires, detailed materials|Volumetric clouds and ocean reflections|
9|Wingtip condensation, tracers and ricochets|Cloud shadows, smoke columns, canopy reflections, heat distortion, whitecaps, wakes, spray, sun shafts, procedural vegetation, camera response, canopy rain, lightning|Measure sustained weather cost|
8|Filmic grading|Dynamic aircraft shadows| |
7|Subtle glare and lens dirt| | |

Animate propeller blur, stall vibration, turbulent gauges, runway dust, prop wash on grass, brake smoke, exhaust staining, contrails, high-G vapour, metal reflections, delayed sound, scattering seabirds, droplets and wind-blown smoke. Pool transient lights and particles. On lightweight hardware retain hit cues, silhouettes and readable instruments first.

## Many screens, one crew

**Cockpit and gunnery in Fly v28.** The Cessna, Spitfire, Zero, Corsair, Mustang and Mitchell show airspeed, bank, altitude, heading and power on aircraft-specific panels. The Catalina retains its own cockpit. Preparing cockpit materials before flight reduces first-view work, and switching between locked and chase views follows the moving aircraft immediately. The pilot sight shows lead and burst cues. The gunner can check trigger state and turret limits, and controls-only aim stays aligned with the nose when the pilot changes views.

**Instrument readability.** The six shared instrument panels now use larger numbers, brighter major ticks, arrow tips and separate unit labels that stay visible as the needles move. The night palette uses warm highlights. Set `COCKPIT_NIGHT=1` for midnight captures with `python -u tests/hosted.py --only cockpits`.

**Pilot controls and panel glance.** In cockpit view, hold **End** or press and hold **Panel** to look down at the instruments. Release to face forward. Reassigning End to another action leaves the Panel button available. The Mitchell's linked columns, yokes and rudder pedals follow the flight controls. The Catalina has a hinged column and moving flap lever. The Cessna and fighters also use control deflections to animate their controls.

**View switching.** Use **V** by default or press the camera button to cycle through stations. The Catalina includes Blister and Winch views. Opening settings there and applying unrelated changes keeps the current station. Explicitly choosing a different camera or resetting settings changes the view. Test the return to forward aim after releasing Panel, losing focus and cancelling a touch.

**Emulated devices.** In [mobile Edge emulation](tests/team_mobile.py), one pilot and 15 bots completed a team match. Two-finger steering and firing, scrollable standings, rotation and touch rematch passed. A synthetic microphone exercised Team and Room push-to-talk in both orientations. A [simulated Xbox controller](tests/held_fire.py) verified that holding fire through a 16-aircraft relaunch or resume requires a fresh press. Repeated Space key events also stayed quiet.

**Next checks.** On a physical Galaxy S24 Ultra, measure first and repeat view changes with a remote gunner. Check portrait readability in daylight and at night. On a slow host uplink, compare crew video, low-data video and controls-only play while the team uses real microphones. Record voice dropouts, time from trigger press to hit confirmation and recovery after a connection gap. Interactive cockpit switches and independent 3D rendering on crew devices remain open. Live crew views still use streamed images.

A desktop pilot with a yoke, phone gunner with Xbox controller, tablet navigator, laptop rear gunner, phone bombardier and tablet engineer can share one aircraft. Other players escort or fly the rescue aircraft. Independently render each station from shared state where supported. Retain a low-data video option and controls-only mode.

| Role | Task | Engagement /100 |
|---|---|---:|
Pilot|Flight and navigation|100|
Gunner|Defensive weapons|98|
Bombardier|Bombsight and targets|97|
Navigator|Map and waypoints|94|
Flight engineer|Engines and damage control|93|
Rescue operator|Winch and casualty recovery|92|
Radio operator|Communications and detection|88|
Air traffic controller|Friendly coordination|87|
Squadron commander|Assignments and team direction|95|

Pilots can move and resize flight controls and save separate layouts for each orientation. Mobile goals include gyro aim, touch maps and cockpit switches, independent cameras, gauges, optional haptics, wired or wireless controllers, second displays, simpler rendering and both orientations. Release held inputs on focus loss.

## Career, records and recognition

**Pilot logbook.** Open the logbook in the lobby to see your rank, progress toward promotion and the latest 100 flights by aircraft and mode. Lifetime totals start with the records still in this browser. Earlier discarded records cannot be recovered. As flights leave the list, their statistics and earned badges stay in your career. Clearing site data removes the career. With browser storage blocked, new results last for the current page session.

**Pilot profiles and portable saves.** The original pilot keeps the existing career. Create or rename pilots in the logbook to give each person separate flight records, progress and solo paint on a shared device. Under **Transfer pilot**, use **Download backup** to save a JSON file and **Import backup** to restore it as a new pilot. The file carries the pilot name, recent flights, older totals, equipped paint, offline Dogfight loadout and recorded rescue and circuit bests by map. It omits multiplayer match references and room credentials.

**Next transfer check.** Move a career with over 100 flights from desktop to a physical phone. Import it alongside a pilot with the same name, reload and compare rank, badges, lifetime totals, paint, aircraft, weapon and personal bests. Log one more flight and transfer it back, checking that the original career remains unchanged.

**Account prototype · local testing only.** Public account hosting is deferred by request. Run `npm run build` and then `npm run start:accounts` on localhost. In **Pilot logbook → Online account · local test**, create an account with test credentials, sign in and save one pilot. The local SQLite database keeps the save across restarts. Loading creates a new browser pilot. Replacing a save requires confirmation, and a stale copy cannot overwrite a newer revision. The public game continues to use local profiles and file transfers.

**Account priorities before public hosting**

1. Add password changes, recovery and a way to sign out other devices.
2. Let pilots export their account data, remove a saved pilot and delete an account with clear confirmation.
3. Show both save dates and pilot details when edits conflict. Offer to import the remote copy separately while preserving offline flights.
4. Verify database backup and recovery, retention rules and device handoff. Review hosting costs and obtain approval before enabling public accounts.

**Promotion.** Every ten seconds of logged flight time earns 1 XP. Kills add 3 XP each, assists 2 and rescues 6. The combined bonus cannot exceed half the XP earned from flight time. Pilots can reach every rank through flying alone.

**Service medals.** Track low flying, landings and peak altitude in the pilot logbook. Carrier qualification, emergency landing, gliding, engine or wing damage, severe storms, low flying, personal rescues, full-crew victories and sole-survivor team wins each have a medal. These grant no combat advantage.

**Earned badges.** First flight requires one record, Wingman one assist, Ace five kills in a single flight and Lifeline one rescue. Arena respawns count toward the same flight.

**Solo paint.** Open **Pilot logbook → Solo paint**. The preview arrows cycle through all four finishes on a sample aircraft, including locked colours, without changing the saved selection. Choose an unlocked swatch to apply it on the next solo launch. Stock and Rescue are available immediately. Lagoon and Night unlock at 30 and 120 XP. The preview uses a single illustration, so exact markings vary by aircraft. Multiplayer keeps standard markings.

Solo Pacific and Tasman free flights also have a **Finish flight & log** action in the paused lobby.

**Next milestone — shared markings.** Preview each airframe’s actual paint scheme and share equipped colours in co-op. Verify that another pilot sees the selected paint after joining mid-flight and that team markings remain legible. Paint choices must leave aircraft access, handling, damage and weapons unchanged. Automatic cross-device sync and the human rescue award remain open.

| Rank | Career XP |
|---|---:|
| Cadet | 0 |
| Pilot | 30 |
| Senior Pilot | 120 |
| Flight Lead | 360 |
| Squadron Lead | 900 |
| Wing Commander | 1,800 |
| Group Captain | 3,600 |
| Air Marshal | 7,200 |

Tie future milestones to training, missions, combat qualifications, aircraft proficiency, squadron identity, campaign leadership, prestige and recognition. Keep competitive access equal. Reward variants, historic liveries, colours, nose art, insignia, uniforms, cockpit items, victory markings, aerobatic smoke, titles, medals and ribbons.

Track flight hours, aircraft, kills, assists, K/D, rescues, successful landings, bombing accuracy, survival streaks, flight duration, altitude, fastest circuit, most damaged safe return and emergency landings.

| Achievement | Award condition |
|---|---|
Ace|Five aerial victories in a sortie|
On a Prayer|Land with both engines disabled|
One Wing Wonder|Survive major structural damage|
Ditching Expert|Complete an emergency water landing|
Guardian Angel|Rescue a downed human|
The Sound of Silence|Glide to a landing|
Storm Rider|Cross a severe thunderstorm|
Deckhand|Land aboard a carrier|
Under the Radar|Fly 10 km below 30 m|
Band of Brothers|Finish a mission with a full human crew|
Kiwi As|Land at five NZ airfields|
The Last One Home|Return as sole squadron survivor|

## Performance and engineering

**Reference laptop** — Ryzen 7 6800H, integrated Radeon graphics reporting 2 GB, 16 GB system RAM. Aim for sustained 60 FPS with a 16.67 ms frame budget. Measure the browser's actual renderer, display refresh, viewport, internal resolution, average FPS, p95 and p99 frame times and dropped frames. Record warmup, test duration, preset, aircraft, AI count, weather, multiplayer load and power conditions when known. Run cold start, steady free flight, a busy storm dogfight with active crew video, low-altitude Motueka, multiple rounds and thermal soak. Separate software renderers from hardware benchmarks. A short run is provisional. Keep GPU tests isolated from parallel browser suites.

**Device targets** — high-end PC 120, standard desktop 60, integrated laptop 45–60 with this ThinkBook targeting 60, S24 Ultra 45–60, midrange phone 30–45, low-end phone 30, crew controls 30–60 FPS. Use automatic presets with optional manual overrides. Measure responsiveness alongside rendered frame rate.

**Short desktop measurement · 20 December.** [Edge on Radeon graphics](tests/arena_frames.py) averaged 59.74 browser animation callbacks per second over 12 seconds in cockpit view against 15 local Cadet bots. The viewport was 1280 × 720 and the internal buffer was 1120 × 630. Frame intervals reached 16.8 ms at p95 and 17.1 ms at p99. Sustained performance with a full internet room and live crew video remains unmeasured.

**Remote motion and aiming.** Arena aircraft move between updates using at most 75 ms or 12 m of predicted travel. After 800 ms without an online arena update, stale aircraft and their aiming cues disappear until updates resume. The lead cue accounts for the distance between the chase camera and the muzzle and, online, up to 150 ms of recently measured round-trip delay. The referee still decides hits. The next playtest should compare the predicted intercept with confirmed hits under variable delay.

In a [controlled replay](tests/arena_motion.py) with uneven 20 Hz updates and simulated 60 Hz rendering, both the aircraft marker and lead cue advanced on all 48 frames between packets. A [synthetic 150 ms round trip](tests/arena_aim.py) moved the crossing target’s lead 22.4 pixels relative to its marker while the marker drifted less than one pixel. The stationary target showed no measurable shift. A [relay interruption](tests/arena_silence.py) cleared stale contacts and aiming cues, then restored them when updates resumed.

In co-op, AI escorts interpolate with the lead aircraft between 20 Hz snapshots. A change in survivor count takes the new positions immediately. Formation updates resume from the fresh pose after a sender gap over 500 ms. This removes an extra delay after pauses while keeping the normal buffer unchanged.

**Engineering scores** — server simulation, lag compensation/interpolation and hit registration 100 each. Persistent server rooms and adaptive graphics 99. Independent crew rendering 98. Pooling, streamed terrain/LOD and multiplayer regression tests 97. Compression, progressive loading and floating origin 96. Instancing 95. Worker physics 94. WebGPU with WebGL2 fallback 93. Persistent player storage 92. Regional servers 90.

Profile before replacing a renderer. Reduce pixel cost, shadows, overdraw, shader complexity and draw calls as measured. Build lightweight custom simulation, culling, batching or rendering paths where profiles support the work. Compare the same camera route on hardware before adopting a new engine. Preserve controls, physics, hit timing and shared gameplay across presets.

## Baseline estimates

These are the original subjective design ratings out of ten. Reassess after playtests. Target 9.5 except where listed.

| Category | Starting estimate | Target |
|---|---:|---:|
Core concept|9|10|
Flight mechanics|7|9.5|
Aircraft exteriors|6.5|9.5|
Interiors|5|9.5|
Ocean|7|9.5|
Terrain|5.5|9.5|
Vegetation|5|9|
Environment|6.5|9.5|
Destruction|5|9.5|
Multiplayer connectivity|7.5|9.5|
Multiplayer gameplay|5.5|9.5|
Lobby|6|9.5|
AI|5|9|
Sound|6|9.5|
Modes|5.5|9.5|
Progression|2|9|
Replayability|5.5|10|
Polish|6|9.5|
Overall estimate|6.2|9.5|

## Themed milestones

1. **Battle Ready** — networking, lobby, controllers and damage.
2. **Air Superiority** — team deathmatch, free-for-all, scoring and independent lives.
3. **Broken Wings** — structure, engines, fire, bailout and wreckage.
4. **Pacific Strike** — bombers, torpedoes, ships and ground targets.
5. **Living Skies** — clouds, lighting, weather and contrails.
6. **Squadron** — achievements, liveries, career and records.
7. **New Zealand** — expand Tasman, Queenstown, Milford and Taupō.
8. **Open War** — persistent battles, territory, airfields and objectives.
9. **Mayday** — parachute survival, player rescue and cooperative recovery.
10. **World of Flight** — civilian routes, skydiving, editing and exploration.

## Verified milestones

- 2026-12-27 · `d96281c` · Fjord Pursuit opens three solo and co-op routes in Milford Sound. Full flight simulations reached all exits in under four minutes at 30 and 60 Hz. Human difficulty feedback and a Milford rescue remain open.
- 2026-12-27 · `787f0d6` · Shared Milford Sound. Pilots switch regions without leaving the room. A navigator can steer the lead toward a landmark while another pilot flies independently. The queue reserves spare runway stations and supports late joins. Internet latency at full capacity and sustained phone rendering remain to be measured.
- 2026-12-27 · `6c6decb` · Milford Sound / Piopiotahi opens to solo Free Flight. Low fiord entry, Mitre Peak, Stirling Falls, Runway 11 approach, Runway 29 and cold start. Multiplayer and pursuit routes remain open.
- 2026-12-27 · `0c1847a` · Wānaka Skydive and solo Free Flight jumps. Wānaka and Motueka both offer a full climb and a short practice final.
- 2026-12-27 · `00fce79` · Wānaka in solo and multiplayer Team battle, Free-for-all and Air Tag. Pilots and bots launch over Glendhu Bay. The arena and client sample the same terrain triangles and raised water surface.
- 2026-12-27 · `dd3207b` · Multiplayer → Free flight · Wānaka. Start together at NZWF or over the lakes. Late pilots can join by invitation or public listing. Ops has a live chart for both Wānaka and Queenstown.
- 2026-12-27 · `b6bbc25` · Solo Play → Free flight · Wānaka. Take off from runway 11 or choose a final approach, Glendhu Bay, Roys Peak or Hāwea. Land the Catalina on either lake. Shared flying and competitive modes remain open for this region.
- 2026-12-27 · `5412916` · Mountain Rescue in Solo Play and Multiplayer. Choose Queenstown Hill, Walter Reach or Southern Narrows. Fly the six-minute mission or practise the water approach. A second pilot can take the pickup after the first finds the signal.
- 2026-12-27 · `ae01034` · Multiplayer → Free flight · Queenstown. Share the host aircraft type and weather, fly independently and use the chart to regroup. Pilots can cycle destinations or invite Ops to guide them.
- 2026-12-27 · `3a55799` · Select Queenstown in Free-for-all, Team battle or Air Tag, solo or with a crew. The relay and local game agree on mountain cover. Shared sightseeing, mountain rescue and Wānaka remain open.
- 2026-12-27 · `43273ae` · Solo Play → Free flight · Queenstown. Choose The Remarkables, Queenstown Bay or Final approach, or take off from NZQN cold or running. Cycle nine destinations. Select NZQN to see final alignment and glide cues when inbound. Competition, rescue and Wānaka expansion remain open.
- 2026-12-27 · `a6d06a1` · Pilot logbook → Service medals. Ten illustrated goals appear in flight history and debriefs. The new counters start with flights on this build. Records survive log rollover and portable backup. The Last One Home currently rewards a team victory as the only surviving allied pilot. The squadron return and five-airfield Kiwi As are still open.
- 2026-12-27 · `3441428` · Solo Play or Multiplayer → Operation Blackout. In a B-25 on High, drop on the radar cue to weaken gunboats, then sink two. Or pass radar and hit fuel first to stop future waves, then scout two boats at 60–450 m. Overfly the tender at 60–450 m to finish. The other site is optional.
- 2026-12-26 · `5b29349` · Multiplayer Canyon Racing for 2–12 pilots. Shared start, gate checks, penalty-adjusted results and automatic room return.
- 2026-12-26 · `56ac2c0` · Solo Canyon Racing now supports forward, reverse and surprise routes, local ghosts, split timing, a two-turn chart preview and interactive replay.
- 2026-12-26 · `f31eec9` · Canyon Run, Hurricane Hunter and Pacific highland scenery. Rift Valley and Fjord Run each have a 10.8 km course.
- 2026-12-26 · `9252d1e` · On-demand edge smoothing and aircraft contact shadows in Flight settings. Standard rendering stays the default.
- 2026-12-26 · `8390fa6` · Optional photographic sky and aircraft reflections. Normal flights have no panorama download.
- 2026-12-26 · `bfc5f8a` · Manual engine settings for local pilots, lever bindings, temperature readouts, cockpit RPM and sound. Automatic for AI, remote pilot input and timed circuits.
- 2026-12-26 · `3a52c67` · Single-engine Catalina flight in formation combat. Local and remote aircraft share the existing hull signal.
- 2026-12-26 · `6ca066b` · Cessna and Spitfire fittings in flight and in the hangar. All eight matched views retained their draw counts.
- 2026-12-26 · `d9a082b` · Time trial debriefs compare a recorded personal best and the current lap on all six courses. Times without a trace keep split comparisons only.
- 2026-12-26 · `30fade3` · Co-op pilot paint, shared Mitchell skins and fighter team bands for pilots and bots.
- 2026-12-26 · `7c9eab0` · Terrain charts for all Pacific regions. Expand with N or the corner control to see relief, scale and summit details. Dispatch previews retain gate routes and carrier locations.
- 2026-12-26 · `524538e` · Seated WebXR in solo free flight, circuits, rescue and aerial firefighting. Enter VR on a supported browser, face forward and use F8 to recenter. Escape returns to the previous view. Physical headset checks remain open.
- 2026-12-26 · `1a2b17c` · Rescue radio. Use C with default bindings or MARK. Gunner and pilot mark the current sighting for ten seconds. Ops identifies the nearest remaining task or the tender.
- 2026-12-26 · `eb3d234` · Solo Play → Custom mission and Multiplayer → Rescue crew. Fly a peaceful evacuation or set two rescues and a gunboat on Veteran for an interception after the first pickup.
- 2026-12-26 · `56d81f0` · Crash playback. Ground debris skids, water debris sinks and the camera follows the airframe. A collision need not destroy both planes. Existing rescue, bailout and nonfatal mission recovery paths remain distinct.
- 2026-12-26 · `7d58810` · After a network interruption, pilots can reconnect to a surviving arena or start a new private room after a closed co-op flight. A suspended heartbeat probes once before declaring a timeout.
- 2026-12-26 · `896d785` · Solo Play or Multiplayer → Coastal Strike. Fly the B-25 High approach, release at the gunboat and coastal radar cues in sequence and turn home. Either objective can be completed first. Cross the tender at 60–450 m to finish. No fighter waves.
- 2026-12-26 · `c0bf18e` · Operation Breakwater. In a B-25 on High, drop on the first gunboat at the cue and continue straight to bomb the radar. A direct hit cuts the last pair from the pursuit. Finish the boats and cross the tender at 60–450 m. Let the opening 45 seconds expire without sinking a boat for recon.
- 2026-12-26 · `34135d8` · Select Free-for-all, Team battle or Air Tag, then Tasman · Motueka in Solo Play or Multiplayer. The Tasman starts are airborne. Quick Play, carrier launches, flag and zone objectives use Pacific locations. Two local browsers exercised a delayed guest entry with a failed first download, gunfire delivery, moving bots, return to the same lobby and complementary Air Tag roles.

- 2026-12-26 · `3cd08fb` · Motueka scenery. Local Edge 159, Radeon integrated D3D11, 1280×720, single C172 on approach from 2.9 to 2.4 km. Baseline v86 and final both measured 59.91 FPS over 600 animation frames, median 16.7 ms, p95 16.9 ms and p99 17.2 ms. A short display-limited comparison cannot measure GPU headroom or physical phone performance. The town and orchard artwork is illustrative. The elevation source and collision heights are unchanged.

- 2026-12-26 · `65b78fc` · Solo Play → Flight school & contracts → Motueka Skydive. Keep the Cessna on 222° at 88% power. Exit above 600 m AGL within 1.6 km. Open early for a long glide or try a late exit near 315 m with reserve deployment at 240 m. Steer with left/right, drive forward with up and flare below 12 m with down. In solo Tasman free flight the same exit appears inside the jump window.

- 2026-12-26 · `fed9e2d` · Tasman assisted glide from 2 km through boarding, plus simultaneous taxi pickup and airborne cover with 250 ms added inbound delay in three local browsers.

**26 December 2026 · Human rescue · 739e77e.** In Free flight · Tasman select Liferaft drill, then sinking or bailout. In multiplayer a ready Wingman gets a Catalina after splashdown. Start 145 m away on water or 2 km out in the air. The crew sends SOS and fires a flare when the aircraft reaches 100 m. Taxi within 60 m at 23 kt or slower and remain alongside for three seconds. Other pilots may circle or collect. The launch answers instead when no rescue pilot remains.

**26 December 2026 · Tasman liferaft · b1d1992.** In Solo or Multiplayer, choose Free flight · Tasman, then Liferaft drill under Starting position. The pilot or Operations has 30 seconds to send SOS. When the launch reaches 40 m, fire a flare within 18 seconds to finish the pickup. This is a shared aircraft with a computer-controlled rescue boat.

**26 December 2026 · Squadron controls · 46279db.** Select ••• next to a pilot in Squadron or Crew. Hosts can remove a pilot while others continue flying. Locking prevents all joins until unlocked. Anyone can save a local incident report about another pilot. No report leaves the device automatically.

**26 December 2026 · Public flights · f7bc381.** On Fly, rooms start private. In Host / Join, select List publicly to let other pilots find a room. Browse public flights to see the map, mode and occupancy. Choose Join and a station or Wingman. Unlist to stop public discovery while keeping codes valid. Lock to prevent new joins. Unlocking and changing hosts leave the room unlisted. The separate LAN-only relay retains legacy discovery.

**26 December 2026 · Liferaft rescue · 79eb3b3.** If your Catalina sinks in a multiplayer arena, choose Signal SOS or press the bailout key. A friendly Catalina can taxi within 60 m at 23 kt or slower for three seconds. In free-for-all any human Catalina can help. You can still choose to respawn. SOS expires two minutes after sinking.

**26 December 2026 · Catalina damage control · e1fa4f9.** Choose Free flight · Pacific → PBY Catalina → Airborne, no naval targets, then Hull leak drill → On. Keep level at idle below 15 kt. Press R or tap Pump once. Ops can start the pump from the hull camera. Hold steady for eight seconds. Select takeoff flaps, use full power, raise the nose at 60 kt and climb to 55 m. Ordinary Pacific Catalina flights can spring a leak when damage leaves at most 65% hull. Arena rules remain separate. Special nature, evacuation, circuit, duel, Breakwater and Tasman missions are excluded.

**26 December 2026 · Carrier qualification · 90d65cf.** Fly the Corsair at about 100 kt with gear down. Aim for wire three. After service, advance to at least 90% power and climb through 55 m beyond the bow.

**26 December 2026 · Pacific Strike · a5f7f3e.** Choose Naval patrol or Operation Breakwater and select Low. Switch racks with / and release with Z or tap the weapon switch and TORP. Keep level between 8 and 85 m and align the circle with the diamond. B-25 Ops can switch with T and release using the action button. Wing pilots have their own reload.

**26 December 2026 · Guardian Angel · 4822a5f.** Hold the bailout key (default C) when damaged above 100 m. Steer with roll and tap the key again to signal. A human Catalina on your team, or another pilot in free-for-all, can taxi within 60 m at 23 kt or less and hold for three seconds. SOS ends two minutes after bailout. Manual respawn stays optional. Voice → Nearby transmits to pilots including opponents, entering at 950 m and leaving beyond 1 km. The three-client test decoded synthetic microphone audio. Earned paint carries into arena battles.



**26 December 2026 · Fly v76 · 2fb063e.** Solo Play → Relief operations connects three missions based on each outcome. Play Island Freight and Precision Formation independently. Circuit now offers personal ghosts and local splits. Hold the Sky and Island Hop award forward spawns. View the [offline visual history](VISUAL_HISTORY.html) in the original workspace. The first 12 milestones cover 13–26 December.

- 20 December 2026 · `1fbe15a` · Fly v40 · Edge covered 15 bots offline, control battles, rematch and career logging. A 40-second local beta test retained the draw and standings after socket closure.

- 20 December 2026 · `2cc8465` · Edge covered Solo vs bots with four opponents, two allies and retry, plus menu navigation with emulated Xbox and Logitech controllers.

- 20 December 2026 · `71caa64` · Two pilots tracked all three Island Hop sectors. Edge also covered gunner input and confirmed aircraft hits.

- 20 December 2026 · `26d80c8` · Fly v36 · Ranks 2 and 9 · Recoverable wingtip strikes, directional damage and bot evasive breaks.

- 20 December 2026 · `5c4d1c6` · Fly v34 · Rank 1 · Configurable team match duration, synchronized clocks for late joins, overtime and rematch reset.

- 20 December 2026 · `76e4866` · Fly v33 · Rank 2 · Optional enemy collisions and traffic warnings in arena battles. Friendly aircraft remain protected.

- 20 December 2026 · `d9dcfe9` · Fly v32 · Ranks 2 and 7 · Six shared aircraft wrecks persist across respawns for up to 90 seconds.

- 20 December 2026 · `99f8754` · Fly v31 · Rank 2 · Arena fires spread from engines to wings. Pilots and bots can trade speed for recovery.

- 20 December 2026 · `81e4896` · Fly v30 · Rank 2 · Independent Catalina engine hits, power loss, rudder recovery and repair in team and free-for-all battles.

- 19 December 2026 · `9049c4b` · Fly v29 · Hold the Sky adds a contested sector to persistent team battles. Shared scoring verified live on Coral.

- 19 December 2026 · `bee8329` · Rank 7 · Shared gunboat wrecks, surface slicks and pooled impact effects shipped in Fly v27.

- 19 December 2026 · `d9b4c55` · Rank 7 adds physical crash fragments, surface effects, a camera hold before results and a shared final kill replay. Wrecks are temporary. Rank 8 starts with a local pilot logbook.
- 19 December 2026 · `d94c2fc` · Rank 9 adds energy management, damaged teammate cover, target sharing and a check for friendlies before firing. Continue measuring Cadet pacing.

- 19 December 2026 · `78fd21c` · Rank 6 connects air attacks, a coastal fort and naval patrols. Destroying the radar halves gunboat range and slows fire. Check concurrent crash effects work before starting rank 7.

- 19 December 2026 · `899e518` · Rank 5 adds Operation Breakwater. The first 45 seconds determine whether the flight receives strike or reconnaissance orders. Rank 6 can build on this patrol with destructible coastal infrastructure.

- 19 December 2026 · `f0a2e31` · Rank 4 reaches six playable combat aircraft with the B-25 Mitchell. Crew can defend the bomber and release bombs in Pacific Free Flight. Competitive modes still use the Catalina. Next is rank 5, dynamic missions.

- 19 December 2026 · `a99ab7b` · Rank 4 adds the P-51 Mustang and replicated landing gear in formation flights. Five of the first six combat aircraft are playable. Next is the B-25 Mitchell.

- 19 December 2026 · `59633e3` · Rank 4 adds the A6M Zero and fighter handling tips in the lobby. Four of the first six combat aircraft are playable. Next are the P-51 Mustang and B-25 Mitchell.

- 19 December 2026 · `817e81b` · Rank 4 adds the F4U Corsair. High storm dogfight at 1080p averaged 59.91 FPS with adaptive resolution on Radeon hardware. Next aircraft is the A6M Zero.

- 19 December 2026 · `2e2b027` · Team Deathmatch pilots can direct their microphone to teammates while still listening to room calls.
- 19 December 2026 · `94e85f1` · Rank 3 adds shared loadout previews and individual wingman equipment in Catalina Free Flight and Co-op. The three presets are variants of one aircraft. Rank 4 still needs distinct aircraft.

- 19 December 2026 · `9019f15` · Rank 3 adds Pacific map voting to the room and dispatch screen. Host selection stays explicit. Per-player loadout visibility remains open.

- 19 December 2026 · `bdfc8cf` · Rank 2 adds a deliberate bailout above 100 m, with controller bindings, a parachute descent and attacker credit. Survivor retrieval, controllable canopy flight and longer rescue missions remain open.

- 19 December 2026 · `4710a66` · Rank 2 adds water recovery for damaged human pilots in both arena modes. Bailout and survivor rescue remain open.

- 19 December 2026 · `a454bbc` · Rank 2 adds live breakup and a survivor camera to arena battles. The pilot sees the fall while the server continues the match. Bailout and ditching remain open.

- 19 December 2026 · `9b32eaa` · Rank 2 now covers localized gun damage in free-for-all and team battles. Players can compensate for damage until the aircraft is lost. Breakup in larger matches, bailout and ditching remain open.

- 19 December 2026 · `76f228a` · Team assists, selectable kill targets, final team scores, rematches after host changes and improved bot dive clearance.

- 19 December 2026 · `34f00b5` · Duel fragments keep moving during the impact hold and throw spray or dust at their own point of contact. Recovery, ditching and arena damage remain open.

- 19 December 2026 · `d0ae921` · Independent AI counts and skills in team battles and co-op, free-for-all opponents, solo bot starts and human priority at capacity.

- 19 December 2026 · `0d8dd81` · Team Deathmatch with balanced entry, shared kill totals, friendly fire disabled and chart affiliations. Assists, win limits and side-specific voice remain open.

- 19 December 2026 · `3eb988c` · 16 room members, free-for-all, individual respawns, migration and room-wide voice. Team play, channel selection and real-world 16-device performance remain open.

See [the deployment log](CHANGELOG.md) for earlier releases. A shipped slice leaves other outcomes at that rank open.
