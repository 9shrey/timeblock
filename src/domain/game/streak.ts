/**
 * The daily streak: days in a row on which you cleared at least one quest. Freezes cover a
 * missed day so one bad day doesn't wipe a long streak. You start with one and earn one for
 * every full clear, holding at most two.
 */
import { addDays } from "../time/localDate";
import type { LocalDate } from "../types";
import type { QuestDay } from "./quests";

export const START_FREEZES = 1;
export const MAX_FREEZES = 2;

export type DayMark =
  | "full" // every quest cleared
  | "cleared" // at least one quest cleared
  | "frozen" // missed, a freeze kept the streak
  | "missed" // missed, the streak broke
  | "rest" // no quests that day (every goal was covered): neither counts nor breaks
  | "open"; // today, nothing cleared yet

export interface Streak {
  current: number;
  best: number;
  freezes: number;
  /** One mark per day from the first day with quests to today, oldest first. */
  marks: { day: LocalDate; mark: DayMark }[];
}

/**
 * Walks every day from the first quest day to `today`. A day without quests picked at all
 * (the app wasn't opened) counts as missed.
 */
export function computeStreak(days: ReadonlyMap<LocalDate, QuestDay>, today: LocalDate): Streak {
  const first = [...days.keys()].filter((d) => d <= today).sort()[0];
  const out: Streak = { current: 0, best: 0, freezes: START_FREEZES, marks: [] };
  if (!first) return out;
  for (let d = first; d <= today; d = addDays(d, 1)) {
    const qd = days.get(d);
    let mark: DayMark;
    if (qd && qd.cleared > 0) {
      out.current++;
      mark = qd.fullClear ? "full" : "cleared";
      if (qd.fullClear) out.freezes = Math.min(MAX_FREEZES, out.freezes + 1);
    } else if (d === today) {
      mark = "open";
    } else if (qd && qd.quests.length === 0) {
      mark = "rest";
    } else if (out.freezes > 0) {
      out.freezes--;
      mark = "frozen";
    } else {
      out.current = 0;
      mark = "missed";
    }
    out.best = Math.max(out.best, out.current);
    out.marks.push({ day: d, mark });
  }
  return out;
}
