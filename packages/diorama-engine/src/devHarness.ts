import {
  createInitialHomeIsland,
  getShowcasePresets,
  sproutNextProp,
  type ArchipelagoWorldState,
  type BiomeId,
  type CameraPreset,
  type MoodId,
  type PropHoverSummary,
} from '@archipelago/schema';
import { createDioramaEngine } from './index.ts';

const canvas = document.getElementById('diorama-canvas') as HTMLCanvasElement;
const hoverPill = document.getElementById('hover-pill') as HTMLDivElement;
const statsLabel = document.getElementById('stats-label') as HTMLSpanElement;
const toastLabel = document.getElementById('cue-toast') as HTMLDivElement;
const stageWrap = document.getElementById('stage-wrap') as HTMLDivElement;

const presets = getShowcasePresets();
let activeWorld: ArchipelagoWorldState = structuredClone(presets[0].world);
let sproutCounter = 1;
let compactPreview = false;

const engine = createDioramaEngine();

function showToast(text: string): void {
  toastLabel.textContent = text;
  toastLabel.style.opacity = '1';
  window.clearTimeout(( showToast as unknown as { tid?: number }).tid);
  (showToast as unknown as { tid?: number }).tid = window.setTimeout(() => {
    toastLabel.style.opacity = '0';
  }, 1800);
}

engine.mount(canvas, {
  onPropHover(hover: PropHoverSummary | null) {
    if (!hover) {
      hoverPill.style.display = 'none';
      return;
    }
    hoverPill.style.display = 'block';
    hoverPill.style.left = `${hover.screenX + 14}px`;
    hoverPill.style.top = `${hover.screenY - 12}px`;
    hoverPill.innerHTML = `<strong>${hover.prop.kind.replace('_', ' ')}</strong> · <span>${hover.islandName}</span><br/><small>${hover.prop.provenance.label}</small>`;
  },
  onPropClick(_islandId, prop, cue) {
    showToast(`Clicked ${prop.kind} → cue: ${cue}`);
  },
  onWaterClick(wx, wz) {
    showToast(`Ocean ripple at (${wx.toFixed(1)}, ${wz.toFixed(1)})`);
  },
});

engine.setWorldState(activeWorld);

const syncResize = (): void => {
  const rect = stageWrap.getBoundingClientRect();
  engine.resize(rect.width, rect.height, window.devicePixelRatio);
};
window.addEventListener('resize', syncResize);
syncResize();

// Preset buttons
document.querySelectorAll<HTMLButtonElement>('[data-preset]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const id = btn.dataset.preset;
    const found = presets.find((p) => p.id === id);
    if (!found) return;
    activeWorld = structuredClone(found.world);
    engine.setWorldState(activeWorld);
    engine.focusIsland('home');
    showToast(`Loaded preset: ${found.title}`);
  });
});

// Biome switcher on home island
document.querySelectorAll<HTMLButtonElement>('[data-biome]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const biome = btn.dataset.biome as BiomeId;
    const freshSeed = ((Date.now() & 0xfffffff) ^ 0x5a5a5a) >>> 0;
    const freshHome = createInitialHomeIsland(biome, freshSeed);
    activeWorld = {
      ...activeWorld,
      homeIsland: {
        ...freshHome,
        id: `sandbox-${biome}-${freshSeed}`,
      },
      bridges: [],
      boats: [],
      neighbors: [],
    };
    engine.setWorldState(activeWorld);
    engine.focusIsland('home');
    showToast(`Rolled fresh ${biome} island`);
  });
});

// Mood switcher
document.querySelectorAll<HTMLButtonElement>('[data-mood]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const mood = btn.dataset.mood as MoodId;
    activeWorld = { ...activeWorld, mood };
    engine.setMood(mood);
    showToast(`Mood: ${mood.replace('_', ' ')}`);
  });
});

// Camera presets
document.querySelectorAll<HTMLButtonElement>('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const cam = btn.dataset.cam as CameraPreset;
    engine.setCameraPreset(cam);
    showToast(`Camera: ${cam.replace('_', ' ')}`);
  });
});

// Sprout buttons
document.getElementById('btn-sprout-micro')?.addEventListener('click', () => {
  const res = sproutNextProp(activeWorld.homeIsland, 'micro', {
    source: 'micro_focus',
    label: `Focus Pulse #${sproutCounter++}`,
    sproutedAtIso: new Date().toISOString(),
  });
  if (res.added) {
    activeWorld = { ...activeWorld, homeIsland: res.island };
    engine.setWorldState(activeWorld);
    showToast(`Sprouted ${res.added.kind}!`);
  }
});

document.getElementById('btn-sprout-landmark')?.addEventListener('click', () => {
  const res = sproutNextProp(activeWorld.homeIsland, 'landmark', {
    source: 'task_complete',
    label: `Task: Milestone #${sproutCounter++}`,
    sproutedAtIso: new Date().toISOString(),
  });
  if (res.added) {
    activeWorld = { ...activeWorld, homeIsland: res.island };
    engine.setWorldState(activeWorld);
    showToast(`Unlocked landmark: ${res.added.kind}!`);
  }
});

document.getElementById('btn-focus-next')?.addEventListener('click', () => {
  const targets = ['home', ...activeWorld.neighbors.map((n) => n.peerId)];
  const idx = (sproutCounter++) % targets.length;
  const choice = targets[idx];
  engine.focusIsland(choice);
  showToast(`Focused island: ${choice}`);
});

document.getElementById('btn-compact')?.addEventListener('click', () => {
  compactPreview = !compactPreview;
  if (compactPreview) {
    stageWrap.classList.add('compact-box');
  } else {
    stageWrap.classList.remove('compact-box');
  }
  engine.setCompactMode(compactPreview);
  syncResize();
});

window.setInterval(() => {
  const s = engine.getStats();
  statsLabel.textContent = `${s.fps} FPS · ${s.drawCalls} draws · ${s.propCount} props · ${s.geometries} geoms · ${s.textures} tex`;
}, 500);
