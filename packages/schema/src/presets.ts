import {
  ensurePierAtSlot,
  findFacingPierSlotIndex,
  generateIslandBlueprint,
  getNeighborDockAngleRad,
  sproutNextProp,
} from './blueprint.ts';
import type {
  ArchipelagoWorldState,
  BiomeId,
  BoatTransit,
  BridgeLink,
  FocusPhase,
  IslandState,
  MoodId,
  NeighborDockIndex,
  NeighborIslandPresence,
  PropKind,
  ShowcasePreset,
} from './types.ts';

const FIXED_ISO = '2026-11-30T09:00:00.000Z';
const FIXED_DEPART_MS = 1796029200000;

function populateIsland(
  id: string,
  name: string,
  biome: BiomeId,
  seedNumber: number,
  recipe: { kind: 'micro' | 'landmark' | PropKind; label: string }[],
  stats: { focusMinutes: number; completedPomodoros: number; completedTasks: number }
): IslandState {
  let island: IslandState = {
    id,
    seed: { seed: seedNumber >>> 0, name, biome },
    focusMinutes: stats.focusMinutes,
    completedPomodoros: stats.completedPomodoros,
    completedTasks: stats.completedTasks,
    props: [],
  };

  for (const step of recipe) {
    const res = sproutNextProp(island, step.kind, {
      source: step.label.startsWith('Task:') ? 'task_complete' : 'preset',
      label: step.label,
      sproutedAtIso: FIXED_ISO,
    });
    island = res.island;
  }

  return island;
}

/**
 * Creates a cozy welcoming starter Home Island so first boot immediately looks alive.
 */
export function createInitialHomeIsland(
  biome: BiomeId = 'pine',
  seedNumber = 20261130
): IslandState {
  return populateIsland(
    'home-island',
    'Whispering Cove',
    biome,
    seedNumber,
    [
      { kind: 'pier', label: 'Starter Harbor Pier' },
      { kind: 'cottage', label: 'Keeper’s Hearth Cottage' },
      { kind: 'campfire', label: 'Morning Focus Campfire' },
      { kind: 'lantern', label: 'Harbor Path Lantern' },
      { kind: 'tree', label: 'Old-Growth Grove' },
      { kind: 'tree', label: 'Coastal Canopy' },
      { kind: 'shrub_flower', label: 'Wildflower Terrace' },
      { kind: 'tree', label: 'Windward Pine' },
      { kind: 'lantern', label: 'Terrace Steps Lantern' },
    ],
    { focusMinutes: 25, completedPomodoros: 1, completedTasks: 1 }
  );
}

function buildShowcaseArchipelago(params: {
  mood: MoodId;
  home: IslandState;
  neighborSpecs: {
    peerId: string;
    displayName: string;
    dockIndex: NeighborDockIndex;
    phase: FocusPhase;
    statusLabel: string;
    island: IslandState;
  }[];
}): ArchipelagoWorldState {
  let homeIsland = params.home;
  const homeBlueprint = generateIslandBlueprint(homeIsland.seed);
  const neighbors: NeighborIslandPresence[] = [];
  const bridges: BridgeLink[] = [];
  const boats: BoatTransit[] = [];

  params.neighborSpecs.forEach((spec, idx) => {
    const outwardRad = getNeighborDockAngleRad(spec.dockIndex);
    const inwardRad = outwardRad + Math.PI;
    const neighborBlueprint = generateIslandBlueprint(spec.island.seed);

    const fromPierSlotIndex = findFacingPierSlotIndex(homeBlueprint, outwardRad);
    const toPierSlotIndex = findFacingPierSlotIndex(neighborBlueprint, inwardRad);

    homeIsland = ensurePierAtSlot(homeIsland, fromPierSlotIndex);
    const neighborIsland = ensurePierAtSlot(spec.island, toPierSlotIndex);

    neighbors.push({
      peerId: spec.peerId,
      displayName: spec.displayName,
      isSimulated: true,
      dockIndex: spec.dockIndex,
      phase: spec.phase,
      statusLabel: spec.statusLabel,
      island: neighborIsland,
    });

    bridges.push({
      id: `bridge-home-${spec.peerId}`,
      toPeerId: spec.peerId,
      dockIndex: spec.dockIndex,
      fromPierSlotIndex,
      toPierSlotIndex,
      buildProgress: 1,
    });

    boats.push({
      id: `boat-${spec.peerId}-${idx}`,
      fromPeerId: idx % 2 === 0 ? 'home' : spec.peerId,
      toPeerId: idx % 2 === 0 ? spec.peerId : 'home',
      dockIndex: spec.dockIndex,
      departedAtMs: FIXED_DEPART_MS - idx * 4500,
      durationMs: 16000,
      kind: idx === 0 ? 'celebration_lantern' : 'ambient_sail',
      caption: idx === 0 ? 'Completed Pomodoro #4!' : undefined,
    });
  });

  return {
    schemaVersion: '1.0',
    mood: params.mood,
    homeIsland,
    neighbors,
    bridges,
    boats,
  };
}

function makeLushRecipe(seedTag: string, landmarkTasks: string[]) {
  const steps: { kind: 'micro' | 'landmark' | PropKind; label: string }[] = [
    { kind: 'pier', label: `${seedTag} Main Pier` },
    { kind: 'campfire', label: `${seedTag} Hearth Fire` },
  ];
  landmarkTasks.forEach((task, i) => {
    steps.push({ kind: 'landmark', label: `Task: ${task}` });
    steps.push({ kind: 'tree', label: `Focus Block #${i + 1}` });
    steps.push({ kind: 'shrub_flower', label: `Focus Block #${i + 1}` });
    steps.push({ kind: 'lantern', label: `Evening Study #${i + 1}` });
    steps.push({ kind: 'tree', label: `Deep Work Flow #${i + 1}` });
  });
  return steps;
}

export function getShowcasePresets(): ShowcasePreset[] {
  const grandHarborHome = populateIsland(
    'preset-grand-home',
    'Grand Lantern Harbor',
    'pine',
    104729,
    makeLushRecipe('Harbor', [
      'Design ocean bathymetry shader',
      'Tune Rhodes pentatonic voicings',
      'Wire catenary suspension bridges',
      'Polish lighthouse golden beam',
      'Ship desktop corner companion',
    ]),
    { focusMinutes: 325, completedPomodoros: 13, completedTasks: 8 }
  );

  const mikaSakura = populateIsland(
    'peer-mika',
    'Mika’s Blossom Isle',
    'sakura',
    229401,
    makeLushRecipe('Sakura', [
      'Illustrate cottage roof tiles',
      'Compose kalimba rain motif',
      'Plant hilltop torii shrine',
    ]),
    { focusMinutes: 175, completedPomodoros: 7, completedTasks: 4 }
  );

  const sorenFjord = populateIsland(
    'peer-soren',
    'Soren’s Fjord Keep',
    'fjord',
    883109,
    makeLushRecipe('Fjord', [
      'Compile Tauri v2 Rust crate',
      'Test multi-island stress suite',
      'Light coastal beacon tower',
    ]),
    { focusMinutes: 210, completedPomodoros: 8, completedTasks: 5 }
  );

  const koaTropical = populateIsland(
    'peer-koa',
    'Koa’s Coral Lagoon',
    'tropical',
    551903,
    makeLushRecipe('Lagoon', [
      'Sculpt coral sandbar coves',
      'Voice marimba chord echoes',
      'Rig sailboat lantern glow',
    ]),
    { focusMinutes: 150, completedPomodoros: 6, completedTasks: 4 }
  );

  const sakuraSanctuaryHome = populateIsland(
    'preset-sakura-home',
    'Moonlit Sakura Sanctuary',
    'sakura',
    777313,
    makeLushRecipe('Sanctuary', [
      'Draft sprint architecture blueprint',
      'Carve terraced blossom walkways',
      'Ring twilight temple bell',
      'String warm harbor lanterns',
      'Celebrate midnight focus streak',
    ]),
    { focusMinutes: 400, completedPomodoros: 16, completedTasks: 10 }
  );

  const northernKeepHome = populateIsland(
    'preset-fjord-home',
    'Aurora Watchers Keep',
    'fjord',
    991247,
    makeLushRecipe('Aurora Keep', [
      'Paint emerald aurora curtains',
      'Build twin timber windmills',
      'Anchor northern sea bridge',
      'Warm A-frame hearth cabins',
      'Chart polar starlight voyage',
    ]),
    { focusMinutes: 290, completedPomodoros: 11, completedTasks: 7 }
  );

  return [
    {
      id: 'grand_harbor',
      title: 'Grand Lantern Harbor',
      subtitle: 'Temperate Pine cove at Golden Hour · 2 bridged co-focus islands & lantern boats',
      world: buildShowcaseArchipelago({
        mood: 'golden_hour',
        home: grandHarborHome,
        neighborSpecs: [
          {
            peerId: 'bot-mika',
            displayName: 'Mika',
            dockIndex: 0,
            phase: 'focus',
            statusLabel: 'Sketching cozy cottage silhouettes',
            island: mikaSakura,
          },
          {
            peerId: 'bot-soren',
            displayName: 'Soren',
            dockIndex: 2,
            phase: 'focus',
            statusLabel: 'Optimizing Rust window bounds',
            island: sorenFjord,
          },
        ],
      }),
    },
    {
      id: 'sakura_sanctuary',
      title: 'Sakura Shrine Sanctuary',
      subtitle: 'Blossom terraces under Starry Firefly Night · Shrines, coral atoll & pine bridges',
      world: buildShowcaseArchipelago({
        mood: 'starry_night',
        home: sakuraSanctuaryHome,
        neighborSpecs: [
          {
            peerId: 'bot-koa',
            displayName: 'Koa',
            dockIndex: 1,
            phase: 'focus',
            statusLabel: 'Mixing marimba & ocean surf',
            island: koaTropical,
          },
          {
            peerId: 'bot-linnea',
            displayName: 'Linnea',
            dockIndex: 5,
            phase: 'break',
            statusLabel: 'Tea break by the pier',
            island: grandHarborHome,
          },
        ],
      }),
    },
    {
      id: 'northern_keep',
      title: 'Northern Lights Keep',
      subtitle: 'Nordic Fjord cliffs under dancing Aurora Borealis · Twin lighthouses & hearth glow',
      world: buildShowcaseArchipelago({
        mood: 'aurora',
        home: northernKeepHome,
        neighborSpecs: [
          {
            peerId: 'bot-mika',
            displayName: 'Mika',
            dockIndex: 3,
            phase: 'focus',
            statusLabel: 'Writing evening study notes',
            island: mikaSakura,
          },
          {
            peerId: 'bot-koa',
            displayName: 'Koa',
            dockIndex: 5,
            phase: 'focus',
            statusLabel: 'Sailing lantern supplies north',
            island: koaTropical,
          },
        ],
      }),
    },
  ];
}
