/**
 * What used to be the Review tab, folded into Stats: days still waiting to be confirmed, how
 * the week's plan held up, a note on the week, and the end-of-week moves (carry unfinished
 * outcomes, reschedule skipped blocks, set next week's targets).
 */
import { useMemo, useState } from "react";
import { ArrowRight, ArrowRightToLine, CalendarClock } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { carryableCount } from "@/domain/goals/checklist";
import type { Amounts } from "@/domain/stats/stats";
import { addDays, formatDayLabel, formatDuration, weekDays } from "@/domain/time/localDate";
import type { LocalDate } from "@/domain/types";
import { confirmRestOfDay, rescheduleSkippedTo } from "@/state/commands";
import { carryOverItems, setWeekNote } from "@/state/goalCommands";
import { allBlocks, checklistList, statsFor, weekOf } from "@/state/selectors";
import { sealHistory, useStore } from "@/state/store";

/** This week's days with planned blocks nobody confirmed or skipped yet (the nav badge). */
export function UnconfirmedDays() {
  const data = useStore((s) => s.data);
  const now = useStore((s) => s.now);
  const settings = useStore((s) => s.settings);
  const days = useMemo(() => {
    const { weekStart, days } = weekOf(now.day, settings);
    return statsFor(data, days, weekStart, now).uncorrectedDays;
  }, [data, now, settings]);
  if (days.length === 0) return null;
  return (
    <section aria-label="Unconfirmed days" className="flex flex-col gap-1.5 border-l-2 border-amber-500 pl-4">
      <p className="text-sm">
        {days.length === 1 ? "A day this week has" : `${days.length} days this week have`} planned blocks you haven't confirmed. They don't count until you do.
      </p>
      <ul className="grid gap-1">
        {days.map((d) => (
          <li key={d} className="flex items-center gap-2 text-sm">
            <span className="w-24 text-muted-foreground">{formatDayLabel(d)}</span>
            <Button size="xs" variant="outline" onClick={() => confirmRestOfDay(d)}>
              Confirm as planned
            </Button>
            <Button size="xs" variant="ghost" onClick={() => useStore.setState({ view: "day", cursor: d, selection: null })}>
              Open day
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PlanLine({ totals, finished }: { totals: Amounts; finished: boolean }) {
  if (totals.planned === 0) return null;
  const kept = Math.round(((totals.actual - totals.unplanned) / totals.planned) * 100);
  return (
    <p className="text-sm text-muted-foreground">
      You planned <b className="font-medium text-foreground tabular-nums">{formatDuration(totals.planned)}</b> and logged{" "}
      <b className="font-medium text-foreground tabular-nums">{formatDuration(totals.actual)}</b>
      {finished ? "" : " so far"}
      {totals.unplanned > 0 && (
        <>
          , <span className="tabular-nums">{formatDuration(totals.unplanned)}</span> of it unplanned
        </>
      )}
      .{totals.skipped > 0 && <> Skipped <span className="tabular-nums">{formatDuration(totals.skipped)}</span>.</>}
      {finished && kept > 0 && <> About {Math.min(100, kept)}% of the plan happened.</>}
    </p>
  );
}

/** Bound straight to the store (commits are synchronous), so undo and imports show up too. */
function Notes({ weekStart }: { weekStart: LocalDate }) {
  const text = useStore((s) => s.data.weekNotes[weekStart]?.text ?? "");
  return (
    <Textarea
      aria-label="Reflection"
      placeholder="What worked this week? What will you change next week?"
      className="min-h-24"
      value={text}
      onChange={(e) => setWeekNote(weekStart, e.target.value, `note:${weekStart}`)}
      onBlur={sealHistory}
    />
  );
}

function RescheduleSkipped({ weekStart, skipped }: { weekStart: LocalDate; skipped: number }) {
  const nextWeekDays = weekDays(addDays(weekStart, 7));
  const [toDay, setToDay] = useState<LocalDate>(nextWeekDays[0]!);
  if (skipped === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Button variant="outline" size="sm" onClick={() => rescheduleSkippedTo(weekStart, toDay)}>
        <CalendarClock /> Reschedule {skipped} skipped to
      </Button>
      <Select value={toDay} onValueChange={(v) => setToDay(v as LocalDate)}>
        <SelectTrigger size="sm" className="w-36" aria-label="Day to reschedule into">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {nextWeekDays.map((d) => (
            <SelectItem key={d} value={d}>
              {formatDayLabel(d)}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

export function WeekReview({ weekStart, totals }: { weekStart: LocalDate; totals: Amounts }) {
  const now = useStore((s) => s.now);
  const blocksById = useStore((s) => s.data.blocks);
  const checklistItems = useStore((s) => s.data.checklistItems);
  const nextWeek = addDays(weekStart, 7);
  const started = weekStart <= now.day;
  const skipped = useMemo(() => {
    const days = new Set(weekDays(weekStart));
    return allBlocks(blocksById).filter((b) => b.layer === "plan" && b.skipped && days.has(b.day)).length;
  }, [blocksById, weekStart]);
  const carryable = carryableCount(checklistList(checklistItems), weekStart, nextWeek);
  if (!started) return null;

  return (
    <section aria-labelledby="week-review-heading" className="flex flex-col gap-3">
      <h2 id="week-review-heading" className="text-sm font-medium text-muted-foreground">
        Wrap up the week
      </h2>
      <PlanLine totals={totals} finished={addDays(weekStart, 6) < now.day} />
      <Notes weekStart={weekStart} />
      <div className="flex flex-wrap items-center gap-2">
        {carryable > 0 && (
          <Button
            variant="outline"
            size="sm"
            onClick={() => {
              const n = carryOverItems(weekStart, nextWeek);
              toast(`Carried ${n} unfinished outcome${n === 1 ? "" : "s"} to next week.`);
            }}
          >
            <ArrowRightToLine /> Carry {carryable} unfinished to next week
          </Button>
        )}
        <Button variant="outline" size="sm" onClick={() => useStore.setState({ view: "goals", cursor: nextWeek })}>
          Set next week's targets <ArrowRight />
        </Button>
      </div>
      <RescheduleSkipped weekStart={weekStart} skipped={skipped} />
    </section>
  );
}
