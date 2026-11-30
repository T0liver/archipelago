import { useState } from 'react';
import {
  Activity,
  CheckSquare,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Sliders,
  Sparkles,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { FocusTask, FocusTimerSnapshot } from '@archipelago/schema';
import { formatCountdown } from '../services/exporter';

const DURATION_PRESETS: readonly { focus: number; breakMins: number; label: string }[] = [
  { focus: 15, breakMins: 3, label: '15/3' },
  { focus: 25, breakMins: 5, label: '25/5' },
  { focus: 50, breakMins: 10, label: '50/10' },
];

export interface FocusDockProps {
  timer: FocusTimerSnapshot;
  openTaskCount: number;
  activeTask: FocusTask | null;
  tasksOpen: boolean;
  mixerOpen: boolean;
  isMuted: boolean;
  isDesktop: boolean;
  onToggleTimer: () => void;
  onResetTimer: () => void;
  onSkipPhase: () => void;
  onSelectDuration: (focusMinutes: number, breakMinutes: number) => void;
  onTimelapseBloom: () => void;
  onToggleTasks: () => void;
  onToggleMixer: () => void;
  onToggleDesktopPulse: () => void;
}

export function FocusDock({
  timer,
  openTaskCount,
  activeTask,
  tasksOpen,
  mixerOpen,
  isMuted,
  isDesktop,
  onToggleTimer,
  onResetTimer,
  onSkipPhase,
  onSelectDuration,
  onTimelapseBloom,
  onToggleTasks,
  onToggleMixer,
  onToggleDesktopPulse,
}: FocusDockProps) {
  const [bloomingPulse, setBloomingPulse] = useState(false);

  const totalSec = Math.max(1, timer.totalPhaseSeconds);
  const progress =
    timer.phase === 'idle'
      ? 0
      : Math.max(0, Math.min(1, 1 - timer.remainingSeconds / totalSec));

  const ringRadius = 23;
  const circumference = 2 * Math.PI * ringRadius;
  const strokeDashoffset = circumference * (1 - progress);

  const isBreak = timer.phase === 'break';
  const phaseLabel = isBreak ? 'Cozy Break' : 'Focus';

  const handleBloomClick = () => {
    setBloomingPulse(true);
    onTimelapseBloom();
    window.setTimeout(() => setBloomingPulse(false), 650);
  };

  return (
    <footer className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex flex-col items-center gap-2 px-3 pb-3.5 sm:px-5">
      {/* Pinned Focus Intention Pill */}
      {activeTask && !activeTask.completed && (
        <button
          type="button"
          onClick={onToggleTasks}
          className="pointer-events-auto cozy-glass-subtle flex max-w-md items-center gap-2 rounded-full px-3.5 py-1 text-xs text-stone-200 hover:bg-slate-900/75 transition"
          title="Active focus task — click to open Tasks Drawer"
        >
          <span className="h-2 w-2 shrink-0 rounded-full bg-amber-400 shadow-[0_0_8px_#f59e0b]" />
          <span className="truncate font-medium">{activeTask.title}</span>
        </button>
      )}

      {/* Main Cozy Dock */}
      <div className="pointer-events-auto cozy-glass flex max-w-full flex-wrap items-center justify-center gap-2.5 rounded-3xl px-3.5 py-2.5 text-stone-100">
        {/* Circular SVG Ring + Countdown + Phase Badge */}
        <div className="flex items-center gap-3 pr-1">
          <button
            type="button"
            onClick={onToggleTimer}
            aria-label={timer.isRunning ? 'Pause timer' : 'Start focus timer'}
            className="group relative flex h-14 w-14 shrink-0 items-center justify-center rounded-full focus:outline-none"
          >
            <svg
              className="h-14 w-14 -rotate-90"
              viewBox="0 0 56 56"
              aria-hidden="true"
            >
              <circle
                cx="28"
                cy="28"
                r={ringRadius}
                fill="rgba(15, 23, 42, 0.55)"
                stroke="rgba(255, 255, 255, 0.12)"
                strokeWidth="3.5"
              />
              <circle
                cx="28"
                cy="28"
                r={ringRadius}
                fill="none"
                stroke={isBreak ? '#34d399' : '#f59e0b'}
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-[stroke-dashoffset] duration-500 ease-out"
              />
            </svg>
            <span
              className={`absolute flex h-9 w-9 items-center justify-center rounded-full transition ${
                isBreak
                  ? 'bg-emerald-500/25 text-emerald-200 group-hover:bg-emerald-500/40'
                  : 'bg-amber-500/25 text-amber-200 group-hover:bg-amber-500/40'
              }`}
            >
              {timer.isRunning ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="ml-0.5 h-4 w-4 fill-current" />
              )}
            </span>
          </button>

          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold tracking-wide uppercase border ${
                  isBreak
                    ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/30'
                    : 'bg-amber-500/20 text-amber-200 border-amber-400/30'
                }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${
                    isBreak ? 'bg-emerald-300' : 'bg-amber-300'
                  } ${timer.isRunning ? 'animate-pulse' : ''}`}
                />
                {phaseLabel}
              </span>
              <span className="text-[10px] text-stone-400 tabular-nums">
                #{timer.streakCount}
              </span>
            </div>

            <div className="mt-0.5 flex items-baseline gap-2">
              <span className="font-mono text-2xl font-semibold tracking-tight text-stone-50 tabular-nums leading-none">
                {formatCountdown(timer.remainingSeconds)}
              </span>
            </div>
          </div>
        </div>

        {/* Skip / Reset + Quick Duration Selector */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onSkipPhase}
            className="rounded-xl p-2 text-stone-300 hover:bg-white/10 hover:text-stone-100 transition"
            title={
              isBreak ? 'Skip break to Focus' : 'Skip to Cozy Break'
            }
            aria-label="Skip timer phase"
          >
            <SkipForward className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onResetTimer}
            className="rounded-xl p-2 text-stone-300 hover:bg-white/10 hover:text-stone-100 transition"
            title="Reset countdown"
            aria-label="Reset timer"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <div
            role="group"
            aria-label="Pomodoro durations"
            className="ml-0.5 flex items-center gap-0.5 rounded-xl bg-white/[0.04] p-0.5 border border-white/10"
          >
            {DURATION_PRESETS.map((preset) => {
              const selected =
                timer.focusDurationMinutes === preset.focus &&
                timer.breakDurationMinutes === preset.breakMins;
              return (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => onSelectDuration(preset.focus, preset.breakMins)}
                  className={`rounded-lg px-2 py-1 text-[11px] font-medium tabular-nums transition ${
                    selected
                      ? 'bg-white/16 text-amber-100 border border-white/20'
                      : 'text-stone-400 hover:bg-white/8 hover:text-stone-200 border border-transparent'
                  }`}
                  title={`${preset.focus}m Focus / ${preset.breakMins}m Cozy Break`}
                >
                  {preset.label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="hidden h-7 w-px bg-white/12 sm:block" />

        {/* Prominent 1-Click Time-Lapse Bloom Button */}
        <button
          type="button"
          onClick={handleBloomClick}
          className={`flex items-center gap-1.5 rounded-2xl bg-gradient-to-r from-amber-500/30 via-rose-500/25 to-emerald-500/25 px-3.5 py-2 text-xs font-semibold text-amber-100 border border-amber-300/40 shadow-md hover:from-amber-500/40 hover:via-rose-500/35 hover:to-emerald-500/35 transition ${
            bloomingPulse ? 'scale-105 ring-2 ring-amber-300/60' : ''
          }`}
          title="Watch 10 cozy flora & landmarks spring into life across your island!"
        >
          <Sparkles className="h-4 w-4 text-amber-300" />
          <span>Time-Lapse Bloom</span>
        </button>

        <div className="hidden h-7 w-px bg-white/12 md:block" />

        {/* Drawer & Companion Toggles: Tasks, 4-Stem Mixer, Activity Pulse */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleTasks}
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium transition border ${
              tasksOpen
                ? 'bg-amber-500/25 text-amber-100 border-amber-400/40'
                : 'bg-white/[0.05] text-stone-200 border-white/10 hover:bg-white/12'
            }`}
            title="Open Focus Tasks & Sprouted Landmarks"
          >
            <CheckSquare className="h-3.5 w-3.5 text-amber-300" />
            <span>Tasks</span>
            <span className="rounded-full bg-amber-500/25 px-1.5 py-0.2 text-[10px] font-semibold text-amber-200 tabular-nums">
              {openTaskCount}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleMixer}
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium transition border ${
              mixerOpen
                ? 'bg-emerald-500/25 text-emerald-100 border-emerald-400/40'
                : 'bg-white/[0.05] text-stone-200 border-white/10 hover:bg-white/12'
            }`}
            title="4-Stem Generative Soundscape Mixer"
          >
            {isMuted ? (
              <VolumeX className="h-3.5 w-3.5 text-rose-300" />
            ) : (
              <Volume2 className="h-3.5 w-3.5 text-emerald-300" />
            )}
            <span className="hidden sm:inline">Soundscape</span>
            <Sliders className="h-3 w-3 opacity-70" />
          </button>

          <button
            type="button"
            onClick={onToggleDesktopPulse}
            className={`flex items-center gap-1.5 rounded-xl px-2.5 py-2 text-xs font-medium transition border ${
              timer.desktopPulseEnabled
                ? 'bg-emerald-500/25 text-emerald-100 border-emerald-400/40'
                : 'bg-white/[0.05] text-stone-300 border-white/10 hover:bg-white/12 hover:text-stone-100'
            }`}
            title={
              isDesktop
                ? 'Privacy-safe Win32 idle heartbeat — active work gently sprouts island flora'
                : 'Active session heartbeat — steady presence gently grows micro-sprouts'
            }
          >
            <Activity
              className={`h-3.5 w-3.5 ${
                timer.desktopPulseEnabled
                  ? 'text-emerald-300 animate-pulse'
                  : 'text-stone-400'
              }`}
            />
            <span className="hidden lg:inline">
              {isDesktop ? 'Desktop Pulse' : 'Activity Pulse'}
            </span>
          </button>
        </div>
      </div>
    </footer>
  );
}
