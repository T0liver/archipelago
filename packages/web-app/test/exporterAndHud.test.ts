import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInitialHomeIsland, getShowcasePresets } from '@archipelago/schema';
import {
  buildPolaroidMetadata,
  computeSoundscapeContext,
  formatCountdown,
  pickSupportedVideoMimeType,
  slugifyIslandName,
} from '../src/services/exporter';
import {
  isDesktopApp,
  pollDesktopActivityPulse,
  setDesktopCompactCornerMode,
} from '../src/services/desktopBridge';
import {
  instantiateDioramaEngine,
  instantiateFocusRelay,
  instantiateSoundscape,
} from '../src/services/engineFactory';
import { COZY_SHORTCUT_GROUPS } from '../src/components/KeyboardShortcutsModal';

describe('HUD countdown & slug formatting', () => {
  it('formats Pomodoro durations into zero-padded MM:SS', () => {
    expect(formatCountdown(1500)).toBe('25:00');
    expect(formatCountdown(300)).toBe('05:00');
    expect(formatCountdown(65)).toBe('01:05');
    expect(formatCountdown(9)).toBe('00:09');
    expect(formatCountdown(0)).toBe('00:00');
    expect(formatCountdown(3661)).toBe('61:01');
  });

  it('guards negative, fractional, and non-finite countdown inputs safely', () => {
    expect(formatCountdown(-15)).toBe('00:00');
    expect(formatCountdown(59.9)).toBe('00:59');
    expect(formatCountdown(Number.NaN)).toBe('00:00');
    expect(formatCountdown(Number.POSITIVE_INFINITY)).toBe('00:00');
  });

  it('slugifies island names cleanly for postcard & video filenames', () => {
    expect(slugifyIslandName('Whispering Cove')).toBe('whispering-cove');
    expect(slugifyIslandName('Mika’s Blossom Isle!')).toBe('mikas-blossom-isle');
    expect(slugifyIslandName('   ')).toBe('island');
  });
});

describe('Polaroid metadata caption builder & soundscape context', () => {
  it('builds Polaroid caption metadata for bridged Showcase worlds', () => {
    const grandHarbor = getShowcasePresets()[0].world;
    const meta = buildPolaroidMetadata(grandHarbor);

    expect(meta.title).toBe('Grand Lantern Harbor');
    expect(meta.biomeMoodLine).toBe('Temperate Pine Cove · Golden Hour');
    expect(meta.statsStamp).toBe('325m focused · 8 tasks · 2 bridges');
    expect(meta.seedBadge).toBe('SEED #104729');
    expect(meta.pngFilename).toBe('archipelago-grand-lantern-harbor.png');
    expect(meta.videoFilenameMp4).toBe('archipelago-grand-lantern-harbor-loop.mp4');
    expect(meta.videoFilenameWebm).toBe('archipelago-grand-lantern-harbor-loop.webm');
  });

  it('builds Polaroid caption metadata for a solo Home Island without bridges', () => {
    const soloHome = createInitialHomeIsland('sakura', 424242);
    const meta = buildPolaroidMetadata({
      schemaVersion: '1.0',
      mood: 'starry_night',
      homeIsland: soloHome,
      neighbors: [],
      bridges: [],
      boats: [],
    });

    expect(meta.title).toBe('Whispering Cove');
    expect(meta.biomeMoodLine).toBe('Sakura Shrine Cove · Starry Night');
    expect(meta.statsStamp).toContain('25m focused · 1 task ·');
    expect(meta.statsStamp).toContain('sprouts');
    expect(meta.seedBadge).toBe('SEED #424242');
  });

  it('computes flora, landmark, and bridge counts for SoundscapeContextState', () => {
    const presetWorld = getShowcasePresets()[1].world;
    const ctx = computeSoundscapeContext(presetWorld, 'focus');

    expect(ctx.biome).toBe('sakura');
    expect(ctx.mood).toBe('starry_night');
    expect(ctx.phase).toBe('focus');
    expect(ctx.floraCount).toBeGreaterThan(0);
    expect(ctx.landmarkCount).toBeGreaterThan(0);
    expect(ctx.connectedBridges).toBe(presetWorld.bridges.length);
  });

  it('returns a safe default video MIME type when MediaRecorder is absent', () => {
    const picked = pickSupportedVideoMimeType();
    expect(['mp4', 'webm']).toContain(picked.extension);
    expect(picked.mimeType.startsWith('video/')).toBe(true);
  });
});

describe('desktopBridge Tauri v2 seam & browser fallback safety', () => {
  const originalWindow = (globalThis as { window?: unknown }).window;

  afterEach(() => {
    if (originalWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = originalWindow;
    }
  });

  it('gracefully falls back without throwing when __TAURI_INTERNALS__ is absent', async () => {
    (globalThis as { window?: unknown }).window = {};

    expect(isDesktopApp()).toBe(false);
    await expect(
      setDesktopCompactCornerMode(true, 'bottom_right')
    ).resolves.toBe(false);
    await expect(pollDesktopActivityPulse()).resolves.toBeNull();
  });

  it('invokes Tauri v2 commands when __TAURI_INTERNALS__.invoke is available', async () => {
    const invokeSpy = vi.fn(async (cmd: string) => {
      if (cmd === 'get_system_activity_pulse') {
        return { idleSeconds: 3, isActive: true };
      }
      return undefined;
    });

    (globalThis as { window?: unknown }).window = {
      __TAURI_INTERNALS__: {
        invoke: invokeSpy,
      },
    };

    expect(isDesktopApp()).toBe(true);

    const cornerOk = await setDesktopCompactCornerMode(true, 'top_left');
    expect(cornerOk).toBe(true);
    expect(invokeSpy).toHaveBeenCalledWith('set_compact_corner_mode', {
      compact: true,
      corner: 'top_left',
    });

    const pulse = await pollDesktopActivityPulse();
    expect(pulse).toEqual({ idleSeconds: 3, isActive: true });
    expect(invokeSpy).toHaveBeenCalledWith('get_system_activity_pulse', {});
  });
});

describe('engineFactory integrated subsystem wiring', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('instantiates real DioramaEngine, Soundscape, and FocusRelay controllers', async () => {
    vi.useFakeTimers();

    const diorama = instantiateDioramaEngine();
    const soundscape = instantiateSoundscape();
    const relay = instantiateFocusRelay();

    // Diorama engine state transitions
    diorama.setMood('aurora');
    expect(diorama.getMood()).toBe('aurora');
    diorama.setCameraPreset('cozy_orbit');
    expect(diorama.getCameraPreset()).toBe('cozy_orbit');

    // Soundscape mixer clamping & state
    soundscape.setMixer({ melody: 0.85, warmth: 0.5, muted: true });
    expect(soundscape.getMixer().melody).toBeCloseTo(0.85);
    expect(soundscape.getMixer().warmth).toBeCloseTo(0.5);
    expect(soundscape.getMixer().muted).toBe(true);

    // FocusRelay task completion sprouts a landmark & staggered timelapse grows props
    const initialProps = relay.getSnapshot().world.homeIsland.props.length;
    const addedTask = relay.addTask('Verify cozy Polaroid postcard framing');
    relay.toggleTaskComplete(addedTask.id);

    const afterTaskSnap = relay.getSnapshot();
    const updatedTask = afterTaskSnap.tasks.find((t) => t.id === addedTask.id);
    expect(updatedTask?.completed).toBe(true);
    expect(updatedTask?.sproutedPropId).toBeTruthy();
    expect(afterTaskSnap.world.homeIsland.props.length).toBe(initialProps + 1);

    relay.triggerTimelapseBloom(5);
    vi.advanceTimersByTime(2000);
    expect(relay.getSnapshot().world.homeIsland.props.length).toBe(
      initialProps + 6
    );

    // Verify DioramaEngine ingests real FocusRelay world state cleanly
    diorama.setWorldState(relay.getSnapshot().world);
    expect(diorama.getStats().propCount).toBeGreaterThanOrEqual(initialProps + 6);

    diorama.dispose();
    soundscape.dispose();
    relay.dispose();
  });
});

describe('KeyboardShortcutsModal cheat-sheet coverage', () => {
  it('documents every single-key cozy Studio & Zen shortcut', () => {
    const documentedKeys = new Set(
      COZY_SHORTCUT_GROUPS.flatMap((g) => g.items.flatMap((item) => item.keys))
    );

    for (const expectedKey of [
      'Space',
      'T',
      'B',
      'M',
      'L',
      'C',
      'S',
      '1',
      '2',
      '3',
      '4',
      'H',
      '?',
      'Esc',
    ]) {
      expect(documentedKeys.has(expectedKey)).toBe(true);
    }
  });
});
