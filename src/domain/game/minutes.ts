/**
 * Logged (actual) minutes per goal per day: the one number quests, XP and streaks read.
 * Overlapping blocks of the same goal count once, as in the weekly stats, and today only
 * counts up to now.
 */
import { clip, unionLength, type Interval } from "../blocks/intervals";
import type { Block, LocalDate, Now } from "../types";

/** An actual block reduced to what the game needs. */
export interface ActualInterval {
  day: LocalDate;
  goalId: string;
  start: number;
  end: number;
}

/** day → goal id → minutes. */
export type GoalMinutes = Map<LocalDate, Map<string, number>>;

export function actualIntervalsOf(blocks: Iterable<Block>): ActualInterval[] {
  const out: ActualInterval[] = [];
  for (const b of blocks) {
    if (b.layer === "actual" && b.goalId !== null) out.push({ day: b.day, goalId: b.goalId, start: b.startMinute, end: b.endMinute });
  }
  return out;
}

/**
 * Sums `intervals` per day and goal. Days after today are ignored; today is clipped to now,
 * so a block logged ahead of time doesn't count until it has happened.
 */
export function goalMinutesOf(intervals: Iterable<ActualInterval>, now: Now): GoalMinutes {
  const lists = new Map<LocalDate, Map<string, Interval[]>>();
  for (const i of intervals) {
    if (i.day > now.day) continue;
    const iv = i.day === now.day ? clip(i, { start: 0, end: now.minute }) : { start: i.start, end: i.end };
    if (!iv) continue;
    let byGoal = lists.get(i.day);
    if (!byGoal) lists.set(i.day, (byGoal = new Map()));
    const list = byGoal.get(i.goalId);
    if (list) list.push(iv);
    else byGoal.set(i.goalId, [iv]);
  }
  const out: GoalMinutes = new Map();
  for (const [day, byGoal] of lists) {
    const m = new Map<string, number>();
    for (const [goalId, list] of byGoal) {
      const n = unionLength(list);
      if (n > 0) m.set(goalId, n);
    }
    if (m.size > 0) out.set(day, m);
  }
  return out;
}

export function minutesOn(gm: GoalMinutes, day: LocalDate, goalId: string): number {
  return gm.get(day)?.get(goalId) ?? 0;
}
