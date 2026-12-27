/**
 * The year at a glance: each month a line of quiet day numbers, and a day worth remembering
 * shows its words in place. Click a past day to write its line; or type one in the entry line,
 * date first ("14 mar moved into the new flat"). Arrow keys move between days without moving
 * the calendar's cursor, which would load weeks and write routines for every day passed.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { Download, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { countInYear, readEntry, type Entry } from "@/domain/highlights";
import { addDays, addMonths, dayOfWeek, formatYMD, MONTH_LONG, parseLocalDate } from "@/domain/time/localDate";
import type { Goal, Highlight, LocalDate } from "@/domain/types";
import { cn } from "@/lib/utils";
import { exportHighlightsText } from "@/state/dataCommands";
import { setHighlight } from "@/state/highlightCommands";
import { useStore } from "@/state/store";
import { DayPopover } from "./DayPopover";
import { longDay, shortDay } from "./format";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

const DAY = "min-h-6 min-w-6 rounded-sm pl-[5px] text-left text-sm leading-6 text-muted-foreground outline-none";
const LIVE =
  "hover:bg-accent hover:text-foreground focus-visible:text-foreground focus-visible:inset-ring-2 focus-visible:inset-ring-foreground aria-expanded:bg-accent aria-expanded:text-foreground";
const WORDS = "max-w-full pr-[5px] wrap-anywhere";
const TODAY = "rounded-full bg-primary px-[5px] py-0.5 font-semibold text-primary-foreground";
const RING = "inset-ring-2 inset-ring-foreground text-foreground";

const daysIn = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();


function heading(count: number, year: number, nowYear: number): string {
  if (year > nowYear) return `${year} hasn't happened yet`;
  if (count === 0) return `What was worth remembering in ${year}?`;
  const days = `${count} ${count === 1 ? "day" : "days"} worth remembering`;
  return year === nowYear ? `${days} so far` : `${days} in ${year}`;
}

/** What the entry line says about what was typed, and whether it is a warning. */
function slotFor(entry: Entry, year: number, empty: boolean, confirming: boolean): { text: string; warn: boolean } {
  switch (entry.kind) {
    case "empty":
      return { text: empty ? "A rough date is fine" : "", warn: false };
    case "no-date":
      return { text: "Start with a date", warn: false };
    case "month":
      return { text: `Enter jumps to ${MONTH_LONG[entry.month - 1]}`, warn: false };
    case "future":
      return { text: `${shortDay(entry.day, year)} is still to come`, warn: true };
    case "no-text":
      return { text: shortDay(entry.day, year), warn: false };
    case "ready":
      if (entry.replaces) {
        const { m, d } = parseLocalDate(entry.day);
        return { text: confirming ? "Enter again to replace" : `Replaces ${d} ${MON[m - 1]}'s line`, warn: true };
      }
      return { text: shortDay(entry.day, year), warn: false };
  }
}

/** The last day of `year` that can be clicked: today, or 31 December of a past year. Null for a year still to come. */
function lastLive(year: number, today: LocalDate): LocalDate | null {
  const end = formatYMD({ y: year, m: 12, d: 31 });
  if (end <= today) return end;
  return parseLocalDate(today).y === year ? today : null;
}

function EntryLine({
  year,
  today,
  highlights,
  empty,
  onRing,
  onJump,
}: {
  year: number;
  today: LocalDate;
  highlights: Readonly<Record<LocalDate, Highlight>>;
  empty: boolean;
  onRing: (day: LocalDate | null) => void;
  onJump: (month: number) => void;
}) {
  const [text, setText] = useState("");
  const [confirming, setConfirming] = useState<LocalDate | null>(null);
  const entry = readEntry(text, today, year, highlights);
  const ringDay = entry.kind === "ready" || entry.kind === "no-text" ? entry.day : null;
  const slot = slotFor(entry, year, empty, entry.kind === "ready" && confirming === entry.day);

  useEffect(() => onRing(ringDay), [ringDay, onRing]);

  const submit = () => {
    if (entry.kind === "month") {
      setText("");
      onJump(entry.month);
      return;
    }
    if (entry.kind !== "ready") return;
    if (entry.replaces && confirming !== entry.day) {
      setConfirming(entry.day);
      return;
    }
    setHighlight(entry.day, entry.text, null);
    if (parseLocalDate(entry.day).y !== year) toast(`Added to ${longDay(entry.day, year)}`);
    setText("");
    setConfirming(null);
  };

  return (
    <form
      className="sticky top-0 z-10 mt-1 grid grid-cols-[2.5rem_minmax(0,1fr)] items-center bg-background py-2"
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      <Plus className="size-4 text-muted-foreground" aria-hidden />
      <div className="relative -ml-1.5 max-w-2xl">
        <input
          aria-label="Add a day"
          placeholder='Add a day, like "14 mar moved into the new flat"'
          value={text}
          maxLength={260}
          onChange={(e) => {
            setText(e.target.value);
            setConfirming(null);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape" && text) {
              e.stopPropagation();
              setText("");
              setConfirming(null);
            }
          }}
          className="h-8 w-full rounded-lg border border-transparent bg-transparent pr-44 pl-2.5 text-sm outline-none placeholder:text-muted-foreground hover:bg-accent focus-visible:border-ring focus-visible:bg-background focus-visible:ring-3 focus-visible:ring-ring/50 dark:focus-visible:bg-input/30"
        />
        <output
          aria-live="polite"
          className={cn(
            "pointer-events-none absolute inset-y-0 right-2.5 flex max-w-42 items-center truncate text-xs",
            slot.warn ? "text-amber-700 dark:text-amber-400" : "text-muted-foreground",
          )}
        >
          {slot.text}
        </output>
      </div>
    </form>
  );
}

interface DayProps {
  day: LocalDate;
  d: number;
  highlight: Highlight | undefined;
  goal: Goal | undefined;
  today: boolean;
  future: boolean;
  weekEnd: boolean;
  ring: boolean;
  open: boolean;
  tabbable: boolean;
  onOpen: (day: LocalDate, el: HTMLElement) => void;
}

function Day({ day, d, highlight, goal, today, future, weekEnd, ring, open, tabbable, onOpen }: DayProps) {
  const text = highlight?.text;
  const gap = text ? (weekEnd ? "mr-3 xl:mr-4.5" : "mr-1.5") : weekEnd ? "mr-1.5 xl:mr-3" : "";
  const num = <span className={cn("text-xs leading-none tabular-nums", today && TODAY, today && (text ? "-ml-[5px]" : "-mx-[5px]"))}>{d}</span>;
  if (future) {
    return (
      <span role="gridcell" aria-disabled="true" aria-label={longDay(day, 0)} className={cn(DAY, gap, "text-muted-foreground/45", ring && RING)}>
        <span className="text-xs leading-none tabular-nums">{d}</span>
      </span>
    );
  }
  return (
    <button
      type="button"
      role="gridcell"
      data-day={day}
      tabIndex={tabbable ? 0 : -1}
      title={longDay(day, parseLocalDate(day).y)}
      aria-label={`${longDay(day, 0)}${text ? `: ${text}` : ""}`}
      aria-haspopup="dialog"
      aria-expanded={open}
      onClick={(e) => onOpen(day, e.currentTarget)}
      className={cn(DAY, LIVE, gap, text && WORDS, ring && RING)}
    >
      {num}
      {text && goal && <span aria-hidden className="ml-1.5 inline-block size-1.5 -translate-y-px rounded-full align-middle" style={{ background: goal.color }} />}
      {text && (
        <span dir="auto" className="ml-1.5 leading-tight text-foreground">
          {text}
        </span>
      )}
    </button>
  );
}

/** Where an arrow key goes from `day`, kept between 1 January and `last`. */
function step(day: LocalDate, key: string, last: LocalDate): LocalDate | null {
  const { y, m } = parseLocalDate(day);
  const first = formatYMD({ y, m: 1, d: 1 });
  let next: LocalDate;
  switch (key) {
    case "ArrowLeft":
      next = addDays(day, -1);
      break;
    case "ArrowRight":
      next = addDays(day, 1);
      break;
    case "ArrowUp":
      next = addMonths(day, -1);
      break;
    case "ArrowDown":
      next = addMonths(day, 1);
      break;
    case "Home":
      next = formatYMD({ y, m, d: 1 });
      break;
    case "End":
      next = formatYMD({ y, m, d: daysIn(y, m) });
      break;
    default:
      return null;
  }
  return next < first ? first : next > last ? last : next;
}

export function YearView() {
  const cursor = useStore((s) => s.cursor);
  const today = useStore((s) => s.now.day);
  const highlights = useStore((s) => s.data.highlights);
  const goals = useStore((s) => s.data.goals);
  const weekStartDay = useStore((s) => s.settings.weekStartDay);
  const year = parseLocalDate(cursor).y;
  const nowYear = parseLocalDate(today).y;
  const count = useMemo(() => countInYear(highlights, year), [highlights, year]);
  const last = lastLive(year, today);
  const weekEndDow = (weekStartDay + 6) % 7;

  const [open, setOpen] = useState<{ day: LocalDate; el: HTMLElement } | null>(null);
  const [ring, setRing] = useState<LocalDate | null>(null);
  const [focusDay, setFocusDay] = useState<LocalDate | null>(null);
  /**
   * The day keyboard moves put focus on. Browsers don't always show focus that a script moved
   * (WebKit doesn't after Enter in the entry line), so the grid rings it itself.
   */
  const [kbdDay, setKbdDay] = useState<LocalDate | null>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // A new year starts with nothing open, focus on its latest day.
  const [shownYear, setShownYear] = useState(year);
  if (shownYear !== year) {
    setShownYear(year);
    setOpen(null);
    setFocusDay(null);
    setKbdDay(null);
  }
  const tabbable = focusDay && last && focusDay <= last && focusDay.startsWith(`${year}-`) ? focusDay : last;

  const find = (day: LocalDate) => gridRef.current?.querySelector<HTMLElement>(`[data-day="${day}"]`) ?? null;

  // The ringed day, else the cursor's (a palette search lands there), in view without jumping when it already is.
  useEffect(() => {
    const target = (ring && find(ring)) || gridRef.current?.querySelector<HTMLElement>(`[data-day="${cursor}"]`);
    target?.scrollIntoView?.({ block: "nearest" });
  }, [ring, cursor]);

  /** Scrolls a month into view and puts focus on its first day that has happened. */
  const jump = (month: number) => {
    gridRef.current?.querySelector<HTMLElement>(`[data-month="${month}"]`)?.scrollIntoView?.({ block: "center" });
    const first = formatYMD({ y: year, m: month, d: 1 });
    const el = find(first);
    if (el) {
      setFocusDay(first);
      el.focus({ preventScroll: true });
      setKbdDay(first);
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    const from = (e.target as HTMLElement).closest<HTMLElement>("[data-day]")?.dataset.day;
    if (!from || !last || e.altKey || e.ctrlKey || e.metaKey) return;
    const next = step(from, e.key, last);
    if (!next) return;
    e.preventDefault();
    setFocusDay(next);
    setKbdDay(next);
    find(next)?.focus();
  };

  return (
    <div ref={scrollRef} className="h-full overflow-y-auto">
      <section className="mx-auto max-w-[76rem] px-8 pt-6 pb-8">
        <div className="flex items-baseline gap-4">
          <h2 className="mr-auto text-2xl font-semibold tracking-tight">{heading(count, year, nowYear)}</h2>
          {count > 0 && (
            <Button variant="ghost" size="sm" className="text-muted-foreground" onClick={() => void exportHighlightsText(year)}>
              <Download /> Export as text
            </Button>
          )}
        </div>
        <EntryLine year={year} today={today} highlights={highlights} empty={count === 0} onRing={setRing} onJump={jump} />
        <div
          ref={gridRef}
          role="grid"
          aria-label={`Highlights of ${year}`}
          className="mt-1 grid gap-y-2.5"
          onKeyDown={onKeyDown}
          onPointerDown={() => setKbdDay(null)}
          onBlur={(e) => {
            if (!(e.relatedTarget instanceof Node && e.currentTarget.contains(e.relatedTarget))) setKbdDay(null);
          }}
        >
          {MON.map((mon, i) => {
            const m = i + 1;
            const n = daysIn(year, m);
            const monthFuture = formatYMD({ y: year, m, d: 1 }) > today;
            return (
              <div key={mon} role="row" data-month={m} className="grid scroll-mt-14 grid-cols-[2.5rem_minmax(0,1fr)]">
                <span role="rowheader" aria-label={MONTH_LONG[i]} className={cn("text-sm leading-6 font-medium", monthFuture && "text-muted-foreground/45")}>
                  {mon}
                </span>
                <div role="presentation" className="flex flex-wrap items-baseline">
                  {Array.from({ length: n }, (_, j) => {
                    const d = j + 1;
                    const day = formatYMD({ y: year, m, d });
                    const h = highlights[day];
                    return (
                      <Day
                        key={day}
                        day={day}
                        d={d}
                        highlight={h}
                        goal={h?.goalId ? goals[h.goalId] : undefined}
                        today={day === today}
                        future={day > today}
                        weekEnd={dayOfWeek(day) === weekEndDow && d < n}
                        ring={ring === day || kbdDay === day}
                        open={open?.day === day}
                        tabbable={tabbable === day}
                        onOpen={(dd, el) => {
                          setFocusDay(dd);
                          setOpen((o) => (o?.day === dd ? o : { day: dd, el }));
                        }}
                      />
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>
      </section>
      {open && (
        <DayPopover
          key={open.day}
          day={open.day}
          anchor={open.el}
          year={nowYear}
          onClose={() => {
            const closing = open.day;
            setOpen((o) => (o?.day === closing ? null : o));
            find(closing)?.focus();
          }}
        />
      )}
    </div>
  );
}
