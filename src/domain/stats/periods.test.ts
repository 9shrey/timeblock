import { describe, expect, it } from "vitest";
import { actualIntervalsOf, goalMinutesOf, type GoalMinutes } from "../game/minutes";
import { questDay, type QuestDay } from "../game/quests";
import { computeStreak } from "../game/streak";
import { computeCharacter } from "../game/xp";
import type { Block, DayQuests, Goal, LocalDate, WeekTarget } from "../types";
import { bestWeek, bucketUnit, firstActiveDay, periodRange, periodStats, stepPeriod, targetWeeks, type Period } from "./periods";

let seq = 0;
function block(day: LocalDate, goalId: string | null, startMinute: number, endMinute: number): Block {
  return {
    id: `b${++seq}`,
    day,
    layer: "actual",
    startMinute,
    endMinute,
    title: "",
    goalId,
    notes: "",
    planBlockId: null,
    skipped: false,
    routineId: null,
    createdAt: 0,
    updatedAt: 0,
  };
}

function goal(id: string, p: Partial<Goal> = {}): Goal {
  return { id, name: id, color: "#336699", kind: "min", trackBy: "time", activeDays: 127, stat: null, sortOrder: 0, archivedOn: null, createdAt: 0, updatedAt: 0, ...p };
}

const quests = (day: LocalDate, items: [string, number][]): DayQuests => ({
  day,
  items: items.map(([goalId, minutes]) => ({ goalId, minutes })),
  rerolled: [],
  recappedAt: null,
  createdAt: 0,
  updatedAt: 0,
});

const GOALS: Record<string, Goal> = { gym: goal("gym"), read: goal("read"), phone: goal("phone", { kind: "max" }) };
const TODAY = "2026-12-16"; // Wednesday
const NOW = { day: TODAY, minute: 23 * 60 };

function world(blocks: Block[], rows: DayQuests[] = []) {
  const minutes = goalMinutesOf(actualIntervalsOf(blocks), NOW);
  const questDays = new Map<LocalDate, QuestDay>(rows.map((r) => [r.day, questDay(r, minutes, GOALS)]));
  const streak = computeStreak(questDays, TODAY);
  return { minutes, questDays, streak };
}

function stats(period: Period, cursor: LocalDate, w: ReturnType<typeof world>) {
  const range = periodRange(period, cursor, 1, firstActiveDay(w.minutes, w.questDays), TODAY);
  return periodStats({ period, range, today: TODAY, weekStartDay: 1, minutes: w.minutes, questDays: w.questDays, goals: GOALS, marks: w.streak.marks });
}

describe("periodRange / stepPeriod", () => {
  it("finds the week, month and year around the cursor", () => {
    expect(periodRange("week", "2026-12-16", 1, null, TODAY)).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(periodRange("week", "2026-12-16", 0, null, TODAY)).toEqual({ from: "2026-12-13", to: "2026-12-19" });
    expect(periodRange("month", "2027-02-10", 1, null, TODAY)).toEqual({ from: "2027-02-01", to: "2027-02-28" });
    expect(periodRange("year", "2026-06-30", 1, null, TODAY)).toEqual({ from: "2026-01-01", to: "2026-12-31" });
  });

  it("runs all time from the first active day to today, or just today when empty", () => {
    expect(periodRange("all", TODAY, 1, "2026-10-28", TODAY)).toEqual({ from: "2026-10-28", to: TODAY });
    expect(periodRange("all", TODAY, 1, null, TODAY)).toEqual({ from: TODAY, to: TODAY });
  });

  it("steps by a week, a month or a year", () => {
    expect(stepPeriod("week", "2026-12-16", -1)).toBe("2026-12-09");
    expect(stepPeriod("month", "2026-03-31", -1)).toBe("2026-02-28");
    expect(stepPeriod("year", "2026-12-16", 1)).toBe("2027-12-16");
    expect(stepPeriod("all", "2026-12-16", 1)).toBe("2026-12-16");
  });

  it("picks day bars for short histories and weeks or months for longer ones", () => {
    expect(bucketUnit("week", { from: "2026-12-14", to: "2026-12-20" })).toBe("day");
    expect(bucketUnit("year", { from: "2026-01-01", to: "2026-12-31" })).toBe("month");
    expect(bucketUnit("all", { from: "2026-12-01", to: "2026-12-31" })).toBe("day");
    expect(bucketUnit("all", { from: "2026-10-01", to: "2026-12-31" })).toBe("week");
    expect(bucketUnit("all", { from: "2025-10-01", to: "2026-12-31" })).toBe("month");
  });
});

describe("periodStats", () => {
  const w = world(
    [
      block("2026-12-14", "gym", 600, 660), // Mon 1h
      block("2026-12-14", "read", 1200, 1230), // Mon 30m
      block("2026-12-15", "gym", 600, 690), // Tue 1h30
      block("2026-12-16", "phone", 600, 720), // Wed 2h on an "at most" goal: no XP
      block("2026-12-16", null, 0, 60), // no goal: not counted
      block("2026-12-08", "read", 600, 640), // last week
      block("2026-11-02", "gym", 600, 660), // November
    ],
    [quests("2026-12-14", [["gym", 45], ["read", 30]]), quests("2026-12-15", [["gym", 120]]), quests("2026-12-16", [["read", 15]])],
  );

  it("sums time, active days, XP and quests for the week", () => {
    const s = stats("week", TODAY, w);
    expect(s.range).toEqual({ from: "2026-12-14", to: "2026-12-20" });
    expect(s.daysSoFar).toBe(3);
    expect(s.minutes).toBe(60 + 30 + 90 + 120);
    expect(s.byGoal.get("gym")).toBe(150);
    expect(s.activeDays).toBe(3);
    expect(s.bestDay).toEqual({ day: "2026-12-16", minutes: 120 });
    // Time XP: Mon gym 60 + read 30, Tue gym 60 + 15; quests: Mon 2 cleared + full clear.
    expect(s.xp).toBe(60 + 30 + 75 + 2 * 25 + 50);
    expect(s.questsCleared).toBe(2);
    expect(s.questsTotal).toBe(4);
    expect(s.fullClears).toBe(1);
    expect(s.bestStreak).toBe(1);
    expect(s.unit).toBe("day");
    expect(s.buckets.map((b) => b.minutes)).toEqual([90, 90, 120, 0, 0, 0, 0]);
    expect(s.buckets.map((b) => b.future)).toEqual([false, false, false, true, true, true, true]);
  });

  it("agrees with the character's all-time XP", () => {
    const s = stats("all", TODAY, w);
    const character = computeCharacter({ goals: Object.values(GOALS), minutes: w.minutes, questDays: [...w.questDays.values()], today: TODAY });
    expect(s.range.from).toBe("2026-11-02");
    expect(s.xp).toBe(character.xp);
    expect(s.minutes).toBe(60 + 30 + 90 + 120 + 40 + 60);
    expect(s.unit).toBe("week");
  });

  it("buckets a year by month", () => {
    const s = stats("year", TODAY, w);
    expect(s.buckets).toHaveLength(12);
    expect(s.buckets[10]!.minutes).toBe(60);
    expect(s.buckets[11]!.minutes).toBe(40 + 300);
    expect(s.buckets[11]!.byGoal.get("phone")).toBe(120);
  });

  it("is empty for a period with nothing logged", () => {
    const s = stats("month", "2026-09-10", w);
    expect(s).toMatchObject({ minutes: 0, activeDays: 0, xp: 0, questsCleared: 0, bestDay: null, bestStreak: 0, daysSoFar: 30 });
    expect(s.buckets).toHaveLength(30);
  });

  it("counts a streak only from inside the range", () => {
    const w2 = world(
      [block("2026-12-12", "gym", 0, 60), block("2026-12-13", "gym", 0, 60), block("2026-12-14", "gym", 0, 60), block("2026-12-15", "gym", 0, 60)],
      ["2026-12-12", "2026-12-13", "2026-12-14", "2026-12-15", "2026-12-16"].map((d) => quests(d, [["gym", 30]])),
    );
    expect(w2.streak.best).toBe(4);
    expect(stats("week", TODAY, w2).bestStreak).toBe(2);
    expect(stats("all", TODAY, w2).bestStreak).toBe(4);
  });
});

describe("bestWeek / firstActiveDay", () => {
  it("finds the week with the most time", () => {
    const w = world([block("2026-12-01", "gym", 0, 100), block("2026-12-08", "gym", 0, 50), block("2026-12-09", "read", 0, 60)]);
    expect(bestWeek(w.minutes, 1)).toEqual({ weekStart: "2026-12-07", minutes: 110 });
    expect(bestWeek(new Map(), 1)).toBeNull();
    expect(firstActiveDay(w.minutes, new Map())).toBe("2026-12-01");
    expect(firstActiveDay(new Map(), new Map())).toBeNull();
  });
});

describe("targetWeeks", () => {
  const targets: WeekTarget[] = [{ goalId: "gym", weekStart: "2026-11-30", targetMinutes: 120, targetCount: null, updatedAt: 0 }];
  const minutes: GoalMinutes = new Map([
    ["2026-11-30", new Map([["gym", 120]])], // week of 30 Nov: met
    ["2026-12-07", new Map([["gym", 60]])], // week of 7 Dec: missed
    ["2026-12-14", new Map([["gym", 500]])], // this week: not finished, not counted
  ]);
  const base = { createdDay: "2026-11-30", targets, minutes, today: TODAY, weekStartDay: 1 as const };

  it("counts finished weeks that met an at-least target", () => {
    expect(targetWeeks({ ...base, goal: goal("gym"), range: { from: "2026-11-01", to: TODAY } })).toEqual({ met: 1, total: 2 });
  });

  it("reads an at-most target the other way round", () => {
    const over = new Map(minutes).set("2026-12-08", new Map([["gym", 61]]));
    expect(targetWeeks({ ...base, minutes: over, goal: goal("gym", { kind: "max" }), range: { from: "2026-11-01", to: TODAY } })).toEqual({ met: 1, total: 2 });
  });

  it("skips weeks before the goal's first full week and without a target", () => {
    expect(targetWeeks({ ...base, createdDay: "2026-12-01", goal: goal("gym"), range: { from: "2026-11-01", to: TODAY } })).toEqual({ met: 0, total: 1 });
    expect(targetWeeks({ ...base, targets: [], goal: goal("gym"), range: { from: "2026-11-01", to: TODAY } })).toEqual({ met: 0, total: 0 });
    expect(targetWeeks({ ...base, goal: goal("gym", { trackBy: "tasks" }), range: { from: "2026-11-01", to: TODAY } })).toEqual({ met: 0, total: 0 });
  });
});
