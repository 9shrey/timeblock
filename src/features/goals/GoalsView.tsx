import { useMemo, useState } from "react";
import { Archive, ArrowRightToLine, GripVertical, Pencil, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { carryableCount } from "@/domain/goals/checklist";
import { effectiveTarget } from "@/domain/goals/targets";
import { addDays, formatDateLong, weekDays } from "@/domain/time/localDate";
import type { GoalStats } from "@/domain/stats/stats";
import type { Goal } from "@/domain/types";
import { carryOverItems, reorderGoals } from "@/state/goalCommands";
import { checklistList, goalList, statsFor, targetList, weekOf } from "@/state/selectors";
import { useStore } from "@/state/store";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { statInfo, statOf } from "@/domain/game/stats";
import { STAT_ICONS } from "@/features/quests/parts";
import { useDragReorder } from "./useDragReorder";
import { Checklist } from "./Checklist";
import { GoalDialog } from "./GoalDialog";
import { QuickStart } from "./QuickStart";
import { progressText, StatusChip, unconfirmedText } from "./GoalProgress";
import { dailyPaceHint, TargetInput } from "./TargetInput";

function GoalRow({
  goal,
  stats,
  weekStart,
  onEdit,
  dragHandleProps,
  dropZoneProps,
  dragOver,
}: {
  goal: Goal;
  stats: GoalStats | undefined;
  weekStart: string;
  onEdit: () => void;
  dragHandleProps: React.HTMLAttributes<HTMLButtonElement>;
  dropZoneProps: React.HTMLAttributes<HTMLElement>;
  dragOver: boolean;
}) {
  const data = useStore((s) => s.data);
  const rows = targetList(data.weekTargets);
  const target = effectiveTarget(rows, goal.id, weekStart);
  const previous = effectiveTarget(rows, goal.id, addDays(weekStart, -7));
  const items = checklistList(data.checklistItems).filter((c) => c.goalId === goal.id && c.weekStart === weekStart);
  const hint = goal.kind === "min" ? dailyPaceHint(target.minutes, goal.activeDays) : null;
  return (
    <section
      className={cn("group/goal border-b py-4 last:border-b-0", dragOver && "rounded-md bg-accent/50")}
      aria-label={goal.name}
      {...dropZoneProps}
    >
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          aria-label={`Reorder ${goal.name}`}
          className="-ml-6 cursor-grab text-muted-foreground/50 opacity-0 group-hover/goal:opacity-100 hover:text-muted-foreground focus-visible:opacity-100"
          {...dragHandleProps}
        >
          <GripVertical className="size-4" />
        </button>
        <button type="button" onClick={onEdit} className="flex items-center gap-2 font-medium hover:underline">
          <span className="size-3 rounded-full" style={{ background: goal.color }} />
          {goal.name}
          <Pencil className="size-3 text-muted-foreground" />
        </button>
        {stats && stats.status !== "no_target" && <StatusChip status={stats.status} />}
        {goal.kind === "min" && <StatTag goal={goal} />}
        <div className="flex-1" />
        <span className="text-sm text-muted-foreground" title={goal.kind === "min" ? "At least" : "At most"}>
          {goal.kind === "min" ? "at least" : "at most"}
        </span>
        <TargetInput
          key={`${weekStart}:${target.minutes}:${target.fromWeek}`}
          goalId={goal.id}
          weekStart={weekStart}
          minutes={target.minutes}
          fromWeek={target.fromWeek}
          previous={previous}
        />
      </div>
      {stats && (
        <p className="mt-1.5 text-xs text-muted-foreground">
          {progressText(stats)}
          {unconfirmedText(stats) && ` · ${unconfirmedText(stats)}`}
          {hint && ` · ${hint}`}
        </p>
      )}
      <div className="mt-2 -ml-1">
        <Checklist goalId={goal.id} weekStart={weekStart} items={items} />
      </div>
    </section>
  );
}

/** Which stat the goal levels on the Quests page. */
function StatTag({ goal }: { goal: Goal }) {
  const stat = statInfo(statOf(goal));
  const Icon = STAT_ICONS[stat.id];
  return (
    <span className="flex items-center gap-1 text-xs text-muted-foreground" title={`Time on ${goal.name} levels up ${stat.name}`}>
      <Icon className="size-3.5" aria-hidden />
      {stat.name}
    </span>
  );
}

export function GoalsView() {
  const cursor = useStore((s) => s.cursor);
  const settings = useStore((s) => s.settings);
  const data = useStore((s) => s.data);
  const now = useStore((s) => s.now);
  const { weekStart } = weekOf(cursor, settings);
  const prevWeek = addDays(weekStart, -7);
  const [dialog, setDialog] = useState<{ goal: Goal | null } | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const goals = goalList(data.goals);
  const active = goals.filter((g) => !g.archivedOn || g.archivedOn > weekStart);
  const archived = goals.filter((g) => g.archivedOn && g.archivedOn <= weekStart);
  const carryable = carryableCount(checklistList(data.checklistItems), prevWeek, weekStart);
  const stats = useMemo(() => statsFor(data, weekDays(weekStart), weekStart, now), [data, weekStart, now]);
  const byGoal = new Map(stats.goals.map((g) => [g.goalId, g]));
  const activeIds = active.map((g) => g.id);
  const { dragHandleProps, dropZoneProps, isDragOver } = useDragReorder(activeIds, reorderGoals);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-2 px-8 pt-8 pb-16">
        <header className="mb-2 flex flex-wrap items-center gap-2">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight">Goals</h2>
            <p className="text-sm text-muted-foreground">A target you change applies from this week on.</p>
          </div>
          <div className="flex-1" />
          {carryable > 0 && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                const n = carryOverItems(prevWeek, weekStart);
                toast(`Carried over ${n} unfinished outcome${n === 1 ? "" : "s"}.`);
              }}
            >
              <ArrowRightToLine /> Carry over {carryable} unfinished
            </Button>
          )}
          <Button size="sm" onClick={() => setDialog({ goal: null })}>
            <Plus /> New goal
          </Button>
        </header>

        {goals.length === 0 && (
          <div className="mt-4">
            <QuickStart />
          </div>
        )}
        {goals.length > 0 && active.length === 0 && (
          <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
            No goals yet. Create one with a weekly target, outcomes, or both, then tag blocks with it (keys 1–9 on a selected block).
          </div>
        )}
        <div>
          {active.map((g) => (
            <GoalRow
              key={g.id}
              goal={g}
              stats={byGoal.get(g.id)}
              weekStart={weekStart}
              onEdit={() => setDialog({ goal: g })}
              dragHandleProps={dragHandleProps(g.id)}
              dropZoneProps={dropZoneProps(g.id)}
              dragOver={isDragOver(g.id)}
            />
          ))}
        </div>

        {archived.length > 0 && (
          <div>
            <Button variant="ghost" size="sm" onClick={() => setShowArchived((v) => !v)}>
              <Archive /> {showArchived ? "Hide" : "Show"} archived ({archived.length})
            </Button>
            {showArchived && (
              <ul className="mt-2 grid gap-1">
                {archived.map((g) => (
                  <li key={g.id} className="flex items-center gap-2 text-sm text-muted-foreground">
                    <span className="size-2.5 rounded-full" style={{ background: g.color }} />
                    {g.name} <span className="text-xs">(archived {formatDateLong(g.archivedOn!)})</span>
                    <Button variant="link" size="sm" onClick={() => setDialog({ goal: g })}>
                      Edit
                    </Button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
      <GoalDialog open={!!dialog} onOpenChange={(o) => !o && setDialog(null)} goal={dialog?.goal ?? null} weekStart={weekStart} />
    </div>
  );
}
