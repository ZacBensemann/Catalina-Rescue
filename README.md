# MAYDAY: PACIFIC — Multi-User Flying-Boat Co-Op

[Ranked development roadmap](ROADMAP.md) · Playable goals, immersion, advanced controls and hardware performance targets.

> **Multi-Agent Handoff & Backlog:** See [`FEATURES_AND_BUGS.md`](./FEATURES_AND_BUGS.md) for planned features & known bugs, [`CHANGELOG.md`](./CHANGELOG.md) for the central completed change log, [`GAME_DESIGN.md`](./GAME_DESIGN.md) for the 17-category (345-item) game-design prompt checklist, and [`AGENTS.md`](./AGENTS.md) / [`CLAUDE.md`](./CLAUDE.md) for the mandatory cross-agent handoff protocol (Astra / Neon / Claude). Every implemented feature, bug fix, or design upgrade **must** be crossed off in `FEATURES_AND_BUGS.md` / `GAME_DESIGN.md` and recorded in `CHANGELOG.md`.

A 60fps 3D browser game built with **Three.js + TypeScript + Vite**, featuring an **Age of Empires II-style Crew & AI Lobby**, live multi-controller support (**Honeycomb Alpha Yoke & Bravo Throttle, Joysticks, Xbox One controllers, and Keyboard/Mouse**), toggleable **Chase Cam & FPV Cockpit Cam**, rescue winching, sea-mine defusal, and AI patrol fighters & gunboats.

## Play online

**v59** · `1f2d512` · [Carrier takeoffs](#carrier-takeoffs) · [Squadron orders](#squadron-orders) · [Audio controls](#audio-controls)

### Your first flight

[Open MAYDAY Pacific](https://mayday-pacific.fly.dev/) and choose **Solo Play → Free flight**. Pick a **Map** to preview the islands on the chart. Change **Aircraft** to see the plane in 3D, then choose **Start free flight** to begin at 320 metres with the default **Airborne** start. For a marked route, try **Solo Play → Circuit**. The gold line on the chart traces the course.

In both **Solo Play** and **Multiplayer**, the mode list stays open on the left while you adjust flight settings on the right. The 3D aircraft preview sits between them. On narrow phones, the controls stack vertically.

Both menus offer **Free flight** over the Pacific. For New Zealand, choose **Solo Play → Tasman**. **Solo Play → Custom mission** opens the full mission editor.

On a keyboard, **Tab** to a category and use **Left / Right** to move between categories. Press **Enter** to open one, **Up / Down** to browse and **Enter** to select. **Home** and **End** go to the first and last choices. **Escape** closes the list without changing your flight.

Open **Multiplayer** to see room controls alongside the flight modes. **Host / Join** opens the room controls directly.

Hosts can share the invitation QR code and select **Choose flight** to set up the match. Guests pick a role and select **Ready up**. Check everyone's status in **Squadron** or open **Voice** to join the conversation.

In Dogfight, **CHECK 6 · HIGH +120m · 430m** means a pursuer is directly behind you, 120 metres higher and 430 metres away. **5** is behind to your right and **7** is behind to your left. Look for the ring around that contact on the map. With the map off, Control and Island Hop show a short CHECK cue beside the zone heading. Urgent flight warnings and altitude corrections take priority.

In the Catalina, switch to **BLISTER** to aim the right waist guns when no remote gunner is assigned. Drag on the view to aim, hold **Fire** separately and double-tap the view to recenter. **ARC LIMIT** means the airframe blocks the shot.

**Pause** keeps the current flight in view. Choose **Resume flight** to continue or **Flight setup** to open the main menu. Choose **Back to pause** to return without launching. Online play can continue while the flight menu is open.

**Photo mode** is available from the pause menu on a live solo flight, including local bot matches. Drag or use the right stick to orbit. Pinch, scroll or use the zoom buttons to frame the aircraft. Q and E roll the camera. R resets it. **Save PNG** exports the view without controls or HUD and restores your flight resolution. Closing the camera leaves the game paused. Online matches keep running and do not offer Photo mode.

Open **Hangar** to inspect the selected aircraft. Switch between **Exterior** and **Cockpit**, drag to look around and scroll or pinch to zoom. The aircraft arrows only change the preview. Use the paint name to cycle through finishes and **Apply** to equip an unlocked colour for your next solo flight. Closing the hangar restores your flight plan.

Open **Pilot logbook → Solo paint** to preview colours on the Catalina. Tap or click the arrows to browse every paint scheme, including locked ones. Your saved paint stays marked **Selected** until you choose an unlocked swatch for your next solo flight.

To check a new stick, open **Controls & Keybinds**, choose the device and press **Test inputs**. Move the stick, twist the rudder and sweep the throttle. Check that the dot moves in the expected direction and each button lights up. Press **Esc** or **Done testing**, then choose **Bind Axis** or a button action. Selecting a device keeps other controllers from taking the binding.

Open **Settings → Pilot → Controls & key bindings** in the lobby or during flight. In flight, press **O** or tap the settings cog. Bindings save immediately. Choose **Done** to return to your pending flight settings, then **Apply settings** to save those changes. You can also open **Controls & Keybinds** directly from the lobby. To fly with friends, open **Host / Join → Host a room** and share the invitation.

### Carrier takeoffs

1. Choose **Solo Play → Free flight**, pick a Pacific map and set **Start → Carrier · CV-47**. Use a Corsair, Mustang, Spitfire or Zero. Choosing a carrier with an incompatible aircraft selects the Corsair. The chart shows the carrier position. Breakwater uses an airborne start.
2. Advance the throttle to **90%** with **Shift**, your throttle lever or the touch power control. The catapult releases automatically. Hold power through the launch, climb clear of the bow and press **G** or tap the gear control to retract the wheels.
3. To start in the air again, select **Start → Airborne**. Each map remembers its own choice while the lobby stays loaded. In co-op the lead launches from the deck and wingmen join airborne.

In **Multiplayer → Team battle**, choose **Start → Team carriers** for a carrier on each side. The host sets this for the room. The default fighter is the Corsair. Each side has one launch lane. An eligible fighter can take the deck at spawn or respawn if the lane is free. Other pilots, Catalina crews and bots start airborne. Deck protection keeps your guns safe for up to ten seconds and ends sooner when you clear the launch area.

### Navigate menus with a controller

Focus the game tab and press a button to wake the controller. Release the buttons, centre the stick or yoke and let the hat return to neutral. The game waits for neutral input after connecting or returning to the tab so a held trigger cannot launch a flight.

| Action | Standard gamepad | Joystick or yoke |
| --- | --- | --- |
| Move the highlight | D-pad or left thumbstick | Stick, yoke or supported POV hat |
| Select or confirm | A | Trigger or button 1 |
| Cancel an edit or go back | B | Button 2 |
| Launch or resume from the lobby | Start | Highlight the flight button and press the trigger |

Highlight a flight mode and confirm it. For a list or slider, confirm once to edit, move left or right to change the value, then confirm again to keep it. Cancel restores the original value. Finish editing and close any open dialog before using **Start**. In solo flight, **Start** pauses by default. Press it again to resume.

**Names and room codes** use an on-screen keyboard. Select the name field under **Pilot logbook → New pilot** or **Rename**, or select **Callsign** or **Room code** in **Host / Join**. Move between keys and confirm each character. **Aa** changes case, **Del** removes the last character and **Clear** empties a name. After the fifth room digit, the highlight jumps to **Done**.

Choose **Done** to put the draft in the field, or cancel to keep the previous text. Then choose **Create**, **Save** or **Join crew** separately. The controller keyboard supports English letters, digits, spaces and hyphens for names. Use your device keyboard for other characters and for account fields.

### Solo dogfight

1. Outside a multiplayer room, choose **Solo Play → Solo dogfight**. If you see **Co-op**, leave the room first.
2. Pick a map and aircraft. Set **Enemy fighters** to 1–6 and **Friendly AI wingmen** to **None** or 1–3. Each side has its own **Cadet**, **Veteran** or **Ace** skill setting.
3. Choose **Fly solo** and destroy every enemy fighter to win. **Fly Again** repeats your setup.

You start at **800 m** in Solo dogfight. For a first sortie, try one Veteran wingman against two Cadets. For repeat lives, choose one of the offline battles below.

### Quick Play

Choose **Solo Play → Quick Play** to fly with bots or **Multiplayer → Quick Play** to host ready pilots. Every round has a fixed five-minute limit. The first round is a free-for-all on your chosen map. After the replay, choose one of three cards within 15 seconds. You can change your vote. The first tied card wins, and no votes picks the first card. The next round starts automatically. Use **Main menu** in solo or **Leave room** online to exit.

Quick Play rotates Free-for-all, Team battle, Carrier launch, Hold the Sky and Island Hop. The last two can finish early when a team meets the control objective. Ties at five minutes are draws. Regular timed matches retain overtime.

### Dogfight controls

Aim toward an enemy and tap **Lock** or **comma**. Red brackets identify the selected aircraft. The clock bearing and distance stay visible while it moves off screen. The gun sight still shows lead and alignment within range. Unlock manually or let the mark clear on destruction or beyond 3 km.

Hold **Rear** or **period** to check your six in chase, locked or cockpit view. Release to return immediately. Bind either action to a joystick in **Controls & Keybinds**.

**Climbing** works on every map. From cruise speed, retract gear and flaps, hold Shift for full throttle, release back pressure and tap U twice for +3% trim. Ease the nose down if you lose airspeed. Press H to reset trim as you level out. These are default keyboard bindings. The 1,500 m control-zone threshold only affects scoring.

The game approximates climb performance for each airframe. Excess power fades near service height, and a fast aircraft can trade speed for a brief climb above it. Reference variants used for tuning include the [Skyhawk](https://cessna.txtav.com/en/piston/cessna-skyhawk) at 4,267 m, [PBY-5](https://www.history.navy.mil/content/history/museums/nnam/explore/collections/aircraft/p/pby-5-catalina.html) at 5,517 m, [Mitchell](https://www.nationalmuseum.af.mil/Portals/7/documents/other/doolittle_raiders_infographic.pdf) at 7,376 m, [Zero](https://www.history.navy.mil/content/history/museums/nnam/explore/collections/aircraft/a/a6m2-zero0.html) at 10,000 m, [Spitfire](https://www.wwiiaircraftperformance.com/org/spitcom/mk5/spitmkVb_W3134.html) at 11,430 m, [Corsair](https://masseyaero.org/projects/corsair/) at 11,521 m and [Mustang](https://www.nationalmuseum.af.mil/Visit/Museum-Exhibits/Fact-Sheets/Display/Article/196263/AFmuseum/north-american-p-51d-mustang/) at 12,771 m. These are game tuning targets. Load, drag, damage and pilot technique affect the attainable altitude.

### Offline battles with respawns

Open **Solo Play** and choose **Free-for-all** or **Team battle** before disconnecting. Keep that tab open. Battles, bot pilots, scoring and rematches run on your device with zero network traffic for gameplay. Reloading the page may require a connection.

1. Check the battle settings directly below the heading. In **Free-for-all**, every bot is an opponent. In **Team battle**, you fly for Red.
2. Choose **Round ends by → Kills** for first to 10, 15, 20 or 30 kills, or **Time** for 5, 7, 10 or 15 minutes. Only one limit applies. Most kills wins a timed match. A tie continues until a pilot or team takes the lead. Assists earn points without counting as kills. For team objectives, **Hold the Sky** and **Island Hop** require 60 seconds of uncontested control. Island Hop moves the zone every 30 seconds.
3. Pick a **Map**, then choose **Aircraft** and **Weapon**. Set the number and skill of the bots last. You need at least one enemy. Raising the enemy count can reduce your allies to keep the roster at 16 aircraft, including you.
4. Check the roster above the launch button and choose **Start battle**. Try **First to 1 kill** to see the results and **Rematch** quickly.

For **Airborne** starts and respawns, offline free-for-all and team battles scored by kills use **800 m**, including **Unlimited**. Hold the Sky, Island Hop and standard hosted arenas use **550 m**. Flag Run formations stagger aircraft at 390–870 m.

Open **Lobby** to pause. The battle and its clocks stop. Choose **Resume flight** to continue or **End battle & log** to save the unfinished match as **Departed**. A completed battle records one result across all lives. **Rematch** starts a fresh score and log entry.

On screens up to 768 pixels tall, offline battles with seven or more aircraft start with **Standings** collapsed. The button shows your rank. Tap it for the full table. Score changes keep your choice in place.

### Round results

The report shows your kills, assists and losses alongside the standings. Five kills earn Fighter ace, three assists earn Wingman, and two kills without losing an aircraft earn No losses. The highest applicable distinction in that order appears once per round. A winning pilot without one of those distinctions sees Victory. These awards are for the round and do not change XP.

### Battle aircraft and weapons

In a solo battle, choose **Aircraft** and **Weapon** at setup. In a hosted battle, the host and each wingman can choose their own **Launch loadout** in the room. Check the roster to confirm your selection. The default is **Twin .50** guns on a Catalina, or on a Corsair with **Team carriers**. Pilots keep their own gun choice when Quick Play moves everyone to the next voted aircraft.

The **Next loadout** panel opens when you go down. Choose a Catalina, Corsair, Mustang, Spitfire or Zero and any of the three weapons.

| Weapon | Base damage per hit | Rounds per minute | Best use |
| --- | ---: | ---: | --- |
| Twin .50 | 14 | 600 | Trace a moving target and correct your aim during a burst. |
| 20 mm | 25 | 267 | Land four solid hits against a fresh 100-point hull. |
| Heavy | 34 | 171 | Make short firing windows count. A miss costs the longest wait between shots. |

Tap the arrows or press **7** to cycle aircraft and **8** to cycle weapons. Hold **Shift** with either key to go backwards. If a digit is bound to another action, use the arrows. On a D-pad or joystick hat, use left and right for aircraft and up and down for guns. After three seconds, press **Respawn**, **Enter**, or the displayed controller button when ready. Take as long as you need while the match continues. Changes take effect on your next life and preserve your points, kills, assists and deaths. Leave the selections alone to fly the same kit again.

**Pilot upgrade** activates at 30 career XP for the selected pilot. It adds 15% to your weapon damage when you start an offline free-for-all or team battle. Look for **+15%** beside the active loadout. Bot damage and multiplayer weapons stay unchanged.

### Camera and cockpit controls

Press **V**, use **Y** on an Xbox controller or tap the camera button. It shows your current view and the assigned keyboard shortcut. On a phone, keep steering with one thumb and tap the camera with another finger.

- The Catalina cycles through **Chase → FPV → Blister → Winch → Locked**. The other aircraft cycle through **Chase → FPV → Locked**. Each view follows the aircraft immediately. Tapping the camera button preserves your gun aim.
- In **FPV**, hold **End** or press and hold **Panel** with a mouse or finger to look down at the instruments. Release to look forward. Pausing or switching views cancels the glance. If you assigned **End** to another control, use **Panel**.
- Try a gentle bank, then change pitch and watch the wheel or stick move. On the Catalina, the yoke pivots from the deck and the amber paddle beside the throttles follows flap extension. The Cessna, fighters and Mitchell also show rudder pedal movement. The Mitchell's two wheels move together.

Choose a starting camera in **Settings → Pilot**. If you open settings from a Catalina crew view, leave **Keep blister view** or **Keep winch view** selected to adjust other settings without moving the camera.

### Crash and recovery

In Pacific or Tasman Free Flight, dive into the sea or ground to try the impact camera. The aircraft breaks into sections, with spray over water or dust over land. You get about three seconds to see the wreck before the result. Retry starts with a fresh aircraft. A controlled Catalina water landing still lets you float and repair in arena combat.

In multiplayer, crashes leave the other pilots flying. You can choose your next aircraft during the replay. A shot that wins Team Deathmatch triggers a final kill replay before standings. Bailouts retain their parachute view during regular play.

Veteran and Ace AI pilots can break away to cover a damaged teammate or avoid crowding the same target. They gain speed in dives and ease out of steep climbs to recover airspeed. Friendly pilots hold fire when a wingman is about to cross their burst.

**ADD POWER · EASE CLIMB** appears when you keep losing airspeed in a climb at low throttle. Increase power (**Left Shift** by default) and ease the nose down. If the target keeps climbing away, break off, level out and regain speed before turning back for another pass. If an arena bot is close on your tail, a sharp turn with enough airspeed can make it overshoot.

### Pilot logbook

Open **Pilot logbook** in the lobby. Choose a name under **Pilot**, or select **New pilot**, enter a unique name of 1–24 characters and press **Create**. Each pilot has a separate career, badges, personal bests and solo paint. **Pilot 1** inherits any records and paint already saved in this browser. **Rename** keeps that pilot’s progress.

**Finish your flight and leave multiplayer** before switching, creating, renaming or transferring pilots. These controls stay locked while a flight is paused, while you connect and while you are in a multiplayer room, even before takeoff.

**Personal bests.** Complete **Orange Smoke** or **Circuit** to set a time. The results show **New personal best** on your first win or a faster finish. Otherwise, look for **Best** alongside your time. After your first recorded win, open **Pilot logbook → Personal bests** to compare your fastest times in both modes. The table shows only maps where that pilot has a time.

Each pilot's latest 100 flights show the aircraft, mode, date, flight time, result, points, kills, assists, deaths and rescues. A completed arena match gets one entry across all respawns. Leaving an unfinished arena through the game records **Departed**.

In solo Free Flight, open **Lobby** to pause, then choose **Finish flight & log**. This logs the flight as **Completed** without having to crash.

When you rejoin the same arena, the logbook replaces **Departed** with the updated result. It uses the match ID and your public scoreboard ID to match records. Room codes and rejoin tickets stay out of the logbook.

**Solo paint.** Open **Pilot logbook → Solo paint** and choose Stock or Rescue. Lagoon unlocks at 30 XP and Night at 120 XP. Your choice appears when you next launch a solo flight. Multiplayer retains standard markings.

**Career and badges.** Flights still count toward your totals, rank and badges after they leave the latest 100. Earn **First flight** by logging a flight, **Wingman** by earning an assist, **Ace** by scoring five kills in one flight and **Lifeline** by completing a rescue.

**Pilot ranks.** Every 10 seconds of total flight time earns 1 XP. Each kill adds 3 XP, each assist adds 2 XP and each rescue adds 6 XP. Combined bonuses are capped at half your flight-time XP, rounded down. A five-minute flight earns 30 XP before bonuses, enough to reach Pilot and unlock the [offline weapon upgrade](#battle-aircraft-and-weapons). You can earn every rank through civilian flying alone. Ranks give no multiplayer combat advantage.

| Rank | Total XP |
|---|---:|
| Cadet | 0 |
| Pilot | 30 |
| Senior Pilot | 120 |
| Flight Lead | 360 |
| Squadron Lead | 900 |
| Wing Commander | 1,800 |
| Group Captain | 3,600 |
| Air Marshal | 7,200 |

#### Back up or transfer a pilot

1. Choose the pilot, then open **Transfer pilot → Download backup**. Save `mayday-pilot.json` somewhere safe. Repeat for each pilot you want to keep.
2. On the destination device, open **Pilot logbook → Transfer pilot → Import backup** and choose the UTF-8 `.json` file (up to 1 MB).
3. Check the newly selected pilot’s rank, history and paint. Import creates a separate pilot every time. If the name already exists, the copy gets a suffix such as **(2)**. Existing careers stay intact.

The file contains the local pilot name, recent flight records, totals for older flights, saved personal bests, selected paint and the pilot’s last offline Dogfight aircraft and weapon. The default Catalina with **Twin .50** is omitted. Older backups without best times or a saved loadout still work. If the loadout is missing, the pilot starts with the default pair.

The game recalculates rank, badges and eligibility for the Pilot upgrade from the flight records and totals. It leaves out multiplayer callsigns, room codes, match and scoreboard IDs, rejoin tickets and device settings. Anyone with the file can read the pilot name and flight history.

**Local saves.** Progress stays in this browser on this site. There is no automatic sync. Anyone sharing this browser can select its pilots. Clearing site data erases all local pilots, and backups cannot recover flights discarded by older versions. If storage is unavailable, download a backup before closing or reloading the tab.

#### Test pilot accounts locally

Use Node 24 from the project folder. Run these commands in order and leave the server running.

```sh
npm run build
npm run start:accounts
```

1. Open [the local game](http://127.0.0.1:8080), select a pilot and choose **Pilot logbook → Online account → Create account**. Use a **test password only**. There is no email recovery.
2. Choose **Save online**. Each account has one manual save in the local server’s `.mayday-test.sqlite` file. Saving again asks you to confirm before replacing it.
3. Open the same address in a second browser on this computer. Sign in and choose **Load as new pilot**. Check that the pilot’s history and paint match. Each load creates a separate local copy.

This test server accepts connections only from this computer. For transfers to a phone or another computer, use **Download backup** and **Import backup** as described above.

### Operation Breakwater

For moving ships, line up the gold impact cross with the diamond at the end of the ship’s course line. The number is the bomb’s fall time. Green means the bomb is ready and the predicted miss is under 24 metres. The guide assumes the boat follows its patrol and the bomb reaches sea level. Switch **Moving ship bomb guide** off in Settings to keep only the impact cross.

A gunboat destroyed by bombs or gunfire leaves a broken hull, foam and an oil slick. Smoke fades as the wreck settles. Wingmen joining later can still see where the boat went down.

Choose **Solo Play → Operation Breakwater**. Try the B-25 and hold your initial course. At the **DROP NOW** cue, tap Bomb or press Z. The cue predicts where a moving patrol will be when the bomb reaches sea level. Check for land in the flight path.

- Sink any gunboat in the first 45 seconds to earn 250 bonus points and unlock the strike. Sink the remaining boats.
- Otherwise, fly reconnaissance. Pass within 230 metres of two different patrols at 60–450 metres altitude. Sunk patrols also count. Wingmen can split up and share progress.
- Completing either objective awards 500 points. Follow the gold ring back to the tender and pass within 300 metres at 60–450 metres altitude for another 500 points. Any surviving pilot can finish the return.

**Optional radar strike** — Continue north after your first pass. The orange antenna on the chart marks the coastal fort. Bomb on the coastal radar cue or strafe the tower. Destroying it awards 350 team points, cuts the gunboats’ firing range from 550 to 260 metres and slows their fire. The radar does not count as a gunboat for the opening objective.

For untimed target practice, select **3 gunboats** instead.

### Fly the B-25 Mitchell with friends

Host a room and choose **Multiplayer → Free flight**, then select the B-25 Mitchell. Select three gunboats for a bombing run. Share the room code and have friends join as Gunner or Operations. One person can swap seats during flight.

- The pilot flies both engines on one throttle and fires the nose guns.
- The gunner selects nose or tail view and aims above the dashed line. The dorsal turret fires independently of the pilot. Downward view is for observation.
- Operations selects Bombsight. The cross predicts impact at sea level. Line it up with the projected ship diamond and tap **Drop bomb** or press A on a connected Xbox controller. The pilot and bombardier share the five-second reload. Hills can intercept a bomb before it reaches the cross.

The Mitchell also flies in Co-op Dogfight and on the Tasman map. Bombs are available in Pacific Free Flight.

### Fly the P-51 Mustang

Choose P-51 Mustang in Pacific Free Flight or Co-op Dogfight. The Mustang rolls well at speed. Make a fast pass, climb and turn back for another run. In a slow turning fight the Zero has the advantage. For a runway start, select Tasman and Motueka. Press G after takeoff to retract the gear. Formation pilots can now see each other lower the wheels.

### Fly the A6M Zero

Select A6M Zero in Pacific Free Flight or Co-op Dogfight. Try a slow climbing turn, then dive and compare how quickly you can reverse your bank. The Zero rolls more slowly in a fast dive. Its two cowl guns and two wing guns converge at 250 metres. For ground practice, choose Tasman and a Motueka runway or cold start.

### Fly the F4U Corsair

Choose the Corsair in Pacific Free Flight or Co-op Dogfight. Joining wingmen fly the same fighter. Cycle views with V and toggle the gear with G after takeoff. The six wing guns converge at 250 metres. For a runway departure, choose Tasman, Motueka and a ground start. You can also pick the Corsair in the [battle loadout](#battle-aircraft-and-weapons).

### Tight turns and stall recovery

**Fighter pitch assist is on by default.** If you previously saved a manual setting, the game keeps it. Pulling too hard in a turn can stall the wings even at cruise speed. On a keyboard, try short taps to tighten the turn gradually.

Open **Settings → Pilot → Fighter pitch assist** and choose **Apply settings**. The assist eases hard pulls and pushes near a stall on the Mustang, Spitfire, Corsair, Zero and B-25 Mitchell. Roll remains manual. The Cessna and Catalina are unchanged. Approach assist uses its own controls. You can still stall at low speed. Clear the checkbox to fly with manual pitch control. **Reset** restores pitch assist.

Watch for these cues in any camera view.

- **PITCH LIMIT** means the assist is reducing your pitch input.
- **EASE STICK** and a growing rumble warn that the wings are close to stalling. Ease off until the warning clears.
- **STALL · EASE STICK** and the warning horn mean the wings have stalled. Release the pull, let the nose drop and rebuild speed before pulling up gently.

### Choose your wingman loadout

When the host selects the Catalina in Pacific Free Flight or a Co-op dogfight, join as **Wingman** and choose a preset below Ready. The room roster shows what each pilot and crew member will fly. PBY Rescue has 160 hull points and a fast winch. PBY Gunship carries extra armor for 245 hull points. XP-44 Scout trades protection for a lighter frame and supercharged engines, with 120 hull points.

These are Catalina variants with the same twin .50 guns. Duel and First to 3 use matching Catalinas. Free-for-all and team battles have their own respawn loadouts. If the host switches back to Co-op before launch, your choice returns. Leaving the room clears it.

### Vote for a map

Open **Vote for a Pacific map** below the room roster. Choose an island preview to vote, choose another to switch or tap the same one to clear. Each connected person has one vote. Changing seats keeps your vote. Leaving the room clears it.

The host can apply the leading map with **Use** or choose any Pacific map at dispatch. Ties are up to the host. Votes leave readiness and the current flight unchanged. The briefing updates for everyone when the host changes the selection.

### Mountain flying and mixed squadrons

- **Fjord Run** follows a north–south channel into narrow coves below peaks up to 1,550 m. **Rift Valley** runs east–west between ridges and branching gullies up to 1,580 m. Both have a 14-gate circuit. Use the 8 km chart to plan a crossing.
- In Dogfight, choose a free-for-all or team battle and add bots. Expand **Bot aircraft** to set each slot or choose **Mix**. Team hosts pick each side separately. Try two Zeros for tight turns with a Mustang for high-speed pursuit. Catalina, Spitfire and Corsair are also available. Bot weapons remain Twin .50.
- When shot down, the camera can follow the surviving attacker while you choose a loadout. The camera stays with you when you score a kill. If the attacker cannot be tracked, the normal spectator view remains.

### Audio controls

Open **Settings → Audio**. Preview **Master volume** from 0 to 100% or switch **Game audio** off. Choose **Apply settings** to remember your preferences. **M** and the in-flight audio button share the same mute switch. Crew voice chat has separate controls.

- **Lobby music** plays the orchestral theme *First Light* after your first interaction. Listen for the engines as you launch.
- **Dogfight music** cycles through *Soundings*, *Pursuit* and *Squall*. The next track loads near the end of the current one.
- **Pilot radio chatter** enables generated pilot voices for contact reports, hits, kills and squadron replies. The pilots give way to live crew voice chat.

### Squadron orders

Choose **Multiplayer → Team battle** and add at least one allied bot. In flight, tap **Orders** or press the backtick key to open the menu. Tap a command or use its number while the menu is open. A custom flight binding takes priority over that shortcut.

| Key | Order | What your AI wingmen do |
|---|---|---|
| 1 | Cover me | Intercept threats near the pilot giving the order. |
| 2 | Attack | Engage an enemy ahead or the nearest enemy if the nose is clear. |
| 3 | Regroup | Form up on the pilot giving the order. |
| 4 | Defend | Guard the control zone or team spawn. |
| 5 | Free hunt | Return to independent target selection. |

The active order and countdown appear on the HUD. Orders last up to 30 seconds. A teammate can replace an order, and losing the issuing pilot or the assigned attack target ends it early. Human teammates keep flying their own aircraft.

### Team Deathmatch, free-for-all and voice

**Wingtip grazes** cost each aircraft 25 hull points and reduce roll authority on the struck side. Separate and steady the wings. Land on water and idle to repair. Bots now break away earlier in collision-enabled fights.

**Breaking a pursuit** works best within 320 m. Bank hard across an attacker’s line, then reverse as they pass. A Cadet takes longer to recover than an Ace. Bot pilots prefer another open target when two are already attacking one aircraft. Dogfight flight limits are 20,000 m for players and 5,000 m for AI pursuit in open combat. Aircraft performance still limits sustained climbs. Control points still require flight below 1,500 m.

**Timed rounds** are available under Multiplayer → Team battle → Time limit. Choose 1, 3, 5, 10 or 15 minutes, or leave it unlimited. Reach your kill target or bank 60 seconds in Hold the Sky or Island Hop to win early. When the round clock runs out, the team ahead on kills or control time wins. A tie goes to overtime until one team takes the lead. Late arrivals share the current countdown. A rematch restarts the round clock. Hosted rounds have no separate server countdown, including during overtime.

**Midair collisions** are off by default. In Dogfight, choose Free-for-all or Team battle and set **Midair collisions** to **On · Enemies**. Turn away when the red traffic alert appears. Opposing aircraft start on converging headings. Hard impacts destroy both aircraft without awarding a kill. Both pilots return after five seconds with an offset heading. Allies and pilots under spawn protection are exempt.

**Crash sites** appear as grey crosses on the expanded flight map. The last six wrecks stay in the battle for up to 90 seconds, including when you join late. Follow the smoke to find a wreck. Floating wrecks settle into the waves and sink during their final eight seconds. The debris is scenery and cannot damage you.

**Engine failures** apply in multiplayer team and free-for-all battles. One direct hit to a Catalina engine halves its power. A second knocks it out and starts a fire. **Reduce throttle to 10% or less for three continuous seconds** to put it out. Lower the nose to maintain airspeed. Adding power too early resets the countdown. The hull starts taking damage after four seconds, and after twelve seconds the fire spreads to the wing. Once the flames die down, bring the surviving engine back up gradually. The failed engine still needs repair. Look for smoke from the damaged side and a slowing propeller. Use right rudder for a left engine failure, or left rudder for a right engine failure. If both quit, lower the nose to preserve airspeed and glide to water. Idle below 15 knots for eight uninterrupted seconds to repair. Taking a hit or firing interrupts repairs.

**Leaving a match** — Open **Menu** during an online flight (Esc by default), then choose **Leave match**. This disconnects your pilot. Other pilots can keep flying in a hosted arena. On ordinary team and free-for-all results, choose **Crew lobby** to stay in the room or **Leave match** to disconnect. Quick Play uses **Leave room** during voting. Standard duels use the Catalina.

**Between rounds** — In Crew lobby, a wingman can choose a launch aircraft and gun for arena battles. If the selection still differs from the room after three seconds, check the displayed room kit and press **Retry loadout**. Quick Play votes open at full time even if the flight menu was open. Close Settings to reach the ballot before the 15 seconds expire.

**Solo exits** — Choose **Exit mission** to leave an unfinished rescue, circuit, Breakwater operation or solo dogfight. The log records a departure. Free flight retains **Finish flight & log** and solo arenas retain **End battle & log**.

**Flag Run** is available directly in **Solo Play** and **Multiplayer** on the six Pacific maps. Choose your aircraft and bots. Each side can launch one eligible fighter from a carrier if you select **Team carriers**. Other pilots and bots start in the air.

Fly through the enemy ring between 10 and 1,000 m after spawn protection ends, then fly through your home ring at the same altitude range. You can score while your own flag is away. Follow the gold compass arrow and read the route strip for the current order. Cover a friendly runner or bring down the rival carrying your flag. Losing the aircraft or leaving the pilot seat returns the flag. If a flag comes back while you are already circling its base, leave the ring and enter again.

The first team to three captures wins. At five minutes the higher score wins and a tie is a draw. **Cap** shows each pilot’s captures. A single capture earns the **Flag Runner** medal in the round report, and your logbook keeps the count with that flight. Quick Play keeps its existing rotation.

**Hold the Sky** is a team objective battle. Host a room and choose **Multiplayer → Hold the Sky**. Invite a wingman or add an enemy bot.

Fly inside the marked 800 m radius between 10 and 1,500 m. The first team to bank 60 seconds wins. A gold dashed circle means both teams are inside and both clocks are paused. Send one pilot to defend while others intercept. Extra aircraft help defend but do not speed up scoring. Bots count too. During the two-second airborne spawn shield you cannot score or fire. [Deck launches](#carrier-takeoffs) have a separate launch shield.

**Island Hop** uses the same scoring rules. Choose **Multiplayer → Island Hop**. The active zone cycles through three sectors every 30 seconds. Your team keeps its banked time across moves. Watch the **Sector** countdown. In the last eight seconds, **NEXT** gives the bearing to the upcoming sector. Send a wingman ahead while you hold the current zone until the switch.

**While you respawn** · If gunfire brings you down, the camera follows the falling aircraft. After impact or a crash, you can watch a surviving teammate, or another pilot in free-for-all. Use **Next loadout** to [change aircraft or weapons](#battle-aircraft-and-weapons). The battle continues and the controls return automatically when your five-second countdown ends. A winning kill ends the round.

**Damage in battle** · A damaged wing pulls you into a roll. Counter it with opposite stick. A damaged tail weakens pitch and yaw, so start pulling out of dives early. The HUD names the damaged part. Look for smoke from heavily damaged wings or tails. Rejoining keeps the damage until you repair or respawn.

**Bail out** · In Team Deathmatch and Free-for-all, a damaged pilot at least 100 m above sea level can hold **C** or the **Hold to bail out** button beneath Standings for one second. Release early to cancel. You can remap the key or assign a controller button or chord. This abandons the aircraft and credits the last attacker with a kill. The camera follows your parachute until the five-second respawn, unless the kill ends the match.

### Hull leaks and water repairs

In Team Deathmatch, Hold the Sky, Island Hop and Free-for-all, a round through the Catalina’s hull can trigger **HULL LEAK**. The hull takes on water after splashdown. The extra weight and drag make takeoff harder. Watch **FLOOD** on the HUD and find sheltered water before you land.

1. Touch down gently, keep the wings level and reduce throttle to **10% or less**. Hold **Left Ctrl** on the default keyboard layout to reduce power.
2. Aim for **under 15 knots** over the water. Automatic repair starts at a horizontal speed of 8 m/s or less (about 15.5 knots), with vertical speed no greater than 4 m/s in either direction and the aircraft within about 30° of upright. Watch for **PUMPING** or **REPAIRING**.
3. Stay settled and hold fire for **eight uninterrupted seconds**, even if the flood gauge reaches zero sooner. Firing, taking a hit or losing the settled position interrupts the countdown. A chime confirms the leak is sealed and hull, engines and controls are restored. You remain vulnerable throughout.

Flooding rises by 5 percentage points per second on the water, or 2 above 15 m/s (about 29 knots). Pumping removes 10 points per second. In the air, the hull drains by 1 point per second, but the leak stays open until repaired.

At **100% flooding**, the aircraft sinks and you lose a life. The last attacker can earn the kill. If the battle continues, you respawn after five seconds. The wreck slips below the waves over eight seconds. Its chart marker lasts up to 90 seconds, with room for the six most recent wrecks.

### Host a battle with bots

Choose **Host / Join → Host a room → Choose flight**, then **Multiplayer → Team battle**. Set **Red allies** to 1 and **Blue enemies** to 2, then choose each side’s skill. You start on Red. Try an Ace teammate against two Cadets. You can launch without a guest as soon as you add an enemy bot. Veteran is the default. Higher skills turn harder, lead moving targets more accurately and fire more often.

The relay flies the bots, scores their kills and brings them back after five seconds. Standings show their skill. Up to 16 aircraft can fly in a battle. Human pilots take priority and bots refill open slots. New humans join the side with fewer human pilots. In **Free-for-all** all bots are opponents. In **Co-op**, choose separate skills for your escorts and enemy fighters to keep all humans on one side. **Duel** and **First to 3** allow optional enemy fighters that can engage either pilot.

### Multiplayer scoring and crew

For Team Deathmatch, select **Team battle** and set **Team victory** to **Unlimited** or a kill target. Join as **Wingman** to fly. Cyan squares mark allies and red dots mark enemies. Friendly fire is off.

Kill targets are 1, 3, 5, 10, 20, 30 or 50 kills. Each kill earns one team point and 1,000 personal points. Damage an enemy in the ten seconds before a teammate finishes them to earn one assist worth 250 personal points. At the target, fighting stops and both sides see the final standings. The host can start a **Rematch** with the same map, bots and target, or return to the lobby to change the rules.

Host a room and share the five-digit code. Each guest who wants to fly chooses **Wingman**. The host selects **Multiplayer → Free-for-all** once everyone is ready. Up to 16 people share the room, including crew. Each kill earns 1,000 points. Open **Standings** for the full ranking or expand the chart to see callsigns. Aircraft return after five seconds with two seconds of protection.

If the host leaves a free-for-all, the longest-connected ready wingman takes over. Use **Reconnect** in the same tab to reclaim your score in a running match. Reloading the page loses that option. A locked room must be unlocked before rejoining.

Choose **Voice → Join voice** and allow microphone access. Hold **Y** or hold the talk button to transmit. If Y is bound to another control, use the button. **Open mic** transmits continuously. Tap a player to mute them locally or use **Leave voice** to stop capture.

If connected but silent, both pilots should open Voice and turn off **Team transmit only** for a room-wide test. While one holds the mic button and speaks, supported browsers show **Mic signal detected** on the sender. If it stays silent, check the microphone selected in browser settings. On the listener, choose **Play crew audio** if prompted and check that the speaker is unmuted in the player list. **Reconnect voice** rebuilds the audio connection without leaving the game. It starts muted and keeps your audience and player mute choices.

**Room** is the default. Everyone in voice can hear you, including opponents. In **Team Deathmatch**, check **Team transmit only** in the Voice panel to send your microphone audio only to teammates. You still hear Room calls from either side. Switching audiences turns off the mic until you press to talk or enable open mic again. If teams become unavailable, Team stays checked and transmission pauses. Uncheck it to speak to the whole room again. See [voice hosting and privacy](VOICE.md).

[Open MAYDAY Pacific](https://mayday-pacific.fly.dev/). Choose **Host / Join → Host a room**, copy the invitation or share its QR code, then choose a flight in the same tab. The room lives on one Singapore Machine. An idle start can take a few seconds. A server restart ends any active rooms.

**Room duration.** The public server has no fixed beta cutoff. Choose a match time limit or **Unlimited**. Tied timed matches continue into overtime. For play without a server connection, use an [offline battle](#offline-battles-with-respawns).

Use **Gunner** or **Operations** to join the lead aircraft. When a wingman joins, choose an aircraft first and then tap the role to transfer. **Crew & seats** brings back the roster from the expanded view. Press **F** for fullscreen and **G** or **O** for an open Gunner or Operations seat on your current aircraft.

**Fighter guns.** The Corsair, Mustang, Spitfire and Zero fire straight ahead. Use Nose or Controls only to fire. Tail and Downward are observation views. When live video stops, wait for a fresh frame before firing again.

**Gunner station.** Select **Nose**, **Tail** or **Downward** for live video. **Controls only** turns off video to save bandwidth and gives you a forward-facing aiming pad independent of the pilot’s camera.

- **Touch.** Drag on the image or aiming pad with one finger. Press and keep a second finger on **Hold to fire**. Lift the firing finger to stop while you keep tracking the target.
- **Mouse.** Move over the image to aim and hold the left button to fire.
- **Keyboard.** Tab to the aiming pad. Use the arrow keys to aim and **Home** to centre. Hold **Space** or **Enter** to fire while the pad or fire button has focus. For fixed guns, tab to the fire button and let the pilot aim.

The sight shows **READY** when the gun can fire and **FIRING** while the trigger is held in a valid direction. **SAFE** means observation only. On the B-25, **BLOCKED · AIM HIGHER** means the dorsal gun cannot fire below the horizontal line. Drag the sight above it. The B-25 downward view is always safe.

**HIT** flashes briefly when the game confirms a gun hit by your aircraft. Pilot and gunner share the same indicator. Several rounds can extend one flash, and a hit alone does not confirm a kill. In team battles and free-for-all, the server confirms online hits and your device confirms offline hits. In Duel and First to 3, only hits on the opposing pilot count. In Solo dogfight and co-op, the marker covers hits on enemy fighters by the solo or lead aircraft. Gunboats and co-op wingmen’s hits are excluded.

Each requested camera streams silent JPEG frames at up to about 15 fps from its pilot. Slow viewers automatically switch from 512×288 to 320×180 at up to 10 fps until their connection recovers. Open **Crew & seats** and select **Data saver** to keep your own feed at 320×180 while still requesting up to 15 fps when the link is healthy. This preference is saved in your browser. The roster shows resolution, approximate displayed fps and camera round trip. That time includes capture, encoding, delivery, browser decode and the acknowledgement back to the pilot. This uses pilot upload and server bandwidth.

Enter a session name and five-digit room code, then choose a role or confirm your assigned seat with **Ready up**. Select **Wingman** to automatically follow the host into Free Flight or Dogfight. The host can choose one to six enemy fighters. Each pilot can set Gunner and Operations assistance independently in Flight settings. In the room, edit **Callsign** and press **Save** to rename yourself without leaving your seat. Open **Flight settings** or **Key bindings** while waiting. Cancel readiness first if you need more time.

To bind a controller button, find the action in **Key bindings**, click its controller button and press the desired input. For **Combo**, hold a modifier and press a second button on the same controller. The modifier is reserved for combinations. Release the second button first. Throttle Up and Throttle Down can each have their own assignment.

For a Bluetooth Xbox controller, power on, hold Pair until the light flashes and select Xbox Wireless Controller in phone Bluetooth settings. Focus the game and press a button. Gunner uses left stick and RT. Click the left stick to centre aim. LB and RB switch live cameras. Operations uses A for assist and X for repair.

## Single-port hosting

Run `npm ci`, `npm run build` and `npm start` with Node 24. Open http://127.0.0.1:8080/ for a local test. The default listener accepts loopback connections only. For phones on home Wi-Fi use the LAN launcher below.

For a private staging service set `PUBLIC_ORIGIN` to its exact HTTPS origin (for example `https://game.example.org`) and `PORT` to the internal port (default 8080). The Dockerfile packages the same launcher. Forward HTTP and WebSocket upgrades at the root through the TLS proxy. Use GET `/health` for readiness. Keep one running instance because room data lives in memory. Restarting ends sessions.

Hosted invitations use the page origin. Use **Lock room** in Crew Link once everyone joins. Existing crew stay connected. Unlock before a disconnected teammate retries. Hosted mode hides room listings, caps connections at 128 and allows eight join attempts per connection per 30 seconds. Share invitations with trusted players and lock the room after joining. Short codes and per-connection limits alone cannot prevent unwanted joins to open rooms. Run `python tests/hosted.py` after a build for an isolated local multiplayer check using Playwright and Edge.

## Play together over trusted Wi-Fi

On Windows double-click `Start Local Game.bat` to build and open the game or reuse the running server. For manual startup after dependency installation run `npm run build` then `npm run lan`. Keep that process running for the game on port 4173 and the room relay on 5174. Open [the lobby](http://localhost:4173/) on the host computer.

1. Choose **Host / Join → Host a room**. Keep this tab open.
2. Scan the QR code from each phone. Select the Wi-Fi address if several adapters appear. Manual entry also works at the displayed network address with `/?crew=1` and the room code.
3. Choose **Gunner** or **Operations** to see the aircraft camera, instruments and touch controls. In Tasman either station can select a destination for everyone. Close the host tab to end the room.

### Choose a Pacific map

In **Rescue**, **Free Flight** or **Dogfight**, use **Map** at dispatch. Island Fury keeps the original island chain. Twin Spires puts steep cliffs on both sides of a sea channel. Coral Crown opens into a shallow reef surrounded by low palm islands. Storm Reach follows an 8 km chain of volcanic ridges. These are fictional Pacific locations. The host selects the region for all pilots, including duels. Rescue personal bests are separate for each map.

In Pacific **Free Flight** and **Co-op Dogfight**, select the Catalina or Spitfire for the formation. The Spitfire fires straight ahead with alternating wing guns. Duel uses matching Catalinas. In Free Flight, select three naval targets for bombing practice. Fly toward the boats and release with **Z** or **BOMB** when the projected sea impact marker crosses a boat. Reload takes five simulation seconds. The host resolves damage.

Choose **Circuit** and select the map to race Lagoon Circuit (10 gates), Needle Pass on Twin Spires (12) Reef Run on Coral Crown (14) or Storm Chase on Storm Reach (12). The gold gate is next. The dashed chart line shows the remaining course. Each route stores its own best time. For tighter assisted turns, press **B**, set half flaps and slow to about 82 kt before the first turn.

Choose **Solo Play → Tasman** for Motueka Airport and the New Zealand coastline.

### Co-op dogfight scores

If your wing aircraft goes down, you and your crew rejoin behind the lead with full hull after six seconds of flight time. Your kills and assists carry over. The countdown pauses with the lead. If the team wins or the lead goes down first, everyone sees the final result instead.

The flight guide shows your aircraft's kills and assists. Your pilot and gunner share credit under the pilot's name. The finishing hit earns a kill, and every other aircraft that damaged that fighter earns one assist. AI escorts share one row. Pilots, gunners and operations crew see the standings when the round ends. Crew cameras pause during results and return to the selected view for the next flight. Controls only stays off video. The host starts the next round with fresh totals.

### Duel another pilot locally

In **Duel** and **First to 3**, an outer-wing or tail strike between pilots can bring down both aircraft. Both screens follow the breakup through impact before showing the result. A falling aircraft cannot be steered. High-altitude descents play at accelerated speed. A collision draw awards no kills.

Choose **Multiplayer → First to 3** for a multi-round match. Each round win earns 1,000 points. Both pilots respawn at full hull after five seconds if the room is ready. The map, AI count and crew seats carry over. A draw awards no round points. The **K** counter tracks lethal gunfire from your aircraft separately, so an opponent crashing can give you the round without a gun kill. The first pilot with three round wins takes the match. **Fly again** starts a fresh series.

Host a room with exactly one other player in the Wingman seat. Either aircraft can carry a gunner and operations crew. Once all players are ready, choose **Multiplayer → Duel**. Choose zero to six optional hostile AI fighters. The two Catalinas start facing each other with identical equipment. Repairs and friendly AI escorts are disabled. The red marker shows the opposing pilot. The first aircraft lost ends the round, the winner earns 1,000 points and the host can start a rematch. The **Hits** counter shows confirmed rounds your aircraft landed on the opposing pilot. If a collision or simultaneous gunfire destroys both aircraft in one simulation step, the round is a draw. A wingman who leaves forfeits the round. Another player can take the seat and ready up for a rematch. If the host disconnects, the round is cancelled. Choose **Co-op** to fly together again.

### Fly a separate aircraft

Join the same room and select **Wingman**. Wait for the host to launch. In Island Fury the host can choose up to three friendly AI aircraft. Allies appear in cyan on the map. At half health AI escorts trail smoke and turn amber. At 30% they break off and return to formation. Pilot and wingmen each fly a local aircraft. The lead supplies enemy positions and team score. When the lead pauses, wingmen hold until the lead selects **Resume flight** and flight data resumes. The host sets weather and local time for the formation. Wingmen can see shared conditions in Settings and choose their own graphics and controls. Late arrivals start behind the lead. Restarting the same sortie resets participating wingmen. A wingman who is in the lobby joins the new flight on resume. The next Pacific Free Flight or Dogfight starts automatically for ready wingmen.

If a co-op wingman loses connection, keep the same tab open and choose **Reconnect**. Your aircraft keeps its score for this round if the room still exists and accepts you. Ask the host to unlock it if needed. Seats are released on disconnect, so crew may need to select the aircraft again. Reloading the page loses your return ticket.

### Rendering and touch

In Tasman Bay, use **G**, click the **right stick** or tap **GEAR** to move the Spitfire wheels. Allow two seconds for **GEAR DOWN** before touchdown. The wheels stay down on the runway and on a final approach start. Abel Tasman and Māpua flights start with wheels up.

Choose **Settings → Pilot** or the in-flight gear. Automatic uses a detected gamepad or touch on phones. Select Touch, Xbox / gamepad or Keyboard to override. Choose level chase, banking chase or cockpit and apply to save. Touch Flaps cycles through retracted, half and full.

In Pacific Free Flight and Dogfight, hold **Fire** beside Flaps with your left thumb and steer with your right. Touch Fire and Xbox X fire forward, with a sight set for 250 m. On desktop aim with the mouse and hold left click or Space. A separate gunner takes control of the weapon when assigned. Unopposed rescues, Tasman and Lagoon Circuit keep the crew cameras available for observation with guns disabled.

**Pilot gunsight.** When aircraft cross, look for the gold range label and health bar to identify the enemy your sight is tracking. Follow the dotted line to the gold diamond and aim there. It predicts where the target will be when your round arrives if it holds its current velocity. The sight turns mint green and the diamond clears when your aim lines up. Orange arcs show firing. **HIT** confirms an impact.

In free-for-all and team battles, the sight tracks one visible enemy near your aim within 900 m. All three weapons fire at 250 m/s and their rounds last 3.6 seconds. The diamond only appears for an intercept within that time and on screen. A fast opponent flying away may already be out of reach. Close the distance or turn to intercept.

Online, the diamond also accounts for up to 150 ms of round-trip delay when the latest measurement is less than five seconds old. Offline, there’s no extra lead for network delay. The adjustment affects only the aiming cue.

Pair a compatible Xbox controller to the device running the browser. Focus the game and press a button. Check for the connected indicator in Settings. Browser access may require HTTPS or localhost. Left stick controls pitch and roll, right stick horizontal controls rudder, RT increases power and LT reduces it. Y cycles cameras, A handles engine start and brakes, B toggles assistance, D-pad left/right changes flaps and up/down changes trim.

Open **Settings → Rendering** in the lobby or press **O** during flight. Mobile caps 3D resolution at 85% of CSS size and disables dynamic shadows and post-processing. Balanced keeps shadows and color grading. High detail includes bloom. Custom lets you change each setting. Adaptive targets 60 fps while Fixed keeps the chosen resolution up to the screen's pixel ratio. The controller-only phone page skips 3D entirely. Relay milliseconds indicate round-trip time to the server.

**If the action stutters**, watch your own turn and the FPS counter.

- If the scenery moves smoothly but other aircraft jump or freeze, their updates may be arriving unevenly. In online battles, **Updates delayed** appears after 400 ms without a match update. At 800 ms, **Waiting for aircraft** replaces it. The game hides stale aircraft, chart contacts and aiming cues until updates resume.
- If the whole scene stutters and FPS drops, try **Balanced** with **Adaptive** resolution. Repeat the same turn in an offline bot battle to check how smoothly your device runs without the relay.

On a touch screen, drag the right stick sideways to bank or down to pull up. Hold **+** or **−** for power and use the left and right arrows for rudder. The runway action changes between engine start, parking brake release and braking. Landscape is recommended.

## Fly Tasman Bay

Choose the Cessna 172, Spitfire or Catalina. Start cold, running, on final or over Abel Tasman or Māpua. For a cold start use **K** for engine and **P** to release the parking brake. Hold **Shift** for power, **S** to rotate and **X** to brake. **1** retracts flaps. **B** toggles assistance. **V** cycles views including horizon-stable chase and aircraft-relative locked chase. **T** changes destination. **O** opens weather, wind, time, UI, chart and adaptive resolution controls.

### Terrain credits

[Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) accessed 2026-12-16, resampled by `tools/terrain.py` to an 80 m local grid. New Zealand terrain data Copyright 2011 Crown copyright (c) Land Information New Zealand and the New Zealand Government (All rights reserved). Global ETOPO1 terrain data U.S. National Oceanic and Atmospheric Administration. [Source credits](https://github.com/tilezen/joerd/blob/master/docs/attribution.md). Runway dimensions reference the [Tasman District Council report](https://www.tasman.govt.nz/document/serve/B09%2054%20Green%20Lane%20-%20OLS%20Report%20-%20Mike%20Haines.pdf?DocID=34045#page=3). Airport terrain is flattened and scenery generated for play. Unsuitable for navigation.

## Run Locally

```bash
npm install
npm run dev
```

Then open `http://localhost:5173` in Chrome or Edge.

## Flight modes

Open **Solo Play** and choose **Rescue**, **Solo dogfight** or **Free flight**. Solo dogfight starts over the lagoon against three AI aircraft. Free flight defaults to an airborne start at 320 m with no objectives. You can also choose a carrier takeoff. Both modes start with you flying the aircraft. In manual flight, hold A or D to roll, S to pull up, W to push over. Full rudder with Q or E coordinates a banked turn when the wings are clean. Release back pressure if stalled, regain airspeed and ease back to level flight.

V cycles chase, cockpit, waist and winch cameras. Each new flight starts in chase. Terrain contact, striking the tender, a submerged wing, midair contact and severe water impacts can end the sortie.

## Orange Smoke

Choose **Fly rescue run** for a timed single rescue. The Catalina starts on final with landing flaps and manual controls. Press B for approach assist. Keep the raft within 70 m, below 48 m altitude and at or below 75 kt while the crew hoists the survivor. When the tender appears, hold D for a right turn. Release near the indicated bearing, correct for wind and pass within 115 m of the tender below 65 m. The fastest completed time is saved in this browser.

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

## Compare flight graphics

Capture the same scenes on the same computer before and after a graphics change. Use a fresh label for each capture. After building the baseline, run these commands in PowerShell.

```powershell
New-Item -ItemType Directory -Force screenshots
$env:GALLERY_LABEL='before'
python -u tests/hosted.py --only graphics_gallery | Tee-Object screenshots/before-gallery.log
```

Build the new version and repeat with the label `after` and file `screenshots/after-gallery.log`. Run `python tests/gallery_compare.py before after` and open `screenshots/compare.html`. The slider compares matching 720p views. Draw calls and triangles are 30-frame averages. Use the separate arena frame tests to measure actual flight timing.
