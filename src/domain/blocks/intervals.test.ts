import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { clip, intersect, latestFreeSlot, merge, subtract, unionLength, type Interval } from "./intervals";

const arbInterval = fc
  .tuple(fc.integer({ min: 0, max: 1440 }), fc.integer({ min: 0, max: 1440 }))
  .map(([a, b]): Interval => ({ start: Math.min(a, b), end: Math.max(a, b) }));
const arbList = fc.array(arbInterval, { maxLength: 12 });
const len = (i: Interval) => Math.max(0, i.end - i.start);

describe("merge / unionLength", () => {
  it("merges overlapping and touching intervals", () => {
    expect(
      merge([
        { start: 600, end: 720 },
        { start: 540, end: 660 },
        { start: 720, end: 780 },
        { start: 900, end: 900 },
      ]),
    ).toEqual([{ start: 540, end: 780 }]);
  });

  it("9-11 plus 10-12 is 180 minutes", () => {
    expect(
      unionLength([
        { start: 540, end: 660 },
        { start: 600, end: 720 },
      ]),
    ).toBe(180);
  });

  it("unionLength <= sum of lengths", () => {
    fc.assert(
      fc.property(arbList, (list) => {
        expect(unionLength(list)).toBeLessThanOrEqual(list.reduce((s, i) => s + len(i), 0));
      }),
    );
  });

  it("merge output is sorted and disjoint", () => {
    fc.assert(
      fc.property(arbList, (list) => {
        const m = merge(list);
        for (let i = 1; i < m.length; i++) expect(m[i]!.start).toBeGreaterThan(m[i - 1]!.end);
      }),
    );
  });
});

describe("subtract", () => {
  it("splits around holes", () => {
    expect(subtract({ start: 540, end: 660 }, [{ start: 600, end: 630 }])).toEqual([
      { start: 540, end: 600 },
      { start: 630, end: 660 },
    ]);
    expect(subtract({ start: 540, end: 660 }, [{ start: 500, end: 700 }])).toEqual([]);
    expect(subtract({ start: 540, end: 660 }, [])).toEqual([{ start: 540, end: 660 }]);
  });

  it("subtract + intersection gives back the original", () => {
    fc.assert(
      fc.property(arbInterval, arbList, (a, bs) => {
        const rest = subtract(a, bs);
        const inter = intersect([a], bs);
        expect(unionLength(rest) + unionLength(inter)).toBe(len(a));
        expect(merge([...rest, ...inter])).toEqual(merge([a]));
        expect(intersect(rest, bs)).toEqual([]);
      }),
    );
  });
});

describe("latestFreeSlot", () => {
  it("ends as late as it can before `end` without touching taken time", () => {
    expect(latestFreeSlot([], 30, 600)).toEqual({ start: 570, end: 600 });
    // The latest gap (570–600) is too short, so the slot goes before the 540–570 block.
    expect(latestFreeSlot([{ start: 540, end: 570 }], 45, 600)).toEqual({ start: 495, end: 540 });
    // Time after `end` doesn't matter, but a block running past it does.
    expect(latestFreeSlot([{ start: 590, end: 700 }], 30, 600)).toEqual({ start: 560, end: 590 });
  });

  it("returns null when no gap is long enough", () => {
    expect(latestFreeSlot([], 90, 60)).toBeNull();
    expect(latestFreeSlot([{ start: 0, end: 500 }], 120, 600)).toBeNull();
    expect(latestFreeSlot([], 0, 600)).toBeNull();
  });

  it("never overlaps taken time and always has the asked length", () => {
    fc.assert(
      fc.property(arbList, fc.integer({ min: 1, max: 300 }), fc.integer({ min: 0, max: 1440 }), (taken, length, end) => {
        const slot = latestFreeSlot(taken, length, end);
        if (!slot) return;
        expect(slot.end - slot.start).toBe(length);
        expect(slot.start).toBeGreaterThanOrEqual(0);
        expect(slot.end).toBeLessThanOrEqual(end);
        expect(intersect([slot], taken)).toEqual([]);
      }),
    );
  });
});

describe("clip", () => {
  it("clips or returns null", () => {
    expect(clip({ start: 0, end: 100 }, { start: 50, end: 200 })).toEqual({ start: 50, end: 100 });
    expect(clip({ start: 0, end: 50 }, { start: 50, end: 200 })).toBeNull();
  });
});
