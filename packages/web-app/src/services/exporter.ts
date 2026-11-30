import type {
  ArchipelagoWorldState,
  BiomeId,
  FocusPhase,
  MoodId,
  PropKind,
  ProvenanceSource,
  SoundscapeContextState,
} from '@archipelago/schema';

export interface BiomeDisplayMeta {
  id: BiomeId;
  label: string;
  shortLabel: string;
  coveTitle: string;
  instrumentLabel: string;
  accentHex: string;
}

export interface MoodDisplayMeta {
  id: MoodId;
  label: string;
  shortLabel: string;
  atmosphereHint: string;
}

export interface PropDisplayMeta {
  kind: PropKind;
  label: string;
  category: 'landmark' | 'micro';
  interactionHint: string;
}

export const BIOME_ORDER: readonly BiomeId[] = ['pine', 'sakura', 'tropical', 'fjord'];

export const MOOD_ORDER: readonly MoodId[] = [
  'golden_hour',
  'starry_night',
  'cozy_rain',
  'aurora',
];

export const BIOME_META: Record<BiomeId, BiomeDisplayMeta> = {
  pine: {
    id: 'pine',
    label: 'Temperate Pine',
    shortLabel: 'Pine',
    coveTitle: 'Temperate Pine Cove',
    instrumentLabel: 'Warm FM Rhodes & Pluck',
    accentHex: '#34d399',
  },
  sakura: {
    id: 'sakura',
    label: 'Sakura Blossom',
    shortLabel: 'Sakura',
    coveTitle: 'Sakura Shrine Cove',
    instrumentLabel: 'Koto & Gentle Kalimba',
    accentHex: '#fb7185',
  },
  tropical: {
    id: 'tropical',
    label: 'Tropical Lagoon',
    shortLabel: 'Tropical',
    coveTitle: 'Tropical Lagoon Atoll',
    instrumentLabel: 'Woody Marimba & Harmonic Pan',
    accentHex: '#2dd4bf',
  },
  fjord: {
    id: 'fjord',
    label: 'Nordic Fjord',
    shortLabel: 'Fjord',
    coveTitle: 'Nordic Fjord Keep',
    instrumentLabel: 'Felt Piano & Celesta',
    accentHex: '#38bdf8',
  },
};

export const MOOD_META: Record<MoodId, MoodDisplayMeta> = {
  golden_hour: {
    id: 'golden_hour',
    label: 'Golden Hour',
    shortLabel: 'Golden',
    atmosphereHint: 'Low amber sun & warm coral glints',
  },
  starry_night: {
    id: 'starry_night',
    label: 'Starry Night',
    shortLabel: 'Starry',
    atmosphereHint: 'Fireflies, glowing windows & indigo stars',
  },
  cozy_rain: {
    id: 'cozy_rain',
    label: 'Cozy Rain',
    shortLabel: 'Rain',
    atmosphereHint: 'Soft rain streaks, droplets & hearth warmth',
  },
  aurora: {
    id: 'aurora',
    label: 'Aurora',
    shortLabel: 'Aurora',
    atmosphereHint: 'Emerald & violet polar sky ribbons',
  },
};

export const PROP_META: Record<PropKind, PropDisplayMeta> = {
  cottage: {
    kind: 'cottage',
    label: 'Cozy Cottage',
    category: 'landmark',
    interactionHint: 'Click to puff warm hearth smoke',
  },
  windmill: {
    kind: 'windmill',
    label: 'Timber Windmill',
    category: 'landmark',
    interactionHint: 'Click to catch a coastal breeze',
  },
  shrine: {
    kind: 'shrine',
    label: 'Lantern Shrine',
    category: 'landmark',
    interactionHint: 'Click to ring the resonant bell',
  },
  lighthouse: {
    kind: 'lighthouse',
    label: 'Coastal Lighthouse',
    category: 'landmark',
    interactionHint: 'Click to flare the golden beacon',
  },
  pier: {
    kind: 'pier',
    label: 'Harbor Pier',
    category: 'micro',
    interactionHint: 'Harbor dock for bridges & lantern boats',
  },
  lantern: {
    kind: 'lantern',
    label: 'Path Lantern',
    category: 'micro',
    interactionHint: 'Warm terrace path light',
  },
  campfire: {
    kind: 'campfire',
    label: 'Warm Campfire',
    category: 'micro',
    interactionHint: 'Click to stir glowing embers',
  },
  tree: {
    kind: 'tree',
    label: 'Canopy Tree',
    category: 'micro',
    interactionHint: 'Click for a gentle foliage rustle',
  },
  shrub_flower: {
    kind: 'shrub_flower',
    label: 'Wildflower Patch',
    category: 'micro',
    interactionHint: 'Click for soft blossom pollen',
  },
};

export const PROVENANCE_SOURCE_LABELS: Record<ProvenanceSource, string> = {
  initial: 'Starter Sanctuary',
  micro_focus: 'Focus Flow Sprout',
  task_complete: 'Completed Task Landmark',
  pomodoro_complete: 'Pomodoro Milestone',
  activity_pulse: 'Active Craft Pulse',
  timelapse: 'Time-Lapse Bloom',
  preset: 'Showcase Heritage',
};

export interface PolaroidCaptionMetadata {
  title: string;
  biomeLabel: string;
  moodLabel: string;
  biomeMoodLine: string;
  statsStamp: string;
  seedBadge: string;
  slug: string;
  pngFilename: string;
  videoFilenameMp4: string;
  videoFilenameWebm: string;
}

/**
 * Formats seconds into crisp `MM:SS` tabular countdown text.
 */
export function formatCountdown(totalSeconds: number): string {
  if (!Number.isFinite(totalSeconds)) return '00:00';
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Normalizes an island name into a clean URL/file-safe slug.
 */
export function slugifyIslandName(name: string): string {
  const normalized = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  return normalized || 'island';
}

/**
 * Builds archival Polaroid caption lines and export filenames from `ArchipelagoWorldState`.
 */
export function buildPolaroidMetadata(
  world: ArchipelagoWorldState
): PolaroidCaptionMetadata {
  const { homeIsland, mood, bridges } = world;
  const title = homeIsland.seed.name.trim() || 'Whispering Cove';
  const biomeMeta = BIOME_META[homeIsland.seed.biome] ?? BIOME_META.pine;
  const moodMeta = MOOD_META[mood] ?? MOOD_META.golden_hour;

  const focusMins = Math.max(0, Math.round(homeIsland.focusMinutes));
  const tasksCount = Math.max(0, Math.round(homeIsland.completedTasks));
  const propsCount = homeIsland.props.length;

  const taskWord = tasksCount === 1 ? 'task' : 'tasks';
  const sproutOrBridgePart =
    bridges.length > 0
      ? `${bridges.length} ${bridges.length === 1 ? 'bridge' : 'bridges'}`
      : `${propsCount} ${propsCount === 1 ? 'sprout' : 'sprouts'}`;

  const statsStamp = `${focusMins}m focused · ${tasksCount} ${taskWord} · ${sproutOrBridgePart}`;
  const unsignedSeed = homeIsland.seed.seed >>> 0;
  const seedBadge = `SEED #${unsignedSeed}`;
  const slug = slugifyIslandName(title);

  return {
    title,
    biomeLabel: biomeMeta.coveTitle,
    moodLabel: moodMeta.label,
    biomeMoodLine: `${biomeMeta.coveTitle} · ${moodMeta.label}`,
    statsStamp,
    seedBadge,
    slug,
    pngFilename: `archipelago-${slug}.png`,
    videoFilenameMp4: `archipelago-${slug}-loop.mp4`,
    videoFilenameWebm: `archipelago-${slug}-loop.webm`,
  };
}

/**
 * Computes generative `SoundscapeContextState` from the current world & Pomodoro phase.
 */
export function computeSoundscapeContext(
  world: ArchipelagoWorldState,
  phase: FocusPhase
): SoundscapeContextState {
  let floraCount = 0;
  let landmarkCount = 0;

  for (const prop of world.homeIsland.props) {
    if (prop.kind === 'tree' || prop.kind === 'shrub_flower') {
      floraCount += 1;
    } else if (
      prop.kind === 'cottage' ||
      prop.kind === 'windmill' ||
      prop.kind === 'shrine' ||
      prop.kind === 'lighthouse'
    ) {
      landmarkCount += 1;
    }
  }

  return {
    biome: world.homeIsland.seed.biome,
    mood: world.mood,
    phase,
    floraCount,
    landmarkCount,
    connectedBridges: world.bridges.length,
  };
}

function drawRoundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number
): void {
  const r = Math.min(radius, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function drawCoverSourceCanvas(
  ctx: CanvasRenderingContext2D,
  sourceCanvas: HTMLCanvasElement,
  dx: number,
  dy: number,
  dw: number,
  dh: number
): void {
  const sw = sourceCanvas.width || sourceCanvas.clientWidth || 0;
  const sh = sourceCanvas.height || sourceCanvas.clientHeight || 0;
  if (sw <= 0 || sh <= 0) {
    ctx.fillStyle = '#0c1f2e';
    ctx.fillRect(dx, dy, dw, dh);
    return;
  }

  const srcAspect = sw / sh;
  const dstAspect = dw / dh;
  let cropW = sw;
  let cropH = sh;
  let cropX = 0;
  let cropY = 0;

  if (srcAspect > dstAspect) {
    cropW = sh * dstAspect;
    cropX = (sw - cropW) * 0.5;
  } else {
    cropH = sw / dstAspect;
    cropY = (sh - cropH) * 0.5;
  }

  ctx.drawImage(sourceCanvas, cropX, cropY, cropW, cropH, dx, dy, dw, dh);
}

/**
 * Composites the live 3D WebGL canvas onto an archival `#faf6ee` Polaroid postcard canvas.
 */
export function renderPolaroidPostcardCanvas(
  sourceCanvas: HTMLCanvasElement,
  world: ArchipelagoWorldState
): HTMLCanvasElement {
  const meta = buildPolaroidMetadata(world);
  const biomeMeta = BIOME_META[world.homeIsland.seed.biome] ?? BIOME_META.pine;

  const width = 1200;
  const height = 1020;
  const marginX = 52;
  const marginTop = 52;
  const photoW = width - marginX * 2; // 1096
  const photoH = 768;

  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;

  const ctx = out.getContext('2d');
  if (!ctx) return out;

  // 1. Warm archival cream Polaroid paper stock (#faf6ee)
  ctx.fillStyle = '#faf6ee';
  ctx.fillRect(0, 0, width, height);

  // Subtle deterministic cotton paper fiber specks
  ctx.fillStyle = 'rgba(120, 113, 108, 0.045)';
  for (let i = 0; i < 220; i++) {
    const px = ((i * 7919 + 101) % (width - 24)) + 12;
    const py = ((i * 6271 + 307) % (height - 24)) + 12;
    ctx.fillRect(px, py, (i % 2) + 1, 1);
  }

  // Delicate outer archival trim line
  ctx.strokeStyle = '#e7dfd1';
  ctx.lineWidth = 2;
  drawRoundedRectPath(ctx, 16, 16, width - 32, height - 32, 14);
  ctx.stroke();

  // 2. Soft recessed mat shadow behind photo aperture
  ctx.save();
  ctx.shadowColor = 'rgba(28, 25, 23, 0.14)';
  ctx.shadowBlur = 18;
  ctx.shadowOffsetY = 6;
  ctx.fillStyle = '#07131c';
  drawRoundedRectPath(ctx, marginX, marginTop, photoW, photoH, 10);
  ctx.fill();
  ctx.restore();

  // 3. Clipped 3D diorama snapshot
  ctx.save();
  drawRoundedRectPath(ctx, marginX, marginTop, photoW, photoH, 10);
  ctx.clip();
  drawCoverSourceCanvas(ctx, sourceCanvas, marginX, marginTop, photoW, photoH);

  // Subtle inner vignette glaze for photographic warmth
  const innerGrad = ctx.createLinearGradient(0, marginTop, 0, marginTop + photoH);
  innerGrad.addColorStop(0, 'rgba(7, 19, 28, 0.08)');
  innerGrad.addColorStop(0.82, 'rgba(7, 19, 28, 0)');
  innerGrad.addColorStop(1, 'rgba(7, 19, 28, 0.18)');
  ctx.fillStyle = innerGrad;
  ctx.fillRect(marginX, marginTop, photoW, photoH);
  ctx.restore();

  // Crisp inner border around photo aperture
  ctx.strokeStyle = 'rgba(28, 25, 23, 0.14)';
  ctx.lineWidth = 1.5;
  drawRoundedRectPath(ctx, marginX, marginTop, photoW, photoH, 10);
  ctx.stroke();

  // 4. Editorial Polaroid caption block in bottom margin
  const captionTop = marginTop + photoH + 46;

  // Left: Island Title + Biome/Mood Subtitle
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  ctx.fillStyle = '#1c1917';
  ctx.font = '700 36px Georgia, "Times New Roman", ui-serif, serif';
  ctx.fillText(meta.title, marginX + 4, captionTop + 26);

  // Colored biome accent dot + Biome · Mood subtitle
  ctx.fillStyle = biomeMeta.accentHex;
  ctx.beginPath();
  ctx.arc(marginX + 11, captionTop + 56, 5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#57534e';
  ctx.font = '500 19px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.fillText(meta.biomeMoodLine, marginX + 25, captionTop + 62);

  // Right: Focus Minutes / Tasks Stamp Pill + SEED #...
  ctx.font = '600 16px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  const stampText = meta.statsStamp;
  const measuredStampW = ctx.measureText(stampText).width;
  const pillW = measuredStampW + 46;
  const pillH = 38;
  const pillX = width - marginX - pillW;
  const pillY = captionTop - 2;

  ctx.fillStyle = '#f2eadc';
  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 19);
  ctx.fill();

  ctx.strokeStyle = '#dcd0bc';
  ctx.lineWidth = 1.5;
  drawRoundedRectPath(ctx, pillX, pillY, pillW, pillH, 19);
  ctx.stroke();

  // Warm amber focus dot inside stamp pill
  ctx.fillStyle = '#f59e0b';
  ctx.beginPath();
  ctx.arc(pillX + 18, pillY + pillH / 2, 4.5, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#292524';
  ctx.textAlign = 'left';
  ctx.fillText(stampText, pillX + 31, pillY + 24);

  // Archival seed & watermark stamp right-aligned beneath pill
  ctx.fillStyle = '#78716c';
  ctx.textAlign = 'right';
  ctx.font = '600 14px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';
  ctx.fillText(`${meta.seedBadge}  ·  ARCHIPELAGO`, width - marginX - 4, captionTop + 63);

  return out;
}

/**
 * Generates a data URL preview of the framed Polaroid postcard for `ExportModal`.
 */
export function renderPolaroidPreviewDataUrl(
  sourceCanvas: HTMLCanvasElement,
  world: ArchipelagoWorldState
): string {
  const card = renderPolaroidPostcardCanvas(sourceCanvas, world);
  return card.toDataURL('image/png');
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 4000);
}

/**
 * Renders and downloads a high-resolution framed Polaroid PNG (`archipelago-<slug>.png`).
 */
export async function downloadPolaroidPostcardPng(
  sourceCanvas: HTMLCanvasElement,
  world: ArchipelagoWorldState
): Promise<string> {
  const meta = buildPolaroidMetadata(world);
  const card = renderPolaroidPostcardCanvas(sourceCanvas, world);

  const blob = await new Promise<Blob>((resolve, reject) => {
    card.toBlob((result) => {
      if (result) resolve(result);
      else reject(new Error('Unable to encode Polaroid PNG blob'));
    }, 'image/png');
  });

  triggerBlobDownload(blob, meta.pngFilename);
  return meta.pngFilename;
}

/**
 * Probes `MediaRecorder.isTypeSupported` preferring MP4 (H.264/AAC) then WebM (VP9/Opus).
 */
export function pickSupportedVideoMimeType(): {
  mimeType: string;
  extension: 'mp4' | 'webm';
} {
  const candidates: { mimeType: string; extension: 'mp4' | 'webm' }[] = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];

  if (
    typeof MediaRecorder !== 'undefined' &&
    typeof MediaRecorder.isTypeSupported === 'function'
  ) {
    for (const candidate of candidates) {
      if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
        return candidate;
      }
    }
  }

  return { mimeType: 'video/webm', extension: 'webm' };
}

export interface RecordVideoLoopOptions {
  sourceCanvas: HTMLCanvasElement;
  world: ArchipelagoWorldState;
  audioStream: MediaStream | null;
  durationMs?: number;
  onProgress?: (progress01: number, remainingSeconds: number) => void;
  signal?: AbortSignal;
}

export interface RecordedVideoLoopResult {
  blob: Blob;
  filename: string;
  mimeType: string;
}

/**
 * Records a 60fps composited video + generative WebAudio loop and downloads it automatically.
 */
export async function recordCozyVideoLoop(
  options: RecordVideoLoopOptions
): Promise<RecordedVideoLoopResult> {
  const {
    sourceCanvas,
    world,
    audioStream,
    durationMs = 10_000,
    onProgress,
    signal,
  } = options;

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('MediaRecorder is not supported in this browser environment.');
  }

  const meta = buildPolaroidMetadata(world);
  const outW = 1280;
  const outH = 720;

  const compositeCanvas = document.createElement('canvas');
  compositeCanvas.width = outW;
  compositeCanvas.height = outH;
  const ctx = compositeCanvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize 2D compositing context for video export.');
  }

  const drawCompositeFrame = () => {
    drawCoverSourceCanvas(ctx, sourceCanvas, 0, 0, outW, outH);

    // Subtle bottom-left translucent island watermark pill
    const label = `${meta.title}  ·  ${meta.biomeMoodLine}`;
    ctx.font = '600 15px system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    const textW = ctx.measureText(label).width;
    const badgeW = textW + 44;
    const badgeH = 36;
    const badgeX = 24;
    const badgeY = outH - badgeH - 22;

    ctx.fillStyle = 'rgba(7, 19, 28, 0.62)';
    drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 18);
    ctx.fill();

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1;
    drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 18);
    ctx.stroke();

    ctx.fillStyle = '#f59e0b';
    ctx.beginPath();
    ctx.arc(badgeX + 17, badgeY + badgeH / 2, 4, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(250, 246, 238, 0.94)';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, badgeX + 30, badgeY + badgeH / 2 + 1);
  };

  // Prime frame 0 before starting captureStream
  drawCompositeFrame();

  let rafId = 0;
  let active = true;
  const pumpFrames = () => {
    if (!active) return;
    drawCompositeFrame();
    rafId = window.requestAnimationFrame(pumpFrames);
  };
  rafId = window.requestAnimationFrame(pumpFrames);

  const captureFn = (
    compositeCanvas as HTMLCanvasElement & {
      captureStream?: (frameRate?: number) => MediaStream;
    }
  ).captureStream;

  if (typeof captureFn !== 'function') {
    active = false;
    window.cancelAnimationFrame(rafId);
    throw new Error('Canvas captureStream(60) is not supported in this browser.');
  }

  const videoStream = captureFn.call(compositeCanvas, 60);
  const clonedAudioTracks = (audioStream?.getAudioTracks() ?? [])
    .filter((t) => t.readyState === 'live')
    .map((t) => t.clone());

  const combinedStream = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...clonedAudioTracks,
  ]);

  const preferred = pickSupportedVideoMimeType();
  let recorder: MediaRecorder;
  let chosenExtension: 'mp4' | 'webm' = preferred.extension;
  let chosenMimeType = preferred.mimeType;

  try {
    recorder = new MediaRecorder(combinedStream, {
      mimeType: preferred.mimeType,
      videoBitsPerSecond: 6_000_000,
    });
  } catch {
    // Fallback without explicit codec parameters if muxer rejects audio+video combo
    chosenExtension = 'webm';
    chosenMimeType = 'video/webm';
    recorder = new MediaRecorder(combinedStream);
  }

  const chunks: BlobPart[] = [];

  return new Promise<RecordedVideoLoopResult>((resolve, reject) => {
    let progressTimer: number | undefined;
    let stopTimer: number | undefined;
    let aborted = false;

    const cleanup = () => {
      active = false;
      window.cancelAnimationFrame(rafId);
      if (progressTimer !== undefined) window.clearInterval(progressTimer);
      if (stopTimer !== undefined) window.clearTimeout(stopTimer);
      for (const track of videoStream.getVideoTracks()) {
        track.stop();
      }
      for (const track of clonedAudioTracks) {
        track.stop();
      }
    };

    const handleAbort = () => {
      aborted = true;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // ignore
        }
      }
      cleanup();
      reject(new DOMException('Video loop recording cancelled', 'AbortError'));
    };

    if (signal) {
      if (signal.aborted) {
        handleAbort();
        return;
      }
      signal.addEventListener('abort', handleAbort, { once: true });
    }

    recorder.ondataavailable = (ev: BlobEvent) => {
      if (ev.data && ev.data.size > 0) {
        chunks.push(ev.data);
      }
    };

    recorder.onerror = () => {
      cleanup();
      reject(new Error('MediaRecorder encountered an encoding error.'));
    };

    recorder.onstop = () => {
      if (signal) {
        signal.removeEventListener('abort', handleAbort);
      }
      cleanup();
      if (aborted) return;

      const finalType = recorder.mimeType || chosenMimeType;
      const isMp4 = finalType.includes('mp4') || chosenExtension === 'mp4';
      const filename = isMp4 ? meta.videoFilenameMp4 : meta.videoFilenameWebm;
      const blob = new Blob(chunks, { type: finalType });

      onProgress?.(1, 0);
      triggerBlobDownload(blob, filename);
      resolve({ blob, filename, mimeType: finalType });
    };

    const startedAt = performance.now();
    onProgress?.(0, durationMs / 1000);

    progressTimer = window.setInterval(() => {
      const elapsed = performance.now() - startedAt;
      const p = Math.max(0, Math.min(1, elapsed / durationMs));
      const rem = Math.max(0, (durationMs - elapsed) / 1000);
      onProgress?.(p, rem);
    }, 80);

    stopTimer = window.setTimeout(() => {
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    }, durationMs);

    recorder.start(250);
  });
}
