import { useState } from "react";
import { ArrowRight, CalendarDays, CheckCheck, Download, LayoutTemplate, Play, Sparkles, Target } from "lucide-react";
import { toast } from "sonner";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { readCommand, type TypedCommand } from "@/domain/command";
import { searchHighlights } from "@/domain/highlights";
import { formatDateLong, formatDayLabel, formatDuration } from "@/domain/time/localDate";
import { confirmRestOfDay, runningGoalId, setGoal, undo } from "@/state/commands";
import { logQuest, toggleQuestTimer } from "@/state/gameCommands";
import { exportJson } from "@/state/dataCommands";
import { useGoals, useTemplates } from "@/state/selectors";
import { isCalendarView, useStore, type View } from "@/state/store";
import { applyTemplateToDay, applyTemplateToWeek } from "@/state/templateCommands";
import { setCommandPaletteOpen, useUi } from "@/state/ui";
import { goToday } from "./TopBar";

const VIEWS: { view: View; label: string; key: string }[] = [
  { view: "quests", label: "Quests", key: "q" },
  { view: "day", label: "Calendar: day", key: "d" },
  { view: "week", label: "Calendar: week", key: "w" },
  { view: "month", label: "Calendar: month", key: "m" },
  { view: "year", label: "Calendar: year", key: "y" },
  { view: "goals", label: "Goals", key: "g" },
  { view: "stats", label: "Stats", key: "s" },
  { view: "settings", label: "Settings", key: "," },
];

/**
 * Ctrl+K command palette: switch view, go to today or a date, apply a template, confirm the
 * rest of the day, switch the selected block's goal, or export. Plain words work too: "gym 45"
 * logs 45 minutes on Gym, "start gym" starts a timer, "14 mar" goes to that day.
 * Built on cmdk, inside the shared Dialog.
 *
 * Filters itself (`shouldFilter={false}` on the Command root): the "Go to date" item only
 * exists once `search` parses as a date, and cmdk's own filter — which scores items via a
 * DOM-mutation-observed snapshot taken on mount — can miss an item that appears in the same
 * keystroke that makes it match, so it's simpler and more predictable to filter by hand.
 */
export function CommandPalette() {
  const open = useUi((s) => s.commandPaletteOpen);
  const cursor = useStore((s) => s.cursor);
  const view = useStore((s) => s.view);
  const templates = useTemplates();
  const goals = useGoals();
  const [search, setSearch] = useState("");
  const close = () => setCommandPaletteOpen(false);
  const selection = useStore((s) => s.selection);
  const sel = selection;
  const q = search.trim().toLowerCase();
  const matches = (label: string) => q === "" || label.toLowerCase().includes(q);
  const nowDay = useStore((s) => s.now.day);
  const typed = readCommand(search, goals.filter((g) => !g.archivedOn), nowDay);
  const allHighlights = useStore((s) => s.data.highlights);
  const highlightHits = q.length >= 2 ? searchHighlights(allHighlights, q) : [];

  const run = (fn: () => void) => {
    fn();
    close();
  };

  const matchingTemplates = templates.filter((t) => matches(t.name));
  const matchingGoals = goals.filter((g) => matches(g.name));
  const matchingViews = VIEWS.filter((v) => matches(`go to ${v.label}`) || matches(v.label));
  const showToday = matches("go to today");
  const showConfirm = (view === "day" || view === "week") && matches("confirm rest of day");
  const showExport = matches("export json");
  const showNoGoal = matches("no goal");
  const anyMatch =
    typed.length > 0 || highlightHits.length > 0 || showToday || matchingViews.length > 0 || showConfirm || matchingTemplates.length > 0 || (!!sel && (matchingGoals.length > 0 || showNoGoal)) || showExport;

  return (
    <CommandDialog
      open={open}
      onOpenChange={(o) => {
        setCommandPaletteOpen(o);
        if (!o) setSearch("");
      }}
      title="Command palette"
      description="Jump to a date, apply a template, or run a command."
      shouldFilter={false}
    >
      <CommandInput value={search} onValueChange={setSearch} placeholder='Search, or type "gym 45", "start gym" or "14 mar"' />
      <CommandList>
        {!anyMatch && <CommandEmpty>No matching command.</CommandEmpty>}
        {typed.length > 0 && (
          <CommandGroup heading="Do">
            {typed.map((c) => (
              <CommandItem key={commandKey(c)} value={commandKey(c)} onSelect={() => run(() => runTyped(c))}>
                {c.kind === "date" ? <CalendarDays /> : c.kind === "start" ? <Play /> : <span className="size-2.5 rounded-full" style={{ background: c.goal.color }} />}
                {commandLabel(c)}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {highlightHits.length > 0 && (
          <CommandGroup heading="Highlights">
            {highlightHits.map((h) => (
              <CommandItem key={h.day} value={`highlight:${h.day}`} onSelect={() => run(() => useStore.setState({ view: "year", cursor: h.day, selection: null }))}>
                <Sparkles />
                <span className="truncate">{h.text}</span>
                <span className="ml-auto shrink-0 text-xs text-muted-foreground tabular-nums">{formatDateLong(h.day)}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {(showToday || matchingViews.length > 0) && (
          <CommandGroup heading="Go to">
            {showToday && (
              <CommandItem onSelect={() => run(goToday)}>
                <CalendarDays /> Today
              </CommandItem>
            )}
            {matchingViews.map((v) => (
              <CommandItem key={v.view} onSelect={() => run(() => useStore.setState({ view: v.view }))}>
                <ArrowRight /> {v.label}
                <kbd className="ml-auto text-xs text-muted-foreground">{v.key}</kbd>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {showConfirm && (
          <CommandGroup heading="Plan">
            <CommandItem onSelect={() => run(() => confirmRestOfDay(cursor))}>
              <CheckCheck /> Confirm rest of day
            </CommandItem>
          </CommandGroup>
        )}
        {matchingTemplates.length > 0 && (
          <CommandGroup heading="Apply template">
            {matchingTemplates.map((t) => (
              <CommandItem
                key={t.id}
                onSelect={() => run(() => (t.spanDays === 1 ? applyTemplateToDay(t, cursor) : applyTemplateToWeek(t, cursor)))}
              >
                <LayoutTemplate /> {t.name}
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {sel && (matchingGoals.length > 0 || showNoGoal) && (
          <CommandGroup heading="Switch goal">
            {matchingGoals.map((g) => (
              <CommandItem key={g.id} onSelect={() => run(() => setGoal(sel, g.id))}>
                <span className="size-2.5 rounded-full" style={{ background: g.color }} /> {g.name}
              </CommandItem>
            ))}
            {showNoGoal && (
              <CommandItem onSelect={() => run(() => setGoal(sel, null))}>
                <Target /> No goal
              </CommandItem>
            )}
          </CommandGroup>
        )}
        {showExport && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Data">
              <CommandItem onSelect={() => run(() => void exportJson())}>
                <Download /> Export JSON
              </CommandItem>
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}

const commandKey = (c: TypedCommand) => (c.kind === "date" ? `date:${c.day}` : `${c.kind}:${c.goal.id}`);

function commandLabel(c: TypedCommand): string {
  if (c.kind === "date") return `Go to ${formatDayLabel(c.day)} ${c.day.slice(0, 4)}`;
  if (c.kind === "start") return `Start a timer on ${c.goal.name}`;
  return `Log ${formatDuration(c.minutes)} on ${c.goal.name}`;
}

function runTyped(c: TypedCommand): void {
  if (c.kind === "date") {
    useStore.setState((s) => ({ cursor: c.day, selection: null, view: isCalendarView(s.view) ? s.view : "day" }));
  } else if (c.kind === "start") {
    if (runningGoalId() !== c.goal.id) toggleQuestTimer(c.goal.id);
    toast(`Timer running on ${c.goal.name}`);
  } else if (logQuest(c.goal.id, c.minutes)) {
    toast(`Logged ${formatDuration(c.minutes)} of ${c.goal.name}`, { action: { label: "Undo", onClick: undo } });
  }
}
