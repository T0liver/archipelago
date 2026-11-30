import {
  getShowcasePresets,
  type BiomeId,
  type FocusPhase,
  type MilestoneCueKind,
  type MoodId,
  type SoundscapeContextState,
  type ToyboxCueKind,
} from '@archipelago/schema';
import {
  BIOME_HARMONY_PROFILES,
  computeMusicalContext,
  createSoundscape,
} from './index.ts';

const soundscape = createSoundscape();

let worldCtx: SoundscapeContextState = {
  biome: 'pine',
  mood: 'golden_hour',
  phase: 'focus',
  floraCount: 8,
  landmarkCount: 2,
  connectedBridges: 1,
};
soundscape.updateWorldContext(worldCtx);

const statusBadge = document.getElementById('status-badge') as HTMLSpanElement;
const streamBadge = document.getElementById('stream-badge') as HTMLSpanElement;
const btnPlay = document.getElementById('btn-play') as HTMLButtonElement;
const btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
const btnBurst = document.getElementById('btn-burst') as HTMLButtonElement;
const harmonyReadout = document.getElementById('harmony-readout') as HTMLSpanElement;
const dspReadout = document.getElementById('dsp-readout') as HTMLSpanElement;
const canvas = document.getElementById('spectrum-canvas') as HTMLCanvasElement;

const BIOME_COLORS: Record<BiomeId, { bar: string; line: string }> = {
  pine: { bar: '#34d399', line: '#a7f3d0' },
  sakura: { bar: '#f472b6', line: '#fbcfe8' },
  tropical: { bar: '#38bdf8', line: '#bae6fd' },
  fjord: { bar: '#818cf8', line: '#e0e7ff' },
};

async function ensureReady(): Promise<void> {
  if (!soundscape.isUnlocked()) {
    await soundscape.unlock();
  }
  refreshHeader();
}

function refreshHeader(): void {
  const unlocked = soundscape.isUnlocked();
  const playing = soundscape.isPlaying();
  const mixer = soundscape.getMixer();
  const stream = soundscape.getAudioCaptureStream();

  statusBadge.textContent = !unlocked
    ? 'Locked (Click Play)'
    : playing
      ? 'Unlocked · Playing'
      : 'Unlocked · Paused';
  statusBadge.classList.toggle('live', unlocked && playing);

  streamBadge.textContent = stream
    ? `Capture Tap: Active (${stream.getAudioTracks().length} track)`
    : 'Capture Tap: Idle';
  streamBadge.classList.toggle('live', Boolean(stream));

  btnPlay.textContent = !unlocked
    ? 'Unlock & Play Soundscape'
    : playing
      ? 'Pause Ambient Stems'
      : 'Resume Ambient Stems';

  btnMute.textContent = mixer.muted ? 'Mute: On' : 'Mute: Off';
  btnMute.classList.toggle('active', mixer.muted);

  const profile = BIOME_HARMONY_PROFILES[worldCtx.biome];
  const musical = computeMusicalContext(worldCtx);
  harmonyReadout.textContent = `${profile.label} · ${profile.scaleName}`;
  dspReadout.textContent = `Cutoff: ${musical.melodyCutoffHz} Hz · Note Prob: ${Math.round(
    musical.noteProbability * 100
  )}% · Pad Richness: ${Math.round(musical.padGainMultiplier * 100)}%`;
}

btnPlay.addEventListener('click', async () => {
  const wasUnlocked = soundscape.isUnlocked();
  await ensureReady();
  soundscape.setPlaying(wasUnlocked ? !soundscape.isPlaying() : true);
  refreshHeader();
});

btnMute.addEventListener('click', async () => {
  await ensureReady();
  const current = soundscape.getMixer();
  soundscape.setMixer({ muted: !current.muted });
  refreshHeader();
});

// Wire 5 mixer sliders
const stemIds = ['master', 'melody', 'ocean', 'rainWind', 'warmth'] as const;
for (const key of stemIds) {
  const input = document.getElementById(`slider-${key}`) as HTMLInputElement;
  const valSpan = document.getElementById(`val-${key}`) as HTMLSpanElement;
  input.addEventListener('input', () => {
    const pct = Number(input.value);
    valSpan.textContent = `${pct}%`;
    soundscape.setMixer({ [key]: pct / 100 });
  });
}

// Wire world growth sliders
const bindGrowthSlider = (
  id: string,
  valId: string,
  apply: (n: number) => Partial<SoundscapeContextState>
) => {
  const input = document.getElementById(id) as HTMLInputElement;
  const valSpan = document.getElementById(valId) as HTMLSpanElement;
  input.addEventListener('input', () => {
    const n = Number(input.value);
    valSpan.textContent = String(n);
    worldCtx = { ...worldCtx, ...apply(n) };
    soundscape.updateWorldContext(worldCtx);
    refreshHeader();
  });
};

bindGrowthSlider('slider-flora', 'val-flora', (floraCount) => ({ floraCount }));
bindGrowthSlider('slider-landmarks', 'val-landmarks', (landmarkCount) => ({ landmarkCount }));
bindGrowthSlider('slider-bridges', 'val-bridges', (connectedBridges) => ({ connectedBridges }));

function renderSelectorGroup<T extends string>(
  containerId: string,
  items: { id: T; label: string }[],
  getSelected: () => T,
  onSelect: (id: T) => void
): () => void {
  const container = document.getElementById(containerId) as HTMLDivElement;
  const buttons = new Map<T, HTMLButtonElement>();

  const syncActive = () => {
    const active = getSelected();
    for (const [id, btn] of buttons) {
      btn.classList.toggle('active', id === active);
    }
  };

  for (const item of items) {
    const btn = document.createElement('button');
    btn.textContent = item.label;
    btn.addEventListener('click', async () => {
      await ensureReady();
      onSelect(item.id);
      syncActive();
      refreshHeader();
    });
    buttons.set(item.id, btn);
    container.appendChild(btn);
  }

  syncActive();
  return syncActive;
}

const syncBiomes = renderSelectorGroup<BiomeId>(
  'biome-buttons',
  [
    { id: 'pine', label: 'Pine (FM Rhodes)' },
    { id: 'sakura', label: 'Sakura (Koto & Kalimba)' },
    { id: 'tropical', label: 'Tropical (Marimba & Pan)' },
    { id: 'fjord', label: 'Fjord (Felt Piano & Celesta)' },
  ],
  () => worldCtx.biome,
  (biome) => {
    worldCtx = { ...worldCtx, biome };
    soundscape.updateWorldContext(worldCtx);
  }
);

const syncMoods = renderSelectorGroup<MoodId>(
  'mood-buttons',
  [
    { id: 'golden_hour', label: 'Golden Hour' },
    { id: 'starry_night', label: 'Starry Night' },
    { id: 'cozy_rain', label: 'Cozy Rain (Lo-Fi LPF)' },
    { id: 'aurora', label: 'Polar Aurora' },
  ],
  () => worldCtx.mood,
  (mood) => {
    worldCtx = { ...worldCtx, mood };
    soundscape.updateWorldContext(worldCtx);
  }
);

renderSelectorGroup<FocusPhase>(
  'phase-buttons',
  [
    { id: 'idle', label: 'Idle Harbor' },
    { id: 'focus', label: 'Deep Focus' },
    { id: 'break', label: 'Open Break (Airy Voicing)' },
  ],
  () => worldCtx.phase,
  (phase) => {
    worldCtx = { ...worldCtx, phase };
    soundscape.updateWorldContext(worldCtx);
  }
);

// Showcase Presets from @archipelago/schema
const presetContainer = document.getElementById('preset-buttons') as HTMLDivElement;
for (const preset of getShowcasePresets()) {
  const btn = document.createElement('button');
  btn.textContent = preset.title;
  btn.addEventListener('click', async () => {
    await ensureReady();
    const props = preset.world.homeIsland.props;
    const landmarks = props.filter((p) =>
      ['cottage', 'windmill', 'shrine', 'lighthouse'].includes(p.kind)
    ).length;
    const flora = props.length - landmarks;

    worldCtx = {
      biome: preset.world.homeIsland.seed.biome,
      mood: preset.world.mood,
      phase: 'focus',
      floraCount: flora,
      landmarkCount: landmarks,
      connectedBridges: preset.world.bridges.length,
    };
    soundscape.updateWorldContext(worldCtx);

    (document.getElementById('slider-flora') as HTMLInputElement).value = String(
      Math.min(40, flora)
    );
    (document.getElementById('val-flora') as HTMLSpanElement).textContent = String(flora);
    (document.getElementById('slider-landmarks') as HTMLInputElement).value = String(
      Math.min(8, landmarks)
    );
    (document.getElementById('val-landmarks') as HTMLSpanElement).textContent = String(landmarks);
    (document.getElementById('slider-bridges') as HTMLInputElement).value = String(
      preset.world.bridges.length
    );
    (document.getElementById('val-bridges') as HTMLSpanElement).textContent = String(
      preset.world.bridges.length
    );

    syncBiomes();
    syncMoods();
    refreshHeader();
  });
  presetContainer.appendChild(btn);
}

// Toybox Foley Buttons
const toyboxItems: { cue: ToyboxCueKind; title: string; desc: string }[] = [
  { cue: 'water_plop', title: 'Water Plop', desc: '280->680Hz sine droplet' },
  { cue: 'cottage_hearth', title: 'Cottage Hearth', desc: 'Warm add9 triad puff' },
  { cue: 'shrine_bell', title: 'Shrine Bell', desc: 'Inharmonic bronze bell' },
  { cue: 'lighthouse_flare', title: 'Lighthouse Flare', desc: 'Airy celesta fifth swell' },
  { cue: 'windmill_gust', title: 'Windmill Gust', desc: 'Sail whoosh + wood tap' },
  { cue: 'campfire_spark', title: 'Campfire Spark', desc: '4 warm pops + fifth' },
  { cue: 'foliage_rustle', title: 'Foliage Rustle', desc: 'Leaf brush + kalimba' },
  { cue: 'prop_sprout', title: 'Prop Sprout', desc: 'Ascending pentatonic pop' },
];

const toyboxGrid = document.getElementById('toybox-buttons') as HTMLDivElement;
for (const item of toyboxItems) {
  const btn = document.createElement('button');
  btn.className = 'cue-btn';
  btn.innerHTML = `<span>${item.title}</span><span class="sub">${item.desc}</span>`;
  btn.addEventListener('click', async () => {
    await ensureReady();
    soundscape.triggerToyboxCue(item.cue);
  });
  toyboxGrid.appendChild(btn);
}

btnBurst.addEventListener('click', async () => {
  await ensureReady();
  // Fire 12 rapid calls spaced 25ms apart to demonstrate >=75ms musical rate limiting
  for (let i = 0; i < 12; i++) {
    setTimeout(() => {
      soundscape.triggerToyboxCue('prop_sprout');
    }, i * 25);
  }
});

// Milestone Chime Buttons
const milestoneItems: { kind: MilestoneCueKind; title: string; desc: string }[] = [
  { kind: 'focus_start', title: 'Focus Start', desc: 'Grounding root-5th-9th' },
  { kind: 'focus_complete', title: 'Focus Complete', desc: 'Warm Maj9 arpeggio bloom' },
  { kind: 'break_complete', title: 'Break Complete', desc: 'Open 4th-5th-8ve return' },
  { kind: 'task_complete', title: 'Task Complete', desc: 'Sunlit 3-note chime' },
  { kind: 'boat_arrival', title: 'Boat Arrival', desc: 'Harbor lantern fifth' },
];

const milestoneGrid = document.getElementById('milestone-buttons') as HTMLDivElement;
for (const item of milestoneItems) {
  const btn = document.createElement('button');
  btn.className = 'cue-btn';
  btn.innerHTML = `<span>${item.title}</span><span class="sub">${item.desc}</span>`;
  btn.addEventListener('click', async () => {
    await ensureReady();
    soundscape.triggerMilestoneCue(item.kind);
  });
  milestoneGrid.appendChild(btn);
}

// Live 60fps AnalyserNode Spectrum + Oscilloscope Visualizer
const ctx2d = canvas.getContext('2d');
let freqBins: Uint8Array<ArrayBuffer> | null = null;
let waveBins: Uint8Array<ArrayBuffer> | null = null;

function renderVisualizer(): void {
  if (ctx2d) {
    const w = canvas.width;
    const h = canvas.height;
    ctx2d.clearRect(0, 0, w, h);

    const palette = BIOME_COLORS[worldCtx.biome];
    const analyser = soundscape.getAnalyserNode();

    if (analyser) {
      if (!freqBins || freqBins.length !== analyser.frequencyBinCount) {
        freqBins = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        waveBins = new Uint8Array(new ArrayBuffer(analyser.fftSize));
      }
      analyser.getByteFrequencyData(freqBins);
      analyser.getByteTimeDomainData(waveBins!);

      // Frequency spectrum bars
      const visibleBins = Math.min(96, freqBins.length);
      const barWidth = w / visibleBins;
      ctx2d.fillStyle = palette.bar;
      for (let i = 0; i < visibleBins; i++) {
        const mag = freqBins[i] / 255;
        const barH = Math.max(2, mag * (h - 28));
        ctx2d.globalAlpha = 0.18 + mag * 0.65;
        ctx2d.fillRect(
          i * barWidth + 1,
          h - barH,
          Math.max(1, barWidth - 2.5),
          barH
        );
      }

      // Smooth time-domain waveform ribbon
      ctx2d.globalAlpha = 0.92;
      ctx2d.strokeStyle = palette.line;
      ctx2d.lineWidth = 2;
      ctx2d.beginPath();
      const slice = w / waveBins!.length;
      for (let i = 0; i < waveBins!.length; i++) {
        const v = (waveBins![i] - 128) / 128;
        const y = h * 0.48 + v * (h * 0.36);
        const x = i * slice;
        if (i === 0) ctx2d.moveTo(x, y);
        else ctx2d.lineTo(x, y);
      }
      ctx2d.stroke();
      ctx2d.globalAlpha = 1;
    } else {
      // Idle horizon line before unlock
      ctx2d.strokeStyle = 'rgba(148, 163, 184, 0.22)';
      ctx2d.lineWidth = 1.5;
      ctx2d.beginPath();
      ctx2d.moveTo(0, h * 0.55);
      ctx2d.lineTo(w, h * 0.55);
      ctx2d.stroke();
    }
  }
  requestAnimationFrame(renderVisualizer);
}

refreshHeader();
renderVisualizer();
