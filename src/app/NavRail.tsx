import { useMemo } from "react";
import { CalendarDays, ChartColumn, Settings, Swords, Target, type LucideIcon } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { statsFor, weekOf } from "@/state/selectors";
import { isCalendarView, useStore, type View } from "@/state/store";

/** Number of days up to today in the current week with unconfirmed plan blocks. */
function useUnconfirmedDays(): number {
  const data = useStore((s) => s.data);
  const now = useStore((s) => s.now);
  const settings = useStore((s) => s.settings);
  return useMemo(() => {
    const { weekStart, days } = weekOf(now.day, settings);
    return statsFor(data, days, weekStart, now).uncorrectedDays.length;
  }, [data, now, settings]);
}

/** Opens the calendar in the view (day, week, month or year) it was last left in. */
export function openCalendar(): void {
  useStore.setState((s) => ({ view: s.calendarView, selection: null }));
}

function RailButton({
  label,
  icon: Icon,
  shortcut,
  active,
  onClick,
  badge,
  badgeLabel,
}: {
  label: string;
  icon: LucideIcon;
  shortcut: string;
  active: boolean;
  onClick: () => void;
  badge?: number;
  badgeLabel?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button
          type="button"
          aria-label={badge ? `${label} (${badgeLabel})` : label}
          aria-current={active ? "page" : undefined}
          onClick={onClick}
          className={cn(
            "relative flex w-14 flex-col items-center gap-1 rounded-md py-2 text-[11px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground",
            active && "bg-accent text-foreground",
          )}
        >
          <Icon className="size-5" />
          {label}
          {!!badge && (
            <span className="absolute top-1 right-2 min-w-4 rounded-full bg-primary px-1 text-[10px] leading-4 font-semibold text-primary-foreground">
              {badge}
            </span>
          )}
        </button>
      </TooltipTrigger>
      <TooltipContent side="right">
        {badge ? `${label}: ${badgeLabel}` : label}
        <kbd className="ml-2 opacity-70">{shortcut}</kbd>
      </TooltipContent>
    </Tooltip>
  );
}

function ViewButton({ view, ...rest }: { view: Exclude<View, "day" | "week" | "month" | "year">; label: string; icon: LucideIcon; shortcut: string; badge?: number; badgeLabel?: string }) {
  const active = useStore((s) => s.view === view);
  return <RailButton {...rest} active={active} onClick={() => useStore.setState({ view, selection: null })} />;
}

/**
 * The app's places: today's quests, the calendar (day, week, month and year are ways of viewing
 * it, switched in the top bar), goals, stats, and settings.
 */
export function NavRail() {
  const unconfirmed = useUnconfirmedDays();
  const onCalendar = useStore((s) => isCalendarView(s.view));
  return (
    <nav className="flex w-16 shrink-0 flex-col items-center gap-1 border-r bg-muted/30 py-3" aria-label="Views">
      <ViewButton view="quests" label="Quests" icon={Swords} shortcut="Q" />
      <RailButton label="Calendar" icon={CalendarDays} shortcut="C" active={onCalendar} onClick={openCalendar} />
      <ViewButton view="goals" label="Goals" icon={Target} shortcut="G" />
      <ViewButton
        view="stats"
        label="Stats"
        icon={ChartColumn}
        shortcut="S"
        badge={unconfirmed}
        badgeLabel={`${unconfirmed} ${unconfirmed === 1 ? "day" : "days"} to review`}
      />
      <div className="flex-1" />
      <ViewButton view="settings" label="Settings" icon={Settings} shortcut="," />
    </nav>
  );
}
