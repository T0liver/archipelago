import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MilestoneCueKind, SproutedProp } from '@archipelago/schema';
import {
  PERSISTENCE_STORAGE_KEY,
  createFocusRelay,
  createMemoryStorage,
} from '../src/index.ts';

describe('@archipelago/focus-relay — Focus Growth, Persistence & Co-Focus Bots', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('keeps browser entry modules 100% free of Node and ws imports for Vite bundling', () => {
    const srcDir = fileURLToPath(new URL('../src', import.meta.url));
    const browserFiles = [
      'index.ts',
      'FocusRelayClient.ts',
      'persistence.ts',
      'simulatedNeighbors.ts',
      'bridgeBuilder.ts',
    ];

    for (const fileName of browserFiles) {
      const content = fs.readFileSync(path.join(srcDir, fileName), 'utf8');
      expect(content).not.toMatch(/from\s+['"]ws['"]/);
      expect(content).not.toMatch(/from\s+['"]node:/);
      expect(content).not.toMatch(/require\(\s*['"](ws|node:|http|fs|path)['"]\s*\)/);
    }
  });

  it('seeds 3 starter tasks, docks 2 simulated neighbors with piers, and smoothly ramps bridge buildProgress 0 -> 1', () => {
    const storage = createMemoryStorage();
    let clockMs = 1_796_029_200_000;
    const relay = createFocusRelay({
      storage,
      now: () => clockMs,
      bridgeStepIntervalMs: 250,
    });

    const initial = relay.getSnapshot();
    expect(initial.mode).toBe('home');
    expect(initial.tasks).toHaveLength(3);
    expect(initial.room.simulatedNeighborCount).toBe(2);
    expect(initial.world.neighbors).toHaveLength(2);
    expect(initial.world.neighbors[0]?.displayName).toBe('Mika');
    expect(initial.world.neighbors[0]?.island.seed.biome).toBe('sakura');
    expect(initial.world.neighbors[1]?.displayName).toBe('Soren');
    expect(initial.world.neighbors[1]?.island.seed.biome).toBe('fjord');

    // Every docked neighbor has a BridgeLink with ensured shoreline piers on both ends
    expect(initial.world.bridges).toHaveLength(2);
    for (const bridge of initial.world.bridges) {
      expect(bridge.buildProgress).toBe(0);
      const homePier = initial.world.homeIsland.props.find(
        (p) => p.slotIndex === bridge.fromPierSlotIndex && p.kind === 'pier'
      );
      expect(homePier).toBeDefined();

      const neighbor = initial.world.neighbors.find((n) => n.peerId === bridge.toPeerId);
      const neighborPier = neighbor?.island.props.find(
        (p) => p.slotIndex === bridge.toPierSlotIndex && p.kind === 'pier'
      );
      expect(neighborPier).toBeDefined();
    }

    // Advance 500ms -> bridge buildProgress smoothly ramps halfway
    clockMs += 500;
    vi.advanceTimersByTime(500);
    const mid = relay.getSnapshot();
    expect(mid.world.bridges[0]?.buildProgress).toBeGreaterThan(0);
    expect(mid.world.bridges[0]?.buildProgress).toBeLessThan(1);

    // Advance another 500ms -> bridge buildProgress reaches 1.0
    clockMs += 500;
    vi.advanceTimersByTime(500);
    const completed = relay.getSnapshot();
    expect(completed.world.bridges.every((b) => b.buildProgress === 1)).toBe(true);

    // Persisted under archipelago.state.v1
    const rawSaved = storage.getItem(PERSISTENCE_STORAGE_KEY);
    expect(rawSaved).toBeTruthy();

    relay.dispose();
  });

  it('sprouts a landmark with task provenance, fires callbacks, and launches a celebration boat on task completion', () => {
    const storage = createMemoryStorage();
    const sproutedEvents: { islandId: string; prop: SproutedProp }[] = [];
    const milestones: { kind: MilestoneCueKind; message: string }[] = [];

    const relay = createFocusRelay({ storage });
    relay.subscribe({
      onPropSprouted: (islandId, prop) => sproutedEvents.push({ islandId, prop }),
      onMilestone: (kind, message) => milestones.push({ kind, message }),
    });

    const beforePropsCount = relay.getSnapshot().world.homeIsland.props.length;
    const beforeCompletedTasks = relay.getSnapshot().world.homeIsland.completedTasks;

    const addedTask = relay.addTask('Ship GLSL bathymetry foam');
    relay.toggleTaskComplete(addedTask.id);

    const snap = relay.getSnapshot();
    const updatedTask = snap.tasks.find((t) => t.id === addedTask.id);
    expect(updatedTask?.completed).toBe(true);
    expect(updatedTask?.sproutedPropId).toBeTruthy();
    expect(snap.world.homeIsland.completedTasks).toBe(beforeCompletedTasks + 1);
    expect(snap.world.homeIsland.props).toHaveLength(beforePropsCount + 1);

    const landmark = snap.world.homeIsland.props.find((p) => p.id === updatedTask?.sproutedPropId);
    expect(landmark).toBeDefined();
    expect(['cottage', 'windmill', 'shrine', 'lighthouse']).toContain(landmark?.kind);
    expect(landmark?.provenance.source).toBe('task_complete');
    expect(landmark?.provenance.label).toBe('Task: Ship GLSL bathymetry foam');

    expect(sproutedEvents).toHaveLength(1);
    expect(sproutedEvents[0]?.prop.id).toBe(landmark?.id);
    expect(milestones.some((m) => m.kind === 'task_complete')).toBe(true);
    expect(
      snap.world.boats.some(
        (b) => b.kind === 'celebration_lantern' && b.caption === 'Task: Ship GLSL bathymetry foam'
      )
    ).toBe(true);

    // Unchecking and re-checking the same task keeps props append-only without duplicating landmarks
    relay.toggleTaskComplete(addedTask.id);
    expect(relay.getSnapshot().tasks.find((t) => t.id === addedTask.id)?.completed).toBe(false);
    relay.toggleTaskComplete(addedTask.id);
    expect(relay.getSnapshot().world.homeIsland.props).toHaveLength(beforePropsCount + 1);

    relay.dispose();
  });

  it('auto-sprouts micro props every 180s of active focus and completes Pomodoro -> break -> idle', () => {
    const storage = createMemoryStorage();
    const sprouted: SproutedProp[] = [];
    const milestones: MilestoneCueKind[] = [];

    const relay = createFocusRelay({ storage, tickIntervalMs: 1000 });
    relay.subscribe({
      onPropSprouted: (_id, prop) => sprouted.push(prop),
      onMilestone: (kind) => milestones.push(kind),
    });

    relay.setDurations(4, 1); // 240s focus, 60s break
    const task = relay.addTask('Voice pentatonic Rhodes synth');
    relay.setActiveTask(task.id);

    const initialStreak = relay.getSnapshot().timer.streakCount;
    const initialPomodoros = relay.getSnapshot().world.homeIsland.completedPomodoros;
    const initialFocusMins = relay.getSnapshot().world.homeIsland.focusMinutes;

    expect(relay.toggleTimer()).toBe(true);
    expect(milestones).toContain('focus_start');
    expect(relay.getSnapshot().timer.phase).toBe('focus');

    // Advance 180s (3 minutes) -> triggers 1 'micro_focus' sprout
    vi.advanceTimersByTime(180_000);
    expect(sprouted).toHaveLength(1);
    expect(sprouted[0]?.provenance.source).toBe('micro_focus');
    expect(sprouted[0]?.provenance.label).toBe('Focusing: Voice pentatonic Rhodes synth');
    expect(relay.getSnapshot().world.homeIsland.focusMinutes).toBe(initialFocusMins + 3);

    // Advance remaining 60s to finish the 4-minute Focus Pomodoro
    vi.advanceTimersByTime(60_000);
    const breakSnap = relay.getSnapshot();
    expect(breakSnap.timer.phase).toBe('break');
    expect(breakSnap.timer.isRunning).toBe(true);
    expect(breakSnap.timer.remainingSeconds).toBe(60);
    expect(breakSnap.timer.streakCount).toBe(initialStreak + 1);
    expect(breakSnap.world.homeIsland.completedPomodoros).toBe(initialPomodoros + 1);
    expect(sprouted).toHaveLength(2);
    expect(sprouted[1]?.provenance.source).toBe('pomodoro_complete');
    expect(['cottage', 'windmill', 'shrine', 'lighthouse']).toContain(sprouted[1]?.kind);
    expect(milestones).toContain('focus_complete');
    expect(breakSnap.world.boats.some((b) => b.kind === 'celebration_lantern')).toBe(true);

    // Advance 60s to finish Break -> returns to 'idle' and emits 'break_complete'
    vi.advanceTimersByTime(60_000);
    const idleSnap = relay.getSnapshot();
    expect(idleSnap.timer.phase).toBe('idle');
    expect(idleSnap.timer.isRunning).toBe(false);
    expect(milestones).toContain('break_complete');

    relay.dispose();
  });

  it('accumulates 60 desktop activity pulses into an activity_pulse micro-sprout when enabled', () => {
    const storage = createMemoryStorage();
    const sprouted: SproutedProp[] = [];
    const relay = createFocusRelay({ storage });
    relay.subscribe({
      onPropSprouted: (_id, prop) => sprouted.push(prop),
    });

    // Disabled by default -> pulses ignored
    for (let i = 0; i < 65; i++) {
      relay.recordDesktopActivityPulse(true);
    }
    expect(sprouted).toHaveLength(0);

    relay.setDesktopPulseEnabled(true);
    for (let i = 0; i < 59; i++) {
      relay.recordDesktopActivityPulse(true);
    }
    relay.recordDesktopActivityPulse(false); // Inactive heartbeat does not advance or erase progress
    expect(sprouted).toHaveLength(0);

    relay.recordDesktopActivityPulse(true); // 60th active pulse -> sprouts!
    expect(sprouted).toHaveLength(1);
    expect(sprouted[0]?.provenance.source).toBe('activity_pulse');

    relay.dispose();
  });

  it('runs staggered triggerTimelapseBloom (~70% micro / ~30% landmark) and cleans up on dispose()', () => {
    const storage = createMemoryStorage();
    const sprouted: SproutedProp[] = [];
    const relay = createFocusRelay({ storage, timelapseIntervalMs: 250 });
    relay.subscribe({
      onPropSprouted: (_id, prop) => sprouted.push(prop),
    });

    relay.triggerTimelapseBloom(10);
    expect(
      relay.getSnapshot().world.boats.some((b) => b.kind === 'celebration_lantern')
    ).toBe(true);

    // Advance through all 10 staggered intervals (0ms .. 2250ms)
    vi.advanceTimersByTime(2500);
    expect(sprouted).toHaveLength(10);

    const landmarks = sprouted.filter((p) =>
      ['cottage', 'windmill', 'shrine', 'lighthouse'].includes(p.kind)
    );
    expect(landmarks).toHaveLength(3); // 30% landmark, 70% micro
    expect(sprouted.every((p) => p.provenance.source === 'timelapse')).toBe(true);

    // Trigger another bloom and dispose mid-flight -> pending timeouts must be cleared cleanly
    relay.triggerTimelapseBloom(8);
    vi.advanceTimersByTime(300);
    const countBeforeDispose = sprouted.length;
    relay.dispose();
    vi.advanceTimersByTime(5000);
    expect(sprouted).toHaveLength(countBeforeDispose);
  });

  it('protects persisted Home Island while visiting Showcase Presets and Sandbox Islands', () => {
    const storage = createMemoryStorage();
    const relay1 = createFocusRelay({ storage });

    // Customize Home Island: set biome, mood, complete a task, adjust neighbor count
    relay1.setHomeBiome('fjord');
    relay1.setMood('aurora');
    relay1.setSimulatedNeighborCount(4);
    const homeTask = relay1.addTask('Carve Nordic Fjord harbor');
    relay1.toggleTaskComplete(homeTask.id);

    const savedHomeSnapshot = relay1.getSnapshot();
    const expectedHomeId = savedHomeSnapshot.world.homeIsland.id;
    const expectedHomePropsLength = savedHomeSnapshot.world.homeIsland.props.length;
    expect(savedHomeSnapshot.world.neighbors).toHaveLength(4);

    // Visit Showcase Preset and trigger timelapse -> must NOT touch persisted Home Island
    relay1.loadShowcasePreset('sakura_sanctuary');
    expect(relay1.getSnapshot().mode).toBe('showcase');
    expect(relay1.getSnapshot().activePresetId).toBe('sakura_sanctuary');
    expect(relay1.getSnapshot().world.mood).toBe('starry_night');
    relay1.triggerTimelapseBloom(4);
    vi.advanceTimersByTime(1500);

    // Visit Sandbox Island and sprout props -> must NOT touch persisted Home Island
    relay1.rollSandboxIsland('Coral Starlight', 'tropical');
    expect(relay1.getSnapshot().mode).toBe('sandbox');
    expect(relay1.getSnapshot().world.homeIsland.seed.biome).toBe('tropical');
    expect(relay1.getSnapshot().world.homeIsland.seed.name).toBe('Coral Starlight');
    relay1.setMood('cozy_rain');
    relay1.triggerTimelapseBloom(3);
    vi.advanceTimersByTime(1000);

    // Switch back to Home Island -> exact Home Island & mood restored!
    relay1.switchToHomeIsland();
    const restored = relay1.getSnapshot();
    expect(restored.mode).toBe('home');
    expect(restored.world.mood).toBe('aurora');
    expect(restored.world.homeIsland.id).toBe(expectedHomeId);
    expect(restored.world.homeIsland.seed.biome).toBe('fjord');
    expect(restored.world.homeIsland.props).toHaveLength(expectedHomePropsLength);
    relay1.dispose();

    // Cold reload from storage -> Home Island, tasks, mood, and neighbor count are all intact!
    const relay2 = createFocusRelay({ storage });
    const reloaded = relay2.getSnapshot();
    expect(reloaded.world.homeIsland.id).toBe(expectedHomeId);
    expect(reloaded.world.homeIsland.seed.biome).toBe('fjord');
    expect(reloaded.world.homeIsland.props).toHaveLength(expectedHomePropsLength);
    expect(reloaded.world.mood).toBe('aurora');
    expect(reloaded.room.simulatedNeighborCount).toBe(4);
    expect(reloaded.tasks.some((t) => t.title === 'Carve Nordic Fjord harbor' && t.completed)).toBe(
      true
    );
    relay2.dispose();
  });

  it('prunes expired boats and degrades gracefully with simulated neighbors when WS relay fails', async () => {
    const storage = createMemoryStorage();
    let clockMs = 1_796_029_200_000;
    const relay = createFocusRelay({
      storage,
      now: () => clockMs,
      tickIntervalMs: 1000,
      webSocketFactory: () => {
        throw new Error('ECONNREFUSED');
      },
    });

    expect(relay.getSnapshot().world.boats.length).toBeGreaterThan(0);

    // Advance clock past boat duration (16s + grace) and tick -> expired initial boat is pruned
    clockMs += 17_500;
    vi.advanceTimersByTime(1000);
    expect(relay.getSnapshot().world.boats).toHaveLength(0);

    // Unreachable WebSocket room sets lastError without throwing and preserves simulated neighbors
    const code = await relay.createRoom('Tester', 'ws://127.0.0.1:59999/ws');
    expect(code).toBe('');
    const snap = relay.getSnapshot();
    expect(snap.room.connectionState).toBe('offline');
    expect(snap.room.lastError).toBeTruthy();
    expect(snap.world.neighbors).toHaveLength(2);
    expect(snap.world.bridges).toHaveLength(2);

    relay.dispose();
  });
});
