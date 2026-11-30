# Archipelago user guide

Welcome to **Archipelago**. Whether you opened the studio in a browser tab or launched the native Windows companion, the whole app revolves around one calm loop: **focus gently, watch your island grow, and keep good company across the water.**

---

## 1. Navigating & touching the 3D diorama

Your island is an interactive miniature toybox rather than a passive background video.

- **Orbit, pan & zoom:** Left-drag anywhere on the sky or ocean to orbit around the island. Scroll the mouse wheel (or pinch on a trackpad) to zoom from wide archipelago views right down to individual cottage rooftops.
- **Camera presets (`1` – `4` or top bar):**
  - `Home` (`1`): Classic isometric framing centered on your island and harbor pier.
  - `Overview` (`2`): Pulls back to frame your home island alongside all docked neighbor islands, swaying suspension bridges, and sailing boats.
  - `Orbit` (`3`): Engages a slow, peaceful turntable rotation around your island.
  - `Compact` (`4`): Tight framing designed for small corner windows.
- **Water ripples:** Click anywhere on the open ocean to drop a stone-skip plop sound and send concentric wave rings across the shader surface.
- **Tactile structure reactions:** Click any sprouted structure on an island to wake it up:
  - **Cottages:** Bounce gently, puff smoke rings from the chimney, and play a warm major-9th hearth chord.
  - **Shrines:** Emit a golden shimmer halo and ring a resonant temple bell.
  - **Lighthouses:** Sweep a bright volumetric beacon cone with a celesta fifth swell.
  - **Windmills:** Catch a fresh sea gust that spins the four sails faster.
  - **Campfires:** Send a shower of glowing orange embers skyward with a hearth crackle.
  - **Trees, shrubs & piers:** Rustle leaves and petals with a soft kalimba pluck.
- **Provenance hover cards:** Rest your pointer over any building or tree to see a floating pill naming the structure, which island it belongs to, and **which exact task or focus block sprouted it**.

---

## 2. Growing your island through focus & tasks

Every island begins with a welcoming harbor pier, campfire, cottage, lanterns, and coastal trees. From there, your work shapes the skyline through two rhythms:

### Steady micro-sprouts
- Every **3 minutes** of active focus timer countdown plants a new micro-prop (`tree`, `shrub_flower`, `lantern`, `campfire`, or `pier`) on the next natural terrace or shoreline slot.
- Existing cottages and trees never shift positions when new ones appear. Each new addition bounces into place on its own permanent anchor slot.

### Milestone landmarks
- **Completing a task (`Tasks` drawer / `T`):** Checking off an open task increments your island's completed task count, plants a major architectural landmark (`cottage`, `windmill`, `shrine`, or `lighthouse`) stamped with your task's title, and launches a golden celebration lantern boat across an active bridge. Clicking the **Sprouted Landmark** badge next to a finished task highlights and animates that building on your island.
- **Finishing a Pomodoro focus block:** Reaching `00:00` on a focus session increments your streak, plants a new landmark stamped with that session number, sends a celebration boat, and transitions into a restorative **Cozy Break** (`15/3`, `25/5`, or `50/10` minute presets live right in the bottom dock).

### Instant Time-Lapse Bloom (`L`)
Want to preview how an island evolves without waiting on a timer? Click **Time-Lapse Bloom** in the bottom dock (or press `L`) to trigger 10 staggered flora and landmark sprouts over ~3 seconds accompanied by a celebratory lantern boat.

### Activity Pulse (optional hands-free growth)
Toggling **Activity Pulse** in the bottom dock counts gentle 5-second active heartbeats while you type or move the mouse (`60` active pulses = `5` minutes of steady work = `1` new micro-sprout), even when the Pomodoro timer is paused.
- In the **Tauri v2 Windows desktop app**, this uses Win32 `GetLastInputInfo` to check system-wide idle seconds so coding in your IDE grows your island in the background. It never reads keystrokes, clipboard data, or window titles.
- In a **standard web browser**, it tracks pointer and keyboard activity inside the Archipelago tab.

---

## 3. Island modes: Home, Showcase Worlds & Sandbox Seeds

Use the top-left mode selector to explore freely without ever risking your personal progress:

1. **My Home Island:** Automatically saved in your browser/app storage (`archipelago.state.v1`), preserving your sprouted props, tasks, focus minutes, streak, and preferred sky mood across restarts.
2. **Showcase Worlds:** Visit three richly populated multi-island archipelagos at any time:
   - *Grand Lantern Harbor* (Temperate Pine at Golden Hour)
   - *Sakura Shrine Sanctuary* (Sakura Cove under Starry Firefly Night)
   - *Northern Lights Keep* (Nordic Fjord under Aurora Borealis)
3. **Sandbox Seed:** Type any custom word or phrase (for example, `"rainy sunday"` or `"sprint-42"`) or click the dice button to generate a deterministic new island layout. Click **My Home Island** whenever you are ready to return home.

---

## 4. Mixing biomes, skies & the 4-stem soundscape

### Biomes (`B` or top bar)
Switching biomes transforms terrain strata colors, tree species, building roof styles, ambient particles, and musical instruments:
- **Pine:** Emerald turf, limestone cliffs, red-roofed timber cottages, golden pollen motes, FM Rhodes & acoustic pluck.
- **Sakura:** Mossy terraces, pale stone, pink blossom trees, spiraling sakura petals, plucked Koto & Kalimba.
- **Tropical:** Coral sandbars, coconut palms, thatch cabanas, turquoise reef spray sparkles, Marimba & Steel Pan.
- **Fjord:** Dark basalt columns, snow-dusted spruce, warm A-frame hearths, alpine snow/mist, Felt Piano & Celesta.

### Sky & weather moods (`M` or top bar)
Any biome can sit under any of the four atmospheric moods:
- **Golden Hour:** Low amber sunlight, coral horizon, glittering warm water highlights.
- **Starry Night:** Deep indigo starfield, drifting forest fireflies, warm glowing cottage windows, bioluminescent cyan foam.
- **Cozy Rain:** Misty slate sky, slanted rain streaks, surface raindrop ripples, warm lo-fi low-pass filter on the synth.
- **Aurora:** Polar twilight sky with animated emerald and violet aurora curtains reflecting on ocean swells.

### 4-Stem Soundscape Mixer (`Soundscape` button in bottom dock)
Click **Soundscape** to balance the four procedural WebAudio stems independently (or press `S` to mute/unmute):
- **Master Volume:** Overall output level.
- **Melody Synth:** Pentatonic instrument phrases and warm sustained 9th/11th pads (phrase richness grows naturally as you sprout more flora and landmarks).
- **Ocean Surf:** Wide stereo tidal waves rolling onto the shore.
- **Rain & Breeze:** Canopy wind rustle and gentle raindrop resonances.
- **Vinyl & Hearth Warmth:** Subtle lo-fi dust and cozy campfire crackle.

---

## 5. Co-focus companions & live multiplayer bridges

Click **Bridges** in the top bar to open the **Archipelago Bridges** drawer:

- **Simulated Co-Focus Companions (`0` – `4`):** Choose how many friendly companion islands (*Mika*, *Soren*, *Koa*, *Linnea*) dock around your cove when working offline. Setting `0` gives you a quiet solo island on open water.
- **Live WebSocket Rooms (`COVE-XXXX`):**
  1. Make sure the relay server is running (`npm run relay`).
  2. Enter your display name and click **Create Room** to get a short code like `COVE-4821`, or paste a friend's code and click **Join**.
  3. Friend islands drift into radial docks around yours, build swaying rope-and-lantern suspension bridges between facing piers, and update in real time as everyone focuses.
- **Shared Group Pomodoro:** Toggle **Shared Room Timer** inside an active room so starting, pausing, or completing a focus block stays synchronized for everyone in the cove.
- **Send Celebration Lantern Boat:** Write a short note (like *"PR merged!"*) and click **Sail** to send a glowing golden sailboat across the channel to a neighbor's pier.
- **Visit Neighbor Islands:** Click any docked neighbor card in the drawer to glide the camera over to their harbor and bridge; click **Return to Home Island** (or press `Esc`) to fly back.

---

## 6. Compact Corner Mode, Zen Mode & Postcard keepsakes

- **Compact Corner Companion (`C` or pin icon):** Collapses drawers into a clean, minimal corner HUD (`360x360` with `TL` / `TR` / `BL` / `BR` screen-corner snap buttons and a draggable top edge inside the Tauri v2 desktop app). Hover the widget to reveal quick controls for **Bloom**, **Mood**, **Mute**, and **Expand to Full Studio**.
- **Zen Wallpaper Mode (`H`):** Hides all UI bars and buttons so your screen becomes a pure living 3D diorama. Move your pointer toward the bottom-right corner (or press `H` / `Esc`) to bring the HUD back.
- **Postcard & Cozy Loop Exporter (`Postcard` button in top bar):**
  - **Download Polaroid PNG:** Renders your live island onto a crisp `#faf6ee` archival Polaroid card stamped with your island name, biome & mood, focus minutes, completed tasks, bridge count, and seed number.
  - **Record 10s Cozy Video Loop:** Captures a 10-second, 60fps `.mp4` or `.webm` video of your animated waves, windmills, fireflies, and swaying bridges muxed cleanly with your live WebAudio soundscape.

---

## 7. Complete keyboard shortcuts

| Key | Action |
| :--- | :--- |
| `Space` | Start or pause the focus timer (auto-unlocks audio) |
| `T` | Toggle the Tasks checklist drawer |
| `B` | Cycle island biome (`Pine` &rarr; `Sakura` &rarr; `Tropical` &rarr; `Fjord`) |
| `M` | Cycle sky & weather mood (`Golden Hour` &rarr; `Starry Night` &rarr; `Cozy Rain` &rarr; `Aurora`) |
| `L` | Trigger an instant 10-prop **Time-Lapse Bloom** |
| `C` | Toggle **Compact Corner Mode** &harr; **Full Studio Mode** |
| `S` | Mute or unmute the generative soundscape |
| `1` / `2` / `3` / `4` | Switch camera preset (*Home*, *Overview*, *Cozy Orbit*, *Compact*) |
| `H` | Toggle **Zen Wallpaper Mode** (hide/show HUD chrome) |
| `?` | Open or close the Keyboard Shortcuts reference modal |
| `Esc` | Close open modals/drawers, exit Zen mode, or reset camera to Home Island |
