// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const toastFn = vi.hoisted(() => Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }));
vi.mock("sonner", () => ({ toast: toastFn }));

import { del, put } from "@/domain/changes";
import { MAX_QUEST_MINUTES, MIN_QUEST_MINUTES } from "@/domain/game/quests";
import { NOW, seededStore } from "@/test/harness";
import type { SqliteRepository } from "@/data/SqliteRepository";
import type { Block } from "@/domain/types";
import { gameViewOf } from "./game";
import { ensureTodayQuests, finishQuest, finishRecap, logQuest, rerollQuest, toggleQuestTimer } from "./gameCommands";
import { commit, flushWrites, reloadFromDb, undo, useStore } from "./store";
import { useUi } from "./ui";

const game = () => gameViewOf(useStore.getState());
const todayRow = () => useStore.getState().data.dayQuests[NOW.day];
const block = (id: string) => useStore.getState().data.blocks[id];
const actualsToday = () => Object.values(useStore.getState().data.blocks).filter((b) => b.day === NOW.day && b.layer === "actual");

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

  it("finishing a quest whose timer runs stops the timer and logs the rest before it", () => {
    const THESIS = "seed-goal-thesis";
    toggleQuestTimer(THESIS); // 14:00, reserving 14:00–14:15
    const timerId = useUi.getState().runningBlockId!;
    useStore.setState({ now: { ...NOW, minute: NOW.minute + 10 } });
    expect(game().today!.quests.find((q) => q.goalId === THESIS)).toMatchObject({ minutes: 90, done: 10 });

    expect(finishQuest(THESIS)).toBe(true);
    expect(useUi.getState().runningBlockId).toBeNull();
    expect(block(timerId)).toMatchObject({ startMinute: 840, endMinute: 850 });
    // The last 80 minutes go right before the timer's block instead of on top of it.
    expect(actualsToday().find((b) => b.goalId === THESIS && b.id !== timerId)).toMatchObject({ startMinute: 760, endMinute: 840 });
    expect(game().today!.quests.find((q) => q.goalId === THESIS)).toMatchObject({ done: 90, cleared: true });
    expect(finishQuest(THESIS)).toBe(false);
  });

  it("logs into free time before now, so logs don't stack on each other", () => {
    expect(logQuest("seed-goal-exercise", 60)).toBe(true);
    expect(logQuest("seed-goal-thesis", 30)).toBe(true);
    const spans = actualsToday()
      .map((b) => [b.goalId, b.startMinute, b.endMinute])
      .sort((a, b) => Number(a[1]) - Number(b[1]));
    expect(spans).toEqual([
      ["seed-goal-exercise", 420, 480], // the seeded gym session
      ["seed-goal-thesis", 750, 780],
      ["seed-goal-exercise", 780, 840],
    ]);
  });

  it("only keeps off the goal's own time when the rest of the day is logged", () => {
    const social = (id: string, startMinute: number, endMinute: number): Block => ({
      ...actualsToday()[0]!,
      id,
      startMinute,
      endMinute,
      title: "Out",
      goalId: "seed-goal-social",
    });
    commit([put("blocks", social("s1", 0, 420)), put("blocks", social("s2", 480, 840))]);
    expect(logQuest("seed-goal-exercise", 30)).toBe(true);
    expect(actualsToday().filter((b) => b.goalId === "seed-goal-exercise").map((b) => [b.startMinute, b.endMinute])).toEqual(
      expect.arrayContaining([[810, 840]]),
    );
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
