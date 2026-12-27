import { useState } from "react";
import { Check, ChevronRight } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { nextColor, PALETTE } from "@/domain/goals/palette";
import { ALL_DAYS } from "@/domain/goals/progress";
import { effectiveTarget } from "@/domain/goals/targets";
import { formatHours, weekNumber } from "@/domain/time/localDate";
import { guessStat, STATS, statInfo } from "@/domain/game/stats";
import type { Goal, GoalKind, LocalDate, StatId } from "@/domain/types";
import { STAT_ICONS } from "@/features/quests/parts";
import { createGoal, deleteGoal, editGoal, setTarget } from "@/state/goalCommands";
import { goalList, targetList, weekOf } from "@/state/selectors";
import { useStore } from "@/state/store";
import { cn } from "@/lib/utils";
import { radioArrows } from "@/lib/radioArrows";
import { dailyPaceHint, parseTargetInput } from "./TargetInput";
import { WeekdayPicker } from "./WeekdayPicker";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Goal to edit; null creates a new one. */
  goal: Goal | null;
  weekStart: LocalDate;
}

function Form({ goal, weekStart, onDone }: { goal: Goal | null; weekStart: LocalDate; onDone: () => void }) {
  const goals = useStore((s) => goalList(s.data.goals));
  const settings = useStore((s) => s.settings);
  const today = useStore((s) => s.now.day);
  const rows = useStore((s) => targetList(s.data.weekTargets));
  // A new goal starts this week; an edited target applies from the week being viewed.
  const targetWeek = goal ? weekStart : weekOf(today, settings).weekStart;
  const current = goal ? effectiveTarget(rows, goal.id, targetWeek).minutes : null;
  const initialTarget = current === null ? "" : formatHours(current);

  const [name, setName] = useState(goal?.name ?? "");
  const [color, setColor] = useState(goal?.color ?? nextColor(goals.map((g) => g.color)));
  const [kind, setKind] = useState<GoalKind>(goal?.kind ?? "min");
  const [activeDays, setActiveDays] = useState(goal?.activeDays ?? ALL_DAYS);
  const [stat, setStat] = useState<StatId | null>(goal?.stat ?? null);
  const shownStat = stat ?? guessStat(name);
  const [target, setTargetText] = useState(initialTarget);
  const parsed = target.trim() === "" ? null : parseTargetInput(target);
  const targetInvalid = parsed === undefined;
  const validName = name.trim().length >= 1 && name.trim().length <= 80;
  const valid = validName && !targetInvalid && activeDays !== 0;
  const hint = parsed === undefined ? null : dailyPaceHint(parsed, activeDays);

  const save = () => {
    if (!valid || parsed === undefined) return;
    if (goal) {
      editGoal(goal, { name, color, kind, activeDays, stat });
      if (target.trim() !== initialTarget) setTarget(goal.id, targetWeek, parsed);
    } else if (createGoal({ name, color, kind, activeDays, stat, targetMinutes: parsed }, targetWeek) === null) {
      return;
    }
    onDone();
  };

  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        save();
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="goal-name">Name</Label>
        <Input id="goal-name" autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="e.g. Thesis" />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="goal-target">{kind === "min" ? "Hours a week" : "At most, hours a week"}</Label>
        <div className="flex items-center gap-2">
          <Input
            id="goal-target"
            aria-invalid={targetInvalid}
            className="w-20 text-right tabular-nums"
            placeholder="none"
            value={target}
            onChange={(e) => setTargetText(e.target.value)}
          />
          <p className={cn("min-w-0 text-xs", targetInvalid ? "text-destructive" : "text-muted-foreground")}>
            {targetInvalid
              ? "Type hours like 15, 7.5, 1h30 or 90m."
              : target.trim() === ""
                ? "No target: the goal is judged by its outcomes."
                : kind === "min"
                  ? (hint ?? "Only logged time counts.")
                  : "Planned time warns you before you go over."}
          </p>
        </div>
      </div>
      <div className="grid gap-1.5">
        <Label id="goal-color-label">Color</Label>
        <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-labelledby="goal-color-label" onKeyDown={radioArrows}>
          {PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={c === color}
              aria-label={c}
              tabIndex={c === color ? 0 : -1}
              className={cn(
                "flex size-7 items-center justify-center rounded-full ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:outline-none",
                c === color && "ring-2 ring-ring",
              )}
              style={{ background: c }}
              onClick={() => setColor(c)}
            >
              {c === color && <Check className="size-4 text-white" />}
            </button>
          ))}
        </div>
      </div>
      <details className="group" open={goal?.kind === "max" || undefined}>
        <summary className="flex cursor-pointer list-none items-center gap-1 text-sm text-muted-foreground select-none hover:text-foreground [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-4 transition-transform group-open:rotate-90" aria-hidden />
          More options
          <span className="truncate text-xs">
            {" "}
            · {kind === "min" ? "at least" : "at most"}
            {kind === "min" && `, ${statInfo(shownStat).name.toLowerCase()}`}
          </span>
        </summary>
        <div className="mt-3 grid gap-4">
          <div className="grid gap-1.5">
            <Label id="goal-kind-label">Kind of target</Label>
            <ToggleGroup type="single" variant="outline" value={kind} onValueChange={(v) => v && setKind(v as GoalKind)} aria-labelledby="goal-kind-label">
              <ToggleGroupItem value="min" className="px-3">
                At least
              </ToggleGroupItem>
              <ToggleGroupItem value="max" className="px-3">
                At most
              </ToggleGroupItem>
            </ToggleGroup>
          </div>
          {kind === "min" && (
            <div className="grid gap-1.5">
              <Label>Spread over</Label>
              <WeekdayPicker value={activeDays} onChange={setActiveDays} weekStartDay={settings.weekStartDay} label="Days this goal is worked on" />
              <p className={cn("text-xs", activeDays === 0 ? "text-destructive" : "text-muted-foreground")}>
                {activeDays === 0 ? "Pick at least one day." : "Pace is measured over these days, so a weekday goal isn't behind on Saturday."}
              </p>
            </div>
          )}
          {kind === "min" && (
            <div className="grid gap-1.5">
              <Label id="goal-stat-label">Levels up</Label>
              <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-labelledby="goal-stat-label" onKeyDown={radioArrows}>
                {STATS.map((s) => {
                  const Icon = STAT_ICONS[s.id];
                  const on = s.id === shownStat;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      role="radio"
                      aria-checked={on}
                      tabIndex={on ? 0 : -1}
                      onClick={() => setStat(s.id)}
                      className={cn(
                        "flex items-center gap-2 rounded-md border px-2.5 py-1.5 text-sm transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
                        on && "border-foreground bg-accent font-medium",
                      )}
                    >
                      <Icon className="size-4 text-muted-foreground" aria-hidden />
                      {s.name}
                    </button>
                  );
                })}
              </div>
              <p className="text-xs text-muted-foreground">
                {stat === null
                  ? `Guessed from the name (${statInfo(shownStat).hint.toLowerCase()}). Pick another to change it.`
                  : `${statInfo(stat).hint}. Time on this goal earns XP for this stat on the Quests page.`}
              </p>
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            {goal
              ? `Target changes apply from week ${weekNumber(targetWeek)} on; earlier weeks keep theirs. Outcomes are added on the Goals page.`
              : "The target applies from this week on and carries forward until you change it. Add outcomes on the Goals page."}
          </p>
        </div>
      </details>
      {/* Stays in view when the folded options make the dialog scroll on a short window. */}
      <DialogFooter className="sticky -bottom-4 items-center bg-popover sm:justify-between">
        {goal ? <GoalDangerZone goal={goal} onDone={onDone} /> : <span />}
        <div className="flex gap-2">
          <Button type="button" variant="outline" onClick={onDone}>
            Cancel
          </Button>
          <Button type="submit" disabled={!valid}>
            {goal ? "Save" : "Create goal"}
          </Button>
        </div>
      </DialogFooter>
    </form>
  );
}

function GoalDangerZone({ goal, onDone }: { goal: Goal; onDone: () => void }) {
  const archived = !!goal.archivedOn;
  const settings = useStore((s) => s.settings);
  const today = useStore((s) => s.now.day);
  return (
    <div className="flex gap-1">
      <Button
        type="button"
        variant="ghost"
        size="sm"
        onClick={() => {
          editGoal(goal, { archivedOn: archived ? null : weekOf(today, settings).weekStart });
          onDone();
        }}
      >
        {archived ? "Unarchive" : "Archive"}
      </Button>
      <AlertDialog>
        <AlertDialogTrigger asChild>
          <Button type="button" variant="ghost" size="sm" className="text-destructive">
            Delete
          </Button>
        </AlertDialogTrigger>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete “{goal.name}”?</AlertDialogTitle>
            <AlertDialogDescription>
              Only goals that no block or outcome uses can be deleted. Goals with history can be archived instead, which keeps past weeks intact.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={async () => {
                if (await deleteGoal(goal)) onDone();
              }}
            >
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

export function GoalDialog({ open, onOpenChange, goal, weekStart }: Props) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{goal ? "Edit goal" : "New goal"}</DialogTitle>
          <DialogDescription>
            {goal
              ? "Archiving hides a goal from pickers from this week on; past weeks keep it."
              : "A weekly time target, a list of outcomes, or both."}
          </DialogDescription>
        </DialogHeader>
        {open && <Form key={goal?.id ?? "new"} goal={goal} weekStart={weekStart} onDone={() => onOpenChange(false)} />}
      </DialogContent>
    </Dialog>
  );
}
