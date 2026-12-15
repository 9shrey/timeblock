/**
 * The home view: your character (level, streak, stats) and today's quests. Logging here is
 * one click: a quest's Log button, a timer, or the quick log for anything else. From the
 * evening on, a wrap-up asks about today's plan blocks so nothing needs a separate review.
 */
import { useEffect, useMemo, useState } from "react";
import { Check, Flame, Play, Plus, Shuffle, Snowflake, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ghostsOf } from "@/domain/blocks/reconcile";
import { MAX_REROLLS, WRAP_UP_FROM_MINUTE, rerollTarget, type QuestProgress } from "@/domain/game/quests";
import { statInfo, statOf } from "@/domain/game/stats";
import type { DayMark, Streak } from "@/domain/game/streak";
import { XP_RULES, type Character } from "@/domain/game/xp";
import { formatDuration, formatMinuteRange, weekdayShort } from "@/domain/time/localDate";
import type { Goal } from "@/domain/types";
import { cn } from "@/lib/utils";
import { confirm, skip } from "@/state/commands";
import { useGame, type GameView } from "@/state/game";
import { ensureTodayQuests, finishQuest, finishRecap, logQuest, rerollQuest, toggleQuestTimer } from "@/state/gameCommands";
import { activeGoals, blocksOn, weekOf } from "@/state/selectors";
import { useStore } from "@/state/store";
import { useUi } from "@/state/ui";
import { chime } from "./juice";
import { Pips, STAT_ICONS } from "./parts";

export function QuestsView() {
  const game = useGame();
  const nowDay = useStore((s) => s.now.day);
  const ready = useStore((s) => s.ready);
  const hasGoals = useStore((s) => Object.keys(s.data.goals).length > 0);
  const goals = useStore((s) => s.data.goals);
  const targets = useStore((s) => s.data.weekTargets);

  // Picks today's quests, and fills an empty day once a goal or target makes one possible.
  useEffect(() => {
    if (ready) void ensureTodayQuests();
  }, [ready, nowDay, goals, targets]);

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-5xl flex-col gap-8 px-8 pt-8 pb-16">
        <CharacterHeader character={game.character} streak={game.streak} />
        {hasGoals ? (
          <div className="flex flex-col gap-10 lg:flex-row lg:items-start">
            <div className="flex min-w-0 flex-1 flex-col gap-10">
              <TodayQuests game={game} />
              <QuickLog />
              <WrapUp game={game} />
            </div>
            <StatsPanel character={game.character} />
          </div>
        ) : (
          <NoGoals />
        )}
      </div>
    </div>
  );
}

// --- header --------------------------------------------------------------------------------

function CharacterHeader({ character, streak }: { character: Character; streak: Streak }) {
  const lv = character.level;
  return (
    <header className="grid grid-cols-[auto_1fr] items-end gap-x-8 gap-y-5 md:grid-cols-[auto_1fr_auto]">
      <div>
        <p className="text-sm text-muted-foreground">Level</p>
        <p className="text-7xl leading-[0.85] font-semibold tracking-tight tabular-nums">{lv.level}</p>
      </div>
      <div className="min-w-0 pb-1">
        <Pips value={lv.into} max={lv.span} count={24} label={`Level ${lv.level} progress`} segmentClassName="h-3" />
        <p className="mt-2 text-sm text-muted-foreground tabular-nums">
          {lv.into} of {lv.span} XP to level {lv.level + 1}
          {character.todayXp > 0 && <span className="ml-3 font-medium text-foreground">+{character.todayXp} today</span>}
        </p>
      </div>
      <StreakSummary streak={streak} />
    </header>
  );
}

const MARK_TEXT: Record<DayMark, string> = {
  full: "every quest cleared",
  cleared: "a quest cleared",
  frozen: "missed, a freeze saved the streak",
  missed: "missed",
  rest: "rest day, nothing needed a quest",
  open: "today, nothing cleared yet",
};

function StreakSummary({ streak }: { streak: Streak }) {
  const week = streak.marks.slice(-7);
  return (
    <div className="col-span-2 flex items-end gap-6 md:col-span-1">
      <div className="flex items-center gap-2" title={`Best streak: ${streak.best} ${streak.best === 1 ? "day" : "days"}`}>
        <Flame className={cn("size-7", streak.current > 0 ? "fill-orange-500/30 text-orange-500" : "text-muted-foreground")} />
        <div className="leading-tight">
          <p className="text-2xl font-semibold tabular-nums">{streak.current}</p>
          <p className="text-xs text-muted-foreground">day streak</p>
        </div>
      </div>
      <div className="flex items-center gap-2" title="A freeze covers a missed day. Clear every quest in a day to earn one (you can hold 2).">
        <Snowflake className={cn("size-6", streak.freezes > 0 ? "text-sky-400" : "text-muted-foreground")} />
        <div className="leading-tight">
          <p className="text-2xl font-semibold tabular-nums">{streak.freezes}</p>
          <p className="text-xs text-muted-foreground">{streak.freezes === 1 ? "freeze" : "freezes"}</p>
        </div>
      </div>
      {week.length > 0 && (
        <ol className="flex gap-1.5" aria-label="Last 7 days">
          {week.map(({ day, mark }) => (
            <li key={day} className="flex flex-col items-center gap-1" title={`${weekdayShort(day)}: ${MARK_TEXT[mark]}`}>
              <span
                className={cn(
                  "flex size-5 items-center justify-center rounded-[5px] border",
                  mark === "full" && "border-orange-500 bg-orange-500",
                  mark === "cleared" && "border-orange-500/60 bg-orange-500/40",
                  mark === "frozen" && "border-sky-400/60 bg-sky-400/15",
                  mark === "missed" && "border-foreground/15",
                  mark === "rest" && "border-foreground/15 bg-foreground/8",
                  mark === "open" && "border-dashed border-foreground/40",
                )}
              >
                {mark === "frozen" && <Snowflake className="size-3 text-sky-400" />}
              </span>
              <span className="text-[10px] text-muted-foreground">{weekdayShort(day).slice(0, 2)}</span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// --- quests --------------------------------------------------------------------------------

function TodayQuests({ game }: { game: GameView }) {
  const row = game.todayRow;
  const quests = game.today?.quests ?? [];
  const swapsLeft = row ? MAX_REROLLS - row.rerolled.length : 0;
  const canReroll = !!row && rerollTarget(row, game.candidates) !== null;
  const runningBlockId = useUi((s) => s.runningBlockId);
  const running = useStore((s) => (runningBlockId ? (s.data.blocks[runningBlockId] ?? null) : null));
  const nowMinute = useStore((s) => s.now.minute);

  return (
    <section aria-labelledby="quests-heading">
      <div className="mb-3 flex items-baseline justify-between gap-4">
        <h2 id="quests-heading" className="text-lg font-semibold">
          Today's quests
        </h2>
        {quests.length > 0 && (
          <p className="text-sm text-muted-foreground">
            {swapsLeft > 0 ? `${swapsLeft} ${swapsLeft === 1 ? "swap" : "swaps"} left` : "No swaps left today"}
          </p>
        )}
      </div>
      {!row ? (
        <p className="text-sm text-muted-foreground">Picking today's quests…</p>
      ) : quests.length === 0 ? (
        <p className="rounded-xl border border-dashed p-5 text-sm text-muted-foreground">
          Nothing needs a quest today: your plan covers every goal with a weekly target. Log anything extra below.
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {quests.map((q, i) => (
            <QuestCard
              key={q.goalId}
              quest={q}
              canReroll={canReroll && !q.cleared && q.done === 0}
              swapsLeft={swapsLeft}
              onReroll={() => rerollQuest(i)}
              timerMinutes={running?.goalId === q.goalId ? Math.max(0, Math.min(running.endMinute, nowMinute) - running.startMinute) : null}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function QuestCard({
  quest: q,
  canReroll,
  swapsLeft,
  onReroll,
  timerMinutes,
}: {
  quest: QuestProgress;
  canReroll: boolean;
  swapsLeft: number;
  onReroll: () => void;
  timerMinutes: number | null;
}) {
  const sounds = useStore((s) => s.settings.sounds);
  const progress = Math.min(1, q.done / q.minutes);
  const left = Math.max(0, q.minutes - q.done);
  const stat = statInfo(statOf(q.goal));
  const StatIcon = STAT_ICONS[stat.id];
  const timing = timerMinutes !== null;

  // Also shown on a cleared card while its timer runs, so the timer can't be left going.
  const timerButton = (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant={timing ? "secondary" : "outline"}
          className={cn(q.cleared && "bg-white/20 text-white hover:bg-white/30")}
          onClick={() => toggleQuestTimer(q.goalId)}
          aria-pressed={timing}
        >
          {timing ? (
            <>
              <Square className="fill-current" /> Stop <span className="tabular-nums">{formatDuration(timerMinutes)}</span>
            </>
          ) : (
            <>
              <Play /> Start
            </>
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{timing ? "Stop the timer; the time stays logged" : `Start a timer that logs time on ${q.goal.name}`}</TooltipContent>
    </Tooltip>
  );

  return (
    <li
      data-quest-goal={q.goalId}
      className={cn("relative overflow-hidden rounded-xl border bg-card", q.cleared && "border-transparent")}
      aria-label={`${q.goal.name}: ${formatDuration(q.done)} of ${formatDuration(q.minutes)}${q.cleared ? ", cleared" : ""}`}
    >
      <div
        aria-hidden
        className="absolute inset-y-0 left-0 transition-[width,background-color] duration-700 ease-out motion-reduce:transition-none"
        style={{
          width: `${progress * 100}%`,
          backgroundColor: q.cleared ? q.goal.color : `color-mix(in oklab, ${q.goal.color} 26%, transparent)`,
        }}
      />
      <span aria-hidden className="absolute inset-y-0 left-0 w-1.5" style={{ backgroundColor: q.goal.color }} />
      <div className={cn("relative flex flex-wrap items-center gap-x-5 gap-y-3 py-4 pr-4 pl-6", q.cleared && "text-white")}>
        <div className="min-w-40 flex-1">
          <p className="text-xl font-semibold tracking-tight">{q.goal.name}</p>
          <p className={cn("mt-0.5 flex items-center gap-1.5 text-sm tabular-nums", q.cleared ? "text-white/85" : "text-muted-foreground")}>
            {q.cleared ? (
              <>{formatDuration(q.done)} logged</>
            ) : (
              <>
                {formatDuration(q.done)} of {formatDuration(q.minutes)}
              </>
            )}
            <span className="mx-1 opacity-40">/</span>
            <StatIcon className="size-3.5" aria-hidden />
            {stat.name} +{XP_RULES.questClear} XP
          </p>
        </div>
        {q.cleared ? (
          <div className="flex items-center gap-2">
            {timing && timerButton}
            <span className="flex items-center gap-1.5 rounded-full bg-white/20 px-3 py-1 text-sm font-medium">
              <Check className="size-4" /> Cleared
            </span>
          </div>
        ) : (
          <div className="flex items-center gap-2">
            {timerButton}
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  onClick={() => {
                    if (finishQuest(q.goalId) && sounds) chime("log");
                  }}
                >
                  Log {formatDuration(left)}
                </Button>
              </TooltipTrigger>
              <TooltipContent>
                {timing
                  ? `Stops the timer and logs the ${formatDuration(left)} left on ${q.goal.name}`
                  : `Logs ${formatDuration(left)} on ${q.goal.name} in the latest free time before now`}
              </TooltipContent>
            </Tooltip>
            <Tooltip>
              <TooltipTrigger asChild>
                <span>
                  <Button variant="ghost" size="icon" aria-label="Swap this quest" disabled={!canReroll} onClick={onReroll}>
                    <Shuffle />
                  </Button>
                </span>
              </TooltipTrigger>
              <TooltipContent>
                {canReroll
                  ? `Swap for another goal (${swapsLeft} left today)`
                  : q.done > 0
                    ? "Started quests can't be swapped"
                    : swapsLeft === 0
                      ? "No swaps left today"
                      : "No other goal needs time today"}
              </TooltipContent>
            </Tooltip>
          </div>
        )}
      </div>
    </li>
  );
}

// --- quick log -----------------------------------------------------------------------------

const QUICK_MINUTES = [15, 30, 45, 60, 90, 120];

function QuickLog() {
  const data = useStore((s) => s.data);
  const nowDay = useStore((s) => s.now.day);
  const settings = useStore((s) => s.settings);
  const goals = useMemo(() => activeGoals(data, weekOf(nowDay, settings).weekStart), [data, nowDay, settings]);
  const [picked, setPicked] = useState<Goal | null>(null);
  if (goals.length === 0) return null;

  const log = (minutes: number) => {
    if (!picked) return;
    if (logQuest(picked.id, minutes)) {
      if (settings.sounds) chime("log");
      toast(`Logged ${formatDuration(minutes)} of ${picked.name}`);
    }
    setPicked(null);
  };

  return (
    <section aria-labelledby="quicklog-heading">
      <h2 id="quicklog-heading" className="text-lg font-semibold">
        Log something else
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">Did something toward a goal? Pick it, then how long. It's logged in the latest free time before now.</p>
      <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Goal">
        {goals.map((g) => (
          <button
            key={g.id}
            type="button"
            aria-pressed={picked?.id === g.id}
            onClick={() => setPicked(picked?.id === g.id ? null : g)}
            className={cn(
              "flex items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition-colors hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
              picked?.id === g.id && "border-foreground bg-accent",
            )}
          >
            <span className="size-2.5 rounded-full" style={{ backgroundColor: g.color }} aria-hidden />
            {g.name}
          </button>
        ))}
      </div>
      {picked && (
        <div className="mt-3 flex flex-wrap items-center gap-2 animate-in fade-in slide-in-from-top-1 duration-150" role="group" aria-label={`How long on ${picked.name}`}>
          {QUICK_MINUTES.map((m) => (
            <Button key={m} variant="outline" size="sm" onClick={() => log(m)}>
              <Plus /> {formatDuration(m)}
            </Button>
          ))}
        </div>
      )}
    </section>
  );
}

// --- evening wrap-up -----------------------------------------------------------------------

function WrapUp({ game }: { game: GameView }) {
  const now = useStore((s) => s.now);
  const dayBlocks = useStore((s) => blocksOn(s.data, s.now.day));
  const goals = useStore((s) => s.data.goals);
  const timeFormat = useStore((s) => s.settings.timeFormat);
  const eveningMinute = useStore((s) => s.settings.eveningMinute);
  const ghosts = useMemo(() => ghostsOf(dayBlocks).filter((g) => g.startMinute < now.minute), [dayBlocks, now.minute]);
  const row = game.todayRow;
  if (!row || now.minute < Math.min(WRAP_UP_FROM_MINUTE, eveningMinute)) return null;

  if (row.recappedAt !== null) {
    return (
      <p className="flex items-center gap-2 text-sm text-muted-foreground">
        <Check className="size-4" /> Today is wrapped up. {game.character.todayXp > 0 && `+${game.character.todayXp} XP today.`}
      </p>
    );
  }

  const open = (game.today?.quests ?? []).filter((q) => !q.cleared);
  return (
    <section aria-labelledby="wrapup-heading" className="rounded-xl border p-5">
      <h2 id="wrapup-heading" className="text-lg font-semibold">
        Wrap up today
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {ghosts.length > 0
          ? "Did these happen? Only what you confirm counts."
          : "Everything you planned is accounted for."}
        {open.length > 0 && ` ${open.length === 1 ? "One quest is" : `${open.length} quests are`} still open until midnight.`}
      </p>
      {ghosts.length > 0 && (
        <ul className="mt-4 divide-y">
          {ghosts.map((g) => {
            const goal = g.goalId ? goals[g.goalId] : undefined;
            return (
              <li key={g.planBlockId} className="flex flex-wrap items-center gap-3 py-2.5">
                <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: goal?.color ?? "var(--muted-foreground)" }} aria-hidden />
                <span className="min-w-0 flex-1 truncate font-medium">{g.title.trim() || goal?.name || "Untitled"}</span>
                <span className="text-sm text-muted-foreground tabular-nums">{formatMinuteRange(g.startMinute, g.endMinute, timeFormat)}</span>
                <div className="flex gap-2">
                  <Button size="sm" variant="outline" onClick={() => confirm(g.planBlockId)}>
                    <Check /> Did it
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => skip(g.planBlockId)}>
                    Didn't
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <Button
        className="mt-4"
        variant={ghosts.length > 0 ? "outline" : "default"}
        onClick={() => {
          finishRecap();
          toast.success("Today is wrapped up", { description: game.character.todayXp > 0 ? `+${game.character.todayXp} XP today.` : undefined });
        }}
      >
        Done for today
      </Button>
    </section>
  );
}

// --- stats ---------------------------------------------------------------------------------

function StatsPanel({ character }: { character: Character }) {
  return (
    <aside aria-labelledby="stats-heading" className="w-full shrink-0 lg:w-72">
      <h2 id="stats-heading" className="text-lg font-semibold">
        Stats
      </h2>
      {character.stats.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Log time on an "at least" goal to start levelling a stat.</p>
      ) : (
        <ul className="mt-4 flex flex-col gap-5">
          {character.stats.map((s) => {
            const Icon = STAT_ICONS[s.id];
            return (
              <li key={s.id}>
                <div className="flex items-center gap-2">
                  <Icon className="size-4 text-muted-foreground" aria-hidden />
                  <span className="font-medium">{statInfo(s.id).name}</span>
                  <span className="ml-auto text-sm tabular-nums">Lv {s.level.level}</span>
                </div>
                <Pips value={s.level.into} max={s.level.span} count={14} label={`${statInfo(s.id).name} progress`} className="mt-2" segmentClassName="h-1.5" />
                {s.goals.length > 0 && (
                  <p className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-xs text-muted-foreground">
                    {s.goals.map((g) => (
                      <span key={g.id} className="flex items-center gap-1.5">
                        <span className="size-2 rounded-full" style={{ backgroundColor: g.color }} aria-hidden />
                        {g.name}
                      </span>
                    ))}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <details className="mt-6 text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none hover:text-foreground">How XP works</summary>
        <p className="mt-2 leading-relaxed">
          Time on an "at least" goal earns 1 XP a minute for the first hour of the day, then half that, up to {XP_RULES.dailyCapPerGoal} per goal per day.
          Each cleared quest adds {XP_RULES.questClear}, and clearing all of them adds {XP_RULES.fullClear}. Only logged time counts, so editing a
          block changes your XP too. Pick which stat a goal levels in its goal settings.
        </p>
      </details>
    </aside>
  );
}

function NoGoals() {
  return (
    <section className="rounded-xl border border-dashed p-8">
      <h2 className="text-lg font-semibold">Add a goal to get quests</h2>
      <p className="mt-2 max-w-prose text-sm text-muted-foreground">
        Each goal becomes a stat: Gym levels up Strength, Read levels up Wisdom, study levels up Intellect. Give it a weekly target and you'll get a
        small quest for it each day.
      </p>
      <Button className="mt-4" onClick={() => useStore.setState({ view: "goals" })}>
        <Plus /> Add a goal
      </Button>
    </section>
  );
}
