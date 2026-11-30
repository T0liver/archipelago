import { useState } from 'react';
import {
  Check,
  Pin,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { FocusTask, IslandState } from '@archipelago/schema';
import { PROP_META } from '../services/exporter';
import { PropKindIcon } from './ProvenanceTooltip';

export interface TaskDrawerProps {
  tasks: FocusTask[];
  activeTaskId: string | null;
  homeIsland: IslandState;
  onAddTask: (title: string) => void;
  onToggleTaskComplete: (taskId: string) => void;
  onDeleteTask: (taskId: string) => void;
  onSetActiveTask: (taskId: string | null) => void;
  onHighlightLandmark: (propId: string) => void;
  onClose: () => void;
}

export function TaskDrawer({
  tasks,
  activeTaskId,
  homeIsland,
  onAddTask,
  onToggleTaskComplete,
  onDeleteTask,
  onSetActiveTask,
  onHighlightLandmark,
  onClose,
}: TaskDrawerProps) {
  const [draftTitle, setDraftTitle] = useState('');
  const [celebratingTaskId, setCelebratingTaskId] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = draftTitle.trim();
    if (!trimmed) return;
    onAddTask(trimmed);
    setDraftTitle('');
  };

  const handleToggle = (task: FocusTask) => {
    const willComplete = !task.completed;
    onToggleTaskComplete(task.id);
    if (willComplete) {
      setCelebratingTaskId(task.id);
      window.setTimeout(() => {
        setCelebratingTaskId((prev) => (prev === task.id ? null : prev));
      }, 1500);
    }
  };

  const completedCount = tasks.filter((t) => t.completed).length;

  return (
    <section
      aria-label="Focus Tasks & Landmarks"
      className="cozy-glass fixed bottom-24 left-1/2 z-30 w-[min(92vw,420px)] -translate-x-1/2 rounded-3xl p-4 text-stone-100 animate-cozy-pop"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-3 border-b border-white/10">
        <div>
          <h2 className="text-sm font-semibold tracking-tight text-stone-100 flex items-center gap-1.5">
            <Sparkles className="h-4 w-4 text-amber-300" />
            Island Focus Tasks
          </h2>
          <p className="text-[11px] text-stone-400">
            Every completed task sprouts a permanent landmark on your island
          </p>
        </div>

        <div className="flex items-center gap-2">
          <span className="rounded-full bg-white/8 px-2 py-0.5 text-[11px] font-medium text-stone-300 tabular-nums">
            {completedCount}/{tasks.length}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close tasks drawer"
            className="rounded-xl p-1.5 text-stone-400 hover:bg-white/10 hover:text-stone-100 transition"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Add Task Form */}
      <form onSubmit={handleSubmit} className="mt-3 flex items-center gap-2">
        <input
          type="text"
          value={draftTitle}
          onChange={(e) => setDraftTitle(e.target.value)}
          placeholder="Add a cozy focus intention..."
          aria-label="New focus task title"
          className="flex-1 rounded-xl bg-slate-900/75 px-3 py-2 text-xs text-stone-100 placeholder:text-stone-500 border border-white/12 focus:border-amber-400/55 focus:outline-none"
        />
        <button
          type="submit"
          disabled={!draftTitle.trim()}
          className="flex items-center gap-1 rounded-xl bg-amber-500/25 px-3 py-2 text-xs font-semibold text-amber-100 border border-amber-400/35 hover:bg-amber-500/35 disabled:opacity-40 disabled:pointer-events-none transition"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add</span>
        </button>
      </form>

      {/* Task List */}
      <div className="cozy-scroll mt-3 max-h-64 space-y-2 overflow-y-auto pr-1">
        {tasks.length === 0 ? (
          <div className="rounded-2xl bg-white/[0.03] px-4 py-6 text-center text-xs text-stone-400 border border-white/8">
            No tasks yet — plant an intention above to grow cottages, windmills &amp; shrines!
          </div>
        ) : (
          tasks.map((task) => {
            const isPinned = activeTaskId === task.id && !task.completed;
            const isCelebrating = celebratingTaskId === task.id;
            const sproutedProp = task.sproutedPropId
              ? homeIsland.props.find((p) => p.id === task.sproutedPropId)
              : undefined;
            const propLabel = sproutedProp
              ? PROP_META[sproutedProp.kind]?.label ?? 'Island Landmark'
              : 'Island Landmark';

            return (
              <div
                key={task.id}
                className={`group rounded-2xl p-2.5 transition border ${
                  isCelebrating
                    ? 'bg-amber-500/20 border-amber-300/50 shadow-[0_0_22px_rgba(245,158,11,0.25)]'
                    : isPinned
                      ? 'bg-amber-500/10 border-amber-400/30'
                      : 'bg-white/[0.04] border-white/8 hover:border-white/16'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <button
                    type="button"
                    onClick={() => handleToggle(task)}
                    aria-label={
                      task.completed
                        ? `Mark "${task.title}" incomplete`
                        : `Complete "${task.title}" and sprout landmark`
                    }
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-lg border transition ${
                      task.completed
                        ? 'bg-emerald-500 border-emerald-400 text-slate-950 scale-105'
                        : 'border-white/25 bg-slate-900/60 hover:border-amber-300'
                    }`}
                  >
                    {task.completed && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                  </button>

                  <div className="min-w-0 flex-1">
                    <p
                      className={`text-xs leading-snug transition ${
                        task.completed
                          ? 'text-stone-400 line-through'
                          : 'text-stone-100 font-medium'
                      }`}
                    >
                      {task.title}
                    </p>

                    {/* Sprouted Landmark Interactive Badge */}
                    {task.completed && task.sproutedPropId && (
                      <div className="mt-1.5 flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onHighlightLandmark(task.sproutedPropId!)}
                          className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/20 px-2.5 py-0.5 text-[11px] font-medium text-amber-200 border border-amber-400/35 hover:bg-amber-500/30 transition"
                          title="Click to chime & celebrate this landmark on your Home Island!"
                        >
                          {sproutedProp ? (
                            <PropKindIcon
                              kind={sproutedProp.kind}
                              className="h-3 w-3 text-amber-300"
                            />
                          ) : (
                            <Sparkles className="h-3 w-3 text-amber-300" />
                          )}
                          <span>Sprouted {propLabel}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Pin Active Intention & Delete Actions */}
                  <div className="flex shrink-0 items-center gap-1">
                    {!task.completed && (
                      <button
                        type="button"
                        onClick={() =>
                          onSetActiveTask(isPinned ? null : task.id)
                        }
                        title={
                          isPinned
                            ? 'Pinned to Focus Dock'
                            : 'Pin as active focus task'
                        }
                        aria-label={
                          isPinned
                            ? 'Unpin focus task'
                            : 'Pin as active focus task'
                        }
                        className={`rounded-lg p-1 transition ${
                          isPinned
                            ? 'bg-amber-500/25 text-amber-200'
                            : 'text-stone-400 opacity-70 hover:opacity-100 hover:bg-white/10 hover:text-stone-200'
                        }`}
                      >
                        <Pin className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onDeleteTask(task.id)}
                      title="Remove task"
                      aria-label={`Delete task "${task.title}"`}
                      className="rounded-lg p-1 text-stone-500 opacity-60 hover:opacity-100 hover:bg-rose-500/20 hover:text-rose-200 transition"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
