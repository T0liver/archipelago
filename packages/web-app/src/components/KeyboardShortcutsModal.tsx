import { Keyboard, Sparkles, X } from 'lucide-react';

export interface ShortcutItem {
  keys: readonly string[];
  label: string;
  detail: string;
}

export interface ShortcutGroup {
  title: string;
  items: readonly ShortcutItem[];
}

export const COZY_SHORTCUT_GROUPS: readonly ShortcutGroup[] = [
  {
    title: 'Focus & Island Growth',
    items: [
      {
        keys: ['Space'],
        label: 'Start / Pause Focus Timer',
        detail: 'Unlocks generative WebAudio automatically on first press',
      },
      {
        keys: ['T'],
        label: 'Toggle Task Checklist Drawer',
        detail: 'Add tasks or inspect landmarks sprouted by completed work',
      },
      {
        keys: ['L'],
        label: 'Trigger Time-Lapse Bloom',
        detail: 'Sprouts 10 staggered island treasures & launches a lantern boat',
      },
    ],
  },
  {
    title: 'Biomes, Weather & Soundscape',
    items: [
      {
        keys: ['B'],
        label: 'Cycle Island Biome',
        detail: 'Pine → Sakura → Tropical → Fjord palette, particles & instrument',
      },
      {
        keys: ['M'],
        label: 'Cycle Sky & Weather Mood',
        detail: 'Golden Hour → Starry Night → Cozy Rain → Aurora',
      },
      {
        keys: ['S'],
        label: 'Mute / Unmute Soundscape',
        detail: 'Toggles master generative synth & ocean audio',
      },
    ],
  },
  {
    title: 'Camera, Corner & Zen Views',
    items: [
      {
        keys: ['1', '2', '3', '4'],
        label: 'Switch Camera Preset',
        detail: '1 Home · 2 Overview · 3 Cozy Orbit · 4 Compact Framing',
      },
      {
        keys: ['C'],
        label: 'Toggle Compact Corner Mode',
        detail: 'Collapses into 360×360 Always-on-Top companion or expands Studio',
      },
      {
        keys: ['H'],
        label: 'Toggle Zen Wallpaper Mode',
        detail: 'Hides Studio HUD chrome cleanly for distraction-free island gazing',
      },
      {
        keys: ['?'],
        label: 'Toggle Keyboard Shortcuts',
        detail: 'Opens or dismisses this cheat-sheet',
      },
      {
        keys: ['Esc'],
        label: 'Dismiss / Exit Zen / Return Home',
        detail: 'Closes open drawers, exits Zen mode, or resets camera to Home Island',
      },
    ],
  },
];

export interface KeyboardShortcutsModalProps {
  onClose: () => void;
}

export function KeyboardShortcutsModal({
  onClose,
}: KeyboardShortcutsModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Keyboard Shortcuts"
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-md animate-cozy-pop"
    >
      <div className="cozy-glass relative flex max-h-[88vh] w-full max-w-2xl flex-col rounded-3xl p-5 text-stone-100">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-white/10">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-stone-50">
              <Keyboard className="h-4 w-4 text-amber-300" />
              Cozy Studio Keyboard Shortcuts
            </h2>
            <p className="mt-0.5 text-xs text-stone-400">
              Single-key sanctuary controls — automatically paused while typing in text fields
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts modal"
            className="rounded-xl p-1.5 text-stone-400 hover:bg-white/10 hover:text-stone-100 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Shortcut Groups */}
        <div className="cozy-scroll mt-4 space-y-4 overflow-y-auto pr-1">
          {COZY_SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="space-y-2">
              <h3 className="flex items-center gap-1.5 px-1 text-[11px] font-semibold uppercase tracking-wider text-amber-200/90">
                <Sparkles className="h-3 w-3 text-amber-300" />
                <span>{group.title}</span>
              </h3>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {group.items.map((item) => (
                  <div
                    key={item.label}
                    className="flex items-start justify-between gap-3 rounded-2xl bg-white/[0.04] px-3 py-2.5 border border-white/10"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-stone-100">
                        {item.label}
                      </div>
                      <div className="mt-0.5 text-[11px] leading-snug text-stone-400">
                        {item.detail}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-1 pt-0.5">
                      {item.keys.map((keyLabel) => (
                        <kbd
                          key={keyLabel}
                          className="inline-flex min-w-[1.65rem] items-center justify-center rounded-lg bg-slate-900/90 px-2 py-1 font-mono text-[11px] font-semibold text-amber-100 border border-amber-300/30 shadow-inner"
                        >
                          {keyLabel}
                        </kbd>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        {/* Footer tip */}
        <div className="mt-4 flex items-center justify-between pt-3 border-t border-white/10 text-[11px] text-stone-400">
          <span>
            Tip: Press <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-stone-200">H</kbd> anytime for pure distraction-free Zen Wallpaper gazing.
          </span>
          <span>
            Press <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-stone-200">?</kbd> or <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-stone-200">Esc</kbd> to close
          </span>
        </div>
      </div>
    </div>
  );
}
