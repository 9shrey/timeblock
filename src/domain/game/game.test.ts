import { describe, expect, it } from "vitest";
import { testEnv } from "../env";
import { computeStats } from "../stats/stats";
import { weekDays } from "../time/localDate";
import type { Block, DayQuests, Goal, Now, WeekTarget } from "../types";
import { goalMinutesOf, actualIntervalsOf } from "./minutes";
import { MAX_QUEST_MINUTES, MAX_REROLLS, pickQuests, questCandidates, questDay, rerollChanges, rerollTarget } from "./quests";
import { guessStat, statOf } from "./stats";
import { computeStreak } from "./streak";
import { CHARACTER_CURVE, computeCharacter, levelOf, questXp, STAT_CURVE, timeXp } from "./xp";

const WEEK = "2026-11-30"; // Monday
const DAYS = weekDays(WEEK);
const MON = "2026-11-30";
const WED = "2026-12-02";
const SAT = "2026-12-05";

let seq = 0;
function block(p: Partial<Block> & Pick<Block, "day" | "startMinute" | "endMinute">): Block {
  return {
    id: `b${++seq}`,
    layer: "actual",
    title: "",
    goalId: "gym",
    notes: "",
    planBlockId: null,
    skipped: false,
    routineId: null,
    createdAt: 0,
    updatedAt: 0,
    ...p,
  };
}

function goal(id: string, p: Partial<Goal> = {}): Goal {
  return {
    id,
    name: id,
    color: "#336699",
    kind: "min",
    trackBy: "time",
    activeDays: 127,
    stat: null,
    sortOrder: 0,
    archivedOn: null,
    createdAt: 0,
    updatedAt: 0,
    ...p,
  };
}

const target = (goalId: string, minutes: number): WeekTarget => ({
  goalId,
  weekStart: WEEK,
  targetMinutes: minutes,
  targetCount: null,
  updatedAt: 0,
});

function candidatesAt(now: Now, goals: Goal[], targets: WeekTarget[], blocks: Block[] = []) {
  const stats = computeStats({ days: DAYS, weekStart: WEEK, blocks, goals, targets, checklist: [], now });
  return questCandidates({ day: now.day, weekDays: DAYS, stats });
}

function row(day: string, items: DayQuests["items"], rerolled: string[] = []): DayQuests {
  return { day, items, rerolled, recappedAt: null, createdAt: 0, updatedAt: 0 };
}

describe("stats", () => {
  it("guesses a stat from the goal's name", () => {
    expect(guessStat("Gym")).toBe("str");
    expect(guessStat("Cardio")).toBe("sta");
    expect(guessStat("Morning run")).toBe("sta");
    expect(guessStat("Read")).toBe("wis");
    expect(guessStat("Book: Chamber of Secrets")).toBe("wis");
    expect(guessStat("GATE")).toBe("int");
    expect(guessStat("DSA")).toBe("int");
    expect(guessStat("Social")).toBe("cha");
    expect(guessStat("Agneyas")).toBe("craft");
  });

  it("prefers the goal's chosen stat", () => {
    expect(statOf(goal("Gym", { stat: "cha" }))).toBe("cha");
    expect(statOf(goal("Gym"))).toBe("str");
  });
});

describe("goal minutes", () => {
  it("unions overlapping blocks per goal and clips today to now", () => {
    const blocks = [
      block({ day: MON, startMinute: 600, endMinute: 660 }),
      block({ day: MON, startMinute: 630, endMinute: 690 }),
      block({ day: MON, startMinute: 600, endMinute: 630, goalId: "read" }),
      block({ day: WED, startMinute: 600, endMinute: 720 }),
      block({ day: WED, startMinute: 600, endMinute: 720, layer: "plan" }),
      block({ day: SAT, startMinute: 0, endMinute: 60 }),
    ];
    const gm = goalMinutesOf(actualIntervalsOf(blocks), { day: WED, minute: 660 });
    expect(gm.get(MON)?.get("gym")).toBe(90);
    expect(gm.get(MON)?.get("read")).toBe(30);
    expect(gm.get(WED)?.get("gym")).toBe(60);
    expect(gm.has(SAT)).toBe(false);
  });
});

describe("quest candidates", () => {
  const goals = [goal("gym", { sortOrder: 0 }), goal("read", { sortOrder: 1 }), goal("gate", { sortOrder: 2 })];

  it("asks for a steady day's share of each target, even when behind", () => {
    // Wednesday morning with nothing logged: spreading what's missing over the 5 days left
    // would grow every quest. They stay at a seventh of the week instead:
    // Gym 5h → 43 → 45m, Read 2h → 17 → 30m, GATE 6h → 51 → 60m.
    const c = candidatesAt({ day: WED, minute: 480 }, goals, [target("gym", 300), target("read", 120), target("gate", 360)]);
    // Equally behind, so the biggest shortfall comes first.
    expect(c.map((x) => [x.goalId, x.minutes])).toEqual([
      ["gate", 60],
      ["gym", 45],
      ["read", 30],
    ]);
  });

  it("asks for less when what's left, spread over the days left, is under a day's share", () => {
    // Gym 5h with 4h done by Wednesday: 60m left over 5 days → 12 → 15m.
    const blocks = [block({ day: MON, startMinute: 600, endMinute: 840 })];
    const c = candidatesAt({ day: WED, minute: 480 }, goals, [target("gym", 300)], blocks);
    expect(c.map((x) => [x.goalId, x.minutes])).toEqual([["gym", 15]]);
  });

  it("takes a day's share over the goal's active days only", () => {
    // 5h on weekdays is an hour a day; behind on Wednesday, it's still an hour.
    const c = candidatesAt({ day: WED, minute: 480 }, [goal("thesis", { activeDays: 0b0111110 })], [target("thesis", 300)]);
    expect(c.map((x) => [x.goalId, x.minutes])).toEqual([["thesis", 60]]);
  });

  it("ranks goals by how much of their target is still uncovered", () => {
    const blocks = [block({ day: MON, startMinute: 600, endMinute: 780, goalId: "gate" })];
    const c = candidatesAt({ day: WED, minute: 480 }, goals, [target("gym", 300), target("gate", 360)], blocks);
    expect(c.map((x) => x.goalId)).toEqual(["gym", "gate"]);
  });

  it("leaves out goals the plan already covers, like a work routine", () => {
    const plans = [WED, "2026-12-03", "2026-12-04"].map((day) =>
      block({ day, layer: "plan", startMinute: 780, endMinute: 1080, goalId: "work" }),
    );
    const c = candidatesAt({ day: WED, minute: 480 }, [...goals, goal("work")], [target("work", 900), target("gym", 300)], plans);
    expect(c.map((x) => x.goalId)).toEqual(["gym"]);
  });

  it("skips limits, task goals, archived goals, goals without a target and days a goal is off", () => {
    const c = candidatesAt(
      { day: WED, minute: 480 },
      [
        goal("social", { kind: "max" }),
        goal("tasks", { trackBy: "tasks" }),
        goal("old", { archivedOn: MON }),
        goal("free"),
        goal("weekend", { activeDays: 0b1000001 }),
        goal("gym"),
      ],
      [target("social", 180), target("tasks", 60), target("old", 60), target("weekend", 120), target("gym", 60)],
    );
    expect(c.map((x) => x.goalId)).toEqual(["gym"]);
  });

  it("keeps quests between 15 and 90 minutes", () => {
    const c = candidatesAt({ day: SAT, minute: 480 }, [goal("gate"), goal("read")], [target("gate", 1200), target("read", 20)]);
    expect(c.find((x) => x.goalId === "gate")?.minutes).toBe(MAX_QUEST_MINUTES);
    expect(c.find((x) => x.goalId === "read")?.minutes).toBe(15);
  });
});

describe("picking and rerolling", () => {
  const candidates = ["a", "b", "c", "d", "e", "f"].map((goalId) => ({ goalId, minutes: 30, need: 100 }));

  it("picks the top three", () => {
    const r = pickQuests(WED, candidates, testEnv());
    expect(r.items.map((i) => i.goalId)).toEqual(["a", "b", "c"]);
    expect(r.rerolled).toEqual([]);
  });

  it("swaps a quest for the next goal not offered today, up to the reroll limit", () => {
    const env = testEnv();
    let r = pickQuests(WED, candidates, env);
    const step = (i: number) => {
      const cs = rerollChanges(r, i, candidates, env);
      if (cs[0]?.op === "put" && cs[0].table === "dayQuests") r = cs[0].row;
      return cs.length;
    };
    expect(step(1)).toBe(1);
    expect(r.items.map((i) => i.goalId)).toEqual(["a", "d", "c"]);
    expect(step(1)).toBe(1);
    expect(r.items.map((i) => i.goalId)).toEqual(["a", "e", "c"]);
    expect(r.rerolled).toEqual(["b", "d"]);
    expect(step(0)).toBe(1);
    expect(r.rerolled.length).toBe(MAX_REROLLS);
    expect(rerollTarget(r, candidates)).toBeNull();
    expect(step(2)).toBe(0);
  });

  it("has nothing to reroll to when every candidate is taken", () => {
    const r = pickQuests(WED, candidates.slice(0, 3), testEnv());
    expect(rerollTarget(r, candidates.slice(0, 3))).toBeNull();
  });
});

describe("quest progress", () => {
  const goals = { gym: goal("gym"), read: goal("read") };

  it("clears a quest once that much time is logged on its goal", () => {
    const gm = goalMinutesOf(
      actualIntervalsOf([block({ day: WED, startMinute: 600, endMinute: 645 }), block({ day: WED, startMinute: 700, endMinute: 710, goalId: "read" })]),
      { day: WED, minute: 1200 },
    );
    const qd = questDay(row(WED, [{ goalId: "gym", minutes: 45 }, { goalId: "read", minutes: 20 }, { goalId: "gone", minutes: 30 }]), gm, goals);
    expect(qd.quests.map((q) => [q.goalId, q.done, q.cleared])).toEqual([
      ["gym", 45, true],
      ["read", 10, false],
    ]);
    expect(qd.cleared).toBe(1);
    expect(qd.fullClear).toBe(false);
  });
});

describe("xp and levels", () => {
  it("gives full XP for the first hour, half after, capped per goal per day", () => {
    expect(timeXp(0)).toBe(0);
    expect(timeXp(45)).toBe(45);
    expect(timeXp(60)).toBe(60);
    expect(timeXp(120)).toBe(90);
    expect(timeXp(300)).toBe(150);
  });

  it("adds quest bonuses", () => {
    expect(questXp({ cleared: 2, fullClear: false })).toBe(50);
    expect(questXp({ cleared: 3, fullClear: true })).toBe(125);
  });

  it("levels up along the curve", () => {
    expect(levelOf(0, CHARACTER_CURVE)).toEqual({ level: 1, into: 0, span: 100, total: 0 });
    expect(levelOf(99, CHARACTER_CURVE).level).toBe(1);
    expect(levelOf(100, CHARACTER_CURVE)).toEqual({ level: 2, into: 0, span: 125, total: 100 });
    expect(levelOf(225, CHARACTER_CURVE).level).toBe(3);
    expect(levelOf(1800, CHARACTER_CURVE).level).toBe(10);
    expect(levelOf(60, STAT_CURVE).level).toBe(2);
  });

  it("builds the character from logged time and quests", () => {
    const goals = [goal("gym"), goal("read"), goal("social", { kind: "max" }), goal("gate", { archivedOn: MON })];
    const gm = goalMinutesOf(
      actualIntervalsOf([
        block({ day: MON, startMinute: 600, endMinute: 660 }),
        block({ day: WED, startMinute: 600, endMinute: 630 }),
        block({ day: WED, startMinute: 700, endMinute: 720, goalId: "read" }),
        block({ day: WED, startMinute: 800, endMinute: 900, goalId: "social" }),
      ]),
      { day: WED, minute: 1200 },
    );
    const byId = Object.fromEntries(goals.map((g) => [g.id, g]));
    const qd = questDay(row(WED, [{ goalId: "gym", minutes: 30 }, { goalId: "read", minutes: 20 }]), gm, byId);
    const ch = computeCharacter({ goals, minutes: gm, questDays: [qd], today: WED });
    // Time: gym 60 + 30, read 20, social 0. Quests: 2 × 25 + 50.
    expect(ch.xp).toBe(60 + 30 + 20 + 100);
    expect(ch.todayXp).toBe(30 + 20 + 100);
    expect(ch.level.level).toBe(2);
    expect(ch.stats.map((s) => [s.id, s.xp])).toEqual([
      ["str", 90 + 25],
      ["wis", 20 + 25],
    ]);
  });
});

describe("streak", () => {
  const goals = { gym: goal("gym"), read: goal("read") };
  const days = (entries: [string, number, number][]) => {
    // [day, quests, cleared]
    const m = new Map<string, ReturnType<typeof questDay>>();
    for (const [day, total, cleared] of entries) {
      const items = ["gym", "read", "gym"].slice(0, total).map((goalId, i) => ({ goalId: i === 2 ? "read" : goalId, minutes: 10 }));
      const quests = items.map((it, i) => ({ ...it, goal: goals[it.goalId as "gym"], done: i < cleared ? 10 : 0, cleared: i < cleared }));
      m.set(day, { day, quests, cleared, fullClear: total > 0 && cleared === total });
    }
    return m;
  };

  it("counts days in a row with a cleared quest", () => {
    const s = computeStreak(days([["2026-12-01", 2, 1], ["2026-12-02", 2, 1], ["2026-12-03", 2, 0]]), "2026-12-03");
    expect(s.current).toBe(2);
    expect(s.marks.map((m) => m.mark)).toEqual(["cleared", "cleared", "open"]);
  });

  it("uses a freeze for a missed day, then breaks when none are left", () => {
    const s = computeStreak(
      days([["2026-12-01", 2, 1], ["2026-12-02", 2, 0], ["2026-12-04", 2, 1], ["2026-12-05", 2, 0]]),
      "2026-12-06",
    );
    // 12-02 uses the starting freeze; 12-03 (no quests picked) breaks it; 12-05 breaks again.
    expect(s.marks.map((m) => m.mark)).toEqual(["cleared", "frozen", "missed", "cleared", "missed", "open"]);
    expect(s.current).toBe(0);
    expect(s.best).toBe(1);
    expect(s.freezes).toBe(0);
  });

  it("earns a freeze on a full clear, up to two", () => {
    const s = computeStreak(days([["2026-12-01", 2, 2], ["2026-12-02", 2, 2], ["2026-12-03", 2, 2]]), "2026-12-03");
    expect(s.freezes).toBe(2);
    expect(s.current).toBe(3);
    expect(s.marks.map((m) => m.mark)).toEqual(["full", "full", "full"]);
  });

  it("treats a day with no quests as rest", () => {
    const s = computeStreak(days([["2026-12-01", 2, 1], ["2026-12-02", 0, 0], ["2026-12-03", 2, 1]]), "2026-12-03");
    expect(s.current).toBe(2);
    expect(s.freezes).toBe(1);
  });

  it("is empty before the first quest day", () => {
    expect(computeStreak(new Map(), WED)).toEqual({ current: 0, best: 0, freezes: 1, marks: [] });
  });
});
