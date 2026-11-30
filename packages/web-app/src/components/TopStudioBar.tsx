import {
  Camera,
  CircleHelp,
  CloudRain,
  Compass,
  Dices,
  Eye,
  Flower2,
  Home,
  Minimize2,
  MoonStar,
  MountainSnow,
  Orbit,
  Palmtree,
  Ship,
  Sparkles,
  Sun,
  TreePine,
} from 'lucide-react';
import type {
  ActiveIslandMode,
  ArchipelagoWorldState,
  BiomeId,
  CameraPreset,
  MoodId,
  MultiplayerRoomSnapshot,
  ShowcasePreset,
  ShowcasePresetId,
} from '@archipelago/schema';
import {
  BIOME_META,
  BIOME_ORDER,
  MOOD_META,
  MOOD_ORDER,
} from '../services/exporter';

const COZY_RANDOM_SEEDS = [
  'Lantern Tea Harbor',
  'Misty Cedar Cove',
  'Starlight Blossom Pier',
  'Whispering Windmill Atoll',
  'Aurora Driftwood Keep',
  'Honeycomb Lighthouse Isle',
  'Velvet Moss Sanctuary',
  'Saffron Sunset Lagoon',
];

export interface TopStudioBarProps {
  mode: ActiveIslandMode;
  activePresetId: ShowcasePresetId | null;
  presets: ShowcasePreset[];
  world: ArchipelagoWorldState;
  room: MultiplayerRoomSnapshot;
  cameraPreset: CameraPreset;
  archipelagoOpen: boolean;
  shortcutsOpen?: boolean;
  sandboxSeedPhrase: string;
  onSandboxSeedPhraseChange: (phrase: string) => void;
  onSwitchHome: () => void;
  onSelectShowcase: (presetId: ShowcasePresetId) => void;
  onRollSandbox: (seedPhrase?: string, biome?: BiomeId) => void;
  onSelectBiome: (biome: BiomeId) => void;
  onSelectMood: (mood: MoodId) => void;
  onSelectCameraPreset: (preset: CameraPreset) => void;
  onToggleArchipelago: () => void;
  onOpenExport: () => void;
  onEnterCornerMode: () => void;
  onToggleShortcuts?: () => void;
}

function BiomeIcon({ biome }: { biome: BiomeId }) {
  switch (biome) {
    case 'pine':
      return <TreePine className="h-3.5 w-3.5" />;
    case 'sakura':
      return <Flower2 className="h-3.5 w-3.5" />;
    case 'tropical':
      return <Palmtree className="h-3.5 w-3.5" />;
    case 'fjord':
      return <MountainSnow className="h-3.5 w-3.5" />;
  }
}

function MoodIcon({ mood }: { mood: MoodId }) {
  switch (mood) {
    case 'golden_hour':
      return <Sun className="h-3.5 w-3.5" />;
    case 'starry_night':
      return <MoonStar className="h-3.5 w-3.5" />;
    case 'cozy_rain':
      return <CloudRain className="h-3.5 w-3.5" />;
    case 'aurora':
      return <Sparkles className="h-3.5 w-3.5" />;
  }
}

export function TopStudioBar({
  mode,
  activePresetId,
  presets,
  world,
  room,
  cameraPreset,
  archipelagoOpen,
  shortcutsOpen = false,
  sandboxSeedPhrase,
  onSandboxSeedPhraseChange,
  onSwitchHome,
  onSelectShowcase,
  onRollSandbox,
  onSelectBiome,
  onSelectMood,
  onSelectCameraPreset,
  onToggleArchipelago,
  onOpenExport,
  onEnterCornerMode,
  onToggleShortcuts,
}: TopStudioBarProps) {
  const currentBiome = world.homeIsland.seed.biome;
  const currentMood = world.mood;
  const neighborCount = world.neighbors.length;

  const handleRandomReroll = () => {
    const base =
      COZY_RANDOM_SEEDS[Math.floor(Math.random() * COZY_RANDOM_SEEDS.length)];
    const suffix = Math.floor(100 + Math.random() * 900);
    const nextPhrase = `${base} ${suffix}`;
    onSandboxSeedPhraseChange(nextPhrase);
    onRollSandbox(nextPhrase, currentBiome);
  };

  return (
    <header className="pointer-events-none fixed inset-x-0 top-0 z-30 flex flex-col items-center gap-2 px-3 pt-3 sm:px-5">
      {/* Main Studio Floating Bar */}
      <div className="pointer-events-auto cozy-glass flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl px-2.5 py-2 text-xs text-stone-100">
        {/* Island Mode Switcher Pill */}
        <div
          role="group"
          aria-label="Island mode"
          className="flex items-center gap-0.5 rounded-xl bg-white/[0.05] p-0.5 border border-white/10"
        >
          <button
            type="button"
            onClick={onSwitchHome}
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition ${
              mode === 'home'
                ? 'bg-amber-500/25 text-amber-200 border border-amber-400/35 shadow-sm'
                : 'text-stone-300 hover:bg-white/8 hover:text-stone-100 border border-transparent'
            }`}
            title="Return to your persistent Home Island"
          >
            <Home className="h-3.5 w-3.5 text-amber-300" />
            <span>My Home Island</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onSelectShowcase(activePresetId ?? presets[0]?.id ?? 'grand_harbor')
            }
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition ${
              mode === 'showcase'
                ? 'bg-rose-500/25 text-rose-100 border border-rose-400/35 shadow-sm'
                : 'text-stone-300 hover:bg-white/8 hover:text-stone-100 border border-transparent'
            }`}
            title="Explore lush Showcase Worlds"
          >
            <Sparkles className="h-3.5 w-3.5 text-rose-300" />
            <span>Showcase Worlds</span>
          </button>

          <button
            type="button"
            onClick={() =>
              onRollSandbox(sandboxSeedPhrase || 'Cozy Horizon', currentBiome)
            }
            className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 font-medium transition ${
              mode === 'sandbox'
                ? 'bg-emerald-500/25 text-emerald-100 border border-emerald-400/35 shadow-sm'
                : 'text-stone-300 hover:bg-white/8 hover:text-stone-100 border border-transparent'
            }`}
            title="Experiment with custom seed phrases"
          >
            <Dices className="h-3.5 w-3.5 text-emerald-300" />
            <span>Sandbox Seed</span>
          </button>
        </div>

        <div className="hidden h-5 w-px bg-white/12 lg:block" />

        {/* 4 Biome Switcher */}
        <div
          role="group"
          aria-label="Island biome"
          className="flex items-center gap-0.5 rounded-xl bg-white/[0.04] p-0.5 border border-white/10"
        >
          {BIOME_ORDER.map((biomeId) => {
            const meta = BIOME_META[biomeId];
            const active = currentBiome === biomeId;
            return (
              <button
                key={biomeId}
                type="button"
                onClick={() => onSelectBiome(biomeId)}
                title={`${meta.coveTitle} · ${meta.instrumentLabel} (Shortcut: B)`}
                className={`flex items-center gap-1 rounded-lg px-2 py-1.5 font-medium transition ${
                  active
                    ? 'bg-white/16 text-white border border-white/20 shadow-sm'
                    : 'text-stone-300 hover:bg-white/8 hover:text-stone-100 border border-transparent'
                }`}
              >
                <span style={{ color: active ? meta.accentHex : undefined }}>
                  <BiomeIcon biome={biomeId} />
                </span>
                <span className="hidden sm:inline">{meta.shortLabel}</span>
              </button>
            );
          })}
        </div>

        {/* 4 Sky/Mood Switcher */}
        <div
          role="group"
          aria-label="Sky mood"
          className="flex items-center gap-0.5 rounded-xl bg-white/[0.04] p-0.5 border border-white/10"
        >
          {MOOD_ORDER.map((moodId) => {
            const meta = MOOD_META[moodId];
            const active = currentMood === moodId;
            return (
              <button
                key={moodId}
                type="button"
                onClick={() => onSelectMood(moodId)}
                title={`${meta.label} — ${meta.atmosphereHint} (Shortcut: M)`}
                className={`flex items-center gap-1 rounded-lg px-2 py-1.5 font-medium transition ${
                  active
                    ? 'bg-amber-400/20 text-amber-100 border border-amber-300/30 shadow-sm'
                    : 'text-stone-300 hover:bg-white/8 hover:text-stone-100 border border-transparent'
                }`}
              >
                <MoodIcon mood={moodId} />
                <span className="hidden md:inline">{meta.label}</span>
              </button>
            );
          })}
        </div>

        {/* Camera Preset Pills */}
        <div
          role="group"
          aria-label="Camera framing"
          className="flex items-center gap-0.5 rounded-xl bg-white/[0.04] p-0.5 border border-white/10"
        >
          {(
            [
              { id: 'isometric_home', label: 'Home', keyHint: '1', icon: Compass },
              { id: 'archipelago_overview', label: 'Overview', keyHint: '2', icon: Eye },
              { id: 'cozy_orbit', label: 'Orbit', keyHint: '3', icon: Orbit },
            ] as const
          ).map((cam) => {
            const Icon = cam.icon;
            const active = cameraPreset === cam.id;
            return (
              <button
                key={cam.id}
                type="button"
                onClick={() => onSelectCameraPreset(cam.id)}
                className={`flex items-center gap-1 rounded-lg px-2 py-1.5 font-medium transition ${
                  active
                    ? 'bg-white/16 text-stone-50 border border-white/20'
                    : 'text-stone-300 hover:bg-white/8 hover:text-stone-100 border border-transparent'
                }`}
                title={`${cam.label} camera view (Shortcut: ${cam.keyHint})`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span className="hidden xl:inline">{cam.label}</span>
              </button>
            );
          })}
        </div>

        <div className="hidden h-5 w-px bg-white/12 sm:block" />

        {/* Archipelago Bridges, Postcard Export, Corner Mode & Shortcuts Actions */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleArchipelago}
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 font-medium transition border ${
              archipelagoOpen
                ? 'bg-emerald-500/25 text-emerald-100 border-emerald-400/40'
                : 'bg-white/[0.05] text-stone-200 border-white/12 hover:bg-white/12'
            }`}
            title="Co-Focus Bridges & Live Multiplayer Room"
          >
            <Ship className="h-3.5 w-3.5 text-emerald-300" />
            <span className="hidden sm:inline">Bridges</span>
            <span className="rounded-full bg-emerald-500/25 px-1.5 py-0.2 text-[11px] font-semibold text-emerald-200 tabular-nums">
              {neighborCount}
            </span>
            {room.roomCode && (
              <span className="rounded-md bg-amber-400/20 px-1.5 py-0.2 font-mono text-[10px] font-semibold text-amber-200 border border-amber-300/30">
                {room.roomCode}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onOpenExport}
            className="flex items-center gap-1.5 rounded-xl bg-amber-500/20 px-2.5 py-1.5 font-medium text-amber-100 border border-amber-400/35 hover:bg-amber-500/30 transition"
            title="Download Polaroid Postcard PNG or record 10s Cozy Video Loop"
          >
            <Camera className="h-3.5 w-3.5 text-amber-300" />
            <span className="hidden sm:inline">Postcard</span>
          </button>

          <button
            type="button"
            onClick={onEnterCornerMode}
            className="flex items-center gap-1 rounded-xl bg-white/[0.05] px-2.5 py-1.5 font-medium text-stone-200 border border-white/12 hover:bg-white/12 hover:text-white transition"
            title="Switch to Compact Corner Companion Mode (Shortcut: C)"
            aria-label="Enter Compact Corner Companion Mode"
          >
            <Minimize2 className="h-3.5 w-3.5 text-stone-300" />
            <span className="hidden 2xl:inline">Corner</span>
          </button>

          {onToggleShortcuts && (
            <button
              type="button"
              onClick={onToggleShortcuts}
              className={`flex items-center justify-center rounded-xl px-2 py-1.5 font-semibold transition border ${
                shortcutsOpen
                  ? 'bg-amber-500/25 text-amber-100 border-amber-400/40'
                  : 'bg-white/[0.05] text-stone-300 border-white/12 hover:bg-white/12 hover:text-stone-100'
              }`}
              title="Keyboard Shortcuts (?)"
              aria-label="Keyboard Shortcuts"
            >
              <CircleHelp className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Contextual Secondary Pill: Showcase Worlds Picker */}
      {mode === 'showcase' && (
        <div className="pointer-events-auto cozy-glass flex flex-wrap items-center justify-center gap-1.5 rounded-2xl px-3 py-1.5 text-xs animate-cozy-pop">
          <span className="px-1 text-[11px] font-medium text-rose-200/90">
            Showcase:
          </span>
          {presets.map((preset) => {
            const isSelected = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onSelectShowcase(preset.id)}
                className={`rounded-xl px-2.5 py-1 font-medium transition border ${
                  isSelected
                    ? 'bg-rose-500/25 text-rose-100 border-rose-300/40 shadow-sm'
                    : 'bg-white/[0.04] text-stone-300 border-transparent hover:bg-white/10 hover:text-stone-100'
                }`}
                title={preset.subtitle}
              >
                {preset.title}
              </button>
            );
          })}
          <span className="hidden md:inline pl-1.5 text-[11px] text-stone-400">
            · Home Island safely preserved
          </span>
        </div>
      )}

      {/* Contextual Secondary Pill: Sandbox Custom Seed Input + Reroll */}
      {mode === 'sandbox' && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onRollSandbox(sandboxSeedPhrase || 'Cozy Horizon', currentBiome);
          }}
          className="pointer-events-auto cozy-glass flex flex-wrap items-center justify-center gap-2 rounded-2xl px-3 py-1.5 text-xs animate-cozy-pop"
        >
          <span className="text-[11px] font-medium text-emerald-200">
            Seed Phrase:
          </span>
          <input
            type="text"
            value={sandboxSeedPhrase}
            onChange={(e) => onSandboxSeedPhraseChange(e.target.value)}
            placeholder="e.g. Cozy Lantern Cove"
            aria-label="Custom sandbox seed phrase"
            className="w-44 rounded-lg bg-slate-900/80 px-2.5 py-1 text-xs text-stone-100 placeholder:text-stone-500 border border-white/15 focus:border-emerald-400/60 focus:outline-none sm:w-52"
          />
          <button
            type="submit"
            className="rounded-lg bg-emerald-500/25 px-2.5 py-1 font-medium text-emerald-100 border border-emerald-400/35 hover:bg-emerald-500/35 transition"
          >
            Plant Seed
          </button>
          <button
            type="button"
            onClick={handleRandomReroll}
            className="flex items-center gap-1 rounded-lg bg-amber-500/20 px-2.5 py-1 font-medium text-amber-100 border border-amber-400/35 hover:bg-amber-500/30 transition"
            title="Roll a fresh procedural island seed"
          >
            <Dices className="h-3.5 w-3.5 text-amber-300" />
            <span>Reroll</span>
          </button>
          <span className="font-mono text-[11px] text-stone-400">
            #{world.homeIsland.seed.seed >>> 0}
          </span>
        </form>
      )}
    </header>
  );
}
