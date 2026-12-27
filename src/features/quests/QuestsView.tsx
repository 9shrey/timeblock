/**
 * The home view: your character (level, streak, stats) and today's quests. Logging here is
 * one click: a quest's Log button, a timer, or the quick log for anything else. From the
 * evening on, a wrap-up asks about today's plan blocks so nothing needs a separate review.
 */
import { useEffect, useMemo, useState } from "react";
import { Check, Flame, Play, Shuffle, Snowflake, Square } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { ghostsOf } from "@/domain/blocks/reconcile";
import { MAX_REROLLS, WRAP_UP_FROM_MINUTE, rerollTarget, type QuestProgress } from "@/domain/game/quests";
import { statInfo, statOf } from "@/domain/game/stats";
import type { DayMark, Streak } from "@/domain/game/streak";
import { XP_RULES, type Character } from "@/domain/game/xp";
import { formatDuration, formatMinuteRange, weekdayShort } from "@/domain/time/localDate";
import { HIGHLIGHT_MAX, memoryFor } from "@/domain/highlights";
import type { Goal, LocalDate } from "@/domain/types";
import { cn } from "@/lib/utils";
import { confirm, skip, undo } from "@/state/commands";
import { useGame, type GameView } from "@/state/game";
import { ensureTodayQuests, finishQuest, finishRecap, logQuest, rerollQuest, toggleQuestTimer } from "@/state/gameCommands";
import { activeGoals, blocksOn, weekOf } from "@/state/selectors";
import { useStore } from "@/state/store";
import { setHighlight, useHighlight, useSuggestions } from "@/state/highlightCommands";
import { useUi } from "@/state/ui";
import { QuickStart } from "../goals/QuickStart";
import { NO_GOAL_COLOR } from "../timeline/BlockView";
import { chime } from "./juice";
import { STAT_ICONS } from "./parts";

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
      <div className="mx-auto flex max-w-2xl flex-col gap-12 px-8 pt-10 pb-16">
        <CharacterHeader character={game.character} streak={game.streak} />
        {hasGoals ? (
          <>
            <TodayQuests game={game} />
            <QuickLog />
            <TodayHighlight />
            <WrapUp game={game} />
            <StatsPanel character={game.character} />
          </>
        ) : (
          <>
            <QuickStart />
            <TodayHighlight />
          </>
        )}
      </div>
    </div>
  );
}

// --- header --------------------------------------------------------------------------------

function CharacterHeader({ character, streak }: { character: Character; streak: Streak }) {
  const lv = character.level;
  return (
    <header className="flex flex-col gap-3">
      <div className="flex items-baseline justify-between gap-6">
        <p className="text-2xl font-semibold tracking-tight tabular-nums">Level {lv.level}</p>
        <StreakSummary streak={streak} />
      </div>
      <div
        role="progressbar"
        aria-label={`Level ${lv.level} progress`}
        aria-valuemin={0}
        aria-valuemax={lv.span}
        aria-valuenow={lv.into}
        className="h-1 overflow-hidden rounded-full bg-foreground/10"
      >
        <div className="h-full rounded-full bg-foreground transition-[width] duration-700" style={{ width: `${(lv.into / Math.max(1, lv.span)) * 100}%` }} />
      </div>
      <p className="text-sm text-muted-foreground tabular-nums">
        {lv.into} / {lv.span} XP
        {character.todayXp > 0 && <> · +{character.todayXp} today</>}
      </p>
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
    <div className="flex items-center gap-4 text-sm tabular-nums">
      {week.length > 0 && (
        <ol className="flex gap-1" aria-label="Last 7 days">
          {week.map(({ day, mark }) => (
            <li
              key={day}
              title={`${weekdayShort(day)}: ${MARK_TEXT[mark]}`}
              className={cn(
                "size-1.5 rounded-full",
                mark === "full" && "bg-orange-500",
                mark === "cleared" && "bg-orange-500/50",
                mark === "frozen" && "bg-sky-400",
                (mark === "missed" || mark === "rest") && "bg-foreground/15",
                mark === "open" && "ring-1 ring-foreground/40",
              )}
            />
          ))}
        </ol>
      )}
      <span className="flex items-center gap-1" title={`Day streak. Best: ${streak.best} ${streak.best === 1 ? "day" : "days"}`}>
        <Flame className={cn("size-4", streak.current > 0 ? "text-orange-500" : "text-muted-foreground")} aria-hidden />
        {streak.current}
        <span className="sr-only">day streak</span>
      </span>
      <span
        className="flex items-center gap-1 text-muted-foreground"
        title="Freezes. A freeze covers a missed day. Clear every quest in a day to earn one (you can hold 2)."
      >
        <Snowflake className="size-4" aria-hidden />
        {streak.freezes}
        <span className="sr-only">{streak.freezes === 1 ? "freeze" : "freezes"}</span>
      </span>
    </div>
  );
}

// --- quests --------------------------------------------------------------------------------

function SectionLabel({ id, children }: { id?: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="mb-3 text-sm font-medium text-muted-foreground">
      {children}
    </h2>
  );
}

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
      <SectionLabel id="quests-heading">Today's quests</SectionLabel>
      {!row ? (
        <p className="text-sm text-muted-foreground">Picking today's quests…</p>
      ) : quests.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing needs a quest today: your plan covers every goal with a weekly target.</p>
      ) : (
        <ul className="flex flex-col gap-5">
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
  const timing = timerMinutes !== null;

  // Also shown on a cleared quest while its timer runs, so the timer can't be left going.
  const timerButton = (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          variant={timing ? "secondary" : "ghost"}
          size={timing ? "sm" : "icon"}
          onClick={() => toggleQuestTimer(q.goalId)}
          aria-pressed={timing}
          aria-label={timing ? undefined : "Start"}
        >
          {timing ? (
            <>
              <Square className="fill-current" /> Stop <span className="tabular-nums">{formatDuration(timerMinutes)}</span>
            </>
          ) : (
            <Play />
          )}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{timing ? "Stop the timer; the time stays logged" : `Start a timer that logs time on ${q.goal.name}`}</TooltipContent>
    </Tooltip>
  );

  return (
    <li
      data-quest-goal={q.goalId}
      aria-label={`${q.goal.name}: ${formatDuration(q.done)} of ${formatDuration(q.minutes)}${q.cleared ? ", cleared" : ""}`}
    >
      <div className="flex min-h-9 items-center gap-3">
        {q.cleared ? (
          <Check className="size-4 shrink-0" style={{ color: q.goal.color }} aria-hidden />
        ) : (
          <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: q.goal.color }} aria-hidden />
        )}
        <p
          className={cn("min-w-0 truncate font-medium", q.cleared && "text-muted-foreground")}
          title={`${stat.name} +${XP_RULES.questClear} XP`}
        >
          {q.goal.name}
        </p>
        <p className="text-sm text-muted-foreground tabular-nums">
          {q.cleared ? formatDuration(q.done) : `${formatDuration(q.done)} / ${formatDuration(q.minutes)}`}
        </p>
        <div className="ml-auto flex items-center gap-1">
          {q.cleared ? (
            timing && timerButton
          ) : (
            <>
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
              {timerButton}
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button
                    variant="outline"
                    size="sm"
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
            </>
          )}
        </div>
      </div>
      <div aria-hidden className="mt-1.5 h-0.5 overflow-hidden rounded-full bg-foreground/8">
        <div
          className="h-full rounded-full transition-[width] duration-700 ease-out motion-reduce:transition-none"
          style={{ width: `${progress * 100}%`, backgroundColor: q.goal.color }}
        />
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
      toast(`Logged ${formatDuration(minutes)} of ${picked.name}`, { action: { label: "Undo", onClick: undo } });
    }
    setPicked(null);
  };

  return (
    <section aria-labelledby="quicklog-heading">
      <SectionLabel id="quicklog-heading">Log something else</SectionLabel>
      <div className="flex flex-wrap gap-1.5" role="group" aria-label="Goal" title="Pick a goal, then how long. It's logged in the latest free time before now.">
        {goals.map((g) => (
          <button
            key={g.id}
            type="button"
            aria-pressed={picked?.id === g.id}
            onClick={() => setPicked(picked?.id === g.id ? null : g)}
            className={cn(
              "flex items-center gap-2 rounded-full px-3 py-1 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none",
              picked?.id === g.id && "bg-accent text-foreground",
            )}
          >
            <span className="size-2 rounded-full" style={{ backgroundColor: g.color }} aria-hidden />
            {g.name}
          </button>
        ))}
      </div>
      {picked && (
        <div className="mt-3 flex flex-wrap items-center gap-2 animate-in fade-in slide-in-from-top-1 duration-150" role="group" aria-label={`How long on ${picked.name}`}>
          {QUICK_MINUTES.map((m) => (
            <Button key={m} variant="ghost" size="sm" onClick={() => log(m)}>
              +{formatDuration(m)}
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
    <section aria-labelledby="wrapup-heading">
      <SectionLabel id="wrapup-heading">Wrap up today</SectionLabel>
      <p className="text-sm text-muted-foreground">
        {ghosts.length > 0
          ? "Did these happen? Only what you confirm counts."
          : "Everything you planned is accounted for."}
        {open.length > 0 && ` ${open.length === 1 ? "One quest is" : `${open.length} quests are`} still open until midnight.`}
      </p>
      {ghosts.length > 0 && (
        <ul className="mt-2">
          {ghosts.map((g) => {
            const goal = g.goalId ? goals[g.goalId] : undefined;
            return (
              <li key={g.planBlockId} className="flex flex-wrap items-center gap-3 py-1.5">
                <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: goal?.color ?? "var(--muted-foreground)" }} aria-hidden />
                <span className="min-w-0 flex-1 truncate">{g.title.trim() || goal?.name || "Untitled"}</span>
                <span className="text-sm text-muted-foreground tabular-nums">{formatMinuteRange(g.startMinute, g.endMinute, timeFormat)}</span>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => confirm(g.planBlockId)}>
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
        className="mt-3"
        size="sm"
        variant="outline"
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
    <section aria-labelledby="stats-heading">
      <SectionLabel id="stats-heading">Stats</SectionLabel>
      {character.stats.length === 0 ? (
        <p className="text-sm text-muted-foreground">Log time on an "at least" goal to start levelling a stat.</p>
      ) : (
        <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {character.stats.map((s) => {
            const Icon = STAT_ICONS[s.id];
            const name = statInfo(s.id).name;
            return (
              <li
                key={s.id}
                className="flex items-center gap-1.5"
                title={`${name}: ${s.level.into} / ${s.level.span} XP to level ${s.level.level + 1}${s.goals.length ? ` · ${s.goals.map((g) => g.name).join(", ")}` : ""}`}
              >
                <Icon className="size-3.5 text-muted-foreground" aria-hidden />
                {name}
                <span className="text-muted-foreground tabular-nums">{s.level.level}</span>
              </li>
            );
          })}
        </ul>
      )}
      <details className="mt-4 text-xs text-muted-foreground">
        <summary className="cursor-pointer select-none hover:text-foreground">How XP works</summary>
        <p className="mt-2 leading-relaxed">
          Time on an "at least" goal earns 1 XP a minute for the first hour of the day, then half that, up to {XP_RULES.dailyCapPerGoal} per goal per day.
          Each cleared quest adds {XP_RULES.questClear}, and clearing all of them adds {XP_RULES.fullClear}. Only logged time counts, so editing a
          block changes your XP too. Pick which stat a goal levels in its goal settings.
        </p>
      </details>
    </section>
  );
}

// --- today's highlight ---------------------------------------------------------------------

/** The one line worth remembering about today, and one from before that comes back. */
function TodayHighlight() {
  const today = useStore((s) => s.now.day);
  const existing = useHighlight(today);
  const highlights = useStore((s) => s.data.highlights);
  const memory = useMemo(() => memoryFor(highlights, today), [highlights, today]);
  return (
    <section aria-labelledby="highlight-heading">
      <SectionLabel id="highlight-heading">Today's highlight</SectionLabel>
      {/* A new key when the line changes elsewhere (undo, the Year view) starts the field over. */}
      <HighlightField key={`${today}:${existing?.text ?? ""}`} day={today} saved={existing?.text ?? ""} />
      {memory && (
        <p className="mt-4 text-sm text-muted-foreground">
          <button
            type="button"
            className="rounded-sm text-left hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            title="Open the year"
            onClick={() => useStore.setState({ view: "year", cursor: memory.highlight.day, selection: null })}
          >
            {memory.when}: <span className="text-foreground">{memory.highlight.text}</span>
          </button>
        </p>
      )}
    </section>
  );
}

function HighlightField({ day, saved }: { day: LocalDate; saved: string }) {
  const [draft, setDraft] = useState(saved);
  const goals = useStore((s) => s.data.goals);
  const suggestions = useSuggestions(day).filter((s) => s.text.toLowerCase() !== saved.toLowerCase());
  return (
    <>
      <Input
        aria-label="Today's highlight"
        placeholder="What was worth remembering today?"
        maxLength={HIGHLIGHT_MAX}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => setHighlight(day, draft)}
        onKeyDown={(e) => {
          if (e.key === "Enter") e.currentTarget.blur();
          if (e.key === "Escape") {
            e.stopPropagation();
            setDraft(saved);
            // Blurring saves, so let the reset land first.
            const el = e.currentTarget;
            requestAnimationFrame(() => el.blur());
          }
        }}
      />
      {!draft.trim() && suggestions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5" role="group" aria-label="Suggestions">
          {suggestions.map((s) => (
            <button
              key={s.text}
              type="button"
              onClick={() => setHighlight(day, s.text, s.goalId)}
              className="flex max-w-full items-center gap-2 rounded-full px-3 py-1 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: (s.goalId && goals[s.goalId]?.color) || NO_GOAL_COLOR }} aria-hidden />
              <span className="truncate">{s.text}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
