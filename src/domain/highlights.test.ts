import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { cleanHighlight, HIGHLIGHT_MAX, highlightChanges, memoryFor, suggestHighlights, type SuggestInput } from "./highlights";
import { testEnv } from "./env";
import { addDays } from "./time/localDate";
import type { Block, Goal, Highlight, LocalDate } from "./types";

const highlight = (day: LocalDate, text = day, over: Partial<Highlight> = {}): Highlight => ({ day, text, goalId: null, createdAt: 1, updatedAt: 1, ...over });
const byDay = (...rows: Highlight[]) => Object.fromEntries(rows.map((h) => [h.day, h]));

describe("cleanHighlight", () => {
  it("keeps one trimmed line of at most 200 characters", () => {
    expect(cleanHighlight("  Moved\n into\tthe  new flat ")).toBe("Moved into the new flat");
    expect(cleanHighlight(" \n ")).toBe("");
    // SQLite counts a leading NUL as the end of the text, so control characters go.
    expect(cleanHighlight("\u0000abc\u0007d")).toBe("abc d");
    expect(cleanHighlight("x".repeat(500))).toHaveLength(HIGHLIGHT_MAX);
    // Whole characters, never half an emoji; no trailing space where the cut lands.
    expect([...cleanHighlight("🎉".repeat(300))]).toHaveLength(HIGHLIGHT_MAX);
    expect(cleanHighlight(`${"x".repeat(199)} y`)).toBe("x".repeat(199));
  });

  it("changes nothing the second time", () => {
    fc.assert(
      fc.property(fc.string({ unit: "grapheme", maxLength: 400 }), (s) => {
        expect(cleanHighlight(cleanHighlight(s))).toBe(cleanHighlight(s));
      }),
    );
  });
});

describe("highlightChanges", () => {
  const env = () => testEnv(50);

  it("creates, edits and clears", () => {
    expect(highlightChanges(undefined, "2026-10-19", { text: " Big day ", goalId: "g" }, env())).toEqual([
      { op: "put", table: "highlights", row: { day: "2026-10-19", text: "Big day", goalId: "g", createdAt: 50, updatedAt: 50 } },
    ]);
    const old = highlight("2026-10-19", "Big day");
    expect(highlightChanges(old, old.day, { text: "Bigger day", goalId: null }, env())).toEqual([
      { op: "put", table: "highlights", row: { ...old, text: "Bigger day", updatedAt: 50 } },
    ]);
    expect(highlightChanges(old, old.day, { text: "  ", goalId: null }, env())).toEqual([{ op: "del", table: "highlights", key: old.day }]);
  });

  it("does nothing when nothing changed", () => {
    const old = highlight("2026-10-19", "Big day");
    expect(highlightChanges(old, old.day, { text: "Big day ", goalId: null }, env())).toEqual([]);
    expect(highlightChanges(undefined, "2026-10-19", { text: "", goalId: null }, env())).toEqual([]);
  });
});

describe("memoryFor", () => {
  const today = "2026-12-26";

  it("prefers years, then six, three and one month", () => {
    const all = byDay(highlight("2024-12-26"), highlight("2025-12-26"), highlight("2026-06-26"), highlight("2026-09-26"), highlight("2026-11-26"));
    const next = () => {
      const m = memoryFor(all, today);
      if (m) delete all[m.highlight.day];
      return m && [m.highlight.day, m.when];
    };
    expect([next(), next(), next(), next(), next(), next()]).toEqual([
      ["2025-12-26", "A year ago today"],
      ["2024-12-26", "2 years ago today"],
      ["2026-06-26", "Six months ago today"],
      ["2026-09-26", "Three months ago today"],
      ["2026-11-26", "A month ago today"],
      null,
    ]);
  });

  it("clamps short months", () => {
    expect(memoryFor(byDay(highlight("2026-02-28")), "2026-03-31")?.when).toBe("A month ago today");
  });

  it("has nothing to say about recent days, or while there are only a few", () => {
    expect(memoryFor({}, today)).toBeNull();
    expect(memoryFor(byDay(...[1, 2, 3, 5, 8, 13].map((n) => highlight(addDays(today, -n)))), today)).toBeNull();
    expect(memoryFor(byDay(...[20, 21, 22, 23].map((n) => highlight(addDays(today, -n)))), today)).toBeNull();
  });

  it("shows every old highlight once before any comes round again", () => {
    fc.assert(
      fc.property(fc.integer({ min: 5, max: 60 }), fc.integer({ min: 0, max: 3000 }), (n, start) => {
        // Old enough on every day of the run, and never on an anniversary of one of its days.
        const days = Array.from({ length: n }, (_, i) => addDays("2020-01-01", i));
        const all = byDay(...days.map((d) => highlight(d)));
        const first = addDays("2030-03-15", start);
        const shown = Array.from({ length: n }, (_, i) => memoryFor(all, addDays(first, i))).filter((m) => m && !m.when.includes("ago"));
        const seen = shown.map((m) => m!.highlight.day);
        expect(new Set(seen).size).toBe(seen.length);
      }),
    );
  });

  it("names the date, with the year only when it's another one", () => {
    const thisYear = byDay(...[100, 101, 102, 103, 104].map((n) => highlight(addDays(today, -n))));
    expect(memoryFor(thisYear, today)?.when).toMatch(/^\d+ September$/);
    const lastYear = byDay(...[500, 501, 502, 503, 504].map((n) => highlight(addDays(today, -n))));
    expect(memoryFor(lastYear, today)?.when).toMatch(/^\d+ Aug 2025$/);
  });
});

describe("suggestHighlights", () => {
  const day = "2026-10-20";
  let n = 0;
  const block = (title: string, over: Partial<Block> = {}): Block => ({
    id: `b${++n}`,
    day,
    layer: "actual",
    startMinute: 600,
    endMinute: 660,
    title,
    goalId: null,
    notes: "",
    planBlockId: null,
    skipped: false,
    routineId: null,
    createdAt: 1,
    updatedAt: 1,
    ...over,
  });
  const event = (title: string, over: Partial<SuggestInput["events"][number]> = {}) => ({ day, title, startMinute: 600, endMinute: 660, allDay: false, ...over });
  const goal = { id: "g", name: "Thesis" } as Goal;
  const suggest = (over: Partial<SuggestInput>) =>
    suggestHighlights({ day, now: { day: "2026-10-21", minute: 840 }, goals: { g: goal }, blocks: [], events: [], ...over });

  it("puts all-day events first, then the rarest titles", () => {
    const before = ["2026-10-17", "2026-10-18", "2026-10-19"];
    const out = suggest({
      blocks: [block("Lunch"), block("Dinner with friends"), ...before.map((d) => block("Lunch", { day: d }))],
      events: [event("Standup"), event("Asha's birthday", { allDay: true, startMinute: 0, endMinute: 1440 }), ...before.slice(1).map((d) => event("Standup", { day: d }))],
    });
    expect(out.map((s) => s.text)).toEqual(["Asha's birthday", "Dinner with friends", "Standup", "Lunch"]);
  });

  it("offers a plan block and its actual block once, with the goal", () => {
    const out = suggest({ blocks: [block("Write", { layer: "plan" }), block("write ", { goalId: "g" })] });
    expect(out).toEqual([{ text: "Write", goalId: "g" }]);
  });

  it("adds the goal the day went to when that was a lot", () => {
    const logged = [block("", { goalId: "g", startMinute: 540, endMinute: 660 }), block("", { goalId: "g", startMinute: 700, endMinute: 760 })];
    expect(suggest({ blocks: logged })).toEqual([{ text: "3h of Thesis", goalId: "g" }]);
    expect(suggest({ blocks: logged.slice(1) })).toEqual([]);
    // Planned time isn't time spent, and a deleted goal has no name.
    expect(suggest({ blocks: logged.map((b) => ({ ...b, layer: "plan" as const })) })).toEqual([]);
    expect(suggest({ blocks: logged, goals: {} })).toEqual([]);
  });

  it("offers at most four, and keeps room for the goal", () => {
    const many = ["A", "B", "C", "D", "E"].map((t) => block(t));
    expect(suggest({ blocks: many })).toHaveLength(4);
    const out = suggest({ blocks: [...many, block("", { goalId: "g", startMinute: 0, endMinute: 300 })] });
    expect(out).toHaveLength(4);
    expect(out[3]!.text).toBe("5h of Thesis");
  });

  it("leaves out what was skipped or hasn't started", () => {
    const now = { day, minute: 620 };
    expect(suggest({ now, blocks: [block("Skipped", { layer: "plan", skipped: true }), block("Later", { layer: "plan", startMinute: 1080, endMinute: 1140 }), block("Now")] })).toEqual([
      { text: "Now", goalId: null },
    ]);
    expect(suggest({ now: { day: "2026-10-19", minute: 840 }, blocks: [block("Tomorrow")] })).toEqual([]);
  });
});
