import { ChevronLeft, ChevronRight, CopyPlus, Ellipsis, ListChecks, PanelRight, Redo2, Undo2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { radioArrows } from "@/lib/radioArrows";
import { periodRange, stepPeriod, type Period } from "@/domain/stats/periods";
import { addDays, addMonths, formatDateLong, formatDateRange, formatMonthLong, weekdayLong, weekNumber, weekStartOf } from "@/domain/time/localDate";
import { copyWeekPlan, redo, setSelectMode, undo } from "@/state/commands";
import type { LocalDate } from "@/domain/types";
import { isCalendarView, useStore, type CalendarView } from "@/state/store";
import { useUi } from "@/state/ui";
import { RunningTimer } from "./RunningTimer";
import { SyncIndicator } from "./SyncIndicator";

/** Step size for ‹ › in the current view: its day, week, month or year. */
export function stepCursor(direction: -1 | 1): void {
  const { view, cursor, statsPeriod } = useStore.getState();
  const next =
    view === "stats"
      ? stepPeriod(statsPeriod, cursor, direction)
      : view === "month" || view === "year"
        ? addMonths(cursor, direction * (view === "year" ? 12 : 1))
        : addDays(cursor, direction * (view === "day" ? 1 : 7));
  useStore.setState({ cursor: next, selection: null });
}

export function goToday(): void {
  useStore.setState((s) => ({ cursor: s.now.day, selection: null }));
}

function IconButton({ label, shortcut, onClick, disabled, children }: { label: string; shortcut?: string; onClick: () => void; disabled?: boolean; children: React.ReactNode }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={label} onClick={onClick} disabled={disabled}>
          {children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>
        {label}
        {shortcut && <kbd className="ml-2 opacity-70">{shortcut}</kbd>}
      </TooltipContent>
    </Tooltip>
  );
}

/** A row of mutually exclusive options that reads as one control (Day | Week | Month). */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: string; shortcut?: string }[]; onChange: (v: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex items-center rounded-lg bg-muted p-0.5" onKeyDown={radioArrows}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="radio"
          aria-label={o.label}
          aria-checked={value === o.value}
          tabIndex={value === o.value ? 0 : -1}
          title={o.shortcut ? `${o.label} (${o.shortcut})` : undefined}
          onClick={() => onChange(o.value)}
          className={cn(
            "rounded-md px-3 py-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            value === o.value && "bg-background text-foreground shadow-xs",
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

const CALENDAR_VIEWS: { value: CalendarView; label: string; shortcut: string }[] = [
  { value: "day", label: "Day", shortcut: "D" },
  { value: "week", label: "Week", shortcut: "W" },
  { value: "month", label: "Month", shortcut: "M" },
  { value: "year", label: "Year", shortcut: "Y" },
];

const PERIODS: { value: Period; label: string }[] = [
  { value: "week", label: "Week" },
  { value: "month", label: "Month" },
  { value: "year", label: "Year" },
  { value: "all", label: "All time" },
];

function Stepper({ unit }: { unit: string }) {
  const atToday = useStore((s) => s.cursor === s.now.day);
  return (
    <>
      <IconButton label={`Previous ${unit}`} shortcut="[" onClick={() => stepCursor(-1)}>
        <ChevronLeft />
      </IconButton>
      <Button variant={atToday ? "secondary" : "outline"} size="sm" onClick={goToday}>
        Today
      </Button>
      <IconButton label={`Next ${unit}`} shortcut="]" onClick={() => stepCursor(1)}>
        <ChevronRight />
      </IconButton>
    </>
  );
}

function Title({ children, sub }: { children: React.ReactNode; sub?: string }) {
  return (
    <h1 className="ml-2 truncate text-sm font-semibold">
      {children}
      {sub && <span className="ml-2 font-normal text-muted-foreground">{sub}</span>}
    </h1>
  );
}

/** Rarely used calendar actions, kept out of the way. */
function CalendarMenu({ view }: { view: CalendarView }) {
  const cursor = useStore((s) => s.cursor);
  const weekStartDay = useStore((s) => s.settings.weekStartDay);
  const budgetOpen = useStore((s) => s.budgetOpen);
  const selectMode = useUi((s) => s.selectMode);
  const weekStart = weekStartOf(cursor, weekStartDay);
  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label="More calendar actions">
              <Ellipsis />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>More</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-64">
        <DropdownMenuItem disabled={view === "month"} onSelect={() => setSelectMode(!selectMode)}>
          <ListChecks /> {selectMode ? "Stop selecting" : "Select blocks"}
          <DropdownMenuShortcut>X</DropdownMenuShortcut>
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => copyWeekPlan(addDays(weekStart, -7), weekStart)}>
          <CopyPlus /> Copy last week's plan here
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuCheckboxItem checked={budgetOpen} onCheckedChange={(on) => useStore.setState({ budgetOpen: on === true })}>
          <PanelRight /> Week budget panel
          <DropdownMenuShortcut>Ctrl+B</DropdownMenuShortcut>
        </DropdownMenuCheckboxItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** The day's line from the Year view, beside the date in the Day view. Opens the year on that day. */
function DayHighlight({ day }: { day: LocalDate }) {
  const text = useStore((s) => s.data.highlights[day]?.text);
  if (!text) return null;
  return (
    <button
      type="button"
      title={text}
      aria-label={`Highlight: ${text}. Open the year`}
      onClick={() => useStore.setState({ view: "year", cursor: day, selection: null })}
      className="ml-1 min-w-0 max-w-[22rem] truncate rounded-sm px-1 text-sm text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:outline-none"
    >
      {text}
    </button>
  );
}

function StatsTitle() {
  const period = useStore((s) => s.statsPeriod);
  const cursor = useStore((s) => s.cursor);
  const weekStartDay = useStore((s) => s.settings.weekStartDay);
  const r = periodRange(period, cursor, weekStartDay, null, cursor);
  if (period === "week") return <Title sub={`W${weekNumber(r.from)}`}>{formatDateRange(r.from, r.to)}</Title>;
  if (period === "month") return <Title>{formatMonthLong(cursor)}</Title>;
  if (period === "year") return <Title>{r.from.slice(0, 4)}</Title>;
  return <Title>All time</Title>;
}

export function TopBar() {
  const cursor = useStore((s) => s.cursor);
  const today = useStore((s) => s.now.day);
  const view = useStore((s) => s.view);
  const statsPeriod = useStore((s) => s.statsPeriod);
  const weekStartDay = useStore((s) => s.settings.weekStartDay);
  const canUndo = useStore((s) => s.history.undo.length > 0);
  const canRedo = useStore((s) => s.history.redo.length > 0);
  const weekStart = weekStartOf(cursor, weekStartDay);
  const week = weekNumber(weekStart);

  return (
    <header className="flex h-12 shrink-0 items-center gap-1 border-b px-3">
      {view === "quests" && <Title>{`${weekdayLong(today)}, ${formatDateLong(today)}`}</Title>}
      {view === "settings" && <Title>Settings</Title>}
      {view === "goals" && (
        <>
          <Stepper unit="week" />
          <Title sub={`W${week}`}>{formatDateRange(weekStart, addDays(weekStart, 6))}</Title>
        </>
      )}
      {isCalendarView(view) && (
        <>
          <Stepper unit={view} />
          <Title sub={view === "day" || view === "week" ? `W${week}` : undefined}>
            {view === "day"
              ? `${weekdayLong(cursor)}, ${formatDateLong(cursor)}`
              : view === "month"
                ? formatMonthLong(cursor)
                : view === "year"
                  ? cursor.slice(0, 4)
                  : formatDateRange(weekStart, addDays(weekStart, 6))}
          </Title>
          {view === "day" && <DayHighlight day={cursor} />}
          <div className="flex-1" />
          <Segmented label="Calendar view" value={view} options={CALENDAR_VIEWS} onChange={(v) => useStore.setState({ view: v, selection: null })} />
        </>
      )}
      {view === "stats" && (
        <>
          {statsPeriod === "all" ? <Title>All time</Title> : <Stepper unit={statsPeriod} />}
          {statsPeriod !== "all" && <StatsTitle />}
          <div className="flex-1" />
          <Segmented label="Stats period" value={statsPeriod} options={PERIODS} onChange={(p) => useStore.setState({ statsPeriod: p })} />
        </>
      )}
      <div className="flex-1" />
      <RunningTimer />
      <SyncIndicator />
      <IconButton label="Undo" shortcut="Ctrl+Z" onClick={undo} disabled={!canUndo}>
        <Undo2 />
      </IconButton>
      <IconButton label="Redo" shortcut="Ctrl+Shift+Z" onClick={redo} disabled={!canRedo}>
        <Redo2 />
      </IconButton>
      {isCalendarView(view) && view !== "year" && <CalendarMenu view={view} />}
    </header>
  );
}
