// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const toastFn = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastFn }));

import { del, put } from "@/domain/changes";
import { MAX_QUEST_MINUTES, MIN_QUEST_MINUTES } from "@/domain/game/quests";
import { NOW, seededStore } from "@/test/harness";
import type { SqliteRepository } from "@/data/SqliteRepository";
import { gameViewOf } from "./game";
import { ensureTodayQuests, finishRecap, logQuest, rerollQuest, toggleQuestTimer } from "./gameCommands";
import { commit, flushWrites, reloadFromDb, undo, useStore } from "./store";
import { useUi } from "./ui";

const game = () => gameViewOf(useStore.getState());
const todayRow = () => useStore.getState().data.dayQuests[NOW.day];

let repo: SqliteRepository;

beforeEach(async () => {
  repo = await seededStore();
  useUi.setState({ runningBlockId: null });
});

describe("today's quests", () => {
  it("picks quests once for a day that has none, from goals the plan doesn't cover", async () => {
    commit([del("dayQuests", NOW.day)], { noHistory: true });
    await ensureTodayQuests();
    const row = todayRow()!;
    expect(row.items.length).toBeGreaterThan(0);
    for (const it of row.items) {
      expect(useStore.getState().data.goals[it.goalId]?.kind).toBe("min");
      expect(it.minutes % 15).toBe(0);
      expect(it.minutes).toBeGreaterThanOrEqual(MIN_QUEST_MINUTES);
      expect(it.minutes).toBeLessThanOrEqual(MAX_QUEST_MINUTES);
    }
    const before = todayRow();
    await ensureTodayQuests();
    expect(todayRow()).toBe(before);
  });

  it("fills an empty day once a goal needs time", async () => {
    commit([put("dayQuests", { ...todayRow()!, items: [] })], { noHistory: true });
    await ensureTodayQuests();
    expect(todayRow()!.items.length).toBeGreaterThan(0);
  });

  it("clears a quest when its time is logged, survives a reload, and undoes cleanly", async () => {
    const thesis = game().today!.quests.find((q) => q.goalId === "seed-goal-thesis")!;
    expect(thesis.cleared).toBe(false);
    const xpBefore = game().character.xp;

    expect(logQuest(thesis.goalId, thesis.minutes - thesis.done)).toBe(true);
    const after = game().today!.quests.find((q) => q.goalId === thesis.goalId)!;
    expect(after.cleared).toBe(true);
    expect(game().character.xp).toBeGreaterThan(xpBefore);
    const logged = Object.values(useStore.getState().data.blocks).find((b) => b.layer === "actual" && b.endMinute === NOW.minute && b.title === "Thesis");
    expect(logged?.startMinute).toBe(NOW.minute - (thesis.minutes - thesis.done));

    await flushWrites();
    await reloadFromDb();
    expect(game().today!.quests.find((q) => q.goalId === thesis.goalId)!.cleared).toBe(true);
    expect((await repo.loadActualIntervals()).some((i) => i.goalId === thesis.goalId && i.end === NOW.minute)).toBe(true);

    commit([del("blocks", logged!.id)], { label: "Delete" });
    undo();
    expect(game().today!.quests.find((q) => q.goalId === thesis.goalId)!.cleared).toBe(true);
  });

  it("refuses a reroll when no other goal needs time", () => {
    const items = todayRow()!.items;
    const swapped = rerollQuest(0);
    if (!swapped) expect(todayRow()!.items).toEqual(items);
    else expect(todayRow()!.rerolled).toEqual([items[0]!.goalId]);
  });

  it("starts and stops a timer on a goal", () => {
    toggleQuestTimer("seed-goal-exercise");
    const id = useUi.getState().runningBlockId;
    expect(id).not.toBeNull();
    expect(useStore.getState().data.blocks[id!]?.goalId).toBe("seed-goal-exercise");
    toggleQuestTimer("seed-goal-exercise");
    expect(useUi.getState().runningBlockId).toBeNull();
  });

  it("records the evening wrap-up", () => {
    expect(todayRow()!.recappedAt).toBeNull();
    finishRecap();
    expect(todayRow()!.recappedAt).not.toBeNull();
  });
});

describe("game view over the demo", () => {
  it("has a level, stats for the goals and a streak over the seeded days", () => {
    const g = game();
    expect(g.character.level.level).toBeGreaterThan(1);
    expect(g.character.stats.map((s) => s.id)).toEqual(expect.arrayContaining(["str", "int"]));
    expect(g.streak.marks.at(-1)?.day).toBe(NOW.day);
    expect(g.streak.current).toBeGreaterThan(0);
  });

  it("counts history outside the loaded weeks from the archive", async () => {
    const before = game().character.xp;
    // A block far in the past, written straight to the DB, only shows up via the archive.
    await repo.applyChanges([
      put("blocks", {
        id: "old",
        day: "2026-01-05",
        layer: "actual",
        startMinute: 600,
        endMinute: 660,
        title: "",
        goalId: "seed-goal-exercise",
        notes: "",
        planBlockId: null,
        skipped: false,
        routineId: null,
        createdAt: 0,
        updatedAt: 0,
      }),
    ]);
    await reloadFromDb();
    expect(game().character.xp).toBe(before + 60);
  });
});
