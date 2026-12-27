import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { addDays, formatDateLong, formatDayLabel, formatDayMonth } from "./localDate";
import { parseLeadingDay } from "./parseDay";

// A Saturday.
const TODAY = "2026-12-26";
const parse = (text: string, year?: number) => parseLeadingDay(text, TODAY, year);

describe("parseLeadingDay", () => {
  it.each([
    ["14 mar moved into the new flat", "2026-03-14", "moved into the new flat"],
    ["14mar moved", "2026-03-14", "moved"],
    ["14 March: moved", "2026-03-14", "moved"],
    ["mar 14 moved", "2026-03-14", "moved"],
    ["March 14th, 2025 moved", "2025-03-14", "moved"],
    ["14th of march 2025 moved", "2025-03-14", "moved"],
    ["1 sept - new term", "2026-09-01", "new term"],
    ["Dec. 3 snow", "2026-12-03", "snow"],
    ["2025-03-14 moved", "2025-03-14", "moved"],
    ["29 feb 2028", "2028-02-29", ""],
    ["today finished it", "2026-12-26", "finished it"],
    ["Yesterday, long walk", "2026-12-25", "long walk"],
    ["tomorrow", "2026-12-27", ""],
    ["friday dinner with friends", "2026-12-25", "dinner with friends"],
    ["saturday", "2026-12-26", ""],
    ["last saturday", "2026-12-19", ""],
    ["last friday, a hike", "2026-12-25", "a hike"],
    ["  5 may   10k run ", "2026-05-05", "10k run"],
  ])("%s", (text, day, rest) => {
    expect(parse(text)).toEqual({ day, rest });
  });

  it("puts a date without a year in the given one", () => {
    expect(parse("14 mar moved", 2024)?.day).toBe("2024-03-14");
    expect(parse("14 mar 2025 moved", 2024)?.day).toBe("2025-03-14");
    expect(parse("29 feb", 2024)?.day).toBe("2024-02-29");
  });

  it.each([
    "",
    "moved into the new flat",
    "10k without stopping",
    "3 days in the hills",
    "5 maybe",
    "may was good",
    "30 feb",
    "32 mar",
    "2026-02-30 nope",
    "sun came out",
    "todays plan",
    "last night was great",
    "last yesterday",
    "14 ma",
    "2000 words written",
  ])("no date in %j", (text) => {
    expect(parse(text)).toBeNull();
  });

  it("reads back every way the app writes a date", () => {
    fc.assert(
      fc.property(fc.integer({ min: -4000, max: 4000 }), (n) => {
        const day = addDays(TODAY, n);
        const year = Number(day.slice(0, 4));
        expect(parse(`${day} x`)).toEqual({ day, rest: "x" });
        expect(parse(`${formatDateLong(day)} x`)).toEqual({ day, rest: "x" });
        expect(parse(`${formatDayMonth(day)} x`, year)).toEqual({ day, rest: "x" });
        expect(parse(`${formatDayLabel(day).slice(4)} x`, year)).toEqual({ day, rest: "x" });
      }),
    );
  });
});
