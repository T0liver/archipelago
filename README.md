<div align="center">

<img src="docs/assets/hero-banner.svg" alt="Archipelago: Cozy procedural voxel focus island" width="100%" />

<br />

<p>
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript 5.7" />
  <img src="https://img.shields.io/badge/Three.js-Custom_GLSL-0e4a5c?style=flat-square&logo=threedotjs&logoColor=white" alt="Three.js + Custom GLSL" />
  <img src="https://img.shields.io/badge/WebAudio-Zero_Audio_Files-d97706?style=flat-square" alt="Pure WebAudio Synthesis" />
  <img src="https://img.shields.io/badge/Multiplayer-WebSocket_Bridges-059669?style=flat-square" alt="WebSocket Multiplayer" />
  <img src="https://img.shields.io/badge/Desktop-Tauri_v2_Rust-be185d?style=flat-square&logo=tauri&logoColor=white" alt="Tauri v2 Companion" />
</p>

<p>
  <a href="#the-world"><b>The world</b></a> &nbsp;&middot;&nbsp;
  <a href="#quick-start-for-developers"><b>Developer start</b></a> &nbsp;&middot;&nbsp;
  <a href="#your-first-minute-on-the-island"><b>How to use &amp; controls</b></a> &nbsp;&middot;&nbsp;
  <a href="#four-biomes-four-skies"><b>Biomes &amp; skies</b></a> &nbsp;&middot;&nbsp;
  <a href="#documentation"><b>Full docs</b></a>
</p>

</div>

Most productivity timers punish you with a red countdown on a blank white card. You stare at the clock, the clock stares back, and twenty-five minutes feels like an hour.

**Archipelago** trades the stopwatch for a quiet plot of basalt and turf out at sea. Start a focus block and pines push up through chamfered hexagonal terraces. Check off a task you have been putting off since Tuesday and a timber cottage, rotating windmill, or striped coastal lighthouse springs out of the cliffside and keeps that task's name on its hover card forever.

There are zero `.mp3` files and zero pre-baked 3D models in this repository. Every shoreline foam ring, Voronoi water caustic, koto pluck, rain droplet, and swaying suspension bridge is generated live in code. Run it full-screen in your browser, dock next to friends' islands over WebSockets, or press `C` to tuck it into an always-on-top `360x360` corner of your Windows desktop while you write code.

<img src="docs/assets/section-wave.svg" width="100%" alt="" />

## The world

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/home-golden-hour.png" alt="Whispering Cove at Golden Hour" width="100%" />
      <p align="center"><sub><b>Whispering Cove (Temperate Pine &middot; Golden Hour)</b><br />Your persistent starter island with concentric bathymetry foam, harbor lanterns, and a coastal beacon.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/sakura-starry-night.png" alt="Sakura Shrine Sanctuary under Starry Night" width="100%" />
      <p align="center"><sub><b>Sakura Shrine Sanctuary (Starry Night + 4-Stem Mixer)</b><br />Blossom terraces, sweeping lighthouse cone, drifting fireflies, and live Koto &amp; Kalimba synthesis.</sub></p>
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/overview-bridges-room.png" alt="Multi-island bridges and live WebSocket room" width="100%" />
      <p align="center"><sub><b>Co-Focus Bridges &amp; Live Rooms (COVE-2217)</b><br />Catenary rope-and-plank bridges string out to companion islands while lantern boats sail the channel.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/fjord-aurora.png" alt="Northern Lights Keep under Aurora Borealis" width="100%" />
      <p align="center"><sub><b>Northern Lights Keep (Nordic Fjord &middot; Aurora)</b><br />Dark basalt cliffs, snow-dusted spruce, warm cabin hearths, and animated GLSL aurora curtains.</sub></p>
    </td>
  </tr>
</table>

### What makes it tick

- **Islands that remember what you built.** `@archipelago/schema` carves each seed into a connected hex-terrace heightfield with pre-allocated shoreline, clearing, and highland slots. Every 3 minutes of focus sprouts new flora or lanterns; finishing a task or Pomodoro drops a major landmark (`cottage`, `windmill`, `shrine`, or `lighthouse`) with bouncy spring physics. Existing structures never jump or reshuffle when new ones arrive.
- **Shoreline math without fragile depth hacks.** Instead of fighting WebGL depth buffers across MSAA and high-DPI screens, `diorama-engine` rasters a `256x256` world-space Signed Coastline Bathymetry texture whenever an island docks. The custom GLSL ocean shader reads exact shore distance in `O(1)` to draw concentric foam bands, turquoise lagoon shallows, underwater caustics, and calm harbor coves around piers.
- **A synth studio hiding inside the browser.** `@archipelago/soundscape` runs a `100ms` WebAudio lookahead sequencer through algorithmic shimmer reverb, tape delay, and a `-3 dB` brickwall safety limiter. Each biome plays its own pentatonic voice over phase-offset stereo surf, canopy rain, and hearth crackle.
- **Company when you work solo, rooms when you work together.** Two simulated co-focus neighbors (*Mika* and *Soren*) dock beside your cove by default so bridges and sailboats are alive right away. Spin up the built-in relay server to share a four-digit `COVE-XXXX` code with friends, sync a group Pomodoro timer, and launch celebratory golden lantern boats across the water.
- **Keepsakes & corner mode.** Frame your island inside a warm `#faf6ee` archival Polaroid PNG, record a 10-second 60fps video loop muxed directly with internal WebAudio, or shrink into a draggable Tauri v2 desktop widget with optional privacy-safe Win32 activity pulses.

<img src="docs/assets/section-wave.svg" width="100%" alt="" />

## Quick start for developers

You only need **Node.js 22+** and **npm 10+** (add **Rust 1.80+** on Windows if you also want the native Tauri v2 desktop companion).

### 1. Run the full app + live multiplayer relay (recommended)

Building once lets the relay server host both the production web studio and the live `/ws` multiplayer room coordinator on a single port:

```bash
git clone <your-repo-url> archipelago
cd archipelago
npm install
npm run build
npm run relay
```

Open **[http://127.0.0.1:4318](http://127.0.0.1:4318)** in your browser. Share room codes across browser tabs (or on your local network) to watch islands dock and build bridges live.

### 2. Frontend hot-reload mode (UI & shader work)

```bash
npm run dev
```

Opens Vite at **[http://localhost:5173](http://localhost:5173)** with instant HMR. Simulated neighbor islands, bridges, and boats work offline even when the `:4318` relay server is stopped; run `npm run relay` in a second terminal anytime you want live WebSocket rooms.

### 3. Native Windows desktop companion (Tauri v2)

```bash
npm run desktop:dev
```

Launches the lightweight native Windows shell (`~10 MB`) with borderless **Always-on-Top Corner Mode** (`360x360` screen-corner snapping), system tray controls, and optional Win32 idle/active heartbeat detection.

<img src="docs/assets/section-wave.svg" width="100%" alt="" />

## Your first minute on the island

Once **[http://127.0.0.1:4318](http://127.0.0.1:4318)** loads, everything sits right on the canvas. No sign-up wall, no onboarding wizard.

1. **Click the water (or press `Space`).** Your first click unlocks browser WebAudio, sends concentric ripple rings across the lagoon, starts the generative pentatonic soundtrack, and kicks off a focus session on *Whispering Cove*.
2. **Press `L` (or click `Time-Lapse Bloom`) for instant gratification.** Want to watch the procedural architecture work without waiting 25 minutes? Hit **Time-Lapse Bloom** in the bottom dock to sprout 10 staggered trees, lanterns, cottages, and windmills right in front of you while dispatching a golden lantern boat across the bridge.
3. **Poke the miniature world.** Everything in the 3D scene responds to your cursor:
   - **Drag / Scroll:** Orbit smoothly around the cove or zoom down to rooftop level.
   - **Hover any landmark:** A floating card tells you *which task or focus session* grew that exact structure.
   - **Click structures:** Cottages puff chimney smoke and play a warm hearth chord, shrines ring a bronze bell, windmills catch a sudden gust, campfires burst with embers, and lighthouses flare their beams.
4. **Add a real task (`T`).** Open **Tasks**, type what you are actually working on today, and check it off when done. Archipelago plants a permanent landmark for it and stamps your task title onto its history.
5. **Change the vibe (`B` & `M`) or explore presets.** Use the top bar to hop into **Showcase Worlds** (*Grand Lantern Harbor*, *Sakura Shrine Sanctuary*, *Northern Lights Keep*) or roll a custom **Sandbox Seed** without ever overwriting your saved Home Island.

### Controls at a glance

<table>
  <tr>
    <td width="50%" valign="top">

**Focus & studio shortcuts**
- `Space` : Start or pause the Pomodoro timer
- `T` : Open or close the Tasks drawer
- `L` : Trigger a 10-sprout **Time-Lapse Bloom**
- `S` : Mute or unmute the generative soundscape
- `B` : Cycle island biome (`Pine` &rarr; `Sakura` &rarr; `Tropical` &rarr; `Fjord`)
- `M` : Cycle sky mood (`Golden Hour` &rarr; `Starry Night` &rarr; `Cozy Rain` &rarr; `Aurora`)

</td>
    <td width="50%" valign="top">

**Camera & view modes**
- `1` / `2` / `3` / `4` : Camera presets (*Home*, *Overview*, *Cozy Orbit*, *Compact*)
- `C` : Toggle **Compact Corner Mode** (`360x360` desk widget)
- `H` : Toggle **Zen Wallpaper Mode** (hides all HUD chrome)
- `?` : Open the on-screen keyboard shortcuts sheet
- `Esc` : Close open drawers/modals or re-center on Home Island
- **Left-drag / Wheel** : Free damped orbit and zoom

</td>
  </tr>
</table>

<img src="docs/assets/section-wave.svg" width="100%" alt="" />

## Four biomes, four skies

Biomes and weather moods are completely decoupled. You can put a Nordic basalt keep under golden afternoon sun, or soak a tropical coral lagoon in midnight rain:

<table>
  <tr>
    <td width="25%" valign="top">
      <b>Temperate Pine</b><br />
      <sub>Emerald turf, limestone cliffs, red-roofed timber cottages, drifting golden pollen.<br /><i>Voice:</i> Warm FM Rhodes &amp; acoustic pluck (F Maj9).</sub>
    </td>
    <td width="25%" valign="top">
      <b>Sakura Cove</b><br />
      <sub>Soft moss terraces, pale stone, pink blossom crowns, spiraling petals &amp; torii shrines.<br /><i>Voice:</i> Plucked Koto &amp; wooden Kalimba (D Hirajoshi).</sub>
    </td>
    <td width="25%" valign="top">
      <b>Tropical Atoll</b><br />
      <sub>Coral sandbars, curved coconut palms, thatch cabanas, turquoise reef spray.<br /><i>Voice:</i> Rosewood Marimba &amp; Steel Pan (C Lydian).</sub>
    </td>
    <td width="25%" valign="top">
      <b>Nordic Fjord</b><br />
      <sub>Dark basalt columns, snow-dusted spruce, glowing A-frame cabins &amp; tall beacons.<br /><i>Voice:</i> Intimate Felt Piano &amp; Celesta (G Dorian).</sub>
    </td>
  </tr>
</table>

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/polaroid-export.png" alt="Keepsake Polaroid Postcard and Loop Exporter" width="100%" />
      <p align="center"><sub><b>Keepsake Postcard &amp; Loop Exporter</b><br />Download framed Polaroid PNGs with focus telemetry or record 10s 60fps MP4/WebM + WebAudio loops.</sub></p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/screenshots/compact-corner.png" alt="Compact Corner Companion Mode" width="100%" />
      <p align="center"><sub><b>Compact Corner Companion (`C`)</b><br />Collapses panels into a clean corner view; snaps Always-on-Top (`360x360`) inside the Tauri v2 desktop app.</sub></p>
    </td>
  </tr>
</table>

<img src="docs/assets/section-wave.svg" width="100%" alt="" />

## Monorepo layout

```text
archipelago/
├── packages/
│   ├── schema/           # Frozen contracts, Mulberry32 PRNG, hex island blueprints & showcase presets
│   ├── diorama-engine/   # Three.js chamfered voxel renderer, GLSL bathymetry ocean, bridges & boats
│   ├── soundscape/       # Zero-asset WebAudio lookahead pentatonic synth, nature DSP & MediaStream tap
│   ├── focus-relay/      # Pomodoro/task growth engine, localStorage, bot companions & Node WS server
│   └── web-app/          # React 19 + Tailwind v4 Studio & Compact HUD, 4-stem mixer & Polaroid exporter
├── apps/
│   └── desktop/          # Tauri v2 native Windows companion (Always-on-Top corner snap + Win32 pulse)
└── docs/                 # User guide, developer guide, system architecture & frozen wire contracts
```

## Documentation

Dive deeper into how Archipelago works, how to play with every feature, or how to hack on individual engines:

- **[User Guide (`docs/USER_GUIDE.md`)](docs/USER_GUIDE.md)** : Complete walkthrough of focus growth rules, task provenance, the 4-stem sound mixer, multiplayer `COVE-XXXX` rooms, Tauri Corner Mode, and Polaroid/video keepsakes.
- **[Developer Guide (`docs/DEVELOPER_GUIDE.md`)](docs/DEVELOPER_GUIDE.md)** : Workspace commands, standalone Three.js & WebAudio `dev.html` sandboxes, relay server config, Tauri v2 Rust builds, testing, and adding custom props or biomes.
- **[System Architecture (`docs/ARCHITECTURE.md`)](docs/ARCHITECTURE.md)** : Engineering breakdown of non-teleporting slot allocation, `256x256` signed coastline bathymetry shaders, WebAudio lookahead scheduling, and the zero-conflict parallel Git worktree design.
- **[Contracts & Wire Protocol (`docs/CONTRACTS.md`)](docs/CONTRACTS.md)** : Canonical TypeScript interfaces (`@archipelago/schema`), WebSocket room JSON messages (`:4318`), and Tauri v2 IPC commands.

<div align="center">
  <br />
  <sub>Built with Three.js, WebAudio DSP, React 19, WebSockets, and Tauri v2. Take a breath, start a timer, and watch the cove grow.</sub>
</div>
