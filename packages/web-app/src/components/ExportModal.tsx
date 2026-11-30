import { useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Download,
  Film,
  RefreshCw,
  Square,
  X,
} from 'lucide-react';
import type {
  ArchipelagoWorldState,
  DioramaEngineAPI,
  SoundscapeAPI,
} from '@archipelago/schema';
import {
  buildPolaroidMetadata,
  downloadPolaroidPostcardPng,
  recordCozyVideoLoop,
  renderPolaroidPreviewDataUrl,
} from '../services/exporter';

export interface ExportModalProps {
  world: ArchipelagoWorldState;
  dioramaEngine: DioramaEngineAPI;
  soundscape: SoundscapeAPI;
  onClose: () => void;
}

export function ExportModal({
  world,
  dioramaEngine,
  soundscape,
  onClose,
}: ExportModalProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordProgress, setRecordProgress] = useState(0);
  const [remainingSecs, setRemainingSecs] = useState(10);

  const abortControllerRef = useRef<AbortController | null>(null);
  const meta = buildPolaroidMetadata(world);

  const refreshPreview = () => {
    const canvas = dioramaEngine.getCanvas();
    if (!canvas) return;
    try {
      const url = renderPolaroidPreviewDataUrl(canvas, world);
      setPreviewUrl(url);
    } catch {
      // ignore headless canvas restrictions
    }
  };

  useEffect(() => {
    refreshPreview();
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [world]);

  const handleDownloadPng = async () => {
    const canvas = dioramaEngine.getCanvas();
    if (!canvas) {
      setErrorMessage('3D stage canvas is not mounted yet.');
      return;
    }
    setErrorMessage(null);
    try {
      const filename = await downloadPolaroidPostcardPng(canvas, world);
      refreshPreview();
      setStatusMessage(`Downloaded Polaroid Postcard: ${filename}`);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Could not export Polaroid PNG.'
      );
    }
  };

  const handleRecordVideo = async () => {
    const canvas = dioramaEngine.getCanvas();
    if (!canvas) {
      setErrorMessage('3D stage canvas is not mounted yet.');
      return;
    }

    setErrorMessage(null);
    setStatusMessage(null);
    setIsRecording(true);
    setRecordProgress(0);
    setRemainingSecs(10);

    if (!soundscape.isUnlocked()) {
      await soundscape.unlock();
      soundscape.setPlaying(true);
    }

    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const res = await recordCozyVideoLoop({
        sourceCanvas: canvas,
        world,
        audioStream: soundscape.getAudioCaptureStream(),
        durationMs: 10_000,
        signal: controller.signal,
        onProgress: (p, rem) => {
          setRecordProgress(p);
          setRemainingSecs(rem);
        },
      });
      setStatusMessage(`Saved 60fps Cozy Loop: ${res.filename}`);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusMessage('Video recording cancelled.');
      } else {
        setErrorMessage(
          err instanceof Error
            ? err.message
            : 'Video loop recording is unavailable in this browser.'
        );
      }
    } finally {
      abortControllerRef.current = null;
      setIsRecording(false);
    }
  };

  const handleCancelRecording = () => {
    abortControllerRef.current?.abort();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Postcard & Cozy Video Loop Exporter"
      onClick={(e) => {
        if (e.target === e.currentTarget && !isRecording) {
          onClose();
        }
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-md animate-cozy-pop"
    >
      <div className="cozy-glass relative w-full max-w-xl rounded-3xl p-5 text-stone-100">
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-3.5 border-b border-white/10">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold tracking-tight text-stone-50">
              <Camera className="h-4 w-4 text-amber-300" />
              Keepsake Postcard &amp; Cozy Loop Exporter
            </h2>
            <p className="mt-0.5 text-xs text-stone-400">
              Frame a warm `#faf6ee` archival Polaroid PNG or capture a 10s 60fps diorama + synth loop
            </p>
          </div>

          <button
            type="button"
            disabled={isRecording}
            onClick={onClose}
            aria-label="Close export modal"
            className="rounded-xl p-1.5 text-stone-400 hover:bg-white/10 hover:text-stone-100 disabled:opacity-40 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Live Framed Polaroid Preview */}
        <div className="mt-4 flex flex-col items-center rounded-2xl bg-slate-950/55 p-3.5 border border-white/10">
          {previewUrl ? (
            <img
              src={previewUrl}
              alt={`Framed Polaroid postcard preview for ${meta.title}`}
              className="max-h-72 w-auto rounded-xl shadow-2xl border border-stone-300/20"
            />
          ) : (
            <div className="flex h-52 w-full items-center justify-center rounded-xl bg-[#faf6ee] text-xs font-medium text-stone-700">
              {meta.title} · {meta.biomeMoodLine}
            </div>
          )}

          <div className="mt-2.5 flex w-full items-center justify-between text-[11px] text-stone-400">
            <span>
              {meta.statsStamp} · <span className="font-mono">{meta.seedBadge}</span>
            </span>
            <button
              type="button"
              onClick={refreshPreview}
              className="flex items-center gap-1 rounded-lg px-2 py-0.5 text-stone-300 hover:bg-white/10 hover:text-amber-200 transition"
            >
              <RefreshCw className="h-3 w-3" />
              <span>Refresh Frame</span>
            </button>
          </div>
        </div>

        {/* Live 10s Recording Countdown Bar */}
        {isRecording && (
          <div className="mt-3.5 rounded-2xl bg-amber-500/15 p-3 border border-amber-400/35 space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="flex items-center gap-2 font-semibold text-amber-100">
                <span className="h-2.5 w-2.5 rounded-full bg-rose-400 animate-ping" />
                Recording 60fps Island + Generative Audio...
              </span>
              <span className="font-mono font-semibold text-amber-200 tabular-nums">
                {remainingSecs.toFixed(1)}s
              </span>
            </div>

            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-950/70">
              <div
                style={{ width: `${Math.round(recordProgress * 100)}%` }}
                className="h-full rounded-full bg-gradient-to-r from-amber-400 via-rose-400 to-emerald-400 transition-[width] duration-100"
              />
            </div>
          </div>
        )}

        {/* Feedback Banners */}
        {statusMessage && !isRecording && (
          <div className="mt-3 flex items-center gap-2 rounded-2xl bg-emerald-500/18 px-3.5 py-2 text-xs text-emerald-100 border border-emerald-400/35">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-300" />
            <span>{statusMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="mt-3 rounded-2xl bg-rose-500/18 px-3.5 py-2 text-xs text-rose-100 border border-rose-400/35">
            {errorMessage}
          </div>
        )}

        {/* Export Actions */}
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
          <button
            type="button"
            disabled={isRecording}
            onClick={() => void handleDownloadPng()}
            className="flex items-center justify-center gap-2 rounded-2xl bg-amber-500/25 px-4 py-3 text-xs font-semibold text-amber-100 border border-amber-300/40 hover:bg-amber-500/35 disabled:opacity-45 transition"
          >
            <Download className="h-4 w-4 text-amber-300" />
            <span>Download Polaroid PNG</span>
          </button>

          {!isRecording ? (
            <button
              type="button"
              onClick={() => void handleRecordVideo()}
              className="flex items-center justify-center gap-2 rounded-2xl bg-emerald-500/25 px-4 py-3 text-xs font-semibold text-emerald-100 border border-emerald-300/40 hover:bg-emerald-500/35 transition"
            >
              <Film className="h-4 w-4 text-emerald-300" />
              <span>Record 10s Cozy Video Loop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleCancelRecording}
              className="flex items-center justify-center gap-2 rounded-2xl bg-rose-500/25 px-4 py-3 text-xs font-semibold text-rose-100 border border-rose-300/40 hover:bg-rose-500/35 transition"
            >
              <Square className="h-3.5 w-3.5 fill-current" />
              <span>Cancel Recording</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
