/**
 * Daily quests: up to three small, concrete chunks of time ("Gym 45m") for the goals your
 * plan doesn't already cover this week. They are picked once per day and stored, so they
 * stay put while you log time; whether one is cleared is read from the day's actual blocks.
 */
import type { GoalStats, WeekStats } from "../stats/stats";
import { isActiveDay } from "../goals/progress";
import { put } from "../changes";
import type { ChangeSet, DayQuests, Env, Goal, LocalDate, QuestItem } from "../types";
import { minutesOn, type GoalMinutes } from "./minutes";

export const QUESTS_PER_DAY = 3;
export const MAX_REROLLS = 3;
export const QUEST_STEP = 15;
export const MIN_QUEST_MINUTES = 15;
export const MAX_QUEST_MINUTES = 90;
/** From this minute of the day the Quests view offers the evening wrap-up. */
export const WRAP_UP_FROM_MINUTE = 18 * 60;

export interface QuestCandidate extends QuestItem {
  /** Minutes of the week's target that neither logged time nor the remaining plan covers. */
  need: number;
}

/**
 * Goals that could be a quest on `day`, best first: "at least" time goals with a target,
 * active that weekday, whose plan falls short. The quest is that shortfall spread over the
 * week's remaining active days, but never more than a steady day's share of the target, so
 * falling behind doesn't turn quests into a catch-up grind; then rounded up to 15 minutes
 * and kept between 15 and 90.
 */
export function questCandidates(input: { day: LocalDate; weekDays: readonly LocalDate[]; stats: WeekStats }): QuestCandidate[] {
  const { day, weekDays, stats } = input;
  const scored: { c: QuestCandidate; ratio: number; order: number }[] = [];
  for (const s of stats.goals) {
    const g = s.goal;
    if (!g || !eligible(g, s, day)) continue;
    const need = s.planGap ?? 0;
    if (need <= 0) continue;
    const daysLeft = weekDays.filter((d) => d >= day && isActiveDay(g.activeDays, d)).length || 1;
    const perDay = Math.min(need / daysLeft, s.dayShare ?? Infinity);
    const minutes = clampQuest(Math.ceil(perDay / QUEST_STEP) * QUEST_STEP);
    scored.push({ c: { goalId: g.id, minutes, need }, ratio: need / (s.target ?? need), order: g.sortOrder });
  }
  scored.sort((a, b) => b.ratio - a.ratio || b.c.need - a.c.need || a.order - b.order);
  return scored.map((x) => x.c);
}

function eligible(g: Goal, s: GoalStats, day: LocalDate): boolean {
  if (g.kind !== "min" || g.trackBy !== "time") return false;
  if (g.archivedOn !== null && g.archivedOn <= day) return false;
  if (!s.target || s.target <= 0) return false;
  return isActiveDay(g.activeDays, day);
}

function clampQuest(m: number): number {
  return Math.min(MAX_QUEST_MINUTES, Math.max(MIN_QUEST_MINUTES, m));
}

/** The day's quest row, picked from `candidates`. */
export function pickQuests(day: LocalDate, candidates: readonly QuestCandidate[], env: Env): DayQuests {
  const t = env.nowMs();
  return {
    day,
    items: candidates.slice(0, QUESTS_PER_DAY).map(({ goalId, minutes }) => ({ goalId, minutes })),
    rerolled: [],
    recappedAt: null,
    createdAt: t,
    updatedAt: t,
  };
}

/** The candidate a reroll of `row.items[index]` would bring in, or null if there is none. */
export function rerollTarget(row: DayQuests, candidates: readonly QuestCandidate[]): QuestCandidate | null {
  if (row.rerolled.length >= MAX_REROLLS) return null;
  const taken = new Set([...row.items.map((i) => i.goalId), ...row.rerolled]);
  return candidates.find((c) => !taken.has(c.goalId)) ?? null;
}

/** Swaps one quest for the next best goal not already offered today. Empty if there is none. */
export function rerollChanges(row: DayQuests, index: number, candidates: readonly QuestCandidate[], env: Env): ChangeSet {
  const old = row.items[index];
  const next = rerollTarget(row, candidates);
  if (!old || !next) return [];
  const items = row.items.map((it, i) => (i === index ? { goalId: next.goalId, minutes: next.minutes } : it));
  return [put("dayQuests", { ...row, items, rerolled: [...row.rerolled, old.goalId], updatedAt: env.nowMs() })];
}

export function recapChanges(row: DayQuests, env: Env): ChangeSet {
  const t = env.nowMs();
  return [put("dayQuests", { ...row, recappedAt: t, updatedAt: t })];
}

export interface QuestProgress extends QuestItem {
  goal: Goal;
  /** Minutes logged on the quest's goal that day. */
  done: number;
  cleared: boolean;
}

export interface QuestDay {
  day: LocalDate;
  quests: QuestProgress[];
  cleared: number;
  /** Every quest cleared (and there was at least one). */
  fullClear: boolean;
}

/** How a day's quests went. Quests whose goal was since deleted are dropped. */
export function questDay(row: DayQuests, gm: GoalMinutes, goals: Readonly<Record<string, Goal>>): QuestDay {
  const quests: QuestProgress[] = [];
  for (const it of row.items) {
    const goal = goals[it.goalId];
    if (!goal) continue;
    const done = minutesOn(gm, row.day, it.goalId);
    quests.push({ ...it, goal, done, cleared: done >= it.minutes });
  }
  const cleared = quests.filter((q) => q.cleared).length;
  return { day: row.day, quests, cleared, fullClear: quests.length > 0 && cleared === quests.length };
}
