import {
  CloudRain,
  Flame,
  Music,
  RotateCcw,
  Volume2,
  VolumeX,
  Waves,
  X,
} from 'lucide-react';
import type { BiomeId, MoodId, SoundMixerState } from '@archipelago/schema';
import { BIOME_META } from '../services/exporter';

export interface SoundMixerPopoverProps {
  mixer: SoundMixerState;
  biome: BiomeId;
  mood: MoodId;
  isPlaying: boolean;
  onUpdateMixer: (partial: Partial<SoundMixerState>) => void;
  onTogglePlaying: () => void;
  onClose: () => void;
}

const DEFAULT_COZY_MIX: Omit<SoundMixerState, 'muted'> = {
  master: 0.75,
  melody: 0.65,
  ocean: 0.55,
  rainWind: 0.35,
  warmth: 0.4,
};

export function SoundMixerPopover({
  mixer,
  biome,
  mood,
  isPlaying,
  onUpdateMixer,
  onTogglePlaying,
  onClose,
}: SoundMixerPopoverProps) {
  const biomeInfo = BIOME_META[biome] ?? BIOME_META.pine;

  const stems: {
    key: 'melody' | 'ocean' | 'rainWind' | 'warmth';
    label: string;
    subtitle: string;
    icon: typeof Music;
    accentClass: string;
  }[] = [
    {
      key: 'melody',
      label: 'Melody Synth',
      subtitle: biomeInfo.instrumentLabel,
      icon: Music,
      accentClass: 'text-amber-300',
    },
    {
      key: 'ocean',
      label: 'Ocean Surf',
      subtitle: 'Tidal swells & harbor cove lap',
      icon: Waves,
      accentClass: 'text-sky-300',
    },
    {
      key: 'rainWind',
      label: 'Rain & Breeze',
      subtitle:
        mood === 'cozy_rain'
          ? 'Accented for Cozy Rain atmosphere'
          : 'Canopy rustle & soft mist',
      icon: CloudRain,
      accentClass: 'text-teal-300',
    },
    {
      key: 'warmth',
      label: 'Vinyl & Hearth Warmth',
      subtitle: 'Lo-fi dust & gentle campfire crackle',
      icon: Flame,
      accentClass: 'text-rose-300',
    },
  ];

  return (
    <section
      aria-label="4-Stem Generative Soundscape Mixer"
      className="cozy-glass fixed bottom-24 left-1/2 z-30 w-[min(92vw,380px)] -translate-x-1/2 rounded-3xl p-4 text-stone-100 animate-cozy-pop"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/10">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-stone-100">
            Cozy Soundscape Mixer
          </h2>
          <p className="text-[11px] text-stone-400">
            {biomeInfo.coveTitle} · {biomeInfo.instrumentLabel}
          </p>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onUpdateMixer({ muted: !mixer.muted })}
            className={`flex items-center gap-1 rounded-xl px-2.5 py-1 text-[11px] font-medium border transition ${
              mixer.muted
                ? 'bg-rose-500/25 text-rose-100 border-rose-400/40'
                : 'bg-emerald-500/20 text-emerald-100 border-emerald-400/35 hover:bg-emerald-500/30'
            }`}
            title={mixer.muted ? 'Unmute soundscape' : 'Mute soundscape'}
          >
            {mixer.muted ? (
              <>
                <VolumeX className="h-3.5 w-3.5" />
                <span>Muted</span>
              </>
            ) : (
              <>
                <Volume2 className="h-3.5 w-3.5" />
                <span>Live</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close soundscape mixer"
            className="rounded-xl p-1.5 text-stone-400 hover:bg-white/10 hover:text-stone-100 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Master Volume */}
      <div className="mt-3 rounded-2xl bg-white/[0.04] p-3 border border-white/8">
        <div className="mb-1.5 flex items-center justify-between text-xs">
          <span className="font-semibold text-stone-100">Master Volume</span>
          <span className="font-mono text-[11px] text-amber-200 tabular-nums">
            {Math.round(mixer.master * 100)}%
          </span>
        </div>
        <input
          type="range"
          min={0}
          max={100}
          value={Math.round(mixer.master * 100)}
          onChange={(e) =>
            onUpdateMixer({
              master: Number(e.target.value) / 100,
              muted: false,
            })
          }
          aria-label="Master volume"
          className="cozy-slider"
        />
      </div>

      {/* 4 Generative Stems */}
      <div className="mt-3 space-y-2.5">
        {stems.map((stem) => {
          const Icon = stem.icon;
          const pct = Math.round(mixer[stem.key] * 100);
          return (
            <div
              key={stem.key}
              className="rounded-2xl bg-white/[0.03] px-3 py-2.5 border border-white/6"
            >
              <div className="mb-1.5 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Icon className={`h-3.5 w-3.5 shrink-0 ${stem.accentClass}`} />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-stone-100">
                      {stem.label}
                    </div>
                    <div className="truncate text-[10px] text-stone-400">
                      {stem.subtitle}
                    </div>
                  </div>
                </div>
                <span className="shrink-0 font-mono text-[11px] text-stone-300 tabular-nums">
                  {pct}%
                </span>
              </div>

              <input
                type="range"
                min={0}
                max={100}
                value={pct}
                onChange={(e) =>
                  onUpdateMixer({
                    [stem.key]: Number(e.target.value) / 100,
                  })
                }
                aria-label={stem.label}
                className="cozy-slider"
              />
            </div>
          );
        })}
      </div>

      {/* Footer Actions */}
      <div className="mt-3 flex items-center justify-between pt-2 border-t border-white/10 text-[11px]">
        <button
          type="button"
          onClick={onTogglePlaying}
          className="rounded-lg bg-white/[0.06] px-2.5 py-1 font-medium text-stone-200 hover:bg-white/12 transition"
        >
          {isPlaying ? 'Pause Soundbed' : 'Resume Soundbed'}
        </button>

        <button
          type="button"
          onClick={() => onUpdateMixer({ ...DEFAULT_COZY_MIX, muted: false })}
          className="flex items-center gap-1 text-stone-400 hover:text-amber-200 transition"
        >
          <RotateCcw className="h-3 w-3" />
          <span>Reset Cozy Balance</span>
        </button>
      </div>
    </section>
  );
}
