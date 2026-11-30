import {
  Anchor,
  Fan,
  Flame,
  Flower2,
  Home,
  Lamp,
  Landmark,
  Sparkles,
  Trees,
} from 'lucide-react';
import type { PropHoverSummary, PropKind } from '@archipelago/schema';
import { PROP_META, PROVENANCE_SOURCE_LABELS } from '../services/exporter';

export interface ProvenanceTooltipProps {
  hover: PropHoverSummary | null;
}

export function PropKindIcon({
  kind,
  className = 'h-4 w-4',
}: {
  kind: PropKind;
  className?: string;
}) {
  switch (kind) {
    case 'cottage':
      return <Home className={className} />;
    case 'windmill':
      return <Fan className={className} />;
    case 'shrine':
      return <Landmark className={className} />;
    case 'lighthouse':
      return <Sparkles className={className} />;
    case 'pier':
      return <Anchor className={className} />;
    case 'lantern':
      return <Lamp className={className} />;
    case 'campfire':
      return <Flame className={className} />;
    case 'shrub_flower':
      return <Flower2 className={className} />;
    case 'tree':
    default:
      return <Trees className={className} />;
  }
}

export function ProvenanceTooltip({ hover }: ProvenanceTooltipProps) {
  if (!hover) return null;

  const meta = PROP_META[hover.prop.kind] ?? PROP_META.tree;
  const sourceLabel =
    PROVENANCE_SOURCE_LABELS[hover.prop.provenance.source] ?? 'Island Sprout';
  const isLandmark = meta.category === 'landmark';

  const viewportW = typeof window !== 'undefined' ? window.innerWidth : 1280;
  const viewportH = typeof window !== 'undefined' ? window.innerHeight : 800;

  const cardWidth = 276;
  const cardHeight = 96;
  const left = Math.max(
    14,
    Math.min(viewportW - cardWidth - 14, Math.round(hover.screenX + 16))
  );
  const top = Math.max(
    14,
    Math.min(viewportH - cardHeight - 14, Math.round(hover.screenY - 28))
  );

  return (
    <div
      role="status"
      style={{ left: `${left}px`, top: `${top}px` }}
      className="pointer-events-none fixed z-40 w-[276px] rounded-2xl bg-slate-950/80 p-3 text-stone-100 backdrop-blur-xl border border-white/15 shadow-2xl animate-cozy-pop"
    >
      <div className="flex items-start gap-2.5">
        <div
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border ${
            isLandmark
              ? 'border-amber-400/35 bg-amber-500/20 text-amber-300'
              : 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
          }`}
        >
          <PropKindIcon kind={hover.prop.kind} className="h-4 w-4" />
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-1.5">
            <span className="truncate text-xs font-semibold tracking-tight text-stone-100">
              {meta.label}
            </span>
            <span className="shrink-0 rounded-full bg-white/8 px-2 py-0.5 text-[10px] font-medium text-stone-300 border border-white/10">
              {hover.islandName}
            </span>
          </div>

          <p className="mt-1 line-clamp-2 text-xs leading-snug text-amber-200/95 font-medium">
            {hover.prop.provenance.label}
          </p>

          <div className="mt-1.5 flex items-center justify-between text-[10px] text-stone-400">
            <span>{sourceLabel}</span>
            <span className="text-stone-300/80">{meta.interactionHint}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
