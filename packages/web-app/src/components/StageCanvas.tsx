import { memo, useEffect, useRef } from 'react';
import type {
  DioramaEngineAPI,
  PropHoverSummary,
  SoundscapeAPI,
} from '@archipelago/schema';

export interface StageCanvasProps {
  dioramaEngine: DioramaEngineAPI;
  soundscape: SoundscapeAPI;
  onPropHover: (hover: PropHoverSummary | null) => void;
  onAudioUnlocked?: () => void;
}

export const StageCanvas = memo(function StageCanvas({
  dioramaEngine,
  soundscape,
  onPropHover,
  onAudioUnlocked,
}: StageCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const hoverCallbackRef = useRef(onPropHover);
  const unlockedCallbackRef = useRef(onAudioUnlocked);

  hoverCallbackRef.current = onPropHover;
  unlockedCallbackRef.current = onAudioUnlocked;

  const ensureAudioUnlocked = () => {
    if (!soundscape.isUnlocked()) {
      void soundscape.unlock().then(() => {
        soundscape.setPlaying(true);
        unlockedCallbackRef.current?.();
      });
    }
  };

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    dioramaEngine.mount(canvas, {
      onPropHover: (hover) => {
        hoverCallbackRef.current(hover);
      },
      onPropClick: (_islandId, _prop, cue) => {
        ensureAudioUnlocked();
        soundscape.triggerToyboxCue(cue);
      },
      onWaterClick: () => {
        ensureAudioUnlocked();
        soundscape.triggerToyboxCue('water_plop');
      },
    });

    const syncSize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width || window.innerWidth || 800));
      const height = Math.max(1, Math.round(rect.height || window.innerHeight || 600));
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      dioramaEngine.resize(width, height, dpr);
    };

    syncSize();

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        syncSize();
      });
      resizeObserver.observe(container);
    }

    window.addEventListener('resize', syncSize);

    return () => {
      window.removeEventListener('resize', syncSize);
      resizeObserver?.disconnect();
    };
  }, [dioramaEngine, soundscape]);

  return (
    <div
      ref={containerRef}
      onPointerDown={ensureAudioUnlocked}
      onPointerLeave={() => hoverCallbackRef.current(null)}
      className="fixed inset-0 z-0 overflow-hidden select-none bg-[#07131c]"
    >
      <canvas
        ref={canvasRef}
        aria-label="Archipelago interactive 3D focus island diorama"
        className="block h-full w-full touch-none cursor-grab active:cursor-grabbing"
      />
      {/* Gentle atmospheric edge vignette to blend HUD glass into ocean horizon */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_58%,rgba(4,12,20,0.46)_100%)]"
      />
    </div>
  );
});
