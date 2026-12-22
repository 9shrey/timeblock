/**
 * Stats for a week, a month, a year, or all time: how much time went into each goal, XP,
 * quests and streaks, with an activity chart. The week view also carries the weekly review.
 * Every number is derived from logged time and quests, the same way the Quests view does it.
 */
import { useMemo } from "react";
import { Swords } from "lucide-react";
import { Button } from "@/components/ui/button";
import { bestWeek, firstActiveDay, periodRange, periodStats, targetWeeks, type Period, type PeriodStats } from "@/domain/stats/periods";
import type { GoalStats } from "@/domain/stats/stats";
import { nowFrom } from "@/domain/time/clock";
import { diffDays, formatDateLong, formatDayLabel, formatDuration, weekDays } from "@/domain/time/localDate";
import type { Goal, LocalDate } from "@/domain/types";
import { useGame, type GameView } from "@/state/game";
import { statsFor, targetList, weekOf } from "@/state/selectors";
import { useStore } from "@/state/store";
import { StatusChip, targetText } from "../goals/GoalProgress";
import { ActivityChart } from "./ActivityChart";
import { UnconfirmedDays, WeekReview } from "./WeekReview";

const NUMBER = new Intl.NumberFormat("en-US");

const PERIOD_NOUN: Record<Period, string> = { week: "this week", month: "this month", year: "this year", all: "so far" };

function Figure({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">{value}</dd>
      {sub && <dd className="mt-0.5 truncate text-sm text-muted-foreground tabular-nums">{sub}</dd>}
    </div>
  );
}

function Headline({ period, stats, game }: { period: Period; stats: PeriodStats; game: GameView }) {
  const perDay = stats.daysSoFar > 0 ? stats.minutes / stats.daysSoFar : 0;
  const lv = game.character.level;
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-6 sm:grid-cols-4">
      <Figure label="Time logged" value={formatDuration(stats.minutes)} sub={stats.minutes > 0 ? `${formatDuration(perDay)} a day` : undefined} />
      {period === "all" ? (
        <Figure label="Level" value={String(lv.level)} sub={`${NUMBER.format(stats.xp)} XP`} />
      ) : (
        <Figure label="XP earned" value={`+${NUMBER.format(stats.xp)}`} sub={`Level ${lv.level} now`} />
      )}
      <Figure
        label="Quests cleared"
        value={String(stats.questsCleared)}
        sub={stats.questsTotal > 0 ? `of ${stats.questsTotal}${stats.fullClears > 0 ? `, ${stats.fullClears} full ${stats.fullClears === 1 ? "clear" : "clears"}` : ""}` : undefined}
      />
      <Figure
        label="Active days"
        value={String(stats.activeDays)}
        sub={stats.daysSoFar > 0 ? `of ${stats.daysSoFar}${stats.bestStreak > 1 ? `, best run ${stats.bestStreak}` : ""}` : undefined}
      />
    </dl>
  );
}

function daysAgo(n: number): string {
  return n === 0 ? "today" : n === 1 ? "yesterday" : `${NUMBER.format(n)} days ago`;
}

function Records({ game, first, today }: { game: GameView; first: LocalDate | null; today: LocalDate }) {
  const weekStartDay = useStore((s) => s.settings.weekStartDay);
  const best = useMemo(() => {
    let day: { day: LocalDate; minutes: number } | null = null;
    for (const [d, byGoal] of game.minutes) {
      let m = 0;
      for (const v of byGoal.values()) m += v;
      if (m > 0 && (!day || m > day.minutes)) day = { day: d, minutes: m };
    }
    return { day, week: bestWeek(game.minutes, weekStartDay) };
  }, [game.minutes, weekStartDay]);
  const items: { label: string; value: string; sub: string }[] = [
    { label: "Streak", value: `${game.streak.current} ${game.streak.current === 1 ? "day" : "days"}`, sub: `best ${game.streak.best}` },
    best.day ? { label: "Best day", value: formatDuration(best.day.minutes), sub: formatDayLabel(best.day.day) } : null,
    best.week ? { label: "Best week", value: formatDuration(best.week.minutes), sub: `from ${formatDateLong(best.week.weekStart)}` } : null,
    first ? { label: "Started", value: formatDateLong(first), sub: daysAgo(diffDays(first, today)) } : null,
  ].filter((x): x is { label: string; value: string; sub: string } => x !== null);
  return (
    <section aria-labelledby="records-heading">
      <h2 id="records-heading" className="mb-3 text-sm font-medium text-muted-foreground">
        Records
      </h2>
      <dl className="grid grid-cols-2 gap-x-8 gap-y-4 sm:grid-cols-4">
        {items.map((i) => (
          <div key={i.label} className="min-w-0">
            <dt className="text-xs text-muted-foreground">{i.label}</dt>
            <dd className="mt-0.5 truncate text-base font-medium tabular-nums">{i.value}</dd>
            <dd className="truncate text-xs text-muted-foreground">{i.sub}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

interface GoalRow {
  goal: Goal;
  minutes: number;
  /** Week view: the week's stats for this goal (target and status). */
  week?: GoalStats;
  /** Other periods: finished weeks that met the target. */
  weeks?: { met: number; total: number };
}

function GoalRows({ rows, total, period }: { rows: GoalRow[]; total: number; period: Period }) {
  if (rows.length === 0) {
    return <p className="text-sm text-muted-foreground">No time logged on goals {PERIOD_NOUN[period]}.</p>;
  }
  const max = Math.max(...rows.map((r) => r.minutes), 1);
  return (
    <ul className="grid gap-3">
      {rows.map((r) => (
        <li key={r.goal.id} className="grid grid-cols-[minmax(6rem,10rem)_1fr_auto] items-center gap-x-4 sm:grid-cols-[minmax(6rem,12rem)_1fr_4.5rem_9rem]" aria-label={r.goal.name}>
          <span className="flex min-w-0 items-center gap-2 text-sm">
            <span className="size-2.5 shrink-0 rounded-full" style={{ background: r.goal.color }} />
            <span className="truncate">{r.goal.name}</span>
          </span>
          <span className="h-1.5 overflow-hidden rounded-full bg-foreground/8">
            <span className="block h-full rounded-full" style={{ width: `${(r.minutes / max) * 100}%`, background: r.goal.color }} />
          </span>
          <span className="text-right text-sm font-medium tabular-nums">{formatDuration(r.minutes)}</span>
          <span className="col-span-3 flex items-center justify-end gap-2 text-xs text-muted-foreground tabular-nums sm:col-span-1">
            {r.week ? (
              <>
                {r.week.target !== null && <span>{targetText(r.week)}</span>}
                {r.week.status !== "no_target" && <StatusChip status={r.week.status} />}
              </>
            ) : (
              <>
                {total > 0 && <span>{Math.round((r.minutes / total) * 100)}%</span>}
                {r.weeks && r.weeks.total > 0 && (
                  <span title={`Target met in ${r.weeks.met} of ${r.weeks.total} finished weeks`}>
                    target {r.weeks.met}/{r.weeks.total} wk
                  </span>
                )}
              </>
            )}
          </span>
        </li>
      ))}
    </ul>
  );
}

function EmptyHistory() {
  return (
    <div className="flex flex-col items-start gap-3 py-6">
      <p className="text-lg font-medium">Nothing logged yet</p>
      <p className="max-w-md text-sm text-muted-foreground">
        Time you log on a goal shows up here: hours, XP, quests and streaks, for every week, month and year from your first day on.
      </p>
      <Button size="sm" onClick={() => useStore.setState({ view: "quests" })}>
        <Swords /> Today's quests
      </Button>
    </div>
  );
}

export function StatsView() {
  const period = useStore((s) => s.statsPeriod);
  const cursor = useStore((s) => s.cursor);
  const settings = useStore((s) => s.settings);
  const now = useStore((s) => s.now);
  const data = useStore((s) => s.data);
  const game = useGame();

  const first = useMemo(() => firstActiveDay(game.minutes, game.days), [game.minutes, game.days]);
  const range = useMemo(() => periodRange(period, cursor, settings.weekStartDay, first, now.day), [period, cursor, settings.weekStartDay, first, now.day]);
  const stats = useMemo(
    () =>
      periodStats({
        period,
        range,
        today: now.day,
        weekStartDay: settings.weekStartDay,
        minutes: game.minutes,
        questDays: game.days,
        goals: data.goals,
        marks: game.streak.marks,
      }),
    [period, range, now.day, settings.weekStartDay, game, data.goals],
  );

  const week = useMemo(() => {
    if (period !== "week") return null;
    const { weekStart } = weekOf(range.from, settings);
    return statsFor(data, weekDays(weekStart), weekStart, now);
  }, [period, range.from, settings, data, now]);

  const rows = useMemo((): GoalRow[] => {
    const targets = targetList(data.weekTargets);
    const out: GoalRow[] = [];
    for (const goal of Object.values(data.goals)) {
      const minutes = stats.byGoal.get(goal.id) ?? 0;
      if (week) {
        const ws = week.goals.find((g) => g.goalId === goal.id);
        if (minutes > 0 || (ws && ws.status !== "no_target")) out.push({ goal, minutes, week: ws });
        continue;
      }
      const weeks = targetWeeks({
        goal,
        createdDay: nowFrom(new Date(goal.createdAt)).day,
        targets,
        minutes: game.minutes,
        range,
        today: now.day,
        weekStartDay: settings.weekStartDay,
      });
      if (minutes > 0 || weeks.total > 0) out.push({ goal, minutes, weeks });
    }
    // A week reads like the Goals page (goal order); longer periods rank goals by time.
    return out.sort((a, b) => (week ? 0 : b.minutes - a.minutes) || a.goal.sortOrder - b.goal.sortOrder);
  }, [data.goals, data.weekTargets, stats, week, game.minutes, range, now.day, settings.weekStartDay]);

  const emptyHistory = first === null;

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-3xl flex-col gap-10 px-8 pt-8 pb-16">
        <UnconfirmedDays />
        {emptyHistory ? (
          <EmptyHistory />
        ) : (
          <>
            <Headline period={period} stats={stats} game={game} />
            {period === "all" && <Records game={game} first={first} today={now.day} />}
            <section aria-label="Time logged over the period">
              <ActivityChart buckets={stats.buckets} unit={stats.unit} goals={data.goals} today={now.day} />
            </section>
            <section aria-labelledby="goals-heading">
              <h2 id="goals-heading" className="mb-3 text-sm font-medium text-muted-foreground">
                Goals
              </h2>
              <GoalRows rows={rows} total={stats.minutes} period={period} />
            </section>
          </>
        )}
        {period === "week" && week && !(emptyHistory && week.totals.planned === 0) && <WeekReview weekStart={range.from} totals={week.totals} />}
      </div>
    </div>
  );
}
