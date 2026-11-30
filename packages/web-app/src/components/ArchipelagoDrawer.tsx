import { useState } from 'react';
import {
  Check,
  Compass,
  Copy,
  LogOut,
  Radio,
  Send,
  Ship,
  Timer,
  Users,
  X,
} from 'lucide-react';
import type {
  ArchipelagoWorldState,
  MultiplayerRoomSnapshot,
} from '@archipelago/schema';
import { BIOME_META } from '../services/exporter';

export interface ArchipelagoDrawerProps {
  world: ArchipelagoWorldState;
  room: MultiplayerRoomSnapshot;
  focusedTarget: 'home' | string;
  onSetSimulatedNeighborCount: (count: number) => void;
  onCreateRoom: (displayName: string) => Promise<void>;
  onJoinRoom: (roomCode: string, displayName: string) => Promise<void>;
  onLeaveRoom: () => void;
  onSetSharedTimerEnabled: (enabled: boolean) => void;
  onSendCelebrationBoat: (caption?: string) => void;
  onFocusIsland: (peerIdOrHome: 'home' | string) => void;
  onClose: () => void;
}

export function ArchipelagoDrawer({
  world,
  room,
  focusedTarget,
  onSetSimulatedNeighborCount,
  onCreateRoom,
  onJoinRoom,
  onLeaveRoom,
  onSetSharedTimerEnabled,
  onSendCelebrationBoat,
  onFocusIsland,
  onClose,
}: ArchipelagoDrawerProps) {
  const [displayName, setDisplayName] = useState('Harbor Keeper');
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [boatCaption, setBoatCaption] = useState('');
  const [copiedCode, setCopiedCode] = useState(false);
  const [busyAction, setBusyAction] = useState<'create' | 'join' | null>(null);

  const handleCopyCode = async () => {
    if (!room.roomCode) return;
    try {
      await navigator.clipboard?.writeText(room.roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    }
  };

  const handleCreate = async () => {
    setBusyAction('create');
    try {
      await onCreateRoom(displayName.trim() || 'Harbor Keeper');
    } finally {
      setBusyAction(null);
    }
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCodeInput.trim().toUpperCase();
    if (!cleaned) return;
    setBusyAction('join');
    try {
      await onJoinRoom(cleaned, displayName.trim() || 'Harbor Keeper');
      setJoinCodeInput('');
    } finally {
      setBusyAction(null);
    }
  };

  const handleBoatDispatch = () => {
    onSendCelebrationBoat(
      boatCaption.trim() || 'Warm lantern cheers across the cove!'
    );
    setBoatCaption('');
  };

  const isConnected = room.connectionState === 'connected' && Boolean(room.roomCode);

  return (
    <aside
      aria-label="Archipelago Bridges & Multiplayer Room"
      className="cozy-glass fixed right-3 top-20 z-30 flex max-h-[calc(100vh-11rem)] w-[min(92vw,390px)] flex-col rounded-3xl p-4 text-stone-100 sm:right-5 animate-cozy-pop"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-2 pb-3 border-b border-white/10">
        <div>
          <h2 className="flex items-center gap-1.5 text-sm font-semibold tracking-tight text-stone-100">
            <Ship className="h-4 w-4 text-emerald-300" />
            Archipelago Bridges
          </h2>
          <p className="text-[11px] text-stone-400">
            Co-focus companions, swaying bridges &amp; live rooms
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close Archipelago drawer"
          className="rounded-xl p-1.5 text-stone-400 hover:bg-white/10 hover:text-stone-100 transition"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="cozy-scroll mt-3 space-y-3.5 overflow-y-auto pr-1">
        {/* Simulated Co-Focus Companions (0..4) */}
        <div className="rounded-2xl bg-white/[0.04] p-3 border border-white/8">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-medium text-stone-100">
              <Users className="h-3.5 w-3.5 text-amber-300" />
              <span>Co-Focus Companions</span>
            </div>
            <span className="text-[11px] text-stone-400">
              {room.simulatedNeighborCount === 0
                ? 'Solo Cove'
                : `${room.simulatedNeighborCount} bridged`}
            </span>
          </div>

          <div
            role="group"
            aria-label="Simulated co-focus neighbor count"
            className="mt-2 grid grid-cols-5 gap-1 rounded-xl bg-slate-950/50 p-1 border border-white/8"
          >
            {[0, 1, 2, 3, 4].map((count) => {
              const active = room.simulatedNeighborCount === count;
              return (
                <button
                  key={count}
                  type="button"
                  onClick={() => onSetSimulatedNeighborCount(count)}
                  className={`rounded-lg py-1 text-xs font-semibold tabular-nums transition ${
                    active
                      ? 'bg-amber-500/25 text-amber-100 border border-amber-400/40'
                      : 'text-stone-400 hover:bg-white/8 hover:text-stone-200 border border-transparent'
                  }`}
                >
                  {count}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live WebSocket Multiplayer Room Section */}
        <div className="rounded-2xl bg-white/[0.04] p-3 border border-white/8 space-y-2.5">
          <div className="flex items-center justify-between">
            <span className="flex items-center gap-1.5 text-xs font-medium text-stone-100">
              <Radio
                className={`h-3.5 w-3.5 ${
                  isConnected ? 'text-emerald-300 animate-pulse' : 'text-stone-400'
                }`}
              />
              <span>Live Multiplayer Room</span>
            </span>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-medium border ${
                isConnected
                  ? 'bg-emerald-500/20 text-emerald-200 border-emerald-400/35'
                  : room.connectionState === 'connecting'
                    ? 'bg-amber-500/20 text-amber-200 border-amber-400/35'
                    : 'bg-white/[0.05] text-stone-400 border-white/10'
              }`}
            >
              {isConnected
                ? `Connected · ${room.peerCount} peer${room.peerCount === 1 ? '' : 's'}`
                : room.connectionState === 'connecting'
                  ? 'Connecting...'
                  : 'Offline Ready'}
            </span>
          </div>

          {!isConnected ? (
            <>
              <div>
                <label className="block text-[10px] font-medium text-stone-400 mb-1">
                  Your Harbor Name
                </label>
                <input
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="Harbor Keeper"
                  aria-label="Multiplayer display name"
                  className="w-full rounded-xl bg-slate-900/75 px-2.5 py-1.5 text-xs text-stone-100 border border-white/12 focus:border-emerald-400/55 focus:outline-none"
                />
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busyAction !== null}
                  onClick={() => void handleCreate()}
                  className="w-full rounded-xl bg-emerald-500/25 px-3 py-2 text-xs font-semibold text-emerald-100 border border-emerald-400/35 hover:bg-emerald-500/35 disabled:opacity-50 transition"
                >
                  {busyAction === 'create' ? 'Opening Cove...' : 'Create Room'}
                </button>
              </div>

              <form onSubmit={(e) => void handleJoin(e)} className="flex gap-1.5">
                <input
                  type="text"
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="COVE-4821"
                  aria-label="Room code to join"
                  className="min-w-0 flex-1 rounded-xl bg-slate-900/75 px-2.5 py-1.5 font-mono text-xs uppercase text-stone-100 placeholder:text-stone-500 border border-white/12 focus:border-amber-400/55 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={!joinCodeInput.trim() || busyAction !== null}
                  className="rounded-xl bg-amber-500/20 px-3 py-1.5 text-xs font-semibold text-amber-100 border border-amber-400/35 hover:bg-amber-500/30 disabled:opacity-40 transition"
                >
                  Join
                </button>
              </form>
            </>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/60 px-3 py-2 border border-emerald-400/25">
                <div>
                  <div className="text-[10px] text-stone-400">Room Code</div>
                  <div className="font-mono text-sm font-bold tracking-wider text-emerald-200">
                    {room.roomCode}
                  </div>
                </div>

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => void handleCopyCode()}
                    className="flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-medium text-stone-100 hover:bg-white/16 transition"
                  >
                    {copiedCode ? (
                      <>
                        <Check className="h-3.5 w-3.5 text-emerald-300" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={onLeaveRoom}
                    title="Leave room"
                    aria-label="Leave room"
                    className="rounded-lg bg-rose-500/15 p-1.5 text-rose-200 border border-rose-400/25 hover:bg-rose-500/25 transition"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>

              {/* Shared Group Pomodoro Toggle */}
              <button
                type="button"
                role="switch"
                aria-checked={room.sharedTimerEnabled}
                onClick={() => onSetSharedTimerEnabled(!room.sharedTimerEnabled)}
                className="flex w-full items-center justify-between rounded-xl bg-white/[0.04] px-3 py-2 text-left text-xs border border-white/8 hover:bg-white/[0.07] transition"
              >
                <span className="flex items-center gap-2 font-medium text-stone-200">
                  <Timer className="h-3.5 w-3.5 text-amber-300" />
                  Shared Group Pomodoro
                </span>
                <span
                  className={`inline-flex h-5 w-9 items-center rounded-full p-0.5 transition ${
                    room.sharedTimerEnabled ? 'bg-emerald-500/70' : 'bg-white/15'
                  }`}
                >
                  <span
                    className={`h-4 w-4 rounded-full bg-white transition-transform ${
                      room.sharedTimerEnabled ? 'translate-x-4' : 'translate-x-0'
                    }`}
                  />
                </span>
              </button>
            </div>
          )}

          {room.lastError && (
            <p className="rounded-xl bg-rose-500/15 px-2.5 py-1.5 text-[11px] text-rose-200 border border-rose-400/25">
              {room.lastError}
            </p>
          )}
        </div>

        {/* Send Celebration Lantern Boat */}
        <div className="rounded-2xl bg-gradient-to-br from-amber-500/12 to-rose-500/10 p-3 border border-amber-300/25 space-y-2">
          <div className="text-xs font-medium text-amber-100">
            Send Celebration Lantern Boat
          </div>
          <div className="flex gap-1.5">
            <input
              type="text"
              value={boatCaption}
              onChange={(e) => setBoatCaption(e.target.value)}
              placeholder="Cheers across the cove!"
              aria-label="Celebration lantern boat note"
              className="min-w-0 flex-1 rounded-xl bg-slate-950/60 px-2.5 py-1.5 text-xs text-stone-100 placeholder:text-stone-500 border border-white/12 focus:border-amber-400/50 focus:outline-none"
            />
            <button
              type="button"
              disabled={world.neighbors.length === 0}
              onClick={handleBoatDispatch}
              className="flex shrink-0 items-center gap-1.5 rounded-xl bg-amber-500/30 px-3 py-1.5 text-xs font-semibold text-amber-100 border border-amber-300/40 hover:bg-amber-500/40 disabled:opacity-40 transition"
              title={
                world.neighbors.length === 0
                  ? 'Add a companion or join a room to sail a lantern boat'
                  : 'Launch a glowing celebration boat along a harbor bridge'
              }
            >
              <Send className="h-3.5 w-3.5" />
              <span>Sail</span>
            </button>
          </div>
        </div>

        {/* Docked Neighbor Island Cards */}
        <div className="space-y-2">
          <div className="flex items-center justify-between px-0.5">
            <span className="text-xs font-semibold text-stone-200">
              Docked Neighbor Islands ({world.neighbors.length})
            </span>

            {focusedTarget !== 'home' && (
              <button
                type="button"
                onClick={() => onFocusIsland('home')}
                className="flex items-center gap-1 rounded-full bg-amber-500/25 px-2.5 py-0.5 text-[11px] font-semibold text-amber-100 border border-amber-400/40 hover:bg-amber-500/35 transition"
              >
                <Compass className="h-3 w-3" />
                <span>Return Home</span>
              </button>
            )}
          </div>

          {world.neighbors.length === 0 ? (
            <div className="rounded-2xl bg-white/[0.03] px-3 py-4 text-center text-xs text-stone-400 border border-white/8">
              Set Co-Focus Companions above (`1–4`) or join a `COVE-XXXX` room to dock bridged islands!
            </div>
          ) : (
            world.neighbors.map((peer) => {
              const biomeMeta =
                BIOME_META[peer.island.seed.biome] ?? BIOME_META.pine;
              const isFocused = focusedTarget === peer.peerId;
              const phaseColor =
                peer.phase === 'focus'
                  ? 'bg-amber-400'
                  : peer.phase === 'break'
                    ? 'bg-emerald-400'
                    : 'bg-stone-400';

              return (
                <button
                  key={peer.peerId}
                  type="button"
                  onClick={() =>
                    onFocusIsland(isFocused ? 'home' : peer.peerId)
                  }
                  className={`w-full rounded-2xl p-2.5 text-left transition border ${
                    isFocused
                      ? 'bg-emerald-500/20 border-emerald-300/45 shadow-md'
                      : 'bg-white/[0.04] border-white/10 hover:bg-white/[0.08] hover:border-white/20'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className={`h-2 w-2 shrink-0 rounded-full ${phaseColor}`} />
                      <span className="truncate text-xs font-semibold text-stone-100">
                        {peer.displayName}
                      </span>
                      <span className="rounded-full bg-white/8 px-1.5 py-0.2 text-[10px] text-stone-300">
                        {peer.isSimulated ? 'Companion' : 'Live'}
                      </span>
                    </div>

                    <span
                      className="shrink-0 text-[10px] font-medium"
                      style={{ color: biomeMeta.accentHex }}
                    >
                      {biomeMeta.shortLabel}
                    </span>
                  </div>

                  <p className="mt-1 truncate text-[11px] text-stone-300">
                    {peer.statusLabel}
                  </p>

                  <div className="mt-1.5 flex items-center justify-between text-[10px] text-stone-400">
                    <span>
                      {peer.island.seed.name} · {peer.island.props.length} props
                    </span>
                    <span className="text-emerald-200/90 font-medium">
                      {isFocused ? 'Viewing · Click for Home' : 'Visit Island →'}
                    </span>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
}
