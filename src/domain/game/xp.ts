/**
 * XP and levels. Nothing here is stored: XP is recomputed from logged time and the day's
 * quests, so editing or deleting a block changes it honestly.
 *
 * - Time on an "at least" goal: 1 XP a minute for the first hour of the day, then ½,
 *   up to 150 a day per goal (so five hours of work can't drown out a gym session).
 *   "At most" goals give nothing: time there isn't a win.
 * - Each cleared quest: +25, and +50 more when every quest of the day is cleared.
 */
import type { Goal, LocalDate } from "../types";
import type { GoalMinutes } from "./minutes";
import type { QuestDay } from "./quests";
import { STATS, statOf, type StatId } from "./stats";

export const XP_RULES = {
  fullRateMinutes: 60,
  dailyCapPerGoal: 150,
  questClear: 25,
  fullClear: 50,
} as const;

/** XP for `minutes` logged on one goal in one day. */
export function timeXp(minutes: number): number {
  const m = Math.max(0, Math.floor(minutes));
  const full = Math.min(m, XP_RULES.fullRateMinutes);
  const half = Math.floor((m - full) / 2);
  return Math.min(XP_RULES.dailyCapPerGoal, full + half);
}

export function questXp(day: Pick<QuestDay, "cleared" | "fullClear">): number {
  return day.cleared * XP_RULES.questClear + (day.fullClear ? XP_RULES.fullClear : 0);
}

export interface Level {
  level: number;
  /** XP earned inside the current level. */
  into: number;
  /** XP the current level takes in total. */
  span: number;
  total: number;
}

export interface Curve {
  /** XP from level 1 to 2. */
  base: number;
  /** Extra XP each further level takes. */
  step: number;
}

/** Character level: 100 XP to level 2, then 25 more per level (level 10 ≈ 1,800 XP). */
export const CHARACTER_CURVE: Curve = { base: 100, step: 25 };
/** Stat level: 60 XP to level 2, then 20 more per level. */
export const STAT_CURVE: Curve = { base: 60, step: 20 };

export function levelOf(total: number, curve: Curve): Level {
  let level = 1;
  let rest = Math.max(0, Math.floor(total));
  let span = curve.base;
  while (rest >= span) {
    rest -= span;
    level++;
    span = curve.base + curve.step * (level - 1);
  }
  return { level, into: rest, span, total: Math.max(0, Math.floor(total)) };
}

export interface StatSheet {
  id: StatId;
  xp: number;
  level: Level;
  /** Goals feeding this stat that are still in use (not archived). */
  goals: Goal[];
}

export interface Character {
  xp: number;
  level: Level;
  /** Stats with at least one active goal or any XP, in `STATS` order. */
  stats: StatSheet[];
  /** XP earned on `today`. */
  todayXp: number;
}

export function computeCharacter(input: {
  goals: readonly Goal[];
  minutes: GoalMinutes;
  questDays: readonly QuestDay[];
  today: LocalDate;
}): Character {
  const byId = new Map(input.goals.map((g) => [g.id, g]));
  const statXp = new Map<StatId, number>();
  const addStat = (id: StatId, xp: number) => statXp.set(id, (statXp.get(id) ?? 0) + xp);
  let total = 0;
  let todayXp = 0;

  for (const [day, byGoal] of input.minutes) {
    for (const [goalId, m] of byGoal) {
      const g = byId.get(goalId);
      if (!g || g.kind !== "min") continue;
      const xp = timeXp(m);
      total += xp;
      if (day === input.today) todayXp += xp;
      addStat(statOf(g), xp);
    }
  }
  for (const qd of input.questDays) {
    const xp = questXp(qd);
    total += xp;
    if (qd.day === input.today) todayXp += xp;
    for (const q of qd.quests) if (q.cleared) addStat(statOf(q.goal), XP_RULES.questClear);
  }

  const stats: StatSheet[] = [];
  for (const s of STATS) {
    const goals = input.goals.filter((g) => g.archivedOn === null && g.kind === "min" && statOf(g) === s.id);
    const xp = statXp.get(s.id) ?? 0;
    if (goals.length === 0 && xp === 0) continue;
    stats.push({ id: s.id, xp, level: levelOf(xp, STAT_CURVE), goals });
  }
  return { xp: total, level: levelOf(total, CHARACTER_CURVE), stats, todayXp };
}
