import { useEffect } from "react";
import { toast } from "sonner";
import { weekStartOf } from "@/domain/time/localDate";
import { DayView } from "@/features/day/DayView";
import { BudgetPanel } from "@/features/goals/BudgetPanel";
import { GoalsView } from "@/features/goals/GoalsView";
import { SettingsView } from "@/features/settings/SettingsView";
import { StatsView } from "@/features/stats/StatsView";
import { QuickAddDialog } from "@/features/timeline/QuickAddDialog";
import { TemplateDialog } from "@/features/timeline/TemplateDialog";
import { MonthView } from "@/features/month/MonthView";
import { GameEvents } from "@/features/quests/celebration";
import { QuestsView } from "@/features/quests/QuestsView";
import { WeekView } from "@/features/week/WeekView";
import { YearView } from "@/features/year/YearView";
import { materializeRoutines } from "@/state/routineCommands";
import { ensureWeeksAround, isCalendarView, useStore } from "@/state/store";
import { closeEditor, useUi } from "@/state/ui";
import { CommandPalette } from "./CommandPalette";
import { IS_DEMO } from "./demo";
import { DemoBanner } from "./DemoBanner";
import { NavRail } from "./NavRail";
import { SelectionBar } from "./SelectionBar";
import { ShortcutsSheet } from "./ShortcutsSheet";
import { TopBar } from "./TopBar";
import { useShortcuts } from "./shortcuts";

export function Shell() {
  const view = useStore((s) => s.view);
  const cursor = useStore((s) => s.cursor);
  const weekStartDay = useStore((s) => s.settings.weekStartDay);
  const budgetOpen = useStore((s) => s.budgetOpen);
  const nowDay = useStore((s) => s.now.day);
  useShortcuts();

  // A popover or selection never outlives the day/view it belongs to.
  useEffect(() => {
    closeEditor();
    useUi.setState({ menu: null, multiSelected: [], ...(view === "day" || view === "week" ? {} : { selectMode: false }) });
  }, [view, cursor]);
  useEffect(() => {
    useStore.setState({ selection: null, ...(isCalendarView(view) ? { calendarView: view } : {}) });
  }, [view]);

  // Keep the viewed week and its neighbours loaded.
  useEffect(() => {
    ensureWeeksAround(weekStartOf(cursor, weekStartDay)).catch((e: unknown) =>
      toast.error("Couldn't load this week", {
        id: "week-load",
        description: `${e instanceof Error ? e.message : String(e)}. Navigate again to retry.`,
      }),
    );
  }, [cursor, weekStartDay]);

  // Materialize routine occurrences on load, on navigation and when the day rolls over.
  useEffect(() => {
    materializeRoutines(weekStartOf(cursor, weekStartDay));
  }, [cursor, weekStartDay, nowDay]);

  // Suppress the webview's native context menu except in editable fields.
  useEffect(() => {
    const onContextMenu = (e: MouseEvent) => {
      const t = e.target as HTMLElement | null;
      if (!t?.closest("input, textarea, [contenteditable=true]")) e.preventDefault();
    };
    document.addEventListener("contextmenu", onContextMenu);
    return () => document.removeEventListener("contextmenu", onContextMenu);
  }, []);

  return (
    <div className="flex h-screen overflow-hidden bg-background text-foreground">
      <NavRail />
      <div className="flex min-w-0 flex-1 flex-col">
        {IS_DEMO && <DemoBanner />}
        <TopBar />
        <main className="min-h-0 flex-1">
          {view === "quests" && <QuestsView />}
          {view === "day" && <DayView />}
          {view === "week" && <WeekView />}
          {view === "month" && <MonthView />}
          {view === "year" && <YearView />}
          {view === "goals" && <GoalsView />}
          {view === "stats" && <StatsView />}
          {view === "settings" && <SettingsView />}
        </main>
      </div>
      {budgetOpen && isCalendarView(view) && view !== "year" && <BudgetPanel />}
      <TemplateDialog />
      <QuickAddDialog />
      <SelectionBar />
      <CommandPalette />
      <ShortcutsSheet />
      <GameEvents />
    </div>
  );
}
