/**
 * The quest/XP/streak view of the store. Everything is derived: logged minutes come from the
 * archive (days outside the loaded weeks) and from `data.blocks` (the loaded weeks, so an
 * edit shows at once); quests come from `data.dayQuests`.
 */
import { useMemo } from "react";
import { actualIntervalsOf, goalMinutesOf, type GoalMinutes } from "@/domain/game/minutes";
import { questCandidates, questDay, type QuestCandidate, type QuestDay } from "@/domain/game/quests";
import { computeStreak, type Streak } from "@/domain/game/streak";
import { computeCharacter, type Character } from "@/domain/game/xp";
import { weekDays } from "@/domain/time/localDate";
import type { DataState, DayQuests, LocalDate, Now } from "@/domain/types";
import { goalList, statsFor, weekOf } from "./selectors";
import { useStore, type AppState } from "./store";

let archiveMemo: { archive: AppState["actualArchive"]; loaded: LocalDate[]; day: LocalDate; out: GoalMinutes } | null = null;
let liveMemo: { blocks: DataState["blocks"]; day: LocalDate; minute: number; out: GoalMinutes } | null = null;

/** Logged minutes per day and goal, across all of history up to now. */
export function goalMinutesFrom(s: Pick<AppState, "actualArchive" | "loadedWeeks" | "data" | "now">): GoalMinutes {
  if (!archiveMemo || archiveMemo.archive !== s.actualArchive || archiveMemo.loaded !== s.loadedWeeks || archiveMemo.day !== s.now.day) {
    const loadedDays = new Set(s.loadedWeeks.flatMap((w) => weekDays(w)));
    const out = goalMinutesOf(
      s.actualArchive.filter((i) => !loadedDays.has(i.day)),
      s.now,
    );
    archiveMemo = { archive: s.actualArchive, loaded: s.loadedWeeks, day: s.now.day, out };
  }
  if (!liveMemo || liveMemo.blocks !== s.data.blocks || liveMemo.day !== s.now.day || liveMemo.minute !== s.now.minute) {
    liveMemo = { blocks: s.data.blocks, day: s.now.day, minute: s.now.minute, out: goalMinutesOf(actualIntervalsOf(Object.values(s.data.blocks)), s.now) };
  }
  const merged: GoalMinutes = new Map(archiveMemo.out);
  for (const [day, m] of liveMemo.out) merged.set(day, m);
  return merged;
}

/** Quest candidates for today: needs the current week loaded. */
export function candidatesFor(data: DataState, settings: AppState["settings"], now: Now): QuestCandidate[] {
  const { weekStart, days } = weekOf(now.day, settings);
  return questCandidates({ day: now.day, weekDays: days, stats: statsFor(data, days, weekStart, now) });
}

export interface GameView {
  /** Today's quest row, if it has been picked. */
  todayRow: DayQuests | null;
  today: QuestDay | null;
  candidates: QuestCandidate[];
  character: Character;
  streak: Streak;
  /** Every day with quests, by day. */
  days: Map<LocalDate, QuestDay>;
  /** Logged minutes per day and goal, across all of history up to now. */
  minutes: GoalMinutes;
}

export function gameViewOf(s: Pick<AppState, "actualArchive" | "loadedWeeks" | "data" | "now" | "settings">): GameView {
  const minutes = goalMinutesFrom(s);
  const days = new Map<LocalDate, QuestDay>();
  for (const row of Object.values(s.data.dayQuests)) days.set(row.day, questDay(row, minutes, s.data.goals));
  const todayRow = s.data.dayQuests[s.now.day] ?? null;
  return {
    todayRow,
    today: days.get(s.now.day) ?? null,
    candidates: candidatesFor(s.data, s.settings, s.now),
    character: computeCharacter({ goals: goalList(s.data.goals), minutes, questDays: [...days.values()], today: s.now.day }),
    streak: computeStreak(days, s.now.day),
    days,
    minutes,
  };
}

/** The whole game view, recomputed when data, the clock or the archive change. */
export function useGame(): GameView {
  const data = useStore((s) => s.data);
  const now = useStore((s) => s.now);
  const settings = useStore((s) => s.settings);
  const actualArchive = useStore((s) => s.actualArchive);
  const loadedWeeks = useStore((s) => s.loadedWeeks);
  return useMemo(() => gameViewOf({ data, now, settings, actualArchive, loadedWeeks }), [data, now, settings, actualArchive, loadedWeeks]);
}
