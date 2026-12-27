import { beforeEach, describe, expect, it } from "vitest";
import { del, put } from "@/domain/changes";
import { parseSettings } from "@/domain/settings";
import type { Block, ChecklistItem, ExportData, Goal } from "@/domain/types";
import { createSqlJsDriver, type SqlJsDriver } from "./drivers/sqljsDriver";
import { MIGRATIONS, migrate, NewerDatabaseError, SCHEMA_VERSION, userVersion } from "./migrate";
import { SqliteRepository } from "./SqliteRepository";

const goal = (id: string, extra: Partial<Goal> = {}): Goal => ({
  id,
  name: id,
  color: "#3b82f6",
  kind: "min",
  trackBy: "time", activeDays: 127, stat: null,
  sortOrder: 0,
  archivedOn: null,
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});

const block = (id: string, extra: Partial<Block> = {}): Block => ({
  id,
  day: "2026-10-19",
  layer: "plan",
  startMinute: 540,
  endMinute: 660,
  title: id,
  goalId: null,
  notes: "",
  planBlockId: null,
  skipped: false,
  routineId: null,
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});

const item = (id: string, goalId: string, weekStart: string, extra: Partial<ChecklistItem> = {}): ChecklistItem => ({
  id,
  goalId,
  weekStart,
  text: id,
  done: false,
  sortOrder: 0,
  carriedFromId: null,
  createdAt: 1,
  updatedAt: 1,
  ...extra,
});

let driver: SqlJsDriver;
let repo: SqliteRepository;
let backups: string[];

beforeEach(async () => {
  driver = await createSqlJsDriver();
  backups = [];
  repo = new SqliteRepository(driver, async (r) => backups.push(r));
  await repo.init();
});

describe("migrations", () => {
  it("migrating twice is a no-op", async () => {
    expect(await userVersion(driver)).toBe(SCHEMA_VERSION);
    expect(await migrate(driver)).toEqual({ from: SCHEMA_VERSION, to: SCHEMA_VERSION });
    expect(backups).toEqual([]);
  });

  it("upgrades a v1 database in place, keeping its data, after a backup", async () => {
    const old = await createSqlJsDriver();
    await old.execScript(`${MIGRATIONS[0]}\nPRAGMA user_version = 1;`);
    const v1 = new SqliteRepository(old);
    // v1 had no triggers yet, so this goes straight in.
    await old.batch([
      { sql: "INSERT INTO goals (id, name, color, kind, sort_order, created_at, updated_at) VALUES ('g', 'G', '#3b82f6', 'min', 0, 1, 1)" },
      { sql: "INSERT INTO blocks (id, day, layer, start_minute, end_minute, goal_id, created_at, updated_at) VALUES ('b', '2026-10-19', 'plan', 540, 600, 'g', 1, 1)" },
      { sql: "INSERT INTO week_targets (goal_id, week_start, target_minutes, updated_at) VALUES ('g', '2026-10-19', 60, 1)" },
    ]);
    const taken: string[] = [];
    expect(await migrate(old, { backup: async (r) => taken.push(r) })).toEqual({ from: 1, to: SCHEMA_VERSION });
    expect(taken).toEqual(["pre-migration"]);
    expect((await v1.loadBase()).weekTargets).toHaveLength(1);
    expect((await v1.loadWeek("2026-10-19")).blocks.map((b) => b.goalId)).toEqual(["g"]);
  });

  it("upgrades v7 to v8: goals keep their data with no stat, quests and new local settings stay out of sync", async () => {
    const old = await createSqlJsDriver();
    await old.execScript(MIGRATIONS.slice(0, 7).join("\n") + "\nPRAGMA user_version = 7;");
    const v7 = new SqliteRepository(old);
    await old.batch([
      { sql: "INSERT INTO goals (id, name, color, kind, track_by, active_days, sort_order, created_at, updated_at) VALUES ('g', 'Gym', '#3b82f6', 'min', 'time', 62, 0, 1, 1)" },
      { sql: "INSERT INTO blocks (id, day, layer, start_minute, end_minute, goal_id, created_at, updated_at) VALUES ('a', '2026-10-19', 'actual', 540, 600, 'g', 1, 1)" },
    ]);
    await migrate(old);
    const goals = (await v7.loadBase()).goals;
    expect(goals.map((g) => [g.id, g.activeDays, g.stat])).toEqual([["g", 62, null]]);
    expect(await v7.loadActualIntervals()).toEqual([{ day: "2026-10-19", goalId: "g", start: 540, end: 600 }]);
    await old.execScript("DELETE FROM sync_outbox;");
    await v7.applyChanges([
      put("dayQuests", { day: "2026-10-19", items: [{ goalId: "g", minutes: 30 }], rerolled: [], recappedAt: null, createdAt: 1, updatedAt: 1 }),
      put("settings", { key: "sounds", value: "false" }),
      put("settings", { key: "morningMinute", value: "480" }),
      put("settings", { key: "snapMinutes", value: "10" }),
    ]);
    const outbox = await old.select("SELECT tbl, key FROM sync_outbox ORDER BY tbl, key");
    expect(outbox.map((r) => `${String(r.tbl)}:${String(r.key)}`)).toEqual(["dayQuests:2026-10-19", "settings:snapMinutes"]);
    await expect(old.batch([{ sql: "UPDATE goals SET stat = 'luck' WHERE id = 'g'" }])).rejects.toThrow(/CHECK/);
  });

  it("upgrades v8 to v9: highlights sync, and the sync position starts over once", async () => {
    const old = await createSqlJsDriver();
    await old.execScript(MIGRATIONS.slice(0, 8).join("\n") + "\nPRAGMA user_version = 8;");
    await old.batch([
      { sql: "INSERT INTO sync_meta (key, value) VALUES ('seq', '42'), ('token', 't')" },
      { sql: "INSERT INTO blocks (id, day, layer, start_minute, end_minute, created_at, updated_at) VALUES ('a', '2026-10-19', 'actual', 540, 600, 1, 1)" },
      { sql: "DELETE FROM sync_outbox" },
    ]);
    await migrate(old);
    // Rows of the new table that the old version pulled and skipped are fetched again.
    expect(await old.select("SELECT key, value FROM sync_meta WHERE key IN ('seq', 'token') ORDER BY key")).toEqual([
      { key: "seq", value: "0" },
      { key: "token", value: "t" },
    ]);
    const v9 = new SqliteRepository(old);
    expect((await v9.exportAll()).blocks.map((b) => b.id)).toEqual(["a"]);
    const row = { day: "2026-10-19", text: "Moved house", goalId: "gone", createdAt: 1, updatedAt: 1 };
    await v9.applyChanges([put("highlights", row)]);
    expect((await v9.loadBase()).highlights).toEqual([row]);
    expect(await old.select("SELECT tbl, key FROM sync_outbox")).toEqual([{ tbl: "highlights", key: "2026-10-19" }]);
  });

  it("a device that never synced has no sync position after upgrading either", async () => {
    const old = await createSqlJsDriver();
    await old.execScript(MIGRATIONS.slice(0, 8).join("\n") + "\nPRAGMA user_version = 8;");
    await migrate(old);
    expect(await old.select("SELECT value FROM sync_meta WHERE key = 'seq'")).toEqual([]);
  });

  it("refuses highlights that are empty, too long or not on a date", async () => {
    const row = { day: "2026-10-19", text: "ok", goalId: null, createdAt: 1, updatedAt: 1 };
    await expect(repo.applyChanges([put("highlights", { ...row, text: "" })])).rejects.toThrow(/CHECK/);
    await expect(repo.applyChanges([put("highlights", { ...row, text: "x".repeat(201) })])).rejects.toThrow(/CHECK/);
    await expect(repo.applyChanges([put("highlights", { ...row, day: "19 Oct" })])).rejects.toThrow(/CHECK/);
    // Length is counted in characters, as in the import check, not in UTF-16 units.
    await repo.applyChanges([put("highlights", { ...row, text: "🎉".repeat(200) })]);
    expect((await repo.loadBase()).highlights).toHaveLength(1);
  });

  it("deleting a goal keeps its highlights", async () => {
    await repo.applyChanges([
      put("goals", goal("g")),
      put("highlights", { day: "2026-10-19", text: "Long run", goalId: "g", createdAt: 1, updatedAt: 1 }),
      del("goals", "g"),
    ]);
    expect((await repo.loadBase()).highlights.map((h) => h.text)).toEqual(["Long run"]);
  });

  it("rejects malformed rows (v2 triggers)", async () => {
    await expect(repo.applyChanges([put("goals", goal("bad", { color: "blue" }))])).rejects.toThrow(/color/);
    await expect(repo.applyChanges([put("goals", goal("bad", { archivedOn: "19 Oct" }))])).rejects.toThrow(/archived_on/);
    await expect(repo.applyChanges([put("blocks", block("bad", { day: "2026/10/19" }))])).rejects.toThrow(/day/);
    await expect(
      repo.applyChanges([put("goals", goal("g")), put("checklistItems", item("c", "g", "Oct 19"))]),
    ).rejects.toThrow(/week_start/);
    await repo.applyChanges([put("goals", goal("g"))]);
    await expect(repo.applyChanges([put("goals", goal("g", { color: "#12345" }))])).rejects.toThrow(/color/);
    expect((await repo.loadBase()).goals.map((g) => g.color)).toEqual(["#3b82f6"]);
  });

  it("refuses a newer database", async () => {
    await driver.execScript("PRAGMA user_version = 99;");
    await expect(migrate(driver)).rejects.toBeInstanceOf(NewerDatabaseError);
  });
});

describe("SqliteRepository", () => {
  it("round-trips entities through applyChanges / load", async () => {
    await repo.applyChanges([
      put("goals", goal("g1")),
      put("weekTargets", { goalId: "g1", weekStart: "2026-10-19", targetMinutes: 600, targetCount: null, updatedAt: 1 }),
      put("blocks", block("p1", { goalId: "g1" })),
      put("blocks", block("a1", { layer: "actual", planBlockId: "p1", goalId: "g1" })),
      put("checklistItems", item("c1", "g1", "2026-10-19", { done: true })),
      put("weekNotes", { weekStart: "2026-10-19", text: "hi", updatedAt: 1 }),
    ]);
    const base = await repo.loadBase();
    expect(base.goals).toEqual([goal("g1")]);
    expect(base.weekTargets).toEqual([{ goalId: "g1", weekStart: "2026-10-19", targetMinutes: 600, targetCount: null, updatedAt: 1 }]);
    const week = await repo.loadWeek("2026-10-19");
    expect(week.blocks.map((b) => b.id).sort()).toEqual(["a1", "p1"]);
    expect(week.blocks.find((b) => b.id === "a1")?.planBlockId).toBe("p1");
    expect(week.checklistItems[0]?.done).toBe(true);
    expect(week.weekNote?.text).toBe("hi");
  });

  it("upserts and deletes", async () => {
    await repo.applyChanges([put("blocks", block("b"))]);
    await repo.applyChanges([put("blocks", block("b", { title: "renamed", skipped: true }))]);
    let week = await repo.loadWeek("2026-10-19");
    expect(week.blocks).toHaveLength(1);
    expect(week.blocks[0]).toMatchObject({ title: "renamed", skipped: true });
    await repo.applyChanges([
      put("goals", goal("g")),
      put("weekTargets", { goalId: "g", weekStart: "2026-10-19", targetMinutes: null, targetCount: null, updatedAt: 1 }),
    ]);
    await repo.applyChanges([del("blocks", "b"), del("weekTargets", "g|2026-10-19")]);
    week = await repo.loadWeek("2026-10-19");
    expect(week.blocks).toEqual([]);
    expect((await repo.loadBase()).weekTargets).toEqual([]);
  });

  it("a batch is atomic", async () => {
    await expect(
      repo.applyChanges([
        put("blocks", block("ok")),
        put("blocks", block("bad", { startMinute: 600, endMinute: 600 })), // CHECK end > start
      ]),
    ).rejects.toThrow();
    expect((await repo.loadWeek("2026-10-19")).blocks).toEqual([]);
  });

  it("a failed batch rolls back with the SQLite error and later batches still work", async () => {
    const bad = repo.applyChanges([
      put("blocks", block("ok")),
      put("blocks", block("bad", { startMinute: 600, endMinute: 600 })),
    ]);
    await expect(bad).rejects.toThrow(/CHECK constraint/);
    await repo.applyChanges([put("blocks", block("next"))]);
    expect((await repo.loadWeek("2026-10-19")).blocks.map((b) => b.id)).toEqual(["next"]);
  });

  it("rejects a dangling foreign key at commit", async () => {
    await expect(repo.applyChanges([put("blocks", block("b", { goalId: "missing" }))])).rejects.toThrow();
  });

  it("allows children before parents in one batch (deferred FKs)", async () => {
    await repo.applyChanges([
      put("blocks", block("a1", { layer: "actual", planBlockId: "p1" })),
      put("blocks", block("p1")),
    ]);
    expect((await repo.loadWeek("2026-10-19")).blocks).toHaveLength(2);
  });

  it("FK ON DELETE SET NULL / CASCADE", async () => {
    await repo.applyChanges([
      put("goals", goal("g1")),
      put("weekTargets", { goalId: "g1", weekStart: "2026-10-19", targetMinutes: 60, targetCount: null, updatedAt: 1 }),
      put("checklistItems", item("c1", "g1", "2026-10-19")),
      put("blocks", block("p1", { goalId: "g1" })),
      put("blocks", block("a1", { layer: "actual", planBlockId: "p1" })),
    ]);
    await repo.applyChanges([del("blocks", "p1"), del("goals", "g1")]);
    const week = await repo.loadWeek("2026-10-19");
    expect(week.blocks).toEqual([expect.objectContaining({ id: "a1", planBlockId: null })]);
    expect(week.checklistItems).toEqual([]);
    expect((await repo.loadBase()).weekTargets).toEqual([]);
  });

  it("loadWeek returns 7 days and only that week's blocks", async () => {
    await repo.applyChanges([
      put("blocks", block("before", { day: "2026-10-18" })),
      put("blocks", block("mon", { day: "2026-10-19" })),
      put("blocks", block("sun", { day: "2026-10-25" })),
      put("blocks", block("after", { day: "2026-10-26" })),
    ]);
    const week = await repo.loadWeek("2026-10-19");
    expect(week.days).toHaveLength(7);
    expect(week.days[6]).toBe("2026-10-25");
    expect(week.blocks.map((b) => b.id)).toEqual(["mon", "sun"]);
  });

  it("changeWeekStart remaps week keys and saves the setting", async () => {
    await repo.applyChanges([
      put("goals", goal("g1")),
      put("weekTargets", { goalId: "g1", weekStart: "2026-10-12", targetMinutes: 60, targetCount: null, updatedAt: 1 }),
      put("weekTargets", { goalId: "g1", weekStart: "2026-10-19", targetMinutes: 90, targetCount: null, updatedAt: 1 }),
      put("checklistItems", item("c1", "g1", "2026-10-19")),
      put("weekNotes", { weekStart: "2026-10-19", text: "n", updatedAt: 1 }),
    ]);
    await repo.changeWeekStart(-1, 0); // Mon → Sun
    const base = await repo.loadBase();
    expect(base.weekTargets.map((t) => t.weekStart)).toEqual(["2026-10-11", "2026-10-18"]);
    expect(parseSettings(base.settings).weekStartDay).toBe(0);
    const week = await repo.loadWeek("2026-10-18");
    expect(week.checklistItems.map((c) => c.id)).toEqual(["c1"]);
    expect(week.weekNote?.text).toBe("n");
    await expect(repo.changeWeekStart(4, 1)).rejects.toThrow();
  });

  it("loadBlocksRange returns blocks across weeks in [fromDay, toExclusive)", async () => {
    await repo.applyChanges([
      put("blocks", block("before", { day: "2026-10-11" })),
      put("blocks", block("mon", { day: "2026-10-19" })),
      put("blocks", block("sun", { day: "2026-10-25" })),
      put("blocks", block("after", { day: "2026-11-01" })),
    ]);
    const range = await repo.loadBlocksRange("2026-10-19", "2026-11-01");
    expect(range.map((b) => b.id)).toEqual(["mon", "sun"]);
    expect(await repo.loadBlocksRange("2026-10-19", "2026-10-19")).toEqual([]);
  });

  it("goalUsage counts references", async () => {
    await repo.applyChanges([
      put("goals", goal("g1")),
      put("blocks", block("b1", { goalId: "g1" })),
      put("blocks", block("b2", { goalId: "g1", layer: "actual" })),
      put("checklistItems", item("c1", "g1", "2026-10-19")),
    ]);
    expect(await repo.goalUsage("g1")).toEqual({ blocks: 2, checklistItems: 1, routines: 0 });
    expect(await repo.goalUsage("nope")).toEqual({ blocks: 0, checklistItems: 0, routines: 0 });
  });

  it("export → replaceAll round-trips", async () => {
    const data: ExportData = {
      settings: [{ key: "snapMinutes", value: "10" }],
      goals: [goal("g1"), goal("g2", { kind: "max", archivedOn: "2026-10-01" })],
      weekTargets: [{ goalId: "g1", weekStart: "2026-10-19", targetMinutes: 600, targetCount: null, updatedAt: 2 }],
      checklistItems: [item("c1", "g1", "2026-10-19", { carriedFromId: "x" })],
      templates: [
        {
          id: "t1",
          name: "Template",
          spanDays: 7,
          blocks: [{ dayOffset: 1, startMinute: 540, endMinute: 600, title: "Write", goalId: "g1", notes: "" }],
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      routines: [
        {
          id: "r1",
          title: "Gym",
          goalId: "g1",
          notes: "",
          startMinute: 420,
          endMinute: 480,
          weekdays: 0b0111110,
          startsOn: "2026-10-19",
          endsOn: null,
          materializedThrough: "2026-10-25",
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      blocks: [block("p1", { goalId: "g1", routineId: "r1" }), block("a1", { layer: "actual", planBlockId: "p1" })],
      weekNotes: [{ weekStart: "2026-10-19", text: "reflection", updatedAt: 3 }],
      calendarSubscriptions: [{ id: "s1", name: "Work", url: "https://example.com/basic.ics", createdAt: 1, updatedAt: 2 }],
      dayQuests: [
        { day: "2026-10-19", items: [{ goalId: "g1", minutes: 45 }], rerolled: ["g2"], recappedAt: 5, createdAt: 1, updatedAt: 2 },
        { day: "2026-10-20", items: [], rerolled: [], recappedAt: null, createdAt: 1, updatedAt: 1 },
      ],
      highlights: [
        { day: "2026-10-19", text: "Wrote ten pages", goalId: "g1", createdAt: 1, updatedAt: 2 },
        { day: "2026-10-20", text: "Saw the sea", goalId: null, createdAt: 1, updatedAt: 1 },
      ],
    };
    await repo.applyChanges([put("blocks", block("stale"))]);
    await repo.replaceAll(data);
    const out = await repo.exportAll();
    const sortById = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => a.id.localeCompare(b.id));
    expect(out.settings).toEqual(data.settings);
    expect(sortById(out.goals)).toEqual(sortById(data.goals));
    expect(out.weekTargets).toEqual(data.weekTargets);
    expect(out.checklistItems).toEqual(data.checklistItems);
    expect(out.templates).toEqual(data.templates);
    expect(out.routines).toEqual(data.routines);
    expect(sortById(out.blocks)).toEqual(sortById(data.blocks));
    expect(out.weekNotes).toEqual(data.weekNotes);
    expect(out.calendarSubscriptions).toEqual(data.calendarSubscriptions);
    expect((await repo.loadBase()).calendarSubscriptions).toEqual(data.calendarSubscriptions);
    expect(out.dayQuests).toEqual(data.dayQuests);
    expect((await repo.loadBase()).dayQuests).toEqual(data.dayQuests);
    expect(out.highlights).toEqual(data.highlights);
    expect((await repo.loadBase()).highlights).toEqual(data.highlights);
    expect(await repo.loadActualIntervals()).toEqual([]);
  });

  it("rejects boolean params like the Rust driver", async () => {
    await expect(driver.select("SELECT ?", [true as never])).rejects.toThrow(/boolean/);
  });

  it("persists across a reopen from the exported image", async () => {
    await repo.applyChanges([put("blocks", block("keep"))]);
    const image = driver.export();
    const reopened = new SqliteRepository(await createSqlJsDriver({ data: image }));
    await reopened.init();
    expect((await reopened.loadWeek("2026-10-19")).blocks.map((b) => b.id)).toEqual(["keep"]);
    // Foreign keys are still enforced after export() reopened the DB.
    await expect(repo.applyChanges([put("blocks", block("b", { goalId: "missing" }))])).rejects.toThrow();
  });
});
