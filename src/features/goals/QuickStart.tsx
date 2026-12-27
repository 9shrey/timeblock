/**
 * The first screen of an empty app: tick what you want more time for, adjust the hours, done.
 * Colours, active days and stats get sensible defaults and can be changed later per goal.
 */
import { useId, useState } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { nextColor } from "@/domain/goals/palette";
import { STARTER_GOALS } from "@/domain/goals/presets";
import { ALL_DAYS } from "@/domain/goals/progress";
import { formatDuration } from "@/domain/time/localDate";
import { cn } from "@/lib/utils";
import { createGoals, type GoalInput } from "@/state/goalCommands";
import { weekOf } from "@/state/selectors";
import { useStore } from "@/state/store";

const STEP = 60;
const MIN = 60;
const MAX = 60 * 60;
/** Weekly time for a goal typed in by hand. */
const OWN_MINUTES = 180;

interface Row {
  name: string;
  minutes: number;
  picked: boolean;
}

function HoursStepper({ row, onChange }: { row: Row; onChange: (minutes: number) => void }) {
  return (
    <div className="flex items-center gap-1" role="group" aria-label={`Hours a week for ${row.name}`}>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Less" disabled={row.minutes <= MIN} onClick={() => onChange(row.minutes - STEP)}>
        <Minus />
      </Button>
      <span className="w-20 text-center text-sm tabular-nums">{formatDuration(row.minutes)} a week</span>
      <Button type="button" variant="ghost" size="icon-sm" aria-label="More" disabled={row.minutes >= MAX} onClick={() => onChange(row.minutes + STEP)}>
        <Plus />
      </Button>
    </div>
  );
}

export function QuickStart() {
  const id = useId();
  const [rows, setRows] = useState<Row[]>(() => STARTER_GOALS.map((g) => ({ ...g, picked: false })));
  const [own, setOwn] = useState("");
  const picked = rows.filter((r) => r.picked);

  const patch = (i: number, change: Partial<Row>) => setRows((all) => all.map((r, j) => (j === i ? { ...r, ...change } : r)));

  /** The rows with the typed goal added, or ticked if it is in the list already. */
  const withOwn = (): Row[] => {
    const name = own.trim();
    if (!name) return rows;
    const same = rows.findIndex((r) => r.name.toLowerCase() === name.toLowerCase());
    return same >= 0 ? rows.map((r, i) => (i === same ? { ...r, picked: true } : r)) : [...rows, { name, minutes: OWN_MINUTES, picked: true }];
  };

  const start = () => {
    const { now, settings } = useStore.getState();
    const inputs: GoalInput[] = [];
    for (const r of withOwn().filter((x) => x.picked)) {
      inputs.push({ name: r.name, color: nextColor(inputs.map((x) => x.color)), kind: "min", activeDays: ALL_DAYS, targetMinutes: r.minutes });
    }
    if (inputs.length > 0) createGoals(inputs, weekOf(now.day, settings).weekStart);
  };

  const count = picked.length + (own.trim() && withOwn().length > rows.length ? 1 : 0);

  return (
    <section aria-labelledby={`${id}-heading`}>
      <h2 id={`${id}-heading`} className="text-xl font-semibold tracking-tight">
        What do you want more time for?
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">Tick a few. Each day you get small quests that add up to the week.</p>
      <ul className="mt-5">
        {rows.map((r, i) => (
          <li key={r.name} className="flex min-h-10 items-center gap-3">
            <Checkbox id={`${id}-${i}`} checked={r.picked} onCheckedChange={(on) => patch(i, { picked: on === true })} />
            <label htmlFor={`${id}-${i}`} className={cn("flex-1 cursor-pointer truncate py-2", !r.picked && "text-muted-foreground")}>
              {r.name}
            </label>
            {r.picked && <HoursStepper row={r} onChange={(minutes) => patch(i, { minutes })} />}
          </li>
        ))}
        <li className="flex min-h-10 items-center gap-3">
          <Plus className="size-4 text-muted-foreground" aria-hidden />
          <Input
            aria-label="Something else"
            placeholder="Something else"
            className="h-8 max-w-60 border-transparent bg-transparent px-0 shadow-none focus-visible:border-transparent focus-visible:ring-0 md:text-base dark:bg-transparent"
            maxLength={80}
            value={own}
            onChange={(e) => setOwn(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter" || !own.trim()) return;
              setRows(withOwn());
              setOwn("");
            }}
          />
        </li>
      </ul>
      <Button className="mt-4" disabled={count === 0} onClick={start}>
        {count > 1 ? `Start with ${count} goals` : "Start"}
      </Button>
    </section>
  );
}
