import {
  GripHorizontal,
  Maximize2,
  Pause,
  Play,
  Sparkles,
  SunMoon,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type {
  ArchipelagoWorldState,
  FocusTimerSnapshot,
} from '@archipelago/schema';
import type { CornerSnapPosition } from '../services/desktopBridge';
import { formatCountdown, MOOD_META } from '../services/exporter';

const CORNER_OPTIONS: { id: CornerSnapPosition; short: string; label: string }[] = [
  { id: 'top_left', short: 'TL', label: 'Snap Top-Left' },
  { id: 'top_right', short: 'TR', label: 'Snap Top-Right' },
  { id: 'bottom_left', short: 'BL', label: 'Snap Bottom-Left' },
  { id: 'bottom_right', short: 'BR', label: 'Snap Bottom-Right' },
];

export interface CompactCornerHudProps {
  world: ArchipelagoWorldState;
  timer: FocusTimerSnapshot;
  isMuted: boolean;
  cornerSnap: CornerSnapPosition;
  onToggleTimer: () => void;
  onTimelapseBloom: () => void;
  onCycleMood: () => void;
  onToggleMute: () => void;
  onSelectCornerSnap: (corner: CornerSnapPosition) => void;
  onExpandStudio: () => void;
}

export function CompactCornerHud({
  world,
  timer,
  isMuted,
  cornerSnap,
  onToggleTimer,
  onTimelapseBloom,
  onCycleMood,
  onToggleMute,
  onSelectCornerSnap,
  onExpandStudio,
}: CompactCornerHudProps) {
  const isBreak = timer.phase === 'break';
  const moodLabel = MOOD_META[world.mood]?.shortLabel ?? 'Mood';

  return (
    <div className="group pointer-events-none fixed inset-0 z-30 flex flex-col justify-between p-2.5 select-none">
      {/* Frameless Top Bar with Tauri v2 Drag Region + Expand Button */}
      <div className="pointer-events-auto flex items-center gap-1.5">
        <div
          data-tauri-drag-region=""
          className="cozy-glass-subtle flex flex-1 items-center justify-between rounded-2xl px-3 py-1.5 text-xs text-stone-200"
          title="Drag corner companion window"
        >
          <div className="pointer-events-none flex items-center gap-1.5 min-w-0">
            <GripHorizontal className="h-3.5 w-3.5 shrink-0 text-stone-400" />
            <span className="truncate font-medium text-stone-100">
              {world.homeIsland.seed.name}
            </span>
          </div>
          <span className="pointer-events-none ml-2 shrink-0 text-[10px] text-stone-400 tabular-nums">
            {world.homeIsland.props.length} sprouts
          </span>
        </div>

        <button
          type="button"
          onClick={onExpandStudio}
          className="cozy-glass-subtle flex h-8 w-8 shrink-0 items-center justify-center rounded-2xl text-stone-200 hover:bg-white/16 hover:text-amber-200 transition"
          title="Expand to Full Studio (Shortcut: C)"
          aria-label="Expand to Full Studio"
        >
          <Maximize2 className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Bottom Compact Timer Pill + Hover-to-Reveal Quick Controls */}
      <div className="flex flex-col items-center gap-1.5">
        {/* Hover-to-Reveal Quick Companion Bar */}
        <div className="pointer-events-auto cozy-glass flex flex-wrap items-center justify-center gap-1 rounded-2xl px-2 py-1.5 text-[11px] opacity-95 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity duration-200">
          <button
            type="button"
            onClick={onTimelapseBloom}
            className="flex items-center gap-1 rounded-xl bg-amber-500/20 px-2 py-1 font-medium text-amber-100 border border-amber-400/35 hover:bg-amber-500/30 transition"
            title="Time-Lapse Bloom"
          >
            <Sparkles className="h-3 w-3 text-amber-300" />
            <span>Bloom</span>
          </button>

          <button
            type="button"
            onClick={onCycleMood}
            className="flex items-center gap-1 rounded-xl bg-white/[0.06] px-2 py-1 font-medium text-stone-200 hover:bg-white/14 transition"
            title="Cycle sky mood"
          >
            <SunMoon className="h-3 w-3 text-sky-300" />
            <span>{moodLabel}</span>
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="rounded-xl bg-white/[0.06] p-1.5 text-stone-200 hover:bg-white/14 transition"
            title={isMuted ? 'Unmute soundscape' : 'Mute soundscape'}
            aria-label={isMuted ? 'Unmute soundscape' : 'Mute soundscape'}
          >
            {isMuted ? (
              <VolumeX className="h-3.5 w-3.5 text-rose-300" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-emerald-300" />
            )}
          </button>

          {/* Corner Snap Selector */}
          <div
            role="group"
            aria-label="Desktop corner snap position"
            className="flex items-center gap-0.5 rounded-xl bg-slate-950/60 p-0.5 border border-white/10"
          >
            {CORNER_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onSelectCornerSnap(opt.id)}
                title={opt.label}
                className={`rounded-lg px-1.5 py-0.5 text-[10px] font-semibold transition ${
                  cornerSnap === opt.id
                    ? 'bg-emerald-500/30 text-emerald-100'
                    : 'text-stone-400 hover:text-stone-200'
                }`}
              >
                {opt.short}
              </button>
            ))}
          </div>
        </div>

        {/* Always-Visible Compact Timer Pill + Play/Pause */}
        <div className="pointer-events-auto cozy-glass flex items-center gap-2.5 rounded-full px-3.5 py-1.5 text-stone-100">
          <span
            className={`h-2 w-2 rounded-full ${
              isBreak ? 'bg-emerald-400' : 'bg-amber-400'
            } ${timer.isRunning ? 'animate-pulse' : ''}`}
          />
          <span className="font-mono text-sm font-semibold tracking-tight tabular-nums">
            {formatCountdown(timer.remainingSeconds)}
          </span>
          <span className="text-[10px] uppercase tracking-wider text-stone-400">
            {isBreak ? 'Break' : 'Focus'}
          </span>

          <button
            type="button"
            onClick={onToggleTimer}
            aria-label={timer.isRunning ? 'Pause timer' : 'Start timer'}
            className={`flex h-7 w-7 items-center justify-center rounded-full transition ${
              isBreak
                ? 'bg-emerald-500/30 text-emerald-100 hover:bg-emerald-500/45'
                : 'bg-amber-500/30 text-amber-100 hover:bg-amber-500/45'
            }`}
          >
            {timer.isRunning ? (
              <Pause className="h-3.5 w-3.5 fill-current" />
            ) : (
              <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
