/**
 * Stats over a period (a week, a month, a year, or all time): time logged, XP, quests and
 * streaks, bucketed for the activity chart. Built from the numbers the Quests view uses
 * (logged minutes per goal per day, and each day's quests), so the two always agree.
 */
import type { GoalMinutes } from "../game/minutes";
import type { QuestDay } from "../game/quests";
import type { DayMark } from "../game/streak";
import { questXp, timeXp } from "../game/xp";
import { effectiveTarget } from "../goals/targets";
import { addDays, addMonths, diffDays, formatYMD, monthStartOf, parseLocalDate, weekStartOf } from "../time/localDate";
import type { Goal, LocalDate, WeekStartDay, WeekTarget } from "../types";

export type Period = "week" | "month" | "year" | "all";

/** Days `from`..`to`, both included. */
export interface Range {
  from: LocalDate;
  to: LocalDate;
}

/**
 * The period around `cursor`: its week, calendar month or calendar year. "All time" runs
 * from the first day with anything logged (`firstDay`) to today.
 */
export function periodRange(period: Period, cursor: LocalDate, weekStartDay: WeekStartDay, firstDay: LocalDate | null, today: LocalDate): Range {
  switch (period) {
    case "week": {
      const from = weekStartOf(cursor, weekStartDay);
      return { from, to: addDays(from, 6) };
    }
    case "month": {
      const from = monthStartOf(cursor);
      return { from, to: addDays(addMonths(from, 1), -1) };
    }
    case "year": {
      const { y } = parseLocalDate(cursor);
      return { from: formatYMD({ y, m: 1, d: 1 }), to: formatYMD({ y, m: 12, d: 31 }) };
    }
    case "all":
      return { from: firstDay !== null && firstDay < today ? firstDay : today, to: today };
  }
}

/** The cursor one period earlier (-1) or later (1). All time has nowhere to go. */
export function stepPeriod(period: Period, cursor: LocalDate, direction: -1 | 1): LocalDate {
  switch (period) {
    case "week":
      return addDays(cursor, 7 * direction);
    case "month":
      return addMonths(cursor, direction);
    case "year":
      return addMonths(cursor, 12 * direction);
    case "all":
      return cursor;
  }
}

export type BucketUnit = "day" | "week" | "month";

/**
 * One bar of the activity chart. A week has 7 day bars, a month ~30, a year 12 month bars.
 * All time picks the unit by how long it spans, so a young history still gets a few bars.
 */
export function bucketUnit(period: Period, range: Range): BucketUnit {
  if (period === "week" || period === "month") return "day";
  if (period === "year") return "month";
  const days = diffDays(range.from, range.to) + 1;
  return days <= 31 ? "day" : days <= 26 * 7 ? "week" : "month";
}

export interface Bucket {
  /** First and last day of the bucket inside the range. */
  from: LocalDate;
  to: LocalDate;
  minutes: number;
  /** Goal id → minutes. */
  byGoal: Map<string, number>;
  /** Starts after today: nothing could be logged there yet. */
  future: boolean;
}

export interface PeriodStats {
  range: Range;
  /** Days of the range up to and including today. */
  daysSoFar: number;
  /** Minutes logged on goals. */
  minutes: number;
  /** Goal id → minutes. */
  byGoal: Map<string, number>;
  /** Days with any time logged. */
  activeDays: number;
  xp: number;
  questsCleared: number;
  /** Quests that were on offer. */
  questsTotal: number;
  /** Days on which every quest was cleared. */
  fullClears: number;
  /** Longest run of days with a quest cleared, counted inside the range. */
  bestStreak: number;
  /** The day with the most time logged. */
  bestDay: { day: LocalDate; minutes: number } | null;
  unit: BucketUnit;
  buckets: Bucket[];
}

export interface PeriodInput {
  period: Period;
  range: Range;
  today: LocalDate;
  weekStartDay: WeekStartDay;
  minutes: GoalMinutes;
  questDays: ReadonlyMap<LocalDate, QuestDay>;
  goals: Readonly<Record<string, Goal>>;
  /** The streak's day marks (from `computeStreak`), oldest first. */
  marks: readonly { day: LocalDate; mark: DayMark }[];
}

const inRange = (day: LocalDate, r: Range) => day >= r.from && day <= r.to;

/** XP earned on one day: the same rules as the character's total (see `../game/xp`). */
export function dayXp(byGoal: ReadonlyMap<string, number> | undefined, goals: Readonly<Record<string, Goal>>, qd: QuestDay | undefined): number {
  let xp = 0;
  for (const [goalId, m] of byGoal ?? []) {
    if (goals[goalId]?.kind === "min") xp += timeXp(m);
  }
  return xp + (qd ? questXp(qd) : 0);
}

export function periodStats(input: PeriodInput): PeriodStats {
  const { range, today, minutes, questDays, goals } = input;
  const byGoal = new Map<string, number>();
  let total = 0;
  let activeDays = 0;
  let xp = 0;
  let bestDay: PeriodStats["bestDay"] = null;

  for (const [day, dayGoals] of minutes) {
    if (!inRange(day, range)) continue;
    let dayTotal = 0;
    for (const [goalId, m] of dayGoals) {
      byGoal.set(goalId, (byGoal.get(goalId) ?? 0) + m);
      dayTotal += m;
    }
    total += dayTotal;
    if (dayTotal > 0) activeDays++;
    if (dayTotal > 0 && (!bestDay || dayTotal > bestDay.minutes || (dayTotal === bestDay.minutes && day < bestDay.day))) {
      bestDay = { day, minutes: dayTotal };
    }
    xp += dayXp(dayGoals, goals, undefined);
  }

  let questsCleared = 0;
  let questsTotal = 0;
  let fullClears = 0;
  for (const [day, qd] of questDays) {
    if (!inRange(day, range) || day > today) continue;
    questsCleared += qd.cleared;
    questsTotal += qd.quests.length;
    if (qd.fullClear) fullClears++;
    xp += questXp(qd);
  }

  let run = 0;
  let bestStreak = 0;
  for (const { day, mark } of input.marks) {
    if (!inRange(day, range)) continue;
    if (mark === "full" || mark === "cleared") bestStreak = Math.max(bestStreak, ++run);
    else if (mark === "missed") run = 0;
  }

  const lastSoFar = range.to < today ? range.to : today;
  const daysSoFar = lastSoFar < range.from ? 0 : diffDays(range.from, lastSoFar) + 1;
  const unit = bucketUnit(input.period, range);

  return {
    range,
    daysSoFar,
    minutes: total,
    byGoal,
    activeDays,
    xp,
    questsCleared,
    questsTotal,
    fullClears,
    bestStreak,
    bestDay,
    unit,
    buckets: buckets(unit, range, today, input.weekStartDay, minutes),
  };
}

function bucketStart(unit: BucketUnit, day: LocalDate, ws: WeekStartDay): LocalDate {
  return unit === "day" ? day : unit === "week" ? weekStartOf(day, ws) : monthStartOf(day);
}

function nextBucket(unit: BucketUnit, start: LocalDate): LocalDate {
  return unit === "day" ? addDays(start, 1) : unit === "week" ? addDays(start, 7) : addMonths(start, 1);
}

function buckets(unit: BucketUnit, range: Range, today: LocalDate, ws: WeekStartDay, minutes: GoalMinutes): Bucket[] {
  const out: Bucket[] = [];
  const index = new Map<LocalDate, Bucket>();
  for (let start = bucketStart(unit, range.from, ws); start <= range.to; start = nextBucket(unit, start)) {
    const end = addDays(nextBucket(unit, start), -1);
    const from = start < range.from ? range.from : start;
    const b: Bucket = { from, to: end > range.to ? range.to : end, minutes: 0, byGoal: new Map(), future: from > today };
    out.push(b);
    index.set(start, b);
  }
  for (const [day, dayGoals] of minutes) {
    if (!inRange(day, range)) continue;
    const b = index.get(bucketStart(unit, day, ws));
    if (!b) continue;
    for (const [goalId, m] of dayGoals) {
      b.byGoal.set(goalId, (b.byGoal.get(goalId) ?? 0) + m);
      b.minutes += m;
    }
  }
  return out;
}

/** The first day anything was logged or a quest was picked; null for an empty history. */
export function firstActiveDay(minutes: GoalMinutes, questDays: ReadonlyMap<LocalDate, QuestDay>): LocalDate | null {
  let first: LocalDate | null = null;
  for (const day of [...minutes.keys(), ...questDays.keys()]) if (first === null || day < first) first = day;
  return first;
}

/** The week with the most time logged, by its first day. */
export function bestWeek(minutes: GoalMinutes, weekStartDay: WeekStartDay): { weekStart: LocalDate; minutes: number } | null {
  const weeks = new Map<LocalDate, number>();
  for (const [day, dayGoals] of minutes) {
    const w = weekStartOf(day, weekStartDay);
    let sum = weeks.get(w) ?? 0;
    for (const m of dayGoals.values()) sum += m;
    weeks.set(w, sum);
  }
  let best: { weekStart: LocalDate; minutes: number } | null = null;
  for (const [weekStart, m] of weeks) {
    if (m > 0 && (!best || m > best.minutes || (m === best.minutes && weekStart < best.weekStart))) best = { weekStart, minutes: m };
  }
  return best;
}

/**
 * How many finished weeks inside `range` met the goal's time target ("at least": reached it,
 * "at most": stayed under it). Weeks without a target, before the goal's first full week or
 * from its archive day on don't count.
 */
export function targetWeeks(input: {
  goal: Goal;
  /** The day the goal was created; its week counts only if it was created on the first day. */
  createdDay: LocalDate;
  targets: readonly WeekTarget[];
  minutes: GoalMinutes;
  range: Range;
  today: LocalDate;
  weekStartDay: WeekStartDay;
}): { met: number; total: number } {
  const { goal, range, today, minutes } = input;
  if (goal.trackBy !== "time") return { met: 0, total: 0 };
  let met = 0;
  let total = 0;
  for (let w = weekStartOf(range.from, input.weekStartDay); w <= range.to; w = addDays(w, 7)) {
    const last = addDays(w, 6);
    if (w < range.from || last >= today || w < input.createdDay) continue;
    if (goal.archivedOn !== null && goal.archivedOn <= last) continue;
    const target = effectiveTarget(input.targets, goal.id, w).minutes;
    if (target === null || target <= 0) continue;
    let logged = 0;
    for (let d = w; d <= last; d = addDays(d, 1)) logged += minutes.get(d)?.get(goal.id) ?? 0;
    total++;
    if (goal.kind === "min" ? logged >= target : logged <= target) met++;
  }
  return { met, total };
}
